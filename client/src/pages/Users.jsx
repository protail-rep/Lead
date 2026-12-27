import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, getToken } from '../api';
import { Plus, Upload, Download, Search, Pencil, Trash2, X, Eye, EyeOff } from 'lucide-react';

const ROLES = ['Super Admin', 'Area Sales Manager', 'Store Manager', 'Sales Executive'];

export default function Users({ user }) {
  const isSuperAdmin = user?.role === 'Super Admin';
  const [users, setUsers] = useState([]);
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    mobile: '',
    role: 'Sales Executive',
    store_id: '',
    active: true,
  });
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    Promise.all([api('/api/users'), api('/api/stores')])
      .then(([u, s]) => {
        setUsers(u);
        setStores(s);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  function openNew() {
    setEditing(null);
    setShowPassword(false);
    setForm({
      name: '',
      email: '',
      password: '',
      mobile: '',
      role: 'Sales Executive',
      store_id: stores[0]?.id || '',
      active: true,
    });
    setError('');
    setModalOpen(true);
  }

  function openEdit(u) {
    setEditing(u);
    setShowPassword(false);
    setForm({
      name: u.name,
      email: u.email,
      password: '',
      mobile: u.mobile || '',
      role: u.role,
      store_id: u.store_id || '',
      active: u.active,
    });
    setError('');
    setModalOpen(true);
  }

  async function toggleActive(u) {
    if (!isSuperAdmin) return;
    try {
      await api(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !u.active }),
      });
      load();
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        const payload = {
          name: form.name,
          mobile: form.mobile,
          role: form.role,
          store_id: form.store_id,
          active: form.active,
        };
        if (form.password) payload.password = form.password;
        await api(`/api/users/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await api('/api/users', {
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

  const filteredUsers = users.filter((u) => {
    if (search) {
      const q = search.toLowerCase();
      if (
        !(u.name || '').toLowerCase().includes(q) &&
        !(u.email || '').toLowerCase().includes(q) &&
        !(u.mobile || '').toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    if (roleFilter && u.role !== roleFilter) return false;
    if (storeFilter && u.store_id !== storeFilter) return false;
    if (activeFilter === 'active' && !u.active) return false;
    if (activeFilter === 'inactive' && u.active) return false;
    return true;
  });

  async function downloadUsersCsv() {
    const res = await fetch('/api/users/export', {
      headers: { 'x-session-token': getToken() },
    });
    if (!res.ok) {
      alert('Failed to download user list.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `users-credentials-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDelete(u) {
    if (!window.confirm(`Delete user "${u.name}"?`)) return;
    try {
      await api(`/api/users/${u.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
            Access
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
            Users
          </h1>
          {!isSuperAdmin && (
            <p className="mt-1 text-xs text-slate-500">
              Only Super Admins can add, edit, or remove users.
            </p>
          )}
        </div>

        {isSuperAdmin && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={downloadUsersCsv}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-4 h-4" />
              <span>Download CSV</span>
            </button>
            <button
              onClick={() => navigate('/users/import')}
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
              <span>Add user</span>
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, mobile…"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:border-[#C40030] focus:outline-none"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
        >
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={storeFilter}
          onChange={(e) => setStoreFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
        >
          <option value="">All stores</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={activeFilter}
          onChange={(e) => setActiveFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="text-left px-5 py-3">Name</th>
                <th className="text-left px-5 py-3">Email</th>
                {isSuperAdmin && <th className="text-left px-5 py-3">Password</th>}
                <th className="text-left px-5 py-3">Role</th>
                <th className="text-left px-5 py-3">Store</th>
                <th className="text-left px-5 py-3">Active</th>
                {isSuperAdmin && <th className="text-right px-5 py-3">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 7 : 5} className="px-5 py-8 text-center text-slate-400">
                    Loading users…
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 7 : 5} className="px-5 py-8 text-center text-slate-400">
                    No users match the current filters.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isPwVisible = Boolean(visiblePasswords[u.id]);
                  return (
                  <tr key={u.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{u.name}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{u.email}</td>
                    {isSuperAdmin && (
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {u.plain_password ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span>{isPwVisible ? u.plain_password : '••••••••'}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setVisiblePasswords((prev) => ({ ...prev, [u.id]: !prev[u.id] }))
                              }
                              className="p-1 text-slate-400 hover:text-slate-700"
                              title={isPwVisible ? 'Hide password' : 'Show password'}
                            >
                              {isPwVisible ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400" title="Edit user to set a viewable password">
                            Reset to view
                          </span>
                        )}
                      </td>
                    )}
                    <td className="px-5 py-3.5 text-slate-700">{u.role}</td>
                    <td className="px-5 py-3.5 text-slate-600">{u.store_name || '—'}</td>
                    <td className="px-5 py-3.5">
                      <button
                        disabled={!isSuperAdmin}
                        onClick={() => toggleActive(u)}
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                          u.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                        } ${!isSuperAdmin ? 'cursor-default' : ''}`}
                      >
                        {u.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    {isSuperAdmin && (
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          onClick={() => openEdit(u)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 mr-1"
                          title="Edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(u)}
                          disabled={u.id === user?.id}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {editing ? 'Edit User' : 'New User'}
                </h3>
                <p className="text-xs text-slate-500">
                  {editing
                    ? 'Update role, store assignment, or reset password.'
                    : 'Create a teammate account with email, password, and role.'}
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full name *
                </label>
                <input
                  required
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Work email *
                </label>
                <input
                  required
                  disabled={Boolean(editing)}
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 focus:border-[#C40030] focus:outline-none"
                />
                {editing && (
                  <p className="mt-1 text-[11px] text-slate-400">Email cannot be changed.</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {editing ? 'New password (optional)' : 'Password *'}
                </label>
                <div className="relative">
                  <input
                    required={!editing}
                    minLength={6}
                    type={showPassword ? 'text' : 'password'}
                    placeholder={editing ? 'Leave blank to keep current password' : 'Min 6 characters'}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 pl-3 pr-9 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile</label>
                <input
                  type="text"
                  value={form.mobile}
                  onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assigned store
                  </label>
                  <select
                    value={form.store_id}
                    onChange={(e) => setForm({ ...form, store_id: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    <option value="">None</option>
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="rounded border-slate-300 text-[#C40030] focus:ring-[#C40030]"
                />
                <span>Active (deactivated users cannot sign in)</span>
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
