import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, getToken, formatINR, formatShortDate, formatDateTime, isOverdue, isSameLocalDay, formatRespectfulName, getWhatsAppUrl, formatPhoneForDial, LOSS_REASONS, PRIORITIES, CALL_OUTCOMES, DEFAULT_PRODUCT_CATEGORIES } from '../api';
import StatusBadge, { PriorityBadge } from '../components/StatusBadge';
import { Plus, Upload, Download, Search, Phone, MessageCircle, X, ArrowUpDown, CheckCircle2 } from 'lucide-react';

export default function Leads({ user }) {
  const isStoreScoped = ['Sales Executive', 'Store Manager'].includes(user?.role);
  const canDownloadReviewReport = ['Super Admin', 'Area Sales Manager'].includes(user?.role);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [leads, setLeads] = useState([]);
  const [stores, setStores] = useState([]);
  const [users, setUsers] = useState([]);
  const [productCategories, setProductCategories] = useState(DEFAULT_PRODUCT_CATEGORIES);
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [storeId, setStoreId] = useState(
    isStoreScoped && user?.store_id ? user.store_id : searchParams.get('store_id') || ''
  );
  const [aging, setAging] = useState(searchParams.get('aging') || '');
  const [priorityFilter, setPriorityFilter] = useState(searchParams.get('priority') || '');
  const [callStatusFilter, setCallStatusFilter] = useState(searchParams.get('call_status') || '');
  const [reviewStatus, setReviewStatus] = useState(searchParams.get('review_status') || '');
  const [reviewScope, setReviewScope] = useState(searchParams.get('review_scope') || '');
  const [quickFilter, setQuickFilter] = useState(searchParams.get('filter') || '');
  const [fromDate, setFromDate] = useState(searchParams.get('from') || '');
  const [toDate, setToDate] = useState(searchParams.get('to') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');

  const [modalOpen, setModalOpen] = useState(() => searchParams.get('new') === '1');
  const [duplicates, setDuplicates] = useState([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const defaultCat = Object.keys(DEFAULT_PRODUCT_CATEGORIES)[0];
  const defaultSub = DEFAULT_PRODUCT_CATEGORIES[defaultCat][0];
  const [selectedCategory, setSelectedCategory] = useState(defaultCat);
  const [selectedSubcategory, setSelectedSubcategory] = useState(defaultSub);

  const [form, setForm] = useState({
    customer_mobile: '',
    customer_name: '',
    product: `${defaultCat} - ${defaultSub}`,
    source: 'Walk-in',
    status: 'OPEN',
    store_id: '',
    assigned_to: '',
    approx_value: '',
    reminder_date: '',
    remarks: '',
    loss_reason: '',
    invoice_or_so_no: '',
    priority: 'Warm',
  });

  useEffect(() => {
    Promise.all([api('/api/stores'), api('/api/users'), api('/api/settings')]).then(
      ([st, us, cfg]) => {
        setStores(st);
        setUsers(us);
        const cats =
          cfg.product_categories && Object.keys(cfg.product_categories).length > 0
            ? cfg.product_categories
            : DEFAULT_PRODUCT_CATEGORIES;
        setProductCategories(cats);
        const firstCat = Object.keys(cats)[0];
        const firstSub = cats[firstCat]?.[0] || '';
        setSelectedCategory(firstCat);
        setSelectedSubcategory(firstSub);
        setSources(cfg.lead_sources || ['Walk-in']);
        setForm((f) => ({
          ...f,
          product: firstSub ? `${firstCat} - ${firstSub}` : firstCat,
          store_id: isStoreScoped && user?.store_id ? user.store_id : st[0]?.id || '',
        }));
      }
    );
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (storeId) params.set('store_id', storeId);
    if (aging) params.set('aging', aging);
    if (priorityFilter) params.set('priority', priorityFilter);
    if (callStatusFilter) params.set('call_status', callStatusFilter);
    if (reviewStatus) params.set('review_status', reviewStatus);
    if (reviewScope) params.set('review_scope', reviewScope);
    if (quickFilter) params.set('filter', quickFilter);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    if (sort && sort !== 'newest') params.set('sort', sort);
    setSearchParams(params, { replace: true });

    setLoading(true);
    api(`/api/leads?${params.toString()}`)
      .then(setLeads)
      .finally(() => setLoading(false));
  }, [search, status, storeId, aging, priorityFilter, callStatusFilter, reviewStatus, reviewScope, quickFilter, fromDate, toDate, sort]);

  useEffect(() => {
    const digits = (form.customer_mobile || '').replace(/\D/g, '');
    if (!modalOpen || digits.length < 7) {
      setDuplicates([]);
      return;
    }
    const t = setTimeout(() => {
      api(`/api/leads/check-duplicate?mobile=${encodeURIComponent(digits)}`)
        .then(setDuplicates)
        .catch(() => setDuplicates([]));
    }, 250);
    return () => clearTimeout(t);
  }, [form.customer_mobile, modalOpen]);

  const storeExecutives = users.filter((u) => !form.store_id || u.store_id === form.store_id);

  async function markFollowedUpToday(e, leadId) {
    if (e) e.stopPropagation();
    const updated = await api(`/api/leads/${leadId}/follow-up`, { method: 'POST' });
    setLeads((prev) =>
      prev.map((item) =>
        item.id === leadId
          ? {
              ...item,
              last_followed_up_at: updated.last_followed_up_at,
              last_followed_up_by: updated.last_followed_up_by,
            }
          : item
      )
    );
  }

  async function downloadReviewReport() {
    const res = await fetch('/api/reports/manager-reviews', {
      headers: { 'x-session-token': getToken() },
    });
    if (!res.ok) {
      alert('Failed to download review report.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manager-review-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function downloadLeadsCsv() {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (storeId) params.set('store_id', storeId);
    if (aging) params.set('aging', aging);
    if (priorityFilter) params.set('priority', priorityFilter);
    if (callStatusFilter) params.set('call_status', callStatusFilter);
    if (reviewStatus) params.set('review_status', reviewStatus);
    if (reviewScope) params.set('review_scope', reviewScope);
    if (quickFilter) params.set('filter', quickFilter);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    if (sort && sort !== 'newest') params.set('sort', sort);

    const res = await fetch(`/api/leads/export?${params.toString()}`, {
      headers: { 'x-session-token': getToken() },
    });
    if (!res.ok) {
      alert('Failed to export leads.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const storeObj = stores.find((s) => s.id === storeId);
    const suffix = storeObj ? storeObj.code.toLowerCase() : 'all';
    a.href = url;
    a.download = `leads-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      await api('/api/leads', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setModalOpen(false);
      const firstCat = Object.keys(productCategories)[0];
      const firstSub = productCategories[firstCat]?.[0] || '';
      setSelectedCategory(firstCat);
      setSelectedSubcategory(firstSub);
      setForm({
        customer_mobile: '',
        customer_name: '',
        product: firstSub ? `${firstCat} - ${firstSub}` : firstCat,
        source: sources[0] || 'Walk-in',
        status: 'OPEN',
        store_id: isStoreScoped && user?.store_id ? user.store_id : stores[0]?.id || '',
        assigned_to: '',
        approx_value: '',
        reminder_date: '',
        remarks: '',
        loss_reason: '',
        invoice_or_so_no: '',
        priority: 'Warm',
      });
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      if (storeId) params.set('store_id', storeId);
      if (aging) params.set('aging', aging);
      const updated = await api(`/api/leads?${params.toString()}`);
      setLeads(updated);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
            Pipeline
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
            Leads
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {leads.length} {leads.length === 1 ? 'lead' : 'leads'} matching filters
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canDownloadReviewReport && (
            <>
              <button
                onClick={downloadLeadsCsv}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-4 h-4" />
                <span>{storeId ? 'Export Store CSV' : 'Export All CSV'}</span>
              </button>
              <button
                onClick={downloadReviewReport}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-4 h-4" />
                <span>Review Report</span>
              </button>
              <button
                onClick={() => navigate('/leads/import')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Upload className="w-4 h-4" />
                <span>Import CSV</span>
              </button>
            </>
          )}
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-sm font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New Lead</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, mobile, product…"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:border-[#C40030] focus:outline-none"
          />
        </div>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
        >
          <option value="">All statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="LONG TERM">LONG TERM</option>
          <option value="SUCCESS">SUCCESS</option>
          <option value="LOST">LOST</option>
          <option value="DROPPED">DROPPED</option>
        </select>

        <select
          value={storeId}
          disabled={isStoreScoped && Boolean(user?.store_id)}
          onChange={(e) => setStoreId(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-700 focus:border-[#C40030] focus:outline-none"
        >
          {!(isStoreScoped && user?.store_id) && <option value="">All stores</option>}
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={aging}
          onChange={(e) => setAging(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
        >
          <option value="">All aging</option>
          <option value="0-30">0-30 days</option>
          <option value="31-60">31-60 days</option>
          <option value="61-90">61-90 days</option>
          <option value="91-180">91-180 days</option>
          <option value="180+">180+ days</option>
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
        >
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          value={callStatusFilter}
          onChange={(e) => setCallStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
        >
          <option value="">All call outcomes</option>
          {CALL_OUTCOMES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={reviewStatus}
          onChange={(e) => setReviewStatus(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
        >
          <option value="">All reviews</option>
          <option value="pending">Pending Review</option>
          <option value="Reviewed">Reviewed</option>
          <option value="Intervention Needed">Intervention Needed</option>
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
        >
          <option value="newest">Latest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>

      {(quickFilter || fromDate || toDate) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs font-semibold text-amber-800">
          <span>
            {quickFilter && (
              <>
                Showing:{' '}
                {quickFilter === 'today_leads'
                  ? "Today's Leads"
                  : quickFilter === 'today_followups'
                    ? "Today's Follow-ups"
                    : quickFilter === 'unattended'
                      ? 'Unattended Leads (No Follow-up Yet)'
                      : 'Overdue Follow-ups'}
                {(fromDate || toDate) ? ' · ' : ''}
              </>
            )}
            {(fromDate || toDate) && (
              <>Period: {fromDate || 'Start'} to {toDate || 'Today'}</>
            )}
          </span>
          <button
            onClick={() => {
              setQuickFilter('');
              setFromDate('');
              setToDate('');
            }}
            className="underline hover:text-amber-950"
          >
            Clear filter
          </button>
        </div>
      )}

      {/* Mobile Card List (< md) */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            Loading leads…
          </div>
        ) : leads.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            No leads match the current filters.
          </div>
        ) : (
          leads.map((l) => {
            const overdue = isOverdue(l.reminder_date, l.status);
            const waMsg = `Hello ${formatRespectfulName(l.customer_name)}, ${
              new Date().getHours() < 12
                ? 'Good morning'
                : new Date().getHours() < 17
                  ? 'Good afternoon'
                  : 'Good evening'
            }! This is ${user?.name || l.owner_name || 'our team'} from Protail LG Best Shop (${l.store_name || 'Protail'}). Following up on your ${l.product} enquiry — how can I assist you today?`;
            return (
              <div
                key={l.id}
                onClick={() => navigate(`/leads/${l.id}`)}
                className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 active:bg-slate-50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-base font-bold text-slate-900 truncate">
                      {l.customer_name || '—'}
                    </div>
                    <div className="font-mono text-sm text-slate-600 mt-0.5">
                      {l.customer_mobile}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <div className="flex items-center gap-1">
                      <PriorityBadge priority={l.priority} />
                      <StatusBadge status={l.status} />
                    </div>
                    {l.status === 'OPEN' && !l.last_followed_up_at && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                        Unattended
                      </span>
                    )}
                    {l.last_call_status && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        📞 {l.last_call_status}
                      </span>
                    )}
                    {l.sm_review_status && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          l.sm_review_status === 'Intervention Needed'
                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        SM: {l.sm_review_status === 'Intervention Needed' ? 'Intervention' : 'Reviewed'}
                      </span>
                    )}
                    {l.review_status && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          l.review_status === 'Intervention Needed'
                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        ASM: {l.review_status === 'Intervention Needed' ? 'Intervention' : 'Reviewed'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-sm text-slate-600 pt-1 border-t border-slate-100">
                  <div>
                    <span className="text-xs text-slate-400 block">Product</span>
                    <span className="font-semibold text-slate-800">{l.product}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-slate-400 block">Value</span>
                    <span className="font-semibold text-slate-800">
                      {formatINR(l.approx_value)}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 block">Store</span>
                    <span>{l.store_name || '—'}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-slate-400 block">Owner</span>
                    <span>{l.owner_name || 'Unassigned'}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                  <span className={overdue ? 'text-rose-600 font-semibold' : ''}>
                    Follow-up: {formatDateTime(l.reminder_date)}
                  </span>
                  <span>{formatShortDate(l.created_at)}</span>
                </div>

                <div
                  className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  <a
                    href={`tel:${formatPhoneForDial(l.customer_mobile)}`}
                    onClick={() => markFollowedUpToday(null, l.id)}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-[#C40030] text-white text-xs font-semibold"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call</span>
                  </a>
                  <a
                    href={getWhatsAppUrl(l.customer_mobile, waMsg)}
                    onClick={() => markFollowedUpToday(null, l.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-emerald-500 text-white text-xs font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                  {isSameLocalDay(l.last_followed_up_at) ? (
                    <div className="flex items-center justify-center gap-1 py-2 px-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold text-center leading-tight">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Done today</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => markFollowedUpToday(e, l.id)}
                      className="flex items-center justify-center py-2.5 px-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 bg-white active:bg-slate-100"
                    >
                      Followed up
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (md+) */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="text-left px-4 py-3">Customer</th>
                <th className="text-left px-4 py-3">Mobile</th>
                <th className="text-left px-4 py-3">Product</th>
                <th className="text-left px-4 py-3">Store</th>
                <th className="text-left px-4 py-3">Owner</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Value</th>
                <th className="text-left px-4 py-3">Follow-up</th>
                <th className="text-left px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setSort(sort === 'newest' ? 'oldest' : 'newest')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                    title="Toggle date sort"
                  >
                    <span>Created</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Loading leads…
                  </td>
                </tr>
              ) : leads.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    No leads match the current filters.
                  </td>
                </tr>
              ) : (
                leads.map((l) => {
                  const overdue = isOverdue(l.reminder_date, l.status);
                  return (
                    <tr
                      key={l.id}
                      onClick={() => navigate(`/leads/${l.id}`)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {l.customer_name || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-slate-700">{l.customer_mobile}</span>
                          <a
                            href={`tel:${formatPhoneForDial(l.customer_mobile)}`}
                            onClick={() => markFollowedUpToday(null, l.id)}
                            title="Call"
                            className="p-1 rounded hover:bg-rose-50 text-[#C40030]"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                          <a
                            href={getWhatsAppUrl(
                              l.customer_mobile,
                              `Hello ${formatRespectfulName(l.customer_name)}, ${
                                new Date().getHours() < 12
                                  ? 'Good morning'
                                  : new Date().getHours() < 17
                                    ? 'Good afternoon'
                                    : 'Good evening'
                              }! This is ${user?.name || l.owner_name || 'our team'} from Protail LG Best Shop (${l.store_name || 'Protail'}). Following up on your ${l.product} enquiry — how can I assist you today?`
                            )}
                            onClick={() => markFollowedUpToday(null, l.id)}
                            target="_blank"
                            rel="noreferrer"
                            title="WhatsApp"
                            className="p-1 rounded hover:bg-emerald-50 text-emerald-600"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{l.product}</td>
                      <td className="px-4 py-3 text-slate-600">{l.store_name || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{l.owner_name || 'Unassigned'}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={l.status} />
                          <PriorityBadge priority={l.priority} />
                          {l.status === 'OPEN' && !l.last_followed_up_at && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                              Unattended
                            </span>
                          )}
                          {l.last_call_status && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                              📞 {l.last_call_status}
                            </span>
                          )}
                          {l.sm_review_status && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                l.sm_review_status === 'Intervention Needed'
                                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                              }`}
                            >
                              SM: {l.sm_review_status === 'Intervention Needed' ? 'Intervention' : 'Reviewed'}
                            </span>
                          )}
                          {l.review_status && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                l.review_status === 'Intervention Needed'
                                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              ASM: {l.review_status === 'Intervention Needed' ? 'Intervention' : 'Reviewed'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-800 whitespace-nowrap">
                        {formatINR(l.approx_value)}
                      </td>
                      <td
                        className={`px-4 py-3 text-xs whitespace-nowrap ${
                          overdue ? 'text-rose-600 font-semibold' : 'text-slate-500'
                        }`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div>{formatDateTime(l.reminder_date)}</div>
                        {isSameLocalDay(l.last_followed_up_at) ? (
                          <div
                            className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold"
                            title={`Followed up today by ${l.last_followed_up_by || 'team'}`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Followed up today ({l.last_followed_up_by})</span>
                          </div>
                        ) : (
                          <div className="mt-1 flex flex-col items-start gap-1">
                            {l.last_followed_up_at && (
                              <span className="text-[10px] text-slate-400">
                                Last: {formatShortDate(l.last_followed_up_at)} ({l.last_followed_up_by})
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => markFollowedUpToday(e, l.id)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            >
                              Mark followed up
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatShortDate(l.created_at)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Lead Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">New Lead</h3>
                <p className="text-xs text-slate-500">Capture a walk-in or phone enquiry.</p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-4">
              {formError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer Mobile *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. 9876543210 or +1 415 555 0199"
                    value={form.customer_mobile}
                    onChange={(e) => setForm({ ...form, customer_mobile: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer Name
                  </label>
                  <input
                    type="text"
                    value={form.customer_name}
                    onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                  />
                </div>
              </div>

              {duplicates.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-1.5">
                  <div className="text-xs font-bold text-amber-800">
                    Active lead already exists for this mobile number:
                  </div>
                  {duplicates.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between text-xs text-amber-900 bg-white/70 rounded-lg px-2.5 py-1.5 border border-amber-200/70"
                    >
                      <span>
                        <strong>{d.customer_name || 'Customer'}</strong> · {d.product} ·{' '}
                        {d.store_name || 'Store'} ({d.status})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setModalOpen(false);
                          navigate(`/leads/${d.id}`);
                        }}
                        className="font-semibold text-[#C40030] hover:underline shrink-0 ml-2"
                      >
                        Open lead →
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Product Category *
                  </label>
                  <select
                    required
                    value={selectedCategory}
                    onChange={(e) => {
                      const cat = e.target.value;
                      const subs = productCategories[cat] || [];
                      const firstSub = subs[0] || '';
                      setSelectedCategory(cat);
                      setSelectedSubcategory(firstSub);
                      setForm({
                        ...form,
                        product: firstSub ? `${cat} - ${firstSub}` : cat,
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    {Object.keys(productCategories).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subcategory *
                  </label>
                  <select
                    required
                    value={selectedSubcategory}
                    onChange={(e) => {
                      const sub = e.target.value;
                      setSelectedSubcategory(sub);
                      setForm({
                        ...form,
                        product: sub ? `${selectedCategory} - ${sub}` : selectedCategory,
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    {(productCategories[selectedCategory] || []).map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lead Source
                  </label>
                  <select
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    <option value="">Not specified</option>
                    {sources.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value,
                        loss_reason: ['LOST', 'DROPPED'].includes(e.target.value)
                          ? form.loss_reason || LOSS_REASONS[0]
                          : '',
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="LONG TERM">LONG TERM</option>
                    <option value="SUCCESS">SUCCESS</option>
                    <option value="LOST">LOST</option>
                    <option value="DROPPED">DROPPED</option>
                  </select>
                </div>
              </div>

              {form.status === 'SUCCESS' && (
                <div>
                  <label className="block text-xs font-semibold text-emerald-700 mb-1">
                    Invoice No. / Sales Order No. *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Enter Invoice No. or Sales Order No.…"
                    value={form.invoice_or_so_no}
                    onChange={(e) => setForm({ ...form, invoice_or_so_no: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              )}

              {['LOST', 'DROPPED'].includes(form.status) && (
                <div>
                  <label className="block text-xs font-semibold text-rose-700 mb-1">
                    Reason for {form.status} *
                  </label>
                  <select
                    required
                    value={form.loss_reason || LOSS_REASONS[0]}
                    onChange={(e) => setForm({ ...form, loss_reason: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    {LOSS_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Store *</label>
                  <select
                    required
                    disabled={isStoreScoped && Boolean(user?.store_id)}
                    value={form.store_id}
                    onChange={(e) => setForm({ ...form, store_id: e.target.value, assigned_to: '' })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white disabled:bg-slate-100 focus:border-[#C40030] focus:outline-none"
                  >
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assigned Sales Executive
                  </label>
                  <select
                    value={form.assigned_to}
                    onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                  >
                    <option value="">Unassigned</option>
                    {storeExecutives.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Approx Order Value (₹)
                  </label>
                  <input
                    type="number"
                    value={form.approx_value}
                    onChange={(e) => setForm({ ...form, approx_value: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Follow-up date &amp; time
                  </label>
                  <input
                    type="datetime-local"
                    value={form.reminder_date}
                    onChange={(e) => setForm({ ...form, reminder_date: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Optional. Cannot be before today.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {['LOST', 'DROPPED'].includes(form.status) ? (
                    <span className="text-rose-700">Detailed Remarks *</span>
                  ) : (
                    'Remarks'
                  )}
                </label>
                <textarea
                  rows={3}
                  required={['LOST', 'DROPPED'].includes(form.status)}
                  minLength={['LOST', 'DROPPED'].includes(form.status) ? 10 : undefined}
                  placeholder={
                    ['LOST', 'DROPPED'].includes(form.status)
                      ? `Explain in detail why this lead is ${form.status} (min 10 characters)…`
                      : undefined
                  }
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
                />
              </div>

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
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-sm font-semibold disabled:opacity-50"
                >
                  {saving ? 'Creating…' : 'Create Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
