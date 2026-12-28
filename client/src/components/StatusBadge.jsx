import React from 'react';

const STYLES = {
  OPEN: 'bg-amber-50 text-amber-700 border-amber-200',
  'LONG TERM': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  SUCCESS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  LOST: 'bg-rose-50 text-rose-700 border-rose-200',
  DROPPED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function StatusBadge({ status }) {
  const cls = STYLES[status] || STYLES.DROPPED;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}
    >
      {status}
    </span>
  );
}

const PRIORITY_STYLES = {
  Hot: 'bg-rose-50 text-rose-700 border-rose-200',
  Warm: 'bg-amber-50 text-amber-700 border-amber-200',
  Cold: 'bg-sky-50 text-sky-700 border-sky-200',
};

export function PriorityBadge({ priority = 'Warm' }) {
  const val = priority || 'Warm';
  const cls = PRIORITY_STYLES[val] || PRIORITY_STYLES.Warm;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${cls}`}
    >
      {val === 'Hot' ? '🔥 Hot' : val}
    </span>
  );
}
