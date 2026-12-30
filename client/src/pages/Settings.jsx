import React, { useEffect, useState } from 'react';
import { api, formatDateTime, DEFAULT_WA_TEMPLATES, DEFAULT_PRODUCT_CATEGORIES } from '../api';
import { Eye, EyeOff, X, Plus, Download, CheckCircle2, Pencil, Copy, RefreshCw, ExternalLink } from 'lucide-react';

export default function Settings() {
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  const [wa, setWa] = useState({ enabled: false, api_url: '', instance_id: '', access_token: '' });
  const [showToken, setShowToken] = useState(false);
  const [testGroupId, setTestGroupId] = useState('');
  const [testMessage, setTestMessage] = useState('Test message from Protail LMS');
  const [testStatus, setTestStatus] = useState(null);
  const [digest, setDigest] = useState({ enabled: false, time: '09:30', last_sent_date: '' });
  const [digestResults, setDigestResults] = useState(null);
  const [templates, setTemplates] = useState(DEFAULT_WA_TEMPLATES);
  const [newTplName, setNewTplName] = useState('');
  const [newTplBody, setNewTplBody] = useState('');
  const [editingTplIdx, setEditingTplIdx] = useState(null);
  const [editTplName, setEditTplName] = useState('');
  const [editTplBody, setEditTplBody] = useState('');

  const [sources, setSources] = useState([]);
  const [newSource, setNewSource] = useState('');

  const [products, setProducts] = useState([]);
  const [newProduct, setNewProduct] = useState('');
  const [prodCategories, setProdCategories] = useState(DEFAULT_PRODUCT_CATEGORIES);
  const [newCatName, setNewCatName] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [selectedCat, setSelectedCat] = useState(Object.keys(DEFAULT_PRODUCT_CATEGORIES)[0]);

  const [backups, setBackups] = useState({
    scheduled: true,
    daily_time: '02:00',
    encryption: false,
    gdrive_webhook_url: '',
    gdrive_folder_id: '',
  });
  const [backupHistory, setBackupHistory] = useState([]);

  const [sheets, setSheets] = useState({
    enabled: false,
    sheet_id: '',
    tab_name: 'Leads',
    service_account_json: '',
  });
  const [quickLead, setQuickLead] = useState({
    enabled: true,
    secret: '',
    default_source: 'Direct / Boss',
  });

  useEffect(() => {
    api('/api/settings')
      .then((data) => {
        if (data.whatsapp_api) setWa(data.whatsapp_api);
        if (data.whatsapp_digest) setDigest(data.whatsapp_digest);
        if (data.quick_lead) setQuickLead(data.quick_lead);
        if (Array.isArray(data.whatsapp_templates) && data.whatsapp_templates.length > 0) {
          setTemplates(data.whatsapp_templates);
        }
        if (data.lead_sources) setSources(data.lead_sources);
        if (data.product_types) setProducts(data.product_types);
        if (data.product_categories && Object.keys(data.product_categories).length > 0) {
          setProdCategories(data.product_categories);
          setSelectedCat(Object.keys(data.product_categories)[0]);
        }
        if (data.backups) setBackups(data.backups);
        if (data.google_sheets) setSheets(data.google_sheets);
        if (data.backup_history) setBackupHistory(data.backup_history);
      })
      .finally(() => setLoading(false));
  }, []);

  function notify(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  }

  async function saveKey(key, payload, label) {
    await api(`/api/settings/${key}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    notify(`${label} saved.`);
  }

  async function runBackupNow() {
    const rec = await api('/api/settings/backup-now', { method: 'POST' });
    setBackupHistory((prev) => [rec, ...prev]);
    notify('Backup completed.');
  }

  async function sendTestWhatsApp(e) {
    e.preventDefault();
    setTestStatus(null);
    try {
      const res = await api('/api/settings/whatsapp-test', {
        method: 'POST',
        body: JSON.stringify({ group_id: testGroupId, message: testMessage }),
      });
      setTestStatus({ ok: true, msg: 'Test message sent: ' + (res.response || 'OK') });
    } catch (err) {
      setTestStatus({ ok: false, msg: err.message });
    }
  }

  async function sendDigestNow() {
    setDigestResults(null);
    const res = await api('/api/settings/whatsapp-digest-now', { method: 'POST' });
    setDigestResults(res.results || []);
  }

  if (loading) return <div className="text-sm text-slate-500 py-12">Loading settings…</div>;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
          Configuration
        </div>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage integrations and app-wide preferences.
        </p>
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 text-white px-4 py-3 text-sm font-medium shadow-lg">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Quick-Lead Link (No-Login Mobile Form) */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#C40030]">
              Mobile Shortcut
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Quick-Lead Link (No Login Required)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Share this private link with your boss to bookmark on their phone for instant lead entry.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={quickLead.enabled}
              onChange={(e) => setQuickLead({ ...quickLead, enabled: e.target.checked })}
              className="rounded border-slate-300 text-[#C40030] focus:ring-[#C40030]"
            />
            <span>Enabled</span>
          </label>
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="font-mono text-xs text-slate-700 break-all">
            {`${window.location.origin}/quick-lead?key=${quickLead.secret}`}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(
                  `${window.location.origin}/quick-lead?key=${quickLead.secret}`
                );
                notify('Quick-Lead link copied');
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
            <a
              href={`/quick-lead?key=${quickLead.secret}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open</span>
            </a>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Default Lead Source
            </label>
            <input
              type="text"
              value={quickLead.default_source || ''}
              onChange={(e) => setQuickLead({ ...quickLead, default_source: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                const newSecret = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 8);
                setQuickLead({ ...quickLead, secret: newSecret });
              }}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>New Key</span>
            </button>
            <button
              type="button"
              onClick={() => saveKey('quick_lead', quickLead, 'Quick-Lead settings')}
              className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
            >
              Save
            </button>
          </div>
        </div>
      </section>

      {/* WhatsApp API */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#C40030]">
              Integration
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">WhatsApp API</h2>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={wa.enabled}
              onChange={(e) => setWa({ ...wa, enabled: e.target.checked })}
              className="rounded border-slate-300 text-[#C40030] focus:ring-[#C40030]"
            />
            <span>Enabled</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">API URL</label>
            <input
              type="text"
              value={wa.api_url}
              onChange={(e) => setWa({ ...wa, api_url: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-[#C40030] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Instance ID</label>
            <input
              type="text"
              value={wa.instance_id}
              onChange={(e) => setWa({ ...wa, instance_id: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-[#C40030] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Access Token</label>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={wa.access_token}
                onChange={(e) => setWa({ ...wa, access_token: e.target.value })}
                className="w-full rounded-lg border border-slate-300 pl-3 pr-9 py-2 text-sm font-mono focus:border-[#C40030] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            onClick={() => saveKey('whatsapp_api', wa, 'WhatsApp API settings')}
            className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
          >
            Save settings
          </button>
        </div>

        <form onSubmit={sendTestWhatsApp} className="pt-4 border-t border-slate-100 space-y-3">
          <div className="text-xs font-bold tracking-wider uppercase text-slate-500">
            Diagnostic · Send Test Message
          </div>
          {testStatus && (
            <div
              className={`rounded-lg px-3 py-2 text-xs border ${
                testStatus.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {testStatus.msg}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              type="text"
              placeholder="Group ID (e.g. 120363425608202007@g.us)"
              value={testGroupId}
              onChange={(e) => setTestGroupId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-[#C40030] focus:outline-none"
            />
            <input
              required
              type="text"
              placeholder="Message"
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              Send test
            </button>
          </div>
        </form>
      </section>

      {/* Morning WhatsApp Follow-up Digest */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#C40030]">
              Automation
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Morning WhatsApp Follow-up Digest
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sends each store&apos;s WhatsApp group a daily summary of overdue and today&apos;s follow-ups.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={digest.enabled}
              onChange={(e) => setDigest({ ...digest, enabled: e.target.checked })}
              className="rounded border-slate-300 text-[#C40030] focus:ring-[#C40030]"
            />
            <span>Enabled</span>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Daily send time (Asia/Kolkata)
            </label>
            <input
              type="time"
              value={digest.time}
              onChange={(e) => setDigest({ ...digest, time: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={sendDigestNow}
              className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              Send digest now
            </button>
            <button
              type="button"
              onClick={() => saveKey('whatsapp_digest', digest, 'Morning digest settings')}
              className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
            >
              Save
            </button>
          </div>
        </div>

        {digestResults && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1 text-xs">
            {digestResults.length === 0 ? (
              <div className="text-slate-500">No active stores with a WhatsApp Group ID.</div>
            ) : (
              digestResults.map((r, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">{r.store}</span>
                  <span className={r.sent ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                    {r.sent ? 'Sent' : r.reason}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* WhatsApp Quick-Reply Templates */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#C40030]">
              Messaging
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              WhatsApp Quick-Reply Templates
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Placeholders: <span className="font-mono">{'{name}'}</span>,{' '}
              <span className="font-mono">{'{greeting}'}</span>,{' '}
              <span className="font-mono">{'{sender}'}</span>,{' '}
              <span className="font-mono">{'{store}'}</span>,{' '}
              <span className="font-mono">{'{product}'}</span>,{' '}
              <span className="font-mono">{'{timings}'}</span>,{' '}
              <span className="font-mono">{'{location}'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => saveKey('whatsapp_templates', templates, 'WhatsApp templates')}
            className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
          >
            Save templates
          </button>
        </div>

        <div className="space-y-2.5">
          {templates.map((t, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
            >
              {editingTplIdx === idx ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={editTplName}
                    onChange={(e) => setEditTplName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold focus:border-[#C40030] focus:outline-none"
                  />
                  <textarea
                    rows={3}
                    value={editTplBody}
                    onChange={(e) => setEditTplBody(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-[#C40030] focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingTplIdx(null)}
                      className="px-3 py-1 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-600"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!editTplName.trim() || !editTplBody.trim()) return;
                        const next = templates.map((item, i) =>
                          i === idx
                            ? { name: editTplName.trim(), body: editTplBody.trim() }
                            : item
                        );
                        setTemplates(next);
                        setEditingTplIdx(null);
                      }}
                      className="px-3 py-1 rounded-md bg-[#C40030] text-white text-xs font-semibold"
                    >
                      Update
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800">{t.name}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{t.body}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTplIdx(idx);
                        setEditTplName(t.name);
                        setEditTplBody(t.body);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-800"
                      title="Edit template"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTemplates(templates.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      title="Delete template"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <input
            type="text"
            placeholder="Template name (e.g. Festive Offer)"
            value={newTplName}
            onChange={(e) => setNewTplName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
          />
          <textarea
            rows={2}
            placeholder="Template message using {name}, {greeting}, {sender}, {store}, {product}…"
            value={newTplBody}
            onChange={(e) => setNewTplBody(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                if (!newTplName.trim() || !newTplBody.trim()) return;
                setTemplates([...templates, { name: newTplName.trim(), body: newTplBody.trim() }]);
                setNewTplName('');
                setNewTplBody('');
              }}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add template</span>
            </button>
          </div>
        </div>
      </section>

      {/* Lead Sources */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div>
          <div className="text-[11px] font-semibold tracking-wider uppercase text-[#C40030]">
            Pipeline
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900">Lead Sources</h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {sources.map((src) => (
            <span
              key={src}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700"
            >
              <span>{src}</span>
              <button
                onClick={() => setSources(sources.filter((s) => s !== src))}
                className="text-slate-400 hover:text-rose-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Add lead source…"
            value={newSource}
            onChange={(e) => setNewSource(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (newSource.trim() && !sources.includes(newSource.trim())) {
                setSources([...sources, newSource.trim()]);
                setNewSource('');
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
          <button
            onClick={() => saveKey('lead_sources', sources, 'Lead sources')}
            className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
          >
            Save sources
          </button>
        </div>
      </section>

      {/* Product Categories (Main & Subcategory) */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#C40030]">
              Catalogue
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Product Categories &amp; Subcategories
            </h2>
          </div>
          <button
            type="button"
            onClick={() => saveKey('product_categories', prodCategories, 'Product categories')}
            className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
          >
            Save categories
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {Object.keys(prodCategories).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCat(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                selectedCat === cat
                  ? 'bg-[#C40030] text-white border-[#C40030]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {cat} ({(prodCategories[cat] || []).length})
            </button>
          ))}
        </div>

        {selectedCat && prodCategories[selectedCat] && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                Subcategories under &ldquo;{selectedCat}&rdquo;
              </span>
              {Object.keys(prodCategories).length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...prodCategories };
                    delete next[selectedCat];
                    setProdCategories(next);
                    setSelectedCat(Object.keys(next)[0]);
                  }}
                  className="text-xs text-rose-600 hover:underline font-semibold"
                >
                  Delete category
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {prodCategories[selectedCat].map((sub) => (
                <span
                  key={sub}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200 text-xs font-medium text-slate-700"
                >
                  <span>{sub}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProdCategories({
                        ...prodCategories,
                        [selectedCat]: prodCategories[selectedCat].filter((s) => s !== sub),
                      })
                    }
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder={`Add subcategory to ${selectedCat}…`}
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-[#C40030] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const s = newSubName.trim();
                  if (!s || prodCategories[selectedCat].includes(s)) return;
                  setProdCategories({
                    ...prodCategories,
                    [selectedCat]: [...prodCategories[selectedCat], s],
                  });
                  setNewSubName('');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add subcategory</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex gap-2 pt-2 border-t border-slate-100">
          <input
            type="text"
            placeholder="New main category (e.g. Water Purifier)…"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              const c = newCatName.trim();
              if (!c || prodCategories[c]) return;
              setProdCategories({ ...prodCategories, [c]: [c] });
              setSelectedCat(c);
              setNewCatName('');
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add category</span>
          </button>
        </div>
      </section>

      {/* Product Types */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div>
          <div className="text-[11px] font-semibold tracking-wider uppercase text-[#C40030]">
            Catalogue
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900">Product Types</h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {products.map((prod) => (
            <span
              key={prod}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700"
            >
              <span>{prod}</span>
              <button
                onClick={() => setProducts(products.filter((p) => p !== prod))}
                className="text-slate-400 hover:text-rose-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Add product type…"
            value={newProduct}
            onChange={(e) => setNewProduct(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (newProduct.trim() && !products.includes(newProduct.trim())) {
                setProducts([...products, newProduct.trim()]);
                setNewProduct('');
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
          <button
            onClick={() => saveKey('product_types', products, 'Product types')}
            className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
          >
            Save product types
          </button>
        </div>
      </section>

      {/* Automated Backups */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#C40030]">
              Data Safety
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">Automated Backups</h2>
          </div>
          <div className="flex gap-2">
            <button
              onClick={runBackupNow}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Backup now
            </button>
            <button
              onClick={() => saveKey('backups', backups, 'Backup preferences')}
              className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
            >
              Save
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={backups.scheduled}
              onChange={(e) => setBackups({ ...backups, scheduled: e.target.checked })}
              className="rounded border-slate-300 text-[#C40030] focus:ring-[#C40030]"
            />
            <span>Scheduled daily backup</span>
          </label>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Daily time (Asia/Kolkata)
            </label>
            <input
              type="time"
              value={backups.daily_time}
              onChange={(e) => setBackups({ ...backups, daily_time: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Google Drive Apps Script Webhook URL
            </label>
            <input
              type="url"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={backups.gdrive_webhook_url || ''}
              onChange={(e) => setBackups({ ...backups, gdrive_webhook_url: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-[#C40030] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Google Drive Folder ID (optional)
            </label>
            <input
              type="text"
              placeholder="Leave empty to save in Drive root, or paste Folder ID"
              value={backups.gdrive_folder_id || ''}
              onChange={(e) => setBackups({ ...backups, gdrive_folder_id: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-[#C40030] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-600 mb-2">Recent backups</div>
          {backupHistory.length === 0 ? (
            <p className="text-xs text-slate-400">
              No backups yet. Click &ldquo;Backup now&rdquo; to generate a local JSON.gz and CSV
              snapshot.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                    <th className="text-left px-3 py-2">When</th>
                    <th className="text-left px-3 py-2">Status</th>
                    <th className="text-left px-3 py-2">Size</th>
                    <th className="text-left px-3 py-2">Files</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {backupHistory.map((b) => (
                    <tr key={b.id}>
                      <td className="px-3 py-2 text-slate-700">{formatDateTime(b.created_at)}</td>
                      <td className="px-3 py-2 text-emerald-700 font-semibold">{b.status}</td>
                      <td className="px-3 py-2 font-mono text-slate-600">
                        {(b.size_bytes / 1024).toFixed(1)} KB
                      </td>
                      <td className="px-3 py-2 flex gap-2">
                        <a
                          href={`/api/backups/download/${b.filename_json}`}
                          className="inline-flex items-center gap-1 text-[#C40030] hover:underline font-semibold"
                        >
                          <Download className="w-3 h-3" /> JSON.gz
                        </a>
                        <a
                          href={`/api/backups/download/${b.filename_csv}`}
                          className="inline-flex items-center gap-1 text-slate-700 hover:underline font-semibold"
                        >
                          <Download className="w-3 h-3" /> CSV
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Google Sheets Sync */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#C40030]">
              Integration
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">Google Sheets Sync</h2>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={sheets.enabled}
              onChange={(e) => setSheets({ ...sheets, enabled: e.target.checked })}
              className="rounded border-slate-300 text-[#C40030] focus:ring-[#C40030]"
            />
            <span>Enabled</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Google Sheet ID
            </label>
            <input
              type="text"
              value={sheets.sheet_id}
              onChange={(e) => setSheets({ ...sheets, sheet_id: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-[#C40030] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tab / worksheet name
            </label>
            <input
              type="text"
              value={sheets.tab_name}
              onChange={(e) => setSheets({ ...sheets, tab_name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#C40030] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            onClick={() => saveKey('google_sheets', sheets, 'Google Sheets settings')}
            className="px-4 py-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] text-white text-xs font-semibold"
          >
            Save
          </button>
        </div>
      </section>
    </div>
  );
}
