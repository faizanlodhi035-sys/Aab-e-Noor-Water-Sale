import React, { useEffect, useMemo, useState } from 'react'
import { apiRequest } from '../api/api'
import { Plus, Search, Pencil, Ban, Eye, Printer, X } from 'lucide-react'

const emptyItem = () => ({ product_id: '', quantity: 1, unit_price: '' })

export default function Purchases() {
  const [purchases, setPurchases] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState({
    supplier_id: '', purchase_date: new Date().toISOString().slice(0, 10),
    discount: 0, paid_amount: 0, payment_method: 'Cash', notes: '', items: [emptyItem()],
  })

  async function loadAll() {
    setLoading(true)
    setError('')
    try {
      const [purchaseData, supplierData, productData] = await Promise.all([
        apiRequest('/purchases'), apiRequest('/suppliers'), apiRequest('/products'),
      ])
      setPurchases(Array.isArray(purchaseData) ? purchaseData : [])
      setSuppliers(Array.isArray(supplierData) ? supplierData : [])
      setProducts(Array.isArray(productData) ? productData : [])
    } catch (err) {
      setError(err.message || 'Failed to load purchase data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadAll() }, [])

  const subtotal = useMemo(() => form.items.reduce((sum, item) => {
    return sum + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0)
  }, 0), [form.items])
  const total = Math.max(0, subtotal - Number(form.discount || 0))
  const paid = Math.min(Number(form.paid_amount || 0), total)
  const remaining = Math.max(0, total - paid)
  const paymentStatus = remaining <= 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid'

  function openCreate() {
    setEditingId(null)
    setForm({
      supplier_id: '', purchase_date: new Date().toISOString().slice(0, 10),
      discount: 0, paid_amount: 0, payment_method: 'Cash', notes: '', items: [emptyItem()],
    })
    setFormOpen(true)
    setError('')
  }

  function openEdit(purchase) {
    if (purchase.status === 'cancelled') return
    setEditingId(purchase.id)
    setForm({
      supplier_id: String(purchase.supplier_id),
      purchase_date: String(purchase.purchase_date).slice(0, 10),
      discount: Number(purchase.discount || 0),
      paid_amount: Number(purchase.paid_amount || 0),
      payment_method: purchase.payment_method || 'Cash',
      notes: purchase.notes || '',
      items: (purchase.items || []).map((item) => ({
        product_id: String(item.product_id),
        quantity: item.quantity,
        unit_price: item.unit_price,
      })),
    })
    setFormOpen(true)
    setError('')
  }

  function updateItem(index, field, value) {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item),
    }))
  }

  function addItem() {
    setForm((current) => ({ ...current, items: [...current.items, emptyItem()] }))
  }

  function removeItem(index) {
    setForm((current) => ({ ...current, items: current.items.filter((_, itemIndex) => itemIndex !== index) }))
  }

  async function savePurchase(event) {
    event.preventDefault()
    if (!form.supplier_id) return setError('Select a supplier')
    if (!form.items.length) return setError('Add at least one product')
    if (form.items.some((item) => !item.product_id || Number(item.quantity) < 1 || Number(item.unit_price) < 0)) {
      return setError('Complete all product, quantity and purchase price fields')
    }

    setSaving(true)
    setError('')
    try {
      const payload = {
        supplier_id: Number(form.supplier_id),
        purchase_date: form.purchase_date,
        discount: Number(form.discount || 0),
        paid_amount: Number(form.paid_amount || 0),
        payment_method: form.payment_method,
        notes: form.notes || null,
        items: form.items.map((item) => ({
          product_id: Number(item.product_id),
          quantity: Number(item.quantity),
          unit_price: Number(item.unit_price),
        })),
      }
      if (editingId) {
        await apiRequest(`/purchases/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) })
      } else {
        await apiRequest('/purchases', { method: 'POST', body: JSON.stringify(payload) })
      }
      setFormOpen(false)
      await loadAll()
    } catch (err) {
      setError(err.message || 'Failed to save purchase')
    } finally {
      setSaving(false)
    }
  }

  async function cancelPurchase(purchase) {
    if (!confirm(`Cancel purchase ${purchase.purchase_number}? This will reverse inventory stock.`)) return
    setError('')
    try {
      await apiRequest(`/purchases/${purchase.id}/cancel`, { method: 'POST' })
      await loadAll()
    } catch (err) {
      setError(err.message || 'Failed to cancel purchase')
    }
  }

  async function openDetail(purchase) {
    try {
      const data = await apiRequest(`/purchases/${purchase.id}`)
      setDetail(data)
    } catch (err) {
      setError(err.message || 'Failed to load purchase details')
    }
  }

  function printInvoice(purchase) {
    const itemRows = (purchase.items || []).map((item) => `
      <tr><td>${item.product?.name || '-'}</td><td>${item.quantity}</td><td>Rs. ${Number(item.unit_price).toLocaleString()}</td><td>Rs. ${Number(item.subtotal).toLocaleString()}</td></tr>
    `).join('')
    const win = window.open('', '_blank', 'width=800,height=700')
    if (!win) return
    win.document.write(`<html><head><title>${purchase.purchase_number}</title><style>body{font-family:Arial;padding:30px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:8px;text-align:left}.total{text-align:right;margin-top:20px}</style></head><body>
      <h2>Aab-e-Noor Water Sales</h2><h3>Purchase Invoice</h3>
      <p><b>Purchase ID:</b> ${purchase.purchase_number}<br><b>Supplier:</b> ${purchase.supplier?.name || '-'}<br><b>Date:</b> ${String(purchase.purchase_date).slice(0, 10)}</p>
      <table><thead><tr><th>Product</th><th>Qty</th><th>Rate</th><th>Total</th></tr></thead><tbody>${itemRows}</tbody></table>
      <div class="total"><p>Subtotal: Rs. ${Number(purchase.subtotal).toLocaleString()}</p><p>Discount: Rs. ${Number(purchase.discount).toLocaleString()}</p><p><b>Grand Total: Rs. ${Number(purchase.total).toLocaleString()}</b></p><p>Paid: Rs. ${Number(purchase.paid_amount).toLocaleString()}</p><p>Remaining: Rs. ${Number(purchase.remaining_amount).toLocaleString()}</p></div>
      </body></html>`)
    win.document.close()
    win.print()
  }

  const filtered = purchases.filter((purchase) => {
    const query = search.trim().toLowerCase()
    if (!query) return true
    return `${purchase.purchase_number} ${purchase.supplier?.name || ''}`.toLowerCase().includes(query)
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold">Purchases</h1><p className="text-sm text-gray-500">Create and manage supplier purchases</p></div>
        <button type="button" onClick={openCreate} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-purifly text-white"><Plus size={17} /> New Purchase</button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-600 rounded-lg p-3 text-sm">{error}</div>}

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-3">
        <div className="relative mb-3"><Search size={16} className="absolute left-3 top-3 text-gray-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search purchase or supplier" className="w-full pl-9 pr-3 py-2 border rounded-lg" /></div>
        {loading ? <div className="p-3 text-sm text-gray-500">Loading purchases...</div> : filtered.length === 0 ? <div className="p-3 text-sm text-gray-500">No purchases found</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-gray-500 border-b"><th className="p-2">Purchase ID</th><th className="p-2">Supplier</th><th className="p-2">Date</th><th className="p-2">Total</th><th className="p-2">Paid</th><th className="p-2">Remaining</th><th className="p-2">Status</th><th className="p-2">Actions</th></tr></thead>
              <tbody>{filtered.map((purchase) => (
                <tr key={purchase.id} className="border-b">
                  <td className="p-2 font-medium">{purchase.purchase_number}</td><td className="p-2">{purchase.supplier?.name || '-'}</td><td className="p-2">{String(purchase.purchase_date).slice(0, 10)}</td><td className="p-2">Rs. {Number(purchase.total).toLocaleString()}</td><td className="p-2">Rs. {Number(purchase.paid_amount).toLocaleString()}</td><td className="p-2">Rs. {Number(purchase.remaining_amount).toLocaleString()}</td>
                  <td className="p-2"><span className={`px-2 py-1 rounded text-xs ${purchase.status === 'cancelled' ? 'bg-red-100 text-red-600' : purchase.payment_status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>{purchase.status === 'cancelled' ? 'Cancelled' : purchase.payment_status}</span></td>
                  <td className="p-2"><div className="flex gap-1"><button title="View" onClick={() => openDetail(purchase)} className="p-2 rounded bg-gray-100"><Eye size={15} /></button><button title="Edit" disabled={purchase.status === 'cancelled'} onClick={() => openEdit(purchase)} className="p-2 rounded bg-purifly/10 text-purifly disabled:opacity-40"><Pencil size={15} /></button><button title="Cancel" disabled={purchase.status === 'cancelled'} onClick={() => cancelPurchase(purchase)} className="p-2 rounded bg-red-50 text-red-500 disabled:opacity-40"><Ban size={15} /></button></div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-3">
          <div className="bg-white w-full max-w-4xl rounded-xl shadow-xl p-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4"><h2 className="font-semibold">{editingId ? 'Edit Purchase' : 'New Purchase'}</h2><button type="button" onClick={() => setFormOpen(false)} className="p-2 rounded-lg hover:bg-gray-100"><X size={18} /></button></div>
            <form onSubmit={savePurchase} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="block text-sm">Supplier<select required value={form.supplier_id} onChange={(event) => setForm({ ...form, supplier_id: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg"><option value="">Select supplier</option>{suppliers.filter((supplier) => supplier.status !== false).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
                <label className="block text-sm">Purchase Date<input required type="date" value={form.purchase_date} onChange={(event) => setForm({ ...form, purchase_date: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg" /></label>
                <label className="block text-sm">Payment Method<select value={form.payment_method} onChange={(event) => setForm({ ...form, payment_method: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg"><option>Cash</option><option>Bank</option><option>Other</option></select></label>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-sm">Products</div>
                {form.items.map((item, index) => (
                  <div key={index} className="grid grid-cols-1 md:grid-cols-[1fr_120px_150px_40px] gap-2 items-end">
                    <label className="block text-sm">Product<select required value={item.product_id} onChange={(event) => updateItem(index, 'product_id', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg"><option value="">Select product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
                    <label className="block text-sm">Quantity<input required type="number" min="1" value={item.quantity} onChange={(event) => updateItem(index, 'quantity', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" /></label>
                    <label className="block text-sm">Purchase Price<input required type="number" min="0" step="0.01" value={item.unit_price} onChange={(event) => updateItem(index, 'unit_price', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" /></label>
                    <button type="button" disabled={form.items.length === 1} onClick={() => removeItem(index)} className="h-10 rounded-lg bg-red-50 text-red-500 disabled:opacity-40">×</button>
                  </div>
                ))}
                <button type="button" onClick={addItem} className="text-sm text-purifly font-semibold">+ Add Product</button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block text-sm">Notes<textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg" rows="4" /></label>
                <div className="space-y-2 bg-gray-50 rounded-lg p-3">
                  <div className="grid grid-cols-2 gap-3"><label className="text-sm">Discount<input type="number" min="0" step="0.01" value={form.discount} onChange={(event) => setForm({ ...form, discount: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg" /></label><label className="text-sm">Paid Amount<input type="number" min="0" step="0.01" value={form.paid_amount} onChange={(event) => setForm({ ...form, paid_amount: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg" /></label></div>
                  <div className="flex justify-between"><span>Subtotal</span><b>Rs. {subtotal.toLocaleString()}</b></div><div className="flex justify-between"><span>Grand Total</span><b>Rs. {total.toLocaleString()}</b></div><div className="flex justify-between"><span>Remaining</span><b>Rs. {remaining.toLocaleString()}</b></div><div className="flex justify-between"><span>Payment Status</span><b>{paymentStatus}</b></div>
                </div>
              </div>

              {error && <div className="text-sm text-red-600">{error}</div>}
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 border rounded-lg">Cancel</button><button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-purifly text-white">{saving ? 'Saving...' : editingId ? 'Update Purchase' : 'Save Purchase'}</button></div>
            </form>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-3"><div className="bg-white w-full max-w-xl rounded-xl shadow-xl p-4 max-h-[90vh] overflow-y-auto"><div className="flex items-center justify-between mb-3"><h2 className="font-semibold">Purchase Details</h2><button type="button" onClick={() => setDetail(null)} className="p-2 rounded-lg hover:bg-gray-100"><X size={18} /></button></div><div className="text-sm space-y-2"><div><b>{detail.purchase_number}</b></div><div>Supplier: {detail.supplier?.name}</div><div>Date: {String(detail.purchase_date).slice(0, 10)}</div><div className="border-t pt-2">{(detail.items || []).map((item) => <div key={item.id} className="flex justify-between py-1"><span>{item.product?.name} × {item.quantity}</span><b>Rs. {Number(item.subtotal).toLocaleString()}</b></div>)}</div><div className="border-t pt-2 flex justify-between"><span>Total</span><b>Rs. {Number(detail.total).toLocaleString()}</b></div><div className="flex justify-between"><span>Paid</span><b>Rs. {Number(detail.paid_amount).toLocaleString()}</b></div><div className="flex justify-between"><span>Remaining</span><b>Rs. {Number(detail.remaining_amount).toLocaleString()}</b></div><div className="flex justify-between"><span>Status</span><b>{detail.status === 'cancelled' ? 'Cancelled' : detail.payment_status}</b></div><div className="flex justify-end pt-3"><button type="button" onClick={() => printInvoice(detail)} className="flex items-center gap-2 px-3 py-2 border rounded-lg"><Printer size={16} /> Print Invoice</button></div></div></div></div>
      )}
    </div>
  )
}
