import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Plus, Upload, Pencil, Trash2, X } from 'lucide-react';

export default function Stores() {
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    whatsapp_group_id: '',
    timings: '10:30 AM – 9:00 PM',
    location_url: '',
    active: true,
  });
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    api('/api/stores')
      .then(setStores)
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  function openNew() {
    setEditing(null);
    setForm({
      name: '',
      code: '',
      whatsapp_group_id: '',
      timings: '10:30 AM – 9:00 PM',
      location_url: '',
      active: true,
    });
    setError('');
    setModalOpen(true);
  }

  function openEdit(s) {
    setEditing(s);
    setForm({
      name: s.name,
      code: s.code,
      whatsapp_group_id: s.whatsapp_group_id || '',
      timings: s.timings || '10:30 AM – 9:00 PM',
      location_url: s.location_url || '',
      active: s.active,
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await api(`/api/stores/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
      } else {
        await api('/api/stores', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(s) {
    if (!window.confirm(`Delete store "${s.name}"?`)) return;
    await api(`/api/stores/${s.id}`, { method: 'DELETE' });
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
            Network
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
            Stores
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => navigate('/stores/import')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Upload className="w-4 h-4" />
            <span>Import CSV</span>
          </button>
          <button
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Add store</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="text-left px-5 py-3">Name</th>
                <th className="text-left px-5 py-3">Code</th>
                <th className="text-left px-5 py-3">Timings &amp; Location</th>
                <th className="text-left px-5 py-3">WhatsApp Group</th>
                <th className="text-left px-5 py-3">Status</th>
                <th className="text-right px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                    Loading stores…
                  </td>
                </tr>
              ) : (
                stores.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{s.name}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{s.code}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      <div>{s.timings || '10:30 AM – 9:00 PM'}</div>
                      {s.location_url && (
                        <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                          {s.location_url}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                      {s.whatsapp_group_id || '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          s.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {s.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        onClick={() => openEdit(s)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 mr-1"
                        title="Edit"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(s)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {editing ? 'Edit Store' : 'New Store'}
                </h3>
                <p className="text-xs text-slate-500">
                  WhatsApp group ID is used to auto-notify the store team when a new lead is created.
                </p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Name *</label>
                <input
                  required
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Code *</label>
                <input
                  required
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-[#C40030] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Operating Timings
                </label>
                <input
                  type="text"
                  placeholder="e.g. 10:30 AM – 9:00 PM (Mon–Sun)"
                  value={form.timings}
                  onChange={(e) => setForm({ ...form, timings: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Store Location / Google Maps Link
                </label>
                <input
                  type="text"
                  placeholder="e.g. https://maps.google.com/?q=... or Store Address"
                  value={form.location_url}
                  onChange={(e) => setForm({ ...form, location_url: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  WhatsApp Group ID
                </label>
                <input
                  type="text"
                  placeholder="e.g. 8498761xxxxxxxx@g.us"
                  value={form.whatsapp_group_id}
                  onChange={(e) => setForm({ ...form, whatsapp_group_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-[#C40030] focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Leave empty to disable auto-notify for this store.
                </p>
              </div>

              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="rounded border-slate-300 text-[#C40030] focus:ring-[#C40030]"
                />
                <span>Active</span>
              </label>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-sm font-semibold"
                >
                  {editing ? 'Save changes' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
