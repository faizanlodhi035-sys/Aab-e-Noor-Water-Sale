import React, { useEffect, useState } from 'react'
import { apiRequest } from '../api/api'
import { Pencil, Trash2, Plus, Search, X } from 'lucide-react'

const emptyForm = {
  id: null,
  name: '',
  phone: '',
  email: '',
  address: '',
  opening_balance: 0,
  status: true,
}

export default function Suppliers() {
  const [suppliers, setSuppliers] = useState([])
  const [search, setSearch] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function loadSuppliers() {
    setLoading(true)
    setError('')
    try {
      const data = await apiRequest('/suppliers')
      setSuppliers(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err.message || 'Failed to load suppliers')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadSuppliers() }, [])

  function openAdd() {
    setForm(emptyForm)
    setFormOpen(true)
    setError('')
  }

  function openEdit(supplier) {
    setForm({
      id: supplier.id,
      name: supplier.name || '',
      phone: supplier.phone || '',
      email: supplier.email || '',
      address: supplier.address || '',
      opening_balance: supplier.opening_balance ?? 0,
      status: supplier.status !== false && supplier.status !== 0,
    })
    setFormOpen(true)
    setError('')
  }

  async function saveSupplier(event) {
    event.preventDefault()
    if (!form.name.trim()) return setError('Supplier name is required')

    setSaving(true)
    setError('')
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        opening_balance: Number(form.opening_balance || 0),
        status: form.status,
      }

      if (form.id) {
        await apiRequest(`/suppliers/${form.id}`, { method: 'PUT', body: JSON.stringify(payload) })
      } else {
        await apiRequest('/suppliers', { method: 'POST', body: JSON.stringify(payload) })
      }
      setFormOpen(false)
      await loadSuppliers()
    } catch (err) {
      setError(err.message || 'Failed to save supplier')
    } finally {
      setSaving(false)
    }
  }

  async function deleteSupplier(supplier) {
    if (!confirm(`Delete supplier ${supplier.name}?`)) return
    setError('')
    try {
      await apiRequest(`/suppliers/${supplier.id}`, { method: 'DELETE' })
      await loadSuppliers()
    } catch (err) {
      setError(err.message || 'Failed to delete supplier')
    }
  }

  const filtered = suppliers.filter((supplier) => {
    const query = search.trim().toLowerCase()
    if (!query) return true
    return [supplier.name, supplier.phone, supplier.email]
      .some((value) => String(value || '').toLowerCase().includes(query))
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Suppliers</h1>
          <p className="text-sm text-gray-500">Manage supplier accounts and balances</p>
        </div>
        <button type="button" onClick={openAdd} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-purifly text-white">
          <Plus size={17} /> Add Supplier
        </button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-600 rounded-lg p-3 text-sm">{error}</div>}

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-3">
        <div className="relative mb-3">
          <Search size={16} className="absolute left-3 top-3 text-gray-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search suppliers" className="w-full pl-9 pr-3 py-2 border rounded-lg" />
        </div>

        {loading ? (
          <div className="text-sm text-gray-500 p-3">Loading suppliers...</div>
        ) : filtered.length === 0 ? (
          <div className="text-sm text-gray-500 p-3">No suppliers found</div>
        ) : (
          <div className="space-y-2">
            {filtered.map((supplier) => (
              <div key={supplier.id} className="border rounded-lg p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="font-semibold">{supplier.name} {!supplier.status && <span className="text-xs text-red-500">(Inactive)</span>}</div>
                  <div className="text-xs text-gray-500">{supplier.phone || '-'} • {supplier.email || '-'}</div>
                  <div className="text-xs text-gray-500">{supplier.address || '-'}</div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <div className="text-right">
                    <div className="text-xs text-gray-500">Outstanding</div>
                    <div className="font-semibold text-purifly">Rs. {Number(supplier.outstanding_balance || 0).toLocaleString()}</div>
                  </div>
                  <button type="button" aria-label={`Edit ${supplier.name}`} onClick={() => openEdit(supplier)} className="p-2 rounded-lg bg-purifly/10 text-purifly"><Pencil size={16} /></button>
                  <button type="button" aria-label={`Delete ${supplier.name}`} onClick={() => deleteSupplier(supplier)} className="p-2 rounded-lg bg-red-50 text-red-500"><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-3">
          <div className="bg-white w-full max-w-lg rounded-xl shadow-xl p-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold">{form.id ? 'Edit Supplier' : 'Add Supplier'}</h2>
              <button type="button" onClick={() => setFormOpen(false)} className="p-2 rounded-lg hover:bg-gray-100"><X size={18} /></button>
            </div>
            <form onSubmit={saveSupplier} className="space-y-3">
              <label className="block text-sm">Name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg" /></label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-sm">Phone<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg" /></label>
                <label className="block text-sm">Email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg" /></label>
              </div>
              <label className="block text-sm">Address<textarea value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg" rows="3" /></label>
              <label className="block text-sm">Opening Balance<input type="number" min="0" step="0.01" value={form.opening_balance} onChange={(event) => setForm({ ...form, opening_balance: event.target.value })} className="mt-1 w-full px-3 py-2 border rounded-lg" /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.status} onChange={(event) => setForm({ ...form, status: event.target.checked })} /> Active</label>
              {error && <div className="text-sm text-red-600">{error}</div>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 border rounded-lg">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-purifly text-white">{saving ? 'Saving...' : 'Save Supplier'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
