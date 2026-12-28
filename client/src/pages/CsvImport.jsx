import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, parseCsvText, downloadCsv } from '../api';
import { ArrowLeft, Download, Upload } from 'lucide-react';

const CONFIGS = {
  leads: {
    title: 'Bulk Import Leads',
    backTo: '/leads',
    endpoint: '/api/leads/import',
    filename: 'leads_template.csv',
    columns: [
      'customer_name',
      'customer_mobile',
      'product',
      'source',
      'remarks',
      'approx_value',
      'store_code',
      'assigned_executive_email',
      'status',
      'reminder_date',
      'created_at',
      'notes',
    ],
    sample: [
      'Amit Sharma',
      '9820012345',
      'OLED TV',
      'Walk-in',
      'Interested in 55 inch',
      '145000',
      'LG-AND-01',
      'sales.andheri@protail.local',
      'OPEN',
      '',
      '2026-11-15',
      'Shared brochure on WhatsApp',
    ],
  },
  stores: {
    title: 'Bulk Import Stores',
    backTo: '/stores',
    endpoint: '/api/stores/import',
    filename: 'stores_template.csv',
    columns: ['name', 'code', 'whatsapp_group_id', 'active'],
    sample: ['LG Best Shop — Powai', 'LG-POW-03', '', 'true'],
  },
  users: {
    title: 'Bulk Import Users',
    backTo: '/users',
    endpoint: '/api/users/import',
    filename: 'users_template.csv',
    columns: ['name', 'email', 'mobile', 'role', 'store_code', 'active'],
    sample: [
      'Neha Kapoor',
      'neha.kapoor@protail.local',
      '9820055566',
      'Sales Executive',
      'LG-AND-01',
      'true',
    ],
  },
};

export default function CsvImport({ type }) {
  const cfg = CONFIGS[type];
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState(null);
  const [importing, setImporting] = useState(false);

  function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCsvText(String(reader.result || ''));
      setRows(parsed);
    };
    reader.readAsText(file);
  }

  async function handleImport() {
    setImporting(true);
    try {
      const res = await api(cfg.endpoint, {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      setResult(res);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <button
        onClick={() => navigate(cfg.backTo)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      <div>
        <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
          Migration
        </div>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
          {cfg.title}
        </h1>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Step 1 — Upload CSV
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Expected columns: <span className="font-mono">{cfg.columns.join(', ')}</span>
            </p>
          </div>
          <button
            onClick={() => downloadCsv(cfg.filename, cfg.columns, cfg.sample)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download template</span>
          </button>
        </div>

        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-10 cursor-pointer hover:border-[#C40030] hover:bg-[#FFF1F3]/30 transition-colors">
          <Upload className="w-7 h-7 text-slate-400 mb-2" />
          <span className="text-sm font-semibold text-slate-700">
            {fileName || 'Click to choose a CSV file'}
          </span>
          <span className="text-xs text-slate-400 mt-1">
            {rows.length > 0 ? `${rows.length} rows parsed and ready` : 'UTF-8 CSV files'}
          </span>
          <input type="file" accept=".csv" onChange={handleFile} className="hidden" />
        </label>

        {result && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
            Imported <strong>{result.imported}</strong> records ({result.skipped} skipped).
          </div>
        )}

        <div className="flex justify-end gap-2.5">
          <button
            onClick={() => navigate(cfg.backTo)}
            className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={handleImport}
            disabled={rows.length === 0 || importing}
            className="px-5 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] disabled:opacity-50 text-white text-sm font-semibold"
          >
            {importing ? 'Importing…' : `Import ${rows.length || ''} rows`}
          </button>
        </div>
      </div>
    </div>
  );
}
