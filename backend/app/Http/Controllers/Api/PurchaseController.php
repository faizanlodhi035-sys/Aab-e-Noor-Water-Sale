<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InventoryTransaction;
use App\Models\Product;
use App\Models\Purchase;
use App\Models\PurchaseItem;
use App\Models\Supplier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PurchaseController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $purchases = Purchase::with(['supplier', 'items.product'])
            ->when($request->query('supplier_id'), fn ($q, $id) => $q->where('supplier_id', $id))
            ->when($request->query('status'), fn ($q, $status) => $q->where('status', $status))
            ->when($request->query('search'), function ($q, $search) {
                $q->where(function ($query) use ($search) {
                    $query->where('purchase_number', 'like', '%' . $search . '%')
                        ->orWhereHas('supplier', fn ($supplier) => $supplier->where('name', 'like', '%' . $search . '%'));
                });
            })
            ->orderByDesc('purchase_date')
            ->orderByDesc('id')
            ->get();

        return response()->json($purchases);
    }

    public function show($id): JsonResponse
    {
        $purchase = Purchase::with(['supplier', 'items.product'])->findOrFail($id);
        return response()->json($purchase);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'supplier_id' => 'required|exists:suppliers,id',
            'purchase_date' => 'required|date',
            'discount' => 'nullable|numeric|min:0',
            'paid_amount' => 'nullable|numeric|min:0',
            'payment_method' => 'nullable|string|max:50',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|integer|min:1',
            'items.*.unit_price' => 'required|numeric|min:0',
        ]);

        return DB::transaction(function () use ($data) {
            $supplier = Supplier::lockForUpdate()->findOrFail($data['supplier_id']);

            $subtotal = 0;
            foreach ($data['items'] as $item) {
                $subtotal += (float) $item['quantity'] * (float) $item['unit_price'];
            }

            $discount = (float) ($data['discount'] ?? 0);
            $subtotal = round($subtotal, 2);
            $discount = round(min($discount, $subtotal), 2);
            $total = round($subtotal - $discount, 2);
            $paid = round(min((float) ($data['paid_amount'] ?? 0), $total), 2);
            $remaining = round(max(0, $total - $paid), 2);

            $paymentStatus = $remaining <= 0 ? 'paid' : ($paid > 0 ? 'partial' : 'unpaid');

            $purchase = Purchase::create([
                'purchase_number' => 'PUR-' . now()->format('Ymd') . '-' . str_pad((string) ((Purchase::max('id') ?? 0) + 1), 5, '0', STR_PAD_LEFT),
                'supplier_id' => $supplier->id,
                'purchase_date' => $data['purchase_date'],
                'subtotal' => $subtotal,
                'discount' => $discount,
                'total' => $total,
                'paid_amount' => $paid,
                'remaining_amount' => $remaining,
                'payment_status' => $paymentStatus,
                'payment_method' => $data['payment_method'] ?? null,
                'status' => 'active',
                'notes' => $data['notes'] ?? null,
            ]);

            foreach ($data['items'] as $item) {
                $product = Product::lockForUpdate()->findOrFail($item['product_id']);
                $quantity = (int) $item['quantity'];
                $unitPrice = (float) $item['unit_price'];
                $lineSubtotal = round($quantity * $unitPrice, 2);

                PurchaseItem::create([
                    'purchase_id' => $purchase->id,
                    'product_id' => $product->id,
                    'quantity' => $quantity,
                    'unit_price' => $unitPrice,
                    'subtotal' => $lineSubtotal,
                ]);

                $previous = (int) $product->stock_quantity;
                $newStock = $previous + $quantity;

                $product->stock_quantity = $newStock;
                $product->purchase_price = $unitPrice;
                $product->save();

                InventoryTransaction::create([
                    'product_id' => $product->id,
                    'salesman_id' => null,
                    'type' => 'purchase',
                    'quantity' => $quantity,
                    'previous_stock' => $previous,
                    'new_stock' => $newStock,
                    'reference_type' => 'purchase',
                    'reference_id' => $purchase->id,
                    'notes' => 'Purchase ' . $purchase->purchase_number,
                    'transaction_date' => $data['purchase_date'] . ' ' . now()->format('H:i:s'),
                ]);
            }

            $supplier->outstanding_balance = (float) $supplier->outstanding_balance + $remaining;
            $supplier->save();

            return response()->json($purchase->load(['supplier', 'items.product']), 201);
        });
    }

    public function update(Request $request, $id): JsonResponse
    {
        $purchase = Purchase::with('items')->findOrFail($id);

        if ($purchase->status === 'cancelled') {
            return response()->json(['success' => false, 'message' => 'Cancelled purchases cannot be edited.'], 422);
        }

        $data = $request->validate([
            'supplier_id' => 'required|exists:suppliers,id',
            'purchase_date' => 'required|date',
            'discount' => 'nullable|numeric|min:0',
            'paid_amount' => 'nullable|numeric|min:0',
            'payment_method' => 'nullable|string|max:50',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|integer|min:1',
            'items.*.unit_price' => 'required|numeric|min:0',
        ]);

        return DB::transaction(function () use ($purchase, $data) {
            $oldSupplier = Supplier::lockForUpdate()->findOrFail($purchase->supplier_id);
            $oldSupplier->outstanding_balance = max(0, (float) $oldSupplier->outstanding_balance - (float) $purchase->remaining_amount);
            $oldSupplier->save();

            foreach ($purchase->items as $oldItem) {
                $product = Product::lockForUpdate()->findOrFail($oldItem->product_id);
                $previous = (int) $product->stock_quantity;
                $newStock = $previous - (int) $oldItem->quantity;
                if ($newStock < 0) {
                    abort(422, 'Cannot edit purchase: resulting stock for ' . $product->name . ' would be negative.');
                }

                $product->stock_quantity = $newStock;
                $product->save();

                InventoryTransaction::create([
                    'product_id' => $product->id,
                    'salesman_id' => null,
                    'type' => 'adjustment',
                    'quantity' => -(int) $oldItem->quantity,
                    'previous_stock' => $previous,
                    'new_stock' => $newStock,
                    'reference_type' => 'purchase_edit',
                    'reference_id' => $purchase->id,
                    'notes' => 'Reverse old purchase quantity for ' . $purchase->purchase_number,
                    'transaction_date' => now(),
                ]);
            }

            $purchase->items()->delete();

            $subtotal = 0;
            foreach ($data['items'] as $item) {
                $subtotal += (float) $item['quantity'] * (float) $item['unit_price'];
            }

            $discount = round(min((float) ($data['discount'] ?? 0), $subtotal), 2);
            $total = round($subtotal - $discount, 2);
            $paid = round(min((float) ($data['paid_amount'] ?? 0), $total), 2);
            $remaining = round(max(0, $total - $paid), 2);
            $paymentStatus = $remaining <= 0 ? 'paid' : ($paid > 0 ? 'partial' : 'unpaid');

            foreach ($data['items'] as $item) {
                $product = Product::lockForUpdate()->findOrFail($item['product_id']);
                $quantity = (int) $item['quantity'];
                $unitPrice = (float) $item['unit_price'];
                $previous = (int) $product->stock_quantity;
                $newStock = $previous + $quantity;

                PurchaseItem::create([
                    'purchase_id' => $purchase->id,
                    'product_id' => $product->id,
                    'quantity' => $quantity,
                    'unit_price' => $unitPrice,
                    'subtotal' => round($quantity * $unitPrice, 2),
                ]);

                $product->stock_quantity = $newStock;
                $product->purchase_price = $unitPrice;
                $product->save();

                InventoryTransaction::create([
                    'product_id' => $product->id,
                    'salesman_id' => null,
                    'type' => 'purchase',
                    'quantity' => $quantity,
                    'previous_stock' => $previous,
                    'new_stock' => $newStock,
                    'reference_type' => 'purchase_edit',
                    'reference_id' => $purchase->id,
                    'notes' => 'Updated purchase ' . $purchase->purchase_number,
                    'transaction_date' => now(),
                ]);
            }

            $newSupplier = Supplier::lockForUpdate()->findOrFail($data['supplier_id']);
            $newSupplier->outstanding_balance = (float) $newSupplier->outstanding_balance + $remaining;
            $newSupplier->save();

            $purchase->update([
                'supplier_id' => $newSupplier->id,
                'purchase_date' => $data['purchase_date'],
                'subtotal' => round($subtotal, 2),
                'discount' => $discount,
                'total' => $total,
                'paid_amount' => $paid,
                'remaining_amount' => $remaining,
                'payment_status' => $paymentStatus,
                'payment_method' => $data['payment_method'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);

            return response()->json($purchase->fresh()->load(['supplier', 'items.product']));
        });
    }

    public function cancel($id): JsonResponse
    {
        $purchase = Purchase::with('items')->findOrFail($id);

        if ($purchase->status === 'cancelled') {
            return response()->json(['success' => false, 'message' => 'Purchase is already cancelled.'], 422);
        }

        return DB::transaction(function () use ($purchase) {
            foreach ($purchase->items as $item) {
                $product = Product::lockForUpdate()->findOrFail($item->product_id);
                $previous = (int) $product->stock_quantity;
                $newStock = $previous - (int) $item->quantity;

                if ($newStock < 0) {
                    abort(422, 'Cannot cancel purchase: resulting stock for ' . $product->name . ' would be negative.');
                }

                $product->stock_quantity = $newStock;
                $product->save();

                InventoryTransaction::create([
                    'product_id' => $product->id,
                    'salesman_id' => null,
                    'type' => 'adjustment',
                    'quantity' => -(int) $item->quantity,
                    'previous_stock' => $previous,
                    'new_stock' => $newStock,
                    'reference_type' => 'purchase_cancel',
                    'reference_id' => $purchase->id,
                    'notes' => 'Cancel purchase ' . $purchase->purchase_number,
                    'transaction_date' => now(),
                ]);
            }

            $supplier = Supplier::lockForUpdate()->findOrFail($purchase->supplier_id);
            $supplier->outstanding_balance = max(0, (float) $supplier->outstanding_balance - (float) $purchase->remaining_amount);
            $supplier->save();

            $purchase->update([
                'status' => 'cancelled',
                'remaining_amount' => 0,
                'payment_status' => 'unpaid',
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Purchase cancelled and stock reversed',
                'data' => $purchase->fresh()->load(['supplier', 'items.product']),
            ]);
        });
    }
}
