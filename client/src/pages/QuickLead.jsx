import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_PRODUCT_CATEGORIES, PRIORITIES } from '../api';
import { CheckCircle2, PlusCircle, Send } from 'lucide-react';

export default function QuickLead() {
  const [searchParams] = useSearchParams();
  const key = searchParams.get('key') || '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stores, setStores] = useState([]);
  const [users, setUsers] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_PRODUCT_CATEGORIES);
  const [sources, setSources] = useState([]);

  const defaultCat = Object.keys(DEFAULT_PRODUCT_CATEGORIES)[0];
  const defaultSub = DEFAULT_PRODUCT_CATEGORIES[defaultCat][0];

  const [selectedCat, setSelectedCat] = useState(defaultCat);
  const [selectedSub, setSelectedSub] = useState(defaultSub);
  const [form, setForm] = useState({
    customer_mobile: '',
    customer_name: '',
    store_id: '',
    assigned_to: '',
    source: 'Direct / Boss',
    priority: 'Hot',
    approx_value: '',
    remarks: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!key) {
      setError('Missing Quick-Lead access key in URL.');
      setLoading(false);
      return;
    }
    fetch(`/api/public/quick-lead/meta?key=${encodeURIComponent(key)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || 'Invalid Quick-Lead link.');
        setStores(data.stores || []);
        setUsers(data.users || []);
        const cats =
          data.product_categories && Object.keys(data.product_categories).length > 0
            ? data.product_categories
            : DEFAULT_PRODUCT_CATEGORIES;
        setCategories(cats);
        const firstCat = Object.keys(cats)[0];
        const firstSub = cats[firstCat]?.[0] || '';
        setSelectedCat(firstCat);
        setSelectedSub(firstSub);
        setSources(data.lead_sources || []);
        setForm((f) => ({
          ...f,
          store_id: data.stores?.[0]?.id || '',
          source: data.default_source || 'Direct / Boss',
        }));
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [key]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const product = selectedSub ? `${selectedCat} - ${selectedSub}` : selectedCat;
      const res = await fetch('/api/public/quick-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key,
          ...form,
          product,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to submit lead.');
      setSubmitted(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function resetForNext() {
    setSubmitted(false);
    setForm((f) => ({
      ...f,
      customer_mobile: '',
      customer_name: '',
      assigned_to: '',
      approx_value: '',
      remarks: '',
      priority: 'Hot',
    }));
  }

  const storeExecs = users.filter((u) => !form.store_id || u.store_id === form.store_id);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:py-10 flex items-start justify-center">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-slate-950 text-white px-6 py-5">
          <div className="font-display text-xl font-extrabold tracking-tight">
            <span className="text-[#C40030]">Protail</span> LMS
          </div>
          <div className="text-[11px] font-semibold tracking-[0.18em] text-slate-400 uppercase mt-0.5">
            Instant Lead Entry
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading form…</div>
        ) : error && stores.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <div className="text-sm font-semibold text-rose-600">{error}</div>
            <p className="text-xs text-slate-500">
              Ask your Super Admin for a valid Quick-Lead link from Settings.
            </p>
          </div>
        ) : submitted ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">Lead Submitted!</h2>
              <p className="text-xs text-slate-500 mt-1">
                Saved to pipeline and store WhatsApp alert triggered.
              </p>
            </div>
            <button
              type="button"
              onClick={resetForNext}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#C40030] hover:bg-[#9E0025] text-white text-sm font-semibold"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Add Another Lead</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
            {error && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Customer Mobile *
              </label>
              <input
                required
                type="tel"
                placeholder="e.g. 9876543210 or +91..."
                value={form.customer_mobile}
                onChange={(e) => setForm({ ...form, customer_mobile: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-base focus:border-[#C40030] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Customer Name
              </label>
              <input
                type="text"
                placeholder="Optional"
                value={form.customer_name}
                onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-[#C40030] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category *
                </label>
                <select
                  value={selectedCat}
                  onChange={(e) => {
                    const cat = e.target.value;
                    setSelectedCat(cat);
                    setSelectedSub(categories[cat]?.[0] || '');
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                >
                  {Object.keys(categories).map((cat) => (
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
                  value={selectedSub}
                  onChange={(e) => setSelectedSub(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                >
                  {(categories[selectedCat] || []).map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Store *</label>
              <select
                required
                value={form.store_id}
                onChange={(e) => setForm({ ...form, store_id: e.target.value, assigned_to: '' })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-[#C40030] focus:outline-none"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Executive
                </label>
                <select
                  value={form.assigned_to}
                  onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-[#C40030] focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {storeExecs.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Approx Value (₹)
                </label>
                <input
                  type="number"
                  placeholder="Optional"
                  value={form.approx_value}
                  onChange={(e) => setForm({ ...form, approx_value: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#C40030] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Priority</label>
              <div className="grid grid-cols-3 gap-2">
                {PRIORITIES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setForm({ ...form, priority: p })}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      form.priority === p
                        ? p === 'Hot'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : p === 'Warm'
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {p === 'Hot' ? '🔥 Hot' : p}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
              <textarea
                rows={2}
                placeholder="Model, budget, or call notes…"
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#C40030] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-[#C40030] hover:bg-[#9E0025] disabled:opacity-50 text-white font-semibold text-base transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Submitting…' : 'Submit Lead'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
