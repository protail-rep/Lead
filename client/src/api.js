const TOKEN_KEY = 'protail_lms_token';
const USER_KEY = 'protail_lms_user';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getCachedUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCachedUser(user) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {}
}

export async function api(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'x-session-token': token } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(path, { ...options, headers });
  if (res.status === 401) {
    setToken('');
    setCachedUser(null);
    window.dispatchEvent(new CustomEvent('protail:unauthorized'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.detail || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export function formatINR(val) {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (isNaN(num)) return '—';
  return '₹' + num.toLocaleString('en-IN');
}

export function formatLakh(val) {
  const num = Number(val) || 0;
  if (num === 0) return '₹0';
  const lakhs = num / 100000;
  if (lakhs >= 10) return `₹${Math.round(lakhs)} L`;
  return `₹${lakhs.toFixed(1).replace(/\.0$/, '')} L`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function isOverdue(reminderDate, status) {
  if (!reminderDate || status !== 'OPEN') return false;
  const d = new Date(reminderDate);
  return !isNaN(d.getTime()) && d.getTime() < Date.now();
}

export function isSameLocalDay(iso) {
  if (!iso) return false;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function formatRespectfulName(name) {
  const clean = (name || '').trim();
  if (!clean) return 'there';
  if (/^(mr|ms|mrs|miss|dr)\.?\s/i.test(clean)) return clean;
  return `Mr./Ms. ${clean}`;
}

export const PRIORITIES = ['Hot', 'Warm', 'Cold'];

export const CALL_OUTCOMES = [
  'Connected',
  'No Answer',
  'Call Back Later',
  'Switched Off',
  'Wrong Number',
];

export const DEFAULT_PRODUCT_CATEGORIES = {
  Television: ['OLED TV', 'QNED TV', 'NANO TV', 'LED TV'],
  Refrigerator: ['SideBySide', 'Double Door', 'Single Door', 'Bottom Freezer'],
  'Air Conditioner': ['Split AC', 'Cassette AC', 'Window AC'],
  'Washing Machine': ['Front Load', 'Top Load', 'Washer Dryer'],
  Microwave: ['Convection', 'Solo', 'Grill'],
  Dishwasher: ['Standard Dishwasher'],
  Audio: ['Soundbar', 'Party Speaker', 'AUDIO'],
  Monitor: ['Gaming Monitor', 'Office Monitor'],
  'Multi Products': ['MULTI PRODUCTS'],
};

export const DEFAULT_WA_TEMPLATES = [
  {
    name: 'Follow-up Greeting',
    body: 'Hello {name}, {greeting}! This is {sender} from Protail LG Best Shop ({store}). Following up on your {product} enquiry — how can I assist you today?',
  },
  {
    name: 'Store Visit & Timings',
    body: 'Hello {name}, {greeting}! We would love to welcome you to Protail LG Best Shop ({store}) for a live demo of the {product}. Our store is open {timings}.{location} Let me know when you plan to visit!',
  },
  {
    name: 'Offer & EMI Info',
    body: 'Hello {name}, {greeting}! This is {sender} from Protail LG Best Shop ({store}). We have special cashback & easy EMI offers on {product} right now. Would you like me to share the best price?',
  },
  {
    name: 'Quote Follow-up',
    body: 'Hello {name}, {greeting}! Checking in regarding the {product} quote from Protail LG Best Shop ({store}). Please let me know if you have any questions or would like to proceed.',
  },
];

export function renderWaTemplate(templateBody, vars) {
  const loc = vars.location ? ` Location: ${vars.location}` : '';
  return String(templateBody || '')
    .replace(/\{name\}/gi, vars.name || 'there')
    .replace(/\{greeting\}/gi, vars.greeting || 'Good day')
    .replace(/\{sender\}/gi, vars.sender || 'our team')
    .replace(/\{store\}/gi, vars.store || 'Protail')
    .replace(/\{product\}/gi, vars.product || 'product')
    .replace(/\{timings\}/gi, vars.timings || '10:30 AM – 9:00 PM')
    .replace(/\{location\}/gi, loc);
}

export const LOSS_REASONS = [
  'Price / Competitor Offer',
  'Bought Elsewhere',
  'Budget Constraint',
  'Postponed Purchase',
  'Out of Stock / Model Unavailable',
  'Not Reachable / No Response',
  'Duplicate / Invalid Enquiry',
  'Other',
];

export function formatPhoneForDial(mobile) {
  const raw = String(mobile || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (raw.startsWith('+')) return `+${digits}`;
  if (digits.startsWith('00') && digits.length > 6) return `+${digits.slice(2)}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

export function getWhatsAppUrl(mobile, message) {
  const dial = formatPhoneForDial(mobile);
  const phone = dial.replace(/^\+/, '');
  const encodedText = encodeURIComponent(message || '');
  const webUrl = `https://wa.me/${phone}?text=${encodedText}`;

  if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) {
    const fallback = encodeURIComponent(webUrl);
    return `intent://send?phone=${phone}&text=${encodedText}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${fallback};end`;
  }
  return webUrl;
}

export function parseCsvText(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

export function downloadCsv(filename, headers, sampleRow) {
  const csv = [headers.join(','), sampleRow.join(',')].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
