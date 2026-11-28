<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Supplier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SupplierController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $suppliers = Supplier::withCount('purchases')
            ->when($request->query('search'), function ($query, $search) {
                $query->where(function ($q) use ($search) {
                    $q->where('name', 'like', '%' . $search . '%')
                        ->orWhere('phone', 'like', '%' . $search . '%')
                        ->orWhere('email', 'like', '%' . $search . '%');
                });
            })
            ->orderBy('name')
            ->get();

        return response()->json($suppliers);
    }

    public function show($id): JsonResponse
    {
        $supplier = Supplier::with(['purchases' => function ($query) {
            $query->with('items.product')->latest('purchase_date')->latest('id');
        }])->findOrFail($id);

        return response()->json($supplier);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:255',
            'phone' => 'nullable|string|max:50',
            'email' => 'nullable|email|max:255',
            'address' => 'nullable|string',
            'opening_balance' => 'nullable|numeric|min:0',
            'status' => 'nullable|boolean',
        ]);

        $opening = (float) ($data['opening_balance'] ?? 0);
        $data['opening_balance'] = $opening;
        $data['outstanding_balance'] = $opening;

        $supplier = Supplier::create($data);

        return response()->json($supplier, 201);
    }

    public function update(Request $request, $id): JsonResponse
    {
        $supplier = Supplier::findOrFail($id);

        $data = $request->validate([
            'name' => 'required|string|max:255',
            'phone' => 'nullable|string|max:50',
            'email' => 'nullable|email|max:255',
            'address' => 'nullable|string',
            'opening_balance' => 'nullable|numeric|min:0',
            'status' => 'nullable|boolean',
        ]);

        if (array_key_exists('opening_balance', $data)) {
            $activePurchasesRemaining = (float) $supplier->purchases()
                ->where('status', 'active')
                ->sum('remaining_amount');
            $newOpening = (float) $data['opening_balance'];
            $data['outstanding_balance'] = $newOpening + $activePurchasesRemaining;
        }

        $supplier->update($data);

        return response()->json($supplier);
    }

    public function destroy($id): JsonResponse
    {
        $supplier = Supplier::findOrFail($id);

        if ($supplier->purchases()->exists()) {
            return response()->json([
                'success' => false,
                'message' => 'Supplier cannot be deleted because purchase history exists. Change the status instead.',
            ], 422);
        }

        $supplier->delete();

        return response()->json(['success' => true, 'message' => 'Supplier deleted']);
    }
}
