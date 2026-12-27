import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, formatDateTime, formatINR } from '../api';
import StatusBadge from '../components/StatusBadge';
import { RotateCcw, Eye, ShieldAlert } from 'lucide-react';

export default function DeletedLeads() {
  const [leads, setLeads] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [tab, setTab] = useState('leads');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    api('/api/deleted-leads')
      .then((data) => {
        setLeads(data.leads || []);
        setAuditLogs(data.auditLogs || []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  async function handleRestore(id) {
    if (!window.confirm('Restore this lead back to active pipeline?')) return;
    await api(`/api/deleted-leads/${id}/restore`, { method: 'POST' });
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
            Governance
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
            Deleted Leads &amp; Audit Trail
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Soft-deleted leads and permanent deletion/restoration audit logs.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            onClick={() => setTab('leads')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              tab === 'leads' ? 'bg-[#C40030] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Deleted Leads ({leads.length})
          </button>
          <button
            onClick={() => setTab('audit')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              tab === 'audit' ? 'bg-[#C40030] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Audit Trail ({auditLogs.length})
          </button>
        </div>
      </div>

      {tab === 'leads' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-4 py-3">Customer</th>
                  <th className="text-left px-4 py-3">Mobile</th>
                  <th className="text-left px-4 py-3">Product</th>
                  <th className="text-left px-4 py-3">Store</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-right px-4 py-3">Value</th>
                  <th className="text-left px-4 py-3">Deleted By</th>
                  <th className="text-left px-4 py-3">Reason</th>
                  <th className="text-left px-4 py-3">Deleted At</th>
                  <th className="text-right px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                      Loading…
                    </td>
                  </tr>
                ) : leads.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                      No deleted leads.
                    </td>
                  </tr>
                ) : (
                  leads.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {l.customer_name || 'Walk-in Customer'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {l.customer_mobile}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{l.product}</td>
                      <td className="px-4 py-3 text-slate-600">{l.store_name || '—'}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={l.status} />
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {formatINR(l.approx_value)}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                        {l.deleted_by || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-rose-700 max-w-xs">
                        {l.delete_reason || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(l.deleted_at)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => navigate(`/leads/${l.id}`)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 mr-1"
                          title="View Lead"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleRestore(l.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          title="Restore Lead"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-4 py-3">When</th>
                  <th className="text-left px-4 py-3">Action</th>
                  <th className="text-left px-4 py-3">Actor</th>
                  <th className="text-left px-4 py-3">Lead Details</th>
                  <th className="text-left px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      No audit events recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((a) => {
                    let meta = {};
                    try {
                      meta = JSON.parse(a.details || '{}');
                    } catch {}
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {formatDateTime(a.created_at)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              a.action === 'DELETE_LEAD'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            <ShieldAlert className="w-3 h-3" />
                            <span>{a.action}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-semibold text-slate-800">{a.actor_name}</div>
                          <div className="font-mono text-slate-400">{a.actor_email}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          <span className="font-semibold">{meta.customer_name || a.entity_id}</span>
                          {meta.customer_mobile ? ` · ${meta.customer_mobile}` : ''}
                          {meta.product ? ` · ${meta.product}` : ''}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 max-w-md">{a.reason}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
