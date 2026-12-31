import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, formatINR, formatDateTime, isSameLocalDay, formatRespectfulName, getWhatsAppUrl, formatPhoneForDial, LOSS_REASONS, PRIORITIES, CALL_OUTCOMES, DEFAULT_WA_TEMPLATES, renderWaTemplate } from '../api';
import StatusBadge, { PriorityBadge } from '../components/StatusBadge';
import { ArrowLeft, Phone, MessageCircle, Trash2, CheckCircle2, X, Pencil } from 'lucide-react';

export default function LeadDetail({ user }) {
  const canDeleteLead = user?.role === 'Super Admin';
  const canReassignStore = ['Area Sales Manager', 'Super Admin'].includes(user?.role);
  const canAssignExec = ['Store Manager', 'Area Sales Manager', 'Super Admin'].includes(user?.role);
  const canSmReview = user?.role === 'Store Manager';
  const canAsmReview = ['Area Sales Manager', 'Super Admin'].includes(user?.role);
  const { id } = useParams();
  const navigate = useNavigate();

  const [lead, setLead] = useState(null);
  const [stores, setStores] = useState([]);
  const [users, setUsers] = useState([]);
  const [assignedTo, setAssignedTo] = useState('');
  const [loading, setLoading] = useState(true);

  const [noteText, setNoteText] = useState('');
  const [reminder, setReminder] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [approxValue, setApproxValue] = useState('');
  const [selectedStore, setSelectedStore] = useState('');
  const [reviewStatus, setReviewStatus] = useState('Reviewed');
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [smReviewStatus, setSmReviewStatus] = useState('Reviewed');
  const [smReviewRemarks, setSmReviewRemarks] = useState('');
  const [savingSmReview, setSavingSmReview] = useState(false);
  const [asmSupportType, setAsmSupportType] = useState('Pricing / Discount Support');
  const [asmSupportNote, setAsmSupportNote] = useState('');
  const [asmSupportAction, setAsmSupportAction] = useState('');
  const [savingAsmSupport, setSavingAsmSupport] = useState(false);
  const [asmSupportError, setAsmSupportError] = useState('');
  const [showSupportForm, setShowSupportForm] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [pendingStatus, setPendingStatus] = useState('');
  const [lossReason, setLossReason] = useState(LOSS_REASONS[0]);
  const [customLossReason, setCustomLossReason] = useState('');
  const [lossRemarks, setLossRemarks] = useState('');
  const [lossError, setLossError] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [successError, setSuccessError] = useState('');
  const [origDate, setOrigDate] = useState('');
  const [origDateError, setOrigDateError] = useState('');
  const [waTemplates, setWaTemplates] = useState(DEFAULT_WA_TEMPLATES);
  const [selectedTplIdx, setSelectedTplIdx] = useState(0);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [noteEditError, setNoteEditError] = useState('');

  useEffect(() => {
    Promise.all([api(`/api/leads/${id}`), api('/api/stores'), api('/api/users'), api('/api/settings')])
      .then(([l, st, us, cfg]) => {
        setLead(l);
        setStores(st);
        setUsers(us);
        if (Array.isArray(cfg?.whatsapp_templates) && cfg.whatsapp_templates.length > 0) {
          setWaTemplates(cfg.whatsapp_templates);
        }
        setAssignedTo(l.assigned_to || '');
        setReminder(l.reminder_date || '');
        setCustomerName(l.customer_name || '');
        setCustomerMobile(l.customer_mobile || '');
        setApproxValue(l.approx_value ?? '');
        setSelectedStore(l.store_id || '');
        setReviewStatus(
          l.review_status || (l.status === 'OPEN' ? 'Intervention Needed' : 'Reviewed')
        );
        setReviewRemarks(l.review_remarks || '');
        setSmReviewStatus(
          l.sm_review_status || (l.status === 'OPEN' ? 'Intervention Needed' : 'Reviewed')
        );
        setSmReviewRemarks(l.sm_review_remarks || '');
        setOrigDate(l.created_at ? new Date(l.created_at).toISOString().slice(0, 10) : '');
      })
      .finally(() => setLoading(false));
  }, [id]);

  async function patchLead(payload) {
    const updated = await api(`/api/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    setLead(updated);
    setReminder(updated.reminder_date || '');
    setSelectedStore(updated.store_id || '');
    setAssignedTo(updated.assigned_to || '');
    setOrigDate(updated.created_at ? new Date(updated.created_at).toISOString().slice(0, 10) : '');
  }

  async function handleAddNote(e) {
    e.preventDefault();
    if (!noteText.trim()) return;
    const note = await api(`/api/leads/${id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ content: noteText }),
    });
    setLead((prev) => ({ ...prev, notes: [note, ...(prev.notes || [])] }));
    setNoteText('');
  }

  async function handleDelete(e) {
    e.preventDefault();
    if (!deleteReason.trim()) {
      setDeleteError('Please provide a reason for deleting this lead.');
      return;
    }
    setDeleting(true);
    setDeleteError('');
    try {
      await api(`/api/leads/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: deleteReason.trim() }),
      });
      navigate('/leads');
    } catch (err) {
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  }

  async function handleSaveNoteEdit(noteId) {
    if (!editingNoteText.trim()) return;
    setNoteEditError('');
    try {
      const updated = await api(`/api/leads/${id}/notes/${noteId}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: editingNoteText }),
      });
      setLead((prev) => ({
        ...prev,
        notes: (prev.notes || []).map((n) => (n.id === noteId ? updated : n)),
      }));
      setEditingNoteId(null);
      setEditingNoteText('');
    } catch (err) {
      setNoteEditError(err.message);
    }
  }

  function canEditNote(n) {
    if (!user?.email || (n.author_email || '').toLowerCase() !== user.email.toLowerCase()) {
      return false;
    }
    const c = n.content || '';
    if (c.startsWith('[') || c === 'Marked as followed up today.') return false;
    return Date.now() - new Date(n.created_at).getTime() <= 15 * 60 * 1000;
  }

  async function handleMarkFollowedUp(callStatus = '') {
    const updated = await api(`/api/leads/${id}/follow-up`, {
      method: 'POST',
      body: JSON.stringify(callStatus ? { call_status: callStatus } : {}),
    });
    setLead(updated);
  }

  async function quickReschedule(days) {
    const base = new Date();
    base.setDate(base.getDate() + days);
    if (reminder) {
      const existingTime = reminder.split('T')[1];
      if (existingTime) {
        const [hh, mm] = existingTime.split(':').map(Number);
        if (!isNaN(hh) && !isNaN(mm)) base.setHours(hh, mm, 0, 0);
      } else {
        base.setHours(11, 0, 0, 0);
      }
    } else {
      base.setHours(11, 0, 0, 0);
    }
    const pad = (n) => String(n).padStart(2, '0');
    const nextVal = `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}T${pad(base.getHours())}:${pad(base.getMinutes())}`;
    await patchLead({ reminder_date: nextVal });
  }

  async function handleSaveReview(e, scope) {
    e.preventDefault();
    const isSm = scope === 'sm';
    if (isSm) setSavingSmReview(true);
    else setSavingReview(true);
    try {
      const updated = await api(`/api/leads/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          review_status: isSm ? smReviewStatus : reviewStatus,
          review_remarks: isSm ? smReviewRemarks : reviewRemarks,
        }),
      });
      setLead(updated);
    } finally {
      if (isSm) setSavingSmReview(false);
      else setSavingReview(false);
    }
  }

  async function handleRequestAsmSupport(e) {
    e.preventDefault();
    if (!asmSupportNote.trim()) {
      setAsmSupportError('Please describe the support needed from ASM.');
      return;
    }
    setSavingAsmSupport(true);
    setAsmSupportError('');
    try {
      const updated = await api(`/api/leads/${id}/asm-support`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'request',
          support_type: asmSupportType,
          support_note: asmSupportNote.trim(),
        }),
      });
      setLead(updated);
      setAsmSupportNote('');
      setShowSupportForm(false);
      window.dispatchEvent(new CustomEvent('protail:play-chime'));
    } catch (err) {
      setAsmSupportError(err?.message || 'Failed to send request.');
    } finally {
      setSavingAsmSupport(false);
    }
  }

  async function handleResolveAsmSupport(e) {
    e.preventDefault();
    setSavingAsmSupport(true);
    setAsmSupportError('');
    try {
      const updated = await api(`/api/leads/${id}/asm-support`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'resolve',
          support_action: asmSupportAction.trim() || 'Action taken by ASM',
        }),
      });
      setLead(updated);
      setAsmSupportAction('');
      window.dispatchEvent(new CustomEvent('protail:play-chime'));
    } catch (err) {
      setAsmSupportError(err?.message || 'Failed to mark resolved.');
    } finally {
      setSavingAsmSupport(false);
    }
  }

  if (loading) return <div className="text-sm text-slate-500 py-12">Loading lead…</div>;
  if (!lead) return <div className="text-sm text-rose-600 py-12">Lead not found.</div>;

  const shortCode = lead.id.slice(-6).toUpperCase();
  const hr = new Date().getHours();
  const timeGreeting = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const senderName = user?.name || lead.owner_name || 'our team';
  const activeTpl = waTemplates[selectedTplIdx] || waTemplates[0] || DEFAULT_WA_TEMPLATES[0];
  const waMessage = renderWaTemplate(activeTpl.body, {
    name: formatRespectfulName(lead.customer_name),
    greeting: timeGreeting,
    sender: senderName,
    store: lead.store_name || 'Protail',
    product: lead.product,
    timings: lead.store_timings || '10:30 AM – 9:00 PM',
    location: lead.store_location || '',
  });
  const waUrl = getWhatsAppUrl(lead.customer_mobile, waMessage);

  return (
    <div className="space-y-6">
      <button
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      {Boolean(lead.is_deleted) && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          <strong>Deleted Lead</strong> · Deleted by {lead.deleted_by} on{' '}
          {formatDateTime(lead.deleted_at)} · Reason: {lead.delete_reason}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Column */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  LEAD #{shortCode}
                </div>
                <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                  {lead.customer_name || 'Customer'}
                </h1>
                <div className="mt-0.5 font-mono text-sm text-slate-500">{lead.customer_mobile}</div>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <div className="flex items-center gap-1.5">
                  <PriorityBadge priority={lead.priority} />
                  <StatusBadge status={lead.status} />
                </div>
                {lead.status === 'OPEN' && !lead.last_followed_up_at && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                    Unattended
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-lg border border-slate-200 px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">
                WhatsApp Template
              </span>
              <select
                value={selectedTplIdx}
                onChange={(e) => setSelectedTplIdx(Number(e.target.value))}
                className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none truncate max-w-[220px] sm:max-w-xs"
              >
                {waTemplates.map((t, idx) => (
                  <option key={idx} value={idx}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <a
                href={`tel:${formatPhoneForDial(lead.customer_mobile)}`}
                onClick={() => handleMarkFollowedUp()}
                className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-sm font-semibold transition-colors"
              >
                <Phone className="w-4 h-4" />
                <span>Call</span>
              </a>
              <a
                href={waUrl}
                onClick={() => handleMarkFollowedUp()}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp</span>
              </a>
              {isSameLocalDay(lead.last_followed_up_at) ? (
                <div className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold text-center">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Followed up today ({lead.last_followed_up_by})</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => handleMarkFollowedUp()}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Followed Up Today</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                1-Tap Call Outcome:
              </span>
              {CALL_OUTCOMES.map((outcome) => {
                const active = lead.last_call_status === outcome;
                return (
                  <button
                    key={outcome}
                    type="button"
                    onClick={() => handleMarkFollowedUp(outcome)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      active
                        ? outcome === 'Connected'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {outcome}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 text-sm">
              <div>
                <div className="text-xs text-slate-400">Product</div>
                <div className="font-semibold text-slate-900 mt-0.5">{lead.product}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Approx Value</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {formatINR(lead.approx_value)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Store</div>
                <div className="font-semibold text-slate-900 mt-0.5">{lead.store_name || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Sales Executive</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {lead.owner_name || 'Unassigned'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Lead Source</div>
                <div className="font-semibold text-slate-900 mt-0.5">{lead.source || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Follow-up</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {formatDateTime(lead.reminder_date)}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <div className="text-xs text-slate-400">Remarks</div>
                <div className="text-slate-700 mt-0.5">{lead.remarks || '—'}</div>
              </div>
              {lead.invoice_or_so_no && (
                <div className="col-span-2 sm:col-span-3 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    Invoice / Sales Order No.
                  </div>
                  <div className="text-emerald-800 font-semibold mt-0.5">{lead.invoice_or_so_no}</div>
                </div>
              )}
              {lead.loss_reason && (
                <div className="col-span-2 sm:col-span-3">
                  <div className="text-xs text-rose-500 font-semibold">
                    {lead.status} Reason
                  </div>
                  <div className="text-rose-700 font-semibold mt-0.5">{lead.loss_reason}</div>
                </div>
              )}
              <div>
                <div className="text-xs text-slate-400">Created</div>
                <div className="text-xs text-slate-600 mt-0.5">{formatDateTime(lead.created_at)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Last updated</div>
                <div className="text-xs text-slate-600 mt-0.5">{formatDateTime(lead.updated_at)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Last attended</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {lead.last_followed_up_at
                    ? `${formatDateTime(lead.last_followed_up_at)} (${lead.last_followed_up_by})`
                    : 'Not attended yet'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Last Call Outcome</div>
                <div className="text-xs font-semibold text-slate-700 mt-0.5">
                  {lead.last_call_status || '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Notes Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Notes</h2>
              <p className="text-xs text-slate-400">
                Complete history · newest first · notes cannot be deleted
              </p>
            </div>

            <form onSubmit={handleAddNote} className="space-y-2.5">
              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Add a follow-up note…"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
                >
                  Add note
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100">
              {!lead.notes || lead.notes.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No notes yet.</p>
              ) : (
                lead.notes.map((n) => (
                  <div key={n.id} className="py-3">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="font-semibold text-slate-700">{n.author_name}</span>
                      <div className="flex items-center gap-2">
                        <span>
                          {formatDateTime(n.created_at)}
                          {n.edited_at ? ' (edited)' : ''}
                        </span>
                        {canEditNote(n) && editingNoteId !== n.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(n.id);
                              setEditingNoteText(n.content);
                              setNoteEditError('');
                            }}
                            className="inline-flex items-center gap-1 text-slate-500 hover:text-[#C40030] font-semibold"
                            title="Edit note (available for 15 mins)"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                      </div>
                    </div>
                    {editingNoteId === n.id ? (
                      <div className="mt-2 space-y-2">
                        {noteEditError && (
                          <div className="text-xs text-rose-600">{noteEditError}</div>
                        )}
                        <textarea
                          rows={2}
                          value={editingNoteText}
                          onChange={(e) => setEditingNoteText(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="px-3 py-1 rounded-md border border-slate-300 text-xs font-semibold text-slate-600"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveNoteEdit(n.id)}
                            className="px-3 py-1 rounded-md bg-[#C40030] text-white text-xs font-semibold"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1 text-sm text-slate-700 whitespace-pre-wrap">{n.content}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Action Sidebar */}
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
            <div className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
              Update Status
            </div>
            <select
              value={pendingStatus || lead.status}
              onChange={(e) => {
                const next = e.target.value;
                if (['LOST', 'DROPPED'].includes(next)) {
                  setPendingStatus(next);
                  setLossReason(LOSS_REASONS[0]);
                  setCustomLossReason('');
                  setLossRemarks('');
                  setLossError('');
                } else if (next === 'SUCCESS') {
                  setPendingStatus('SUCCESS');
                  setInvoiceNo(lead.invoice_or_so_no || '');
                  setSuccessError('');
                } else {
                  setPendingStatus('');
                  patchLead({ status: next });
                }
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
            >
              <option value="OPEN">OPEN</option>
              <option value="LONG TERM">LONG TERM</option>
              <option value="SUCCESS">SUCCESS</option>
              <option value="LOST">LOST</option>
              <option value="DROPPED">DROPPED</option>
            </select>

            <div className="pt-2 border-t border-slate-100">
              <div className="text-[11px] font-bold tracking-wider uppercase text-slate-500 mb-1.5">
                Priority / Temperature
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {PRIORITIES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => patchLead({ priority: p })}
                    className={`py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      (lead.priority || 'Warm') === p
                        ? p === 'Hot'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : p === 'Warm'
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {p === 'Hot' ? '🔥 Hot' : p}
                  </button>
                ))}
              </div>
            </div>

            {pendingStatus === 'SUCCESS' && (
              <div className="pt-2 space-y-2 border-t border-slate-100">
                <label className="block text-[11px] font-semibold text-emerald-700">
                  Invoice No. / Sales Order No. *
                </label>
                <input
                  type="text"
                  placeholder="Enter Invoice No. or Sales Order No.…"
                  value={invoiceNo}
                  onChange={(e) => {
                    setInvoiceNo(e.target.value);
                    if (successError) setSuccessError('');
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                />
                {successError && (
                  <div className="text-[11px] text-rose-600 font-medium">{successError}</div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingStatus('');
                      setSuccessError('');
                    }}
                    className="flex-1 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!invoiceNo.trim()) {
                        setSuccessError('Please enter Invoice No. or Sales Order No.');
                        return;
                      }
                      await patchLead({
                        status: 'SUCCESS',
                        invoice_or_so_no: invoiceNo.trim(),
                      });
                      setPendingStatus('');
                      setSuccessError('');
                    }}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    Confirm SUCCESS
                  </button>
                </div>
              </div>
            )}

            {['LOST', 'DROPPED'].includes(pendingStatus) && (
              <div className="pt-2 space-y-2 border-t border-slate-100">
                <label className="block text-[11px] font-semibold text-rose-700">
                  Reason for {pendingStatus} *
                </label>
                <select
                  value={lossReason}
                  onChange={(e) => setLossReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white focus:border-[#C40030] focus:outline-none"
                >
                  {LOSS_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                {lossReason === 'Other' && (
                  <input
                    type="text"
                    placeholder="Specify reason…"
                    value={customLossReason}
                    onChange={(e) => {
                      setCustomLossReason(e.target.value);
                      if (lossError) setLossError('');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#C40030] focus:outline-none"
                  />
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-rose-700 mb-1">
                    Detailed Remarks *
                  </label>
                  <textarea
                    rows={3}
                    placeholder={`Explain in detail why this lead is marked ${pendingStatus} (min 10 characters)…`}
                    value={lossRemarks}
                    onChange={(e) => {
                      setLossRemarks(e.target.value);
                      if (lossError) setLossError('');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#C40030] focus:outline-none"
                  />
                </div>
                {lossError && (
                  <div className="text-[11px] text-rose-600 font-medium">{lossError}</div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingStatus('');
                      setLossError('');
                    }}
                    className="flex-1 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (lossReason === 'Other' && customLossReason.trim().length < 3) {
                        setLossError('Please specify the reason.');
                        return;
                      }
                      if (lossRemarks.trim().length < 10) {
                        setLossError('Please enter detailed remarks (at least 10 characters).');
                        return;
                      }
                      const finalReason =
                        lossReason === 'Other'
                          ? customLossReason.trim()
                          : lossReason;
                      await patchLead({
                        status: pendingStatus,
                        loss_reason: finalReason,
                        remarks: lossRemarks.trim(),
                      });
                      setPendingStatus('');
                      setLossRemarks('');
                      setLossError('');
                    }}
                    className="flex-1 py-1.5 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
                  >
                    Confirm {pendingStatus}
                  </button>
                </div>
              </div>
            )}
          </div>

          {canAssignExec && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
              <div className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
                Assign Sales Executive
              </div>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
              >
                <option value="">Unassigned</option>
                {users
                  .filter((u) => u.active && (!lead.store_id || u.store_id === lead.store_id))
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={() => patchLead({ assigned_to: assignedTo })}
                className="w-full py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
              >
                Save Executive
              </button>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-bold tracking-wider uppercase text-blue-700">
                Store Manager Review
              </div>
                {lead.sm_review_status ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      lead.sm_review_status === 'Intervention Needed'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-blue-50 text-blue-700 border-blue-200'
                    }`}
                  >
                    {lead.sm_review_status}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                    Pending Review
                  </span>
                )}
              </div>

              {canSmReview ? (
                <form onSubmit={(e) => handleSaveReview(e, 'sm')} className="space-y-2.5">
                  <select
                    value={smReviewStatus}
                    onChange={(e) => setSmReviewStatus(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-blue-600 focus:outline-none"
                  >
                    <option value="Reviewed">Reviewed</option>
                    <option value="Intervention Needed">Intervention Needed</option>
                  </select>
                  <textarea
                    rows={3}
                    placeholder="Store Manager review remarks…"
                    value={smReviewRemarks}
                    onChange={(e) => setSmReviewRemarks(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingSmReview}
                    className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {savingSmReview ? 'Saving…' : 'Save Store Manager Review'}
                  </button>
                </form>
              ) : (
                <div className="text-xs text-slate-600">
                  {lead.sm_review_remarks || 'No Store Manager remarks yet.'}
                </div>
              )}

              {lead.sm_reviewed_by && (
                <div className="text-[11px] text-slate-400">
                  Reviewed by <span className="font-semibold text-slate-600">{lead.sm_reviewed_by}</span>{' '}
                  · {formatDateTime(lead.sm_reviewed_at)}
                </div>
              )}
          </div>

          <div
            className={`rounded-xl border p-5 space-y-3 ${
              lead.asm_support_status === 'Requested'
                ? 'bg-amber-50/70 border-amber-300'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold tracking-wider uppercase text-amber-800">
                ASM Support Request
              </div>
              {lead.asm_support_status === 'Requested' ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                  Requested
                </span>
              ) : lead.asm_support_status === 'Resolved' ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Resolved
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                  None
                </span>
              )}
            </div>

            {lead.asm_support_status === 'Requested' && (
              <div className="space-y-2 text-xs">
                <div className="inline-block px-2 py-0.5 rounded bg-white border border-amber-200 font-semibold text-amber-900">
                  {lead.asm_support_type}
                </div>
                <div className="text-slate-700 whitespace-pre-wrap">{lead.asm_support_note}</div>
                <div className="text-[11px] text-slate-500">
                  Requested by <span className="font-semibold text-slate-700">{lead.asm_support_by}</span>{' '}
                  · {formatDateTime(lead.asm_support_at)}
                </div>

                {canAsmReview && (
                  <form onSubmit={handleResolveAsmSupport} className="pt-2 border-t border-amber-200 space-y-2">
                    <textarea
                      rows={2}
                      placeholder="Action taken / ASM resolution remarks…"
                      value={asmSupportAction}
                      onChange={(e) => setAsmSupportAction(e.target.value)}
                      className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs focus:border-[#C40030] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingAsmSupport}
                      className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {savingAsmSupport ? 'Saving…' : 'Mark Support Resolved'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {lead.asm_support_status === 'Resolved' && (
              <div className="space-y-1.5 text-xs">
                <div className="text-slate-500">
                  <span className="font-semibold text-slate-700">{lead.asm_support_type}:</span>{' '}
                  {lead.asm_support_note}
                </div>
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-emerald-800">
                  <span className="font-semibold">ASM Action:</span> {lead.asm_support_action}
                </div>
                <div className="text-[11px] text-slate-400">
                  Resolved by <span className="font-semibold text-slate-600">{lead.asm_support_resolved_by}</span>{' '}
                  · {formatDateTime(lead.asm_support_resolved_at)}
                </div>
                {!canAsmReview && !showSupportForm && (
                  <button
                    type="button"
                    onClick={() => setShowSupportForm(true)}
                    className="text-[11px] font-semibold text-[#C40030] hover:underline pt-1"
                  >
                    + Raise another support request
                  </button>
                )}
              </div>
            )}

            {canAsmReview && !lead.asm_support_status && (
              <div className="text-xs text-slate-500">
                No support requested by store team yet.
              </div>
            )}

            {!canAsmReview &&
              lead.asm_support_status !== 'Requested' &&
              (lead.asm_support_status !== 'Resolved' || showSupportForm) && (
              <form onSubmit={handleRequestAsmSupport} className="space-y-2.5">
                <select
                  value={asmSupportType}
                  onChange={(e) => setAsmSupportType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white focus:border-[#C40030] focus:outline-none"
                >
                  <option value="Pricing / Discount Support">Pricing / Discount Support</option>
                  <option value="Customer Convincing Support">Customer Convincing Support</option>
                  <option value="Stock / Delivery Support">Stock / Delivery Support</option>
                  <option value="Other Support">Other Support</option>
                </select>
                <textarea
                  rows={2}
                  placeholder="Describe what help is needed from ASM…"
                  value={asmSupportNote}
                  onChange={(e) => {
                    setAsmSupportNote(e.target.value);
                    if (asmSupportError) setAsmSupportError('');
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#C40030] focus:outline-none"
                />
                {asmSupportError && (
                  <div className="text-[11px] text-rose-600 font-medium">{asmSupportError}</div>
                )}
                <div className="flex gap-2">
                  {showSupportForm && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSupportForm(false);
                        setAsmSupportError('');
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingAsmSupport}
                    className="flex-1 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {savingAsmSupport ? 'Sending…' : 'Request ASM Support'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {(['LOST', 'DROPPED', 'OPEN', 'LONG_TERM'].includes(lead.status) || lead.review_status) && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-[11px] font-bold tracking-wider uppercase text-[#C40030]">
                  ASM / Super Admin Review
                </div>
                {lead.review_status ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      lead.review_status === 'Intervention Needed'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {lead.review_status}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                    Pending Review
                  </span>
                )}
              </div>

              {canAsmReview ? (
                <form onSubmit={(e) => handleSaveReview(e, 'asm')} className="space-y-2.5">
                  <select
                    value={reviewStatus}
                    onChange={(e) => setReviewStatus(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    <option value="Reviewed">Reviewed</option>
                    <option value="Intervention Needed">Intervention Needed</option>
                  </select>
                  <textarea
                    rows={3}
                    placeholder={
                      lead.status === 'OPEN'
                        ? 'Notes on ASM/Admin intervention needed to close…'
                        : 'ASM/Admin review remarks for lost or dropped case…'
                    }
                    value={reviewRemarks}
                    onChange={(e) => setReviewRemarks(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingReview}
                    className="w-full py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {savingReview ? 'Saving…' : 'Save ASM / Admin Review'}
                  </button>
                </form>
              ) : (
                <div className="text-xs text-slate-600">
                  {lead.review_remarks || 'No ASM / Super Admin remarks yet.'}
                </div>
              )}

              {lead.reviewed_by && (
                <div className="text-[11px] text-slate-400">
                  Reviewed by <span className="font-semibold text-slate-600">{lead.reviewed_by}</span>{' '}
                  · {formatDateTime(lead.reviewed_at)}
                </div>
              )}
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
            <div className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
              Follow-up Reminder
            </div>
            <input
              type="datetime-local"
              value={reminder}
              onChange={(e) => setReminder(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
            />
            <p className="text-[11px] text-slate-400">
              Reminder cannot be before today. Time is optional but useful.
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: '+1 Day', days: 1 },
                { label: '+3 Days', days: 3 },
                { label: '+1 Week', days: 7 },
              ].map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => quickReschedule(opt.days)}
                  className="py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => patchLead({ reminder_date: reminder })}
                className="flex-1 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
              >
                {lead.reminder_date ? 'Update' : 'Set reminder'}
              </button>
              {lead.reminder_date && (
                <button
                  onClick={() => patchLead({ reminder_date: '' })}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
            <div className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
              Customer Details
            </div>
            <input
              type="text"
              placeholder="Customer Name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
            />
            <input
              type="text"
              placeholder="Mobile"
              value={customerMobile}
              onChange={(e) => setCustomerMobile(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
            />
            <button
              onClick={() =>
                patchLead({ customer_name: customerName, customer_mobile: customerMobile })
              }
              className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              Save
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
            <div className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
              Original Lead Date
            </div>
            {lead.created_at_edited ? (
              <div className="text-xs text-slate-500">
                <div className="font-semibold text-slate-800">{formatDateTime(lead.created_at)}</div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Already edited once and now locked.
                </p>
              </div>
            ) : (
              <>
                {origDateError && (
                  <div className="text-xs text-rose-600">{origDateError}</div>
                )}
                <input
                  type="date"
                  value={origDate}
                  onChange={(e) => setOrigDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                />
                <p className="text-[11px] text-slate-400">
                  One-time edit only. Once saved, it cannot be changed again.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    if (!origDate) return;
                    if (!window.confirm('Change original lead date? This can only be done ONCE.')) return;
                    setOrigDateError('');
                    try {
                      await patchLead({ created_at: `${origDate}T12:00:00.000Z` });
                    } catch (err) {
                      setOrigDateError(err.message);
                    }
                  }}
                  className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  Save Original Date
                </button>
              </>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
            <div className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
              Approx Order Value
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                ₹
              </span>
              <input
                type="number"
                value={approxValue}
                onChange={(e) => setApproxValue(e.target.value)}
                className="w-full pl-7 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#C40030] focus:outline-none"
              />
            </div>
            <button
              onClick={() => patchLead({ approx_value: approxValue })}
              className="w-full py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
            >
              Update value
            </button>
          </div>

          {canReassignStore && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
              <div className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
                Reassign Store
              </div>
              <select
                value={selectedStore}
                onChange={(e) => setSelectedStore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-400">
                Sales executive assignment will be cleared and must be re-selected in the new store.
              </p>
              <button
                onClick={() => patchLead({ store_id: selectedStore })}
                className="w-full py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                Reassign
              </button>
            </div>
          )}

          {canDeleteLead && !lead.is_deleted && (
            <div className="bg-rose-50/70 rounded-xl border border-rose-200 p-5 space-y-2.5">
              <div className="text-[11px] font-bold tracking-wider uppercase text-rose-700">
                Danger Zone
              </div>
              <p className="text-xs text-rose-700/80">
                Moves this lead to Deleted Leads with a mandatory reason and audit log.
              </p>
              <button
                onClick={() => {
                  setDeleteReason('');
                  setDeleteError('');
                  setDeleteOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete lead</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {deleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">Delete Lead</h3>
                <p className="text-xs text-slate-500">
                  Provide a reason for the audit trail. You can restore it later from Deleted Leads.
                </p>
              </div>
              <button
                onClick={() => setDeleteOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDelete} className="p-6 space-y-4">
              {deleteError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                  {deleteError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Deletion Reason *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="e.g. Duplicate entry, invalid test number, spam enquiry…"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeleteOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleting}
                  className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {deleting ? 'Deleting…' : 'Confirm Delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
