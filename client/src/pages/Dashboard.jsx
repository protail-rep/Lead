import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, formatLakh, getToken } from '../api';
import {
  Clock,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Flame,
  Hourglass,
  ClipboardCheck,
  ShieldAlert,
  Download,
  ChevronDown,
  ChevronRight,
  Plus,
} from 'lucide-react';

export default function Dashboard({ user }) {
  const [data, setData] = useState(null);
  const [stores, setStores] = useState([]);
  const [storeFilter, setStoreFilter] = useState('');
  const [period, setPeriod] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [leaderTab, setLeaderTab] = useState('exec');
  const [asmQueueOpen, setAsmQueueOpen] = useState(false);
  const [smQueueOpen, setSmQueueOpen] = useState(false);
  const [dailyDays, setDailyDays] = useState(14);
  const [dailyReport, setDailyReport] = useState(null);
  const [dismissedResolved, setDismissedResolved] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('pgpl_dismissed_asm_resolved') || '[]');
    } catch {
      return [];
    }
  });
  const navigate = useNavigate();

  const canFilterDashboard = ['Super Admin', 'Area Sales Manager'].includes(user?.role);
  const isManagerRole = ['Area Sales Manager', 'Store Manager', 'Super Admin'].includes(user?.role);

  useEffect(() => {
    if (isManagerRole) {
      api(`/api/reports/daily-activity?days=${dailyDays}`)
        .then(setDailyReport)
        .catch(() => {});
    }
  }, [isManagerRole, dailyDays]);

  useEffect(() => {
    if (canFilterDashboard) {
      api('/api/stores').then(setStores).catch(() => {});
    }
  }, [canFilterDashboard]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (storeFilter) params.set('store_id', storeFilter);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    const qs = params.toString();
    setLoading(true);
    api(`/api/dashboard${qs ? `?${qs}` : ''}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [storeFilter, fromDate, toDate]);

  function applyPeriodPreset(val) {
    setPeriod(val);
    const now = new Date();
    const fmt = (d) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    if (val === 'all') {
      setFromDate('');
      setToDate('');
    } else if (val === 'today') {
      const t = fmt(now);
      setFromDate(t);
      setToDate(t);
    } else if (val === '7d') {
      const start = new Date(now.getTime() - 6 * 86400 * 1000);
      setFromDate(fmt(start));
      setToDate(fmt(now));
    } else if (val === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(fmt(start));
      setToDate(fmt(now));
    } else if (val === 'last_month') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      setFromDate(fmt(start));
      setToDate(fmt(end));
    }
  }

  if (loading) {
    return <div className="text-sm text-slate-500 py-12">Loading dashboard…</div>;
  }
  if (!data) return null;

  const statusCards = [
    {
      key: 'OPEN',
      label: 'Open',
      count: data.statusSummary.OPEN?.count || 0,
      value: data.statusSummary.OPEN?.value || 0,
      accent: 'border-l-amber-500',
      badge: 'bg-amber-50 text-amber-600',
      icon: Clock,
    },
    {
      key: 'LONG TERM',
      label: 'Long-Term',
      count: data.statusSummary['LONG TERM']?.count || 0,
      value: data.statusSummary['LONG TERM']?.value || 0,
      accent: 'border-l-indigo-500',
      badge: 'bg-indigo-50 text-indigo-600',
      icon: Hourglass,
    },
    {
      key: 'SUCCESS',
      label: 'Success',
      count: data.statusSummary.SUCCESS?.count || 0,
      value: data.statusSummary.SUCCESS?.value || 0,
      accent: 'border-l-emerald-500',
      badge: 'bg-emerald-50 text-emerald-600',
      icon: CheckCircle2,
    },
    {
      key: 'LOST',
      label: 'Lost',
      count: data.statusSummary.LOST?.count || 0,
      value: data.statusSummary.LOST?.value || 0,
      accent: 'border-l-rose-500',
      badge: 'bg-rose-50 text-rose-600',
      icon: XCircle,
    },
    {
      key: 'DROPPED',
      label: 'Dropped',
      count: data.statusSummary.DROPPED?.count || 0,
      value: data.statusSummary.DROPPED?.value || 0,
      accent: 'border-l-slate-400',
      badge: 'bg-slate-100 text-slate-600',
      icon: MinusCircle,
    },
  ];

  const isManager = ['Area Sales Manager', 'Store Manager', 'Super Admin'].includes(user?.role);
  const canDownloadReviewReport = ['Super Admin', 'Area Sales Manager'].includes(user?.role);

  async function downloadReviewReport() {
    const res = await fetch('/api/reports/manager-reviews', {
      headers: { 'x-session-token': getToken() },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manager-review-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function downloadDailyReport() {
    const res = await fetch(`/api/reports/daily-activity?days=${dailyDays}&format=csv`, {
      headers: { 'x-session-token': getToken() },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daily-activity-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const drillDown = (aging, status, reviewStatus, reviewScope) => {
    const params = new URLSearchParams();
    if (aging) params.set('aging', aging);
    if (status) params.set('status', status);
    if (reviewStatus) params.set('review_status', reviewStatus);
    if (reviewScope) params.set('review_scope', reviewScope);
    if (storeFilter) params.set('store_id', storeFilter);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    navigate(`/leads?${params.toString()}`);
  };

  const drillQuickFilter = (filterName) => {
    const params = new URLSearchParams();
    params.set('filter', filterName);
    if (storeFilter) params.set('store_id', storeFilter);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    navigate(`/leads?${params.toString()}`);
  };

  const dismissResolvedItem = (key) => {
    const next = [...dismissedResolved, key].slice(-100);
    setDismissedResolved(next);
    try {
      localStorage.setItem('pgpl_dismissed_asm_resolved', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const visibleResolvedSupport = (data.asmSupportResolved || []).filter(
    (item) => !dismissedResolved.includes(`${item.id}:${item.asm_support_resolved_at}`)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
            Overview
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
            Welcome back, {user?.name}.
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Here&apos;s what&apos;s happening across your pipeline today.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/leads?new=1')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#C40030] hover:bg-[#9E0025] text-white text-sm font-semibold shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Lead
        </button>
      </div>

      {canFilterDashboard && data.asmSupportRequests?.length > 0 && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50/80 p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-2.5 w-2.5 rounded-full bg-rose-600 animate-pulse" />
              <div>
                <div className="text-[11px] font-bold tracking-wider uppercase text-amber-800">
                  ASM Support Requests · Action Needed
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {data.asmSupportRequests.length} store{' '}
                  {data.asmSupportRequests.length === 1 ? 'request' : 'requests'} waiting for your action
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.asmSupportRequests.map((reqItem) => (
              <div
                key={reqItem.id}
                className="bg-white rounded-lg border border-amber-200 p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      {reqItem.store_name || 'Store'} · {reqItem.customer_name || reqItem.customer_mobile}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                      {reqItem.asm_support_type}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {reqItem.product}
                    {reqItem.approx_value ? ` · ${formatLakh(reqItem.approx_value)}` : ''} · Requested by{' '}
                    <span className="font-semibold text-slate-700">{reqItem.asm_support_by}</span>
                  </div>
                  <div className="text-xs text-slate-700 bg-slate-50 rounded px-2.5 py-1.5 border border-slate-100">
                    {reqItem.asm_support_note}
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => navigate(`/leads/${reqItem.id}`)}
                    className="px-3 py-1.5 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
                  >
                    Open &amp; Take Action
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!canFilterDashboard && visibleResolvedSupport.length > 0 && (
        <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50/80 p-5 space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-600" />
            <div>
              <div className="text-[11px] font-bold tracking-wider uppercase text-emerald-800">
                ASM Support · Action Taken
              </div>
              <div className="text-sm font-bold text-slate-900">
                {visibleResolvedSupport.length} support{' '}
                {visibleResolvedSupport.length === 1 ? 'request' : 'requests'} updated by Area Manager
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleResolvedSupport.map((item) => {
              const dismissKey = `${item.id}:${item.asm_support_resolved_at}`;
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-lg border border-emerald-200 p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {item.customer_name || item.customer_mobile}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                        Resolved
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {item.product} · {item.asm_support_type} · Action by{' '}
                      <span className="font-semibold text-slate-700">
                        {item.asm_support_resolved_by}
                      </span>
                    </div>
                    <div className="text-xs text-emerald-900 bg-emerald-50 rounded px-2.5 py-1.5 border border-emerald-100">
                      <span className="font-semibold">ASM Action:</span> {item.asm_support_action}
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => dismissResolvedItem(dismissKey)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/leads/${item.id}`)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      Open Lead
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {canFilterDashboard && (
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-end gap-3">
          <div className="min-w-[180px] flex-1 sm:flex-none">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Store
            </label>
            <select
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
            >
              <option value="">All stores</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[150px] flex-1 sm:flex-none">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Period
            </label>
            <select
              value={period}
              onChange={(e) => applyPeriodPreset(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          {(period === 'custom' || fromDate || toDate) && (
            <>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  From
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setPeriod('custom');
                    setFromDate(e.target.value);
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  To
                </label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setPeriod('custom');
                    setToDate(e.target.value);
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                />
              </div>
            </>
          )}

          {(storeFilter || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setStoreFilter('');
                applyPeriodPreset('all');
              }}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Reset
            </button>
          )}
        </div>
      )}

      {/* Top 5 Status Cards */}
      <div className="grid grid-cols-5 gap-1.5 sm:gap-4">
        {statusCards.map((card) => {
          const Icon = card.icon;
          const borderAccent = card.accent.replace('border-l-', 'border-t-');
          return (
            <button
              key={card.key}
              onClick={() => drillDown('', card.key)}
              className={`bg-white rounded-xl border border-slate-200 border-t-4 ${borderAccent} sm:border-t sm:border-t-slate-200 sm:border-l-4 ${card.accent} p-2 sm:p-5 hover:shadow-sm transition-shadow flex flex-col items-center text-center sm:items-stretch sm:text-left justify-between`}
            >
              <div className="flex items-center justify-center sm:justify-between w-full">
                <span className="text-[9px] sm:text-xs font-bold sm:font-semibold uppercase tracking-tight sm:tracking-wider text-slate-500 leading-tight">
                  {card.label}
                </span>
                <span className={`hidden sm:inline-flex p-1.5 rounded-lg ${card.badge}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-1.5 sm:mt-3 flex flex-col sm:flex-row sm:items-baseline sm:justify-between w-full gap-0.5">
                <span className="font-display text-lg sm:text-3xl font-extrabold text-slate-900 leading-none">
                  {card.count}
                </span>
                <span className="text-[10px] sm:text-sm font-semibold text-slate-500 whitespace-nowrap">
                  {formatLakh(card.value)}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Second KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <button
          onClick={() => drillQuickFilter('today_leads')}
          className="text-left bg-white rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-slate-300 hover:shadow-sm transition-all"
        >
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Today&apos;s Leads
            </div>
            <div className="mt-2 font-display text-2xl font-extrabold text-slate-900">
              {data.todaysLeads}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100 text-slate-600">
            <Flame className="w-5 h-5" />
          </div>
        </button>

        <button
          onClick={() => drillQuickFilter('today_followups')}
          className="text-left bg-white rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-blue-300 hover:shadow-sm transition-all"
        >
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Today Follow-ups
            </div>
            <div className="mt-2 font-display text-2xl font-extrabold text-slate-900">
              {data.todayFollowUps}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
            <Calendar className="w-5 h-5" />
          </div>
        </button>

        <button
          onClick={() => drillQuickFilter('overdue')}
          className="text-left bg-rose-50/70 rounded-xl border border-rose-200 p-5 flex items-center justify-between hover:border-rose-300 hover:shadow-sm transition-all"
        >
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-rose-700">
              Overdue
            </div>
            <div className="mt-2 font-display text-2xl font-extrabold text-rose-700">
              {data.overdue}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-100 text-rose-700">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </button>

        <button
          onClick={() => drillQuickFilter('unattended')}
          className="text-left bg-amber-50/70 rounded-xl border border-amber-200 p-5 flex items-center justify-between hover:border-amber-300 hover:shadow-sm transition-all"
        >
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-800">
              Unattended
            </div>
            <div className="mt-2 font-display text-2xl font-extrabold text-amber-700">
              {data.unattended || 0}
            </div>
            <div className="mt-0.5 text-[11px] text-amber-700/80">No follow-up yet</div>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700">
            <Clock className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Lead Aging Matrix */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
              Aging × Status
            </div>
            <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900">
              Lead Aging Matrix
            </h2>
          </div>
          <span className="text-xs text-slate-400">Click any cell to drill down</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="text-left px-6 py-3">Aging</th>
                <th className="text-center px-4 py-3 text-amber-700">OPEN</th>
                <th className="text-center px-4 py-3 text-indigo-700">LONG TERM</th>
                <th className="text-center px-4 py-3 text-emerald-700">SUCCESS</th>
                <th className="text-center px-4 py-3 text-rose-700">LOST</th>
                <th className="text-center px-4 py-3 text-slate-600">DROPPED</th>
                <th className="text-right px-6 py-3">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-slate-50 font-bold text-slate-900 border-b border-slate-200">
                <td className="px-6 py-3.5">Grand Total</td>
                {['OPEN', 'LONG TERM', 'SUCCESS', 'LOST', 'DROPPED'].map((st) => {
                  const cnt = data.statusSummary[st]?.count || 0;
                  const val = data.statusSummary[st]?.value || 0;
                  return (
                    <td key={st} className="px-4 py-3.5 text-center">
                      <div>{cnt}</div>
                      {cnt > 0 && val > 0 && (
                        <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                          {formatLakh(val)}
                        </div>
                      )}
                    </td>
                  );
                })}
                <td className="px-6 py-3.5 text-right">
                  <div>{data.grandTotal}</div>
                  {data.grandTotal > 0 && (data.grandTotalValue || 0) > 0 && (
                    <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                      {formatLakh(data.grandTotalValue)}
                    </div>
                  )}
                </td>
              </tr>
              {data.matrix.map((row) => (
                <tr key={row.bucket} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3.5 font-medium text-slate-800">{row.bucket} days</td>
                  {['OPEN', 'LONG TERM', 'SUCCESS', 'LOST', 'DROPPED'].map((st) => {
                    const cellVal = row.values?.[st] || 0;
                    return (
                      <td key={st} className="px-4 py-3.5 text-center">
                        <button
                          onClick={() => row[st] > 0 && drillDown(row.bucket, st)}
                          disabled={row[st] === 0}
                          className={`inline-flex items-center justify-center min-w-[2.25rem] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                            row[st] > 0
                              ? 'bg-slate-100 hover:bg-[#FFF1F3] hover:text-[#C40030] text-slate-800 cursor-pointer'
                              : 'text-slate-300 cursor-default'
                          }`}
                        >
                          {row[st]}
                        </button>
                        {row[st] > 0 && cellVal > 0 && (
                          <div className="mt-1 text-[11px] font-medium text-slate-500">
                            {formatLakh(cellVal)}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-6 py-3.5 text-right font-semibold text-slate-900">
                    <button
                      onClick={() => row.total > 0 && drillDown(row.bucket, '')}
                      disabled={row.total === 0}
                      className={row.total > 0 ? 'hover:text-[#C40030]' : 'text-slate-300'}
                    >
                      {row.total}
                    </button>
                    {row.total > 0 && (row.values?.total || 0) > 0 && (
                      <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                        {formatLakh(row.values.total)}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Store & Executive Performance Leaderboard */}
      {isManager && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
                Performance
              </div>
              <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                Store &amp; Executive Leaderboard
              </h2>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 self-start">
              <button
                onClick={() => setLeaderTab('exec')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  leaderTab === 'exec'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                By Executive
              </button>
              <button
                onClick={() => setLeaderTab('store')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  leaderTab === 'store'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                By Store
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-6 py-3">
                    {leaderTab === 'exec' ? 'Sales Executive' : 'Store'}
                  </th>
                  {leaderTab === 'exec' && <th className="text-left px-4 py-3">Store</th>}
                  <th className="text-center px-4 py-3">Total</th>
                  <th className="text-center px-4 py-3 text-amber-700">Open</th>
                  <th className="text-center px-4 py-3 text-emerald-700">Won</th>
                  <th className="text-center px-4 py-3">Conv %</th>
                  <th className="text-right px-6 py-3">Won Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(leaderTab === 'exec' ? data.execLeaderboard : data.storeLeaderboard)?.map(
                  (row, idx) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3.5 font-semibold text-slate-900">
                        <span className="inline-block w-5 text-xs font-mono text-slate-400">
                          #{idx + 1}
                        </span>
                        {row.name}
                      </td>
                      {leaderTab === 'exec' && (
                        <td className="px-4 py-3.5 text-slate-600">{row.store}</td>
                      )}
                      <td className="px-4 py-3.5 text-center text-slate-700">{row.total}</td>
                      <td className="px-4 py-3.5 text-center text-amber-700 font-semibold">
                        {row.open}
                      </td>
                      <td className="px-4 py-3.5 text-center text-emerald-700 font-semibold">
                        {row.won}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                          {row.conversion}%
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right font-bold text-slate-900">
                        {formatLakh(row.wonValue)}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ASM / Super Admin Review Queue (Collapsible) */}
      {canDownloadReviewReport && data.asmReviewSummary && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div
            onClick={() => setAsmQueueOpen(!asmQueueOpen)}
            className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 select-none"
          >
            <div className="flex items-center gap-2.5">
              {asmQueueOpen ? (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500" />
              )}
              <span className="text-xs font-bold tracking-wider uppercase text-[#C40030]">
                ASM / Super Admin Review Queue
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                {data.asmReviewSummary.pendingOpenReview +
                  data.asmReviewSummary.pendingLostReview +
                  data.asmReviewSummary.pendingDroppedReview}{' '}
                pending
              </span>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                downloadReviewReport();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Review Report (CSV)</span>
            </button>
          </div>
          {asmQueueOpen && (
            <div className="p-5 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <button
                onClick={() => drillDown('', 'OPEN', 'pending', 'asm')}
                className="text-left bg-slate-50/60 rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-amber-300 hover:bg-white transition-all"
              >
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Open Pending Review
                  </div>
                  <div className="mt-2 font-display text-2xl font-extrabold text-amber-600">
                    {data.asmReviewSummary.pendingOpenReview}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">ASM / Admin review</div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
              </button>

              <button
                onClick={() => drillDown('', 'LOST', 'pending', 'asm')}
                className="text-left bg-slate-50/60 rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-rose-300 hover:bg-white transition-all"
              >
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Lost Pending Review
                  </div>
                  <div className="mt-2 font-display text-2xl font-extrabold text-rose-600">
                    {data.asmReviewSummary.pendingLostReview}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">ASM / Admin review</div>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
              </button>

              <button
                onClick={() => drillDown('', 'DROPPED', 'pending', 'asm')}
                className="text-left bg-slate-50/60 rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-slate-300 hover:bg-white transition-all"
              >
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Dropped Pending Review
                  </div>
                  <div className="mt-2 font-display text-2xl font-extrabold text-slate-700">
                    {data.asmReviewSummary.pendingDroppedReview}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">ASM / Admin review</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-100 text-slate-600">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
              </button>

              <button
                onClick={() => drillDown('', 'OPEN', 'Intervention Needed', 'asm')}
                className="text-left bg-slate-50/60 rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-amber-300 hover:bg-white transition-all"
              >
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Open · Intervention Needed
                  </div>
                  <div className="mt-2 font-display text-2xl font-extrabold text-amber-600">
                    {data.asmReviewSummary.interventionNeeded}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">Active ASM escalations</div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
                  <ShieldAlert className="w-5 h-5" />
                </div>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Store Manager Review Queue (Collapsible) */}
      {isManager && data.smReviewSummary && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div
            onClick={() => setSmQueueOpen(!smQueueOpen)}
            className="px-6 py-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 select-none"
          >
            <div className="flex items-center gap-2.5">
              {smQueueOpen ? (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500" />
              )}
              <span className="text-xs font-bold tracking-wider uppercase text-blue-700">
                Store Manager Review Queue
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                {data.smReviewSummary.pendingOpenReview +
                  data.smReviewSummary.pendingLostReview +
                  data.smReviewSummary.pendingDroppedReview}{' '}
                pending
              </span>
            </div>
            <span className="text-xs text-slate-400">
              {smQueueOpen ? 'Click to hide' : 'Click to expand'}
            </span>
          </div>
          {smQueueOpen && (
            <div className="p-5 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <button
                onClick={() => drillDown('', 'OPEN', 'pending', 'sm')}
                className="text-left bg-slate-50/60 rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-blue-300 hover:bg-white transition-all"
              >
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Open Pending SM Review
                  </div>
                  <div className="mt-2 font-display text-2xl font-extrabold text-blue-600">
                    {data.smReviewSummary.pendingOpenReview}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">Click to review cases</div>
                </div>
                <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
              </button>

              <button
                onClick={() => drillDown('', 'LOST', 'pending', 'sm')}
                className="text-left bg-slate-50/60 rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-rose-300 hover:bg-white transition-all"
              >
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Lost Pending SM Review
                  </div>
                  <div className="mt-2 font-display text-2xl font-extrabold text-rose-600">
                    {data.smReviewSummary.pendingLostReview}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">Click to review cases</div>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
              </button>

              <button
                onClick={() => drillDown('', 'DROPPED', 'pending', 'sm')}
                className="text-left bg-slate-50/60 rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-slate-300 hover:bg-white transition-all"
              >
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Dropped Pending SM Review
                  </div>
                  <div className="mt-2 font-display text-2xl font-extrabold text-slate-700">
                    {data.smReviewSummary.pendingDroppedReview}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">Click to review cases</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-100 text-slate-600">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
              </button>

              <button
                onClick={() => drillDown('', 'OPEN', 'Intervention Needed', 'sm')}
                className="text-left bg-slate-50/60 rounded-xl border border-slate-200 p-5 flex items-center justify-between hover:border-amber-300 hover:bg-white transition-all"
              >
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Open · SM Intervention
                  </div>
                  <div className="mt-2 font-display text-2xl font-extrabold text-amber-600">
                    {data.smReviewSummary.interventionNeeded}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">Store Manager escalations</div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
                  <ShieldAlert className="w-5 h-5" />
                </div>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Daily Open, Follow-up & Store Manager Review Report */}
      {isManager && dailyReport && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
                Daily Activity Report
              </div>
              <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                Daily Open, Follow-up &amp; Store Manager Review
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={dailyDays}
                onChange={(e) => setDailyDays(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-[#C40030] focus:outline-none"
              >
                <option value={7}>Last 7 Days</option>
                <option value={14}>Last 14 Days</option>
                <option value={30}>Last 30 Days</option>
              </select>
              <button
                type="button"
                onClick={downloadDailyReport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Format:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
              <span className="font-bold text-amber-600">Open Leads</span> (Total Open)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
              <span className="font-bold text-emerald-600">Followed Up</span> (Sales Executive)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
              <span className="font-bold text-blue-600">Reviewed</span> (Store Manager)
            </span>
          </div>

          <div className="overflow-auto max-h-[440px]">
            <table className="w-full text-sm border-separate border-spacing-0">
              <thead className="sticky top-0 z-20 bg-slate-50">
                <tr className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="sticky left-0 top-0 z-30 bg-slate-50 border-b border-r border-slate-200 text-left px-6 py-3 whitespace-nowrap">
                    Date
                  </th>
                  {dailyReport.stores.map((s) => (
                    <th key={s.id} className="border-b border-slate-200 bg-slate-50 text-center px-4 py-3 whitespace-nowrap">
                      {s.name} (OPEN)
                    </th>
                  ))}
                  {dailyReport.stores.length > 1 && (
                    <th className="border-b border-slate-200 bg-slate-50 text-center px-5 py-3 whitespace-nowrap text-slate-800">
                      All Stores (OPEN)
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {dailyReport.rows.map((row) => {
                  const pad2 = (n) => String(n).padStart(2, '0');
                  return (
                    <tr key={row.date} className="group hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-b border-r border-slate-200 px-6 py-3 font-semibold text-slate-900 whitespace-nowrap">
                        {row.label}
                      </td>
                      {dailyReport.stores.map((s) => {
                        const c = row.byStore[s.id] || { open: 0, followedUp: 0, smReviewed: 0 };
                        return (
                          <td key={s.id} className="px-4 py-3 text-center whitespace-nowrap tabular-nums">
                            <span className="font-bold text-amber-600">{pad2(c.open)}</span>
                            <span className="mx-1.5 text-slate-300 font-semibold">|</span>
                            <span className="font-bold text-emerald-600">{pad2(c.followedUp)}</span>
                            <span className="mx-1.5 text-slate-300 font-semibold">|</span>
                            <span className="font-bold text-blue-600">{pad2(c.smReviewed)}</span>
                          </td>
                        );
                      })}
                      {dailyReport.stores.length > 1 && (
                        <td className="px-5 py-3 text-center whitespace-nowrap tabular-nums bg-slate-50/50">
                          <span className="font-bold text-amber-600">{pad2(row.total.open)}</span>
                          <span className="mx-1.5 text-slate-300 font-semibold">|</span>
                          <span className="font-bold text-emerald-600">{pad2(row.total.followedUp)}</span>
                          <span className="mx-1.5 text-slate-300 font-semibold">|</span>
                          <span className="font-bold text-blue-600">{pad2(row.total.smReviewed)}</span>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
