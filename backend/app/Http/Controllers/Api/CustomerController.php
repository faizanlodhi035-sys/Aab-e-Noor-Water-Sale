<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class CustomerController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = Customer::query()->orderBy('name');

        if ($user && $user->role === 'salesman') {
            if (! $user->salesman_id) {
                return response()->json([
                    'success' => false,
                    'message' => 'Salesman profile is not linked.',
                ], 403);
            }

            $query->where('assigned_salesman_id', $user->salesman_id);
        }

        return response()->json($query->get());
    }

    public function show(Request $request, $id): JsonResponse
    {
        $user = $request->user();
        $customer = Customer::findOrFail($id);

        if ($user && $user->role === 'salesman') {
            if (! $user->salesman_id || (int) $customer->assigned_salesman_id !== (int) $user->salesman_id) {
                abort(403, 'This customer is not assigned to you.');
            }
        }

        return response()->json($customer);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'customer_code' => 'nullable|string|unique:customers,customer_code',
            'name' => 'required|string',
            'shop_name' => 'nullable|string',
            'phone' => 'nullable|string',
            'alternate_phone' => 'nullable|string',
            'address' => 'nullable|string',
            'area' => 'nullable|string',
            'opening_balance' => 'numeric',
            'assigned_salesman_id' => 'nullable|exists:salesmen,id',
            'status' => 'boolean',
            'photo' => 'nullable|image|mimes:jpeg,jpg,png,webp|max:5120',
        ]);

        $user = $request->user();

        if ($user && $user->role === 'salesman') {
            if (! $user->salesman_id) {
                return response()->json([
                    'success' => false,
                    'message' => 'Salesman profile is not linked.',
                ], 403);
            }
            $data['assigned_salesman_id'] = $user->salesman_id;
        }

        if ($request->hasFile('photo')) {
            $data['photo'] = $request
                ->file('photo')
                ->store('customers', 'public');
        }

        $customer = Customer::create($data);

        return response()->json($customer, 201);
    }

    public function update(Request $request, $id): JsonResponse
    {
        $customer = Customer::findOrFail($id);
        $user = $request->user();

        if ($user && $user->role === 'salesman') {
            if (! $user->salesman_id || (int) $customer->assigned_salesman_id !== (int) $user->salesman_id) {
                abort(403, 'This customer is not assigned to you.');
            }
        }

        $data = $request->validate([
            'customer_code' => 'nullable|string|unique:customers,customer_code,' . $customer->id,
            'name' => 'required|string',
            'shop_name' => 'nullable|string',
            'phone' => 'nullable|string',
            'alternate_phone' => 'nullable|string',
            'address' => 'nullable|string',
            'area' => 'nullable|string',
            'opening_balance' => 'numeric',
            'assigned_salesman_id' => 'nullable|exists:salesmen,id',
            'status' => 'boolean',
            'photo' => 'nullable|image|mimes:jpeg,jpg,png,webp|max:5120',
        ]);

        if ($request->hasFile('photo')) {
            $data['photo'] = $request
                ->file('photo')
                ->store('customers', 'public');
        }

        $customer->update($data);

        return response()->json($customer);
    }

    public function destroy(Request $request, $id): JsonResponse
    {
        $user = $request->user();
        if (! $user || $user->role !== 'admin') {
            abort(403, 'Only admins can delete customers.');
        }

        $customer = Customer::findOrFail($id);

        $customer->delete();

        return response()->json([
            'message' => 'deleted',
        ]);
    }
}