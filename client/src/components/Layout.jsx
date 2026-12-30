import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { api } from '../api';
import {
  LayoutDashboard,
  Users as UsersIcon,
  Store,
  UserCheck,
  Settings,
  LogOut,
  Menu,
  X,
  Trash2,
  Bell,
  BellOff,
} from 'lucide-react';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

async function subscribeToWebPush() {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    const { publicKey } = await api('/api/push/public-key');
    if (!publicKey) return;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    await api('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription: sub }),
    });
  } catch {}
}

function playLeadRingtone(durationMs = 5000) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return () => {};
    const ctx = new AudioCtx();
    let stopped = false;

    const ringOnce = () => {
      if (stopped) return;
      const now = ctx.currentTime;
      const playTone = (freq, start, dur) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur);
      };
      playTone(880, now, 0.2);
      playTone(1174.66, now + 0.22, 0.3);
    };

    ringOnce();
    const interval = setInterval(ringOnce, 900);
    const timeout = setTimeout(() => {
      stopped = true;
      clearInterval(interval);
      ctx.close().catch(() => {});
    }, durationMs);

    return () => {
      stopped = true;
      clearInterval(interval);
      clearTimeout(timeout);
      ctx.close().catch(() => {});
    };
  } catch {
    return () => {};
  }
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/leads', label: 'Leads', icon: UserCheck },
  { to: '/stores', label: 'Stores', icon: Store, superAdminOnly: true },
  { to: '/users', label: 'Users', icon: UsersIcon, superAdminOnly: true },
  { to: '/deleted-leads', label: 'Deleted Leads', icon: Trash2, superAdminOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings, superAdminOnly: true },
];

export default function Layout({ user, onLogout, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(
    () => localStorage.getItem('protail_sound_alerts') !== 'off'
  );
  const [newLeadAlert, setNewLeadAlert] = useState(null);
  const [supportAlert, setSupportAlert] = useState(null);
  const [unattendedAlert, setUnattendedAlert] = useState(null);
  const lastSeenIdRef = useRef(null);
  const lastSeenSupportKeyRef = useRef(undefined);
  const lastUnattendedRingRef = useRef(0);
  const stopRingRef = useRef(() => {});
  const appVersionRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (soundEnabled) subscribeToWebPush();
  }, [soundEnabled]);

  // Auto-check every 5 minutes for a new deployed code version and reload safely
  useEffect(() => {
    const checkVersion = async () => {
      try {
        const res = await fetch('/api/health');
        if (!res.ok) return;
        const data = await res.json();
        if (!data?.version) return;
        if (appVersionRef.current === null) {
          appVersionRef.current = data.version;
          return;
        }
        if (data.version !== appVersionRef.current) {
          const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
          const hasModal = Boolean(document.querySelector('.fixed.inset-0'));
          if (!isTyping && !hasModal) {
            window.location.reload();
          }
        }
      } catch {}
    };

    checkVersion();
    const versionTimer = setInterval(checkVersion, 5 * 60 * 1000);
    return () => clearInterval(versionTimer);
  }, []);

  useEffect(() => {
    const onPlayChime = () => {
      if (!soundEnabled) return;
      stopRingRef.current();
      stopRingRef.current = playLeadRingtone(1800);
    };
    window.addEventListener('protail:play-chime', onPlayChime);
    return () => window.removeEventListener('protail:play-chime', onPlayChime);
  }, [soundEnabled]);

  useEffect(() => {
    let active = true;
    const checkLatest = async () => {
      try {
        const latest = await api('/api/leads/latest');
        if (!active || !latest) return;
        if (latest.id) {
          if (lastSeenIdRef.current === null) {
            lastSeenIdRef.current = latest.id;
          } else if (latest.id !== lastSeenIdRef.current) {
            lastSeenIdRef.current = latest.id;
            if (soundEnabled) {
              stopRingRef.current();
              stopRingRef.current = playLeadRingtone(5000);
            }
            setNewLeadAlert(latest);
          }
        }
        const supKey = latest.latestSupportEvent?.key || '';
        if (lastSeenSupportKeyRef.current === undefined) {
          lastSeenSupportKeyRef.current = supKey;
        } else if (supKey && supKey !== lastSeenSupportKeyRef.current) {
          lastSeenSupportKeyRef.current = supKey;
          if (soundEnabled) {
            stopRingRef.current();
            stopRingRef.current = playLeadRingtone(5000);
          }
          setSupportAlert(latest.latestSupportEvent);
        }

        const unatt = latest.unattendedOver5m;
        if (unatt && unatt.count > 0) {
          setUnattendedAlert(unatt);
          if (Date.now() - lastUnattendedRingRef.current >= 5 * 60 * 1000) {
            lastUnattendedRingRef.current = Date.now();
            if (soundEnabled) {
              stopRingRef.current();
              stopRingRef.current = playLeadRingtone(5000);
            }
          }
        } else {
          setUnattendedAlert(null);
          lastUnattendedRingRef.current = 0;
        }
      } catch {}
    };

    checkLatest();
    const timer = setInterval(checkLatest, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [soundEnabled]);

  async function toggleSoundAlerts() {
    const next = !soundEnabled;
    setSoundEnabled(next);
    localStorage.setItem('protail_sound_alerts', next ? 'on' : 'off');
    if (next) {
      stopRingRef.current();
      stopRingRef.current = playLeadRingtone(1200);
      if (typeof Notification !== 'undefined') {
        if (Notification.permission === 'default') {
          await Notification.requestPermission().catch(() => {});
        }
        await subscribeToWebPush();
      }
    }
  }

  const initial = (user?.name || 'R').charAt(0).toUpperCase();
  const isSuperAdmin = user?.role === 'Super Admin';
  const visibleNav = NAV_ITEMS.filter((item) => !item.superAdminOnly || isSuperAdmin);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200 w-64">
      <div>
        {/* Brand */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <div className="font-display text-xl font-extrabold tracking-tight">
              <span className="text-[#C40030]">Protail</span>{' '}
              <span className="text-slate-900">LMS</span>
            </div>
            <div className="text-[10px] font-semibold tracking-[0.18em] text-slate-400 uppercase mt-0.5">
              Lead Management
            </div>
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <div className="px-3 pt-6">
          <div className="px-3 mb-2 text-[10px] font-semibold tracking-[0.16em] text-slate-400 uppercase">
            Workspace
          </div>
          <nav className="space-y-1">
            {visibleNav.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#FFF1F3] text-[#C40030] font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[#C40030]" />
                    )}
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </>
                )}
              </NavLink>
            ))}
            <button
              onClick={toggleSoundAlerts}
              className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <span className="flex items-center gap-3">
                {soundEnabled ? (
                  <Bell className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <BellOff className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span>Sound Alerts</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  soundEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {soundEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
            <button
              onClick={() => {
                onLogout();
                navigate('/');
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-[#C40030] transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Sign out</span>
            </button>
          </nav>
        </div>
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-slate-100">
        <div className="flex items-center gap-3 px-2 py-1">
          <div className="w-9 h-9 rounded-full bg-[#FFF1F3] text-[#C40030] font-display font-bold flex items-center justify-center text-sm shrink-0">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900 truncate">{user?.name}</div>
            <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase truncate">
              {user?.role}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:sticky lg:top-0 lg:h-screen shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3 flex items-center justify-between">
          <div className="font-display text-lg font-extrabold">
            <span className="text-[#C40030]">Protail</span>{' '}
            <span className="text-slate-900">LMS</span>
          </div>
          <button
            onClick={() => setMobileOpen(true)}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <Menu className="w-5 h-5" />
          </button>
        </header>
        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {newLeadAlert && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm bg-slate-950 text-white rounded-2xl shadow-xl border border-slate-800 p-4 flex items-start gap-3">
          <div className="p-2 rounded-xl bg-[#C40030] text-white shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
              New Lead Alert
            </div>
            <div className="text-sm font-bold truncate mt-0.5">
              {newLeadAlert.customer_name || newLeadAlert.customer_mobile}
            </div>
            <div className="text-xs text-slate-300 truncate">
              {newLeadAlert.product} · {newLeadAlert.store_name || 'Store'}
            </div>
            <div className="mt-2 flex items-center gap-3">
              <button
                onClick={() => {
                  stopRingRef.current();
                  const leadId = newLeadAlert.id;
                  setNewLeadAlert(null);
                  navigate(`/leads/${leadId}`);
                }}
                className="text-xs font-semibold text-emerald-400 hover:underline"
              >
                Open lead →
              </button>
              <button
                onClick={() => {
                  stopRingRef.current();
                  setNewLeadAlert(null);
                }}
                className="text-xs text-slate-400 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {supportAlert && (
        <div
          className={`fixed bottom-4 left-4 sm:left-auto ${
            newLeadAlert ? 'sm:bottom-36' : 'sm:bottom-4'
          } sm:right-4 z-50 max-w-sm bg-slate-950 text-white rounded-2xl shadow-xl border p-4 flex items-start gap-3 ${
            supportAlert.kind === 'resolved' ? 'border-emerald-500/60' : 'border-amber-500/60'
          }`}
        >
          <div
            className={`p-2 rounded-xl text-white shrink-0 ${
              supportAlert.kind === 'resolved' ? 'bg-emerald-600' : 'bg-amber-600'
            }`}
          >
            <Bell className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div
              className={`text-[10px] font-bold uppercase tracking-wider ${
                supportAlert.kind === 'resolved' ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {supportAlert.kind === 'resolved' ? 'ASM Support Resolved' : 'ASM Support Needed'}
            </div>
            <div className="text-sm font-bold truncate mt-0.5">
              {supportAlert.customer_name || supportAlert.customer_mobile} ·{' '}
              {supportAlert.store_name || 'Store'}
            </div>
            <div className="text-xs text-slate-300 line-clamp-2">
              {supportAlert.type}: {supportAlert.note}
            </div>
            <div className="mt-2 flex items-center gap-3">
              <button
                onClick={() => {
                  stopRingRef.current();
                  const leadId = supportAlert.id;
                  setSupportAlert(null);
                  navigate(`/leads/${leadId}`);
                }}
                className="text-xs font-semibold text-emerald-400 hover:underline"
              >
                Open lead →
              </button>
              <button
                onClick={() => {
                  stopRingRef.current();
                  setSupportAlert(null);
                }}
                className="text-xs text-slate-400 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {unattendedAlert && (
        <div className="fixed bottom-4 left-4 z-50 max-w-sm bg-rose-950 text-white rounded-2xl shadow-xl border border-rose-500/70 p-4 flex items-start gap-3">
          <div className="p-2 rounded-xl bg-rose-600 text-white shrink-0 animate-pulse">
            <Bell className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
              Unattended Lead (&gt;5 mins) · {unattendedAlert.count} pending
            </div>
            <div className="text-sm font-bold truncate mt-0.5">
              {unattendedAlert.oldestName}
            </div>
            <div className="text-xs text-rose-100 truncate">
              {unattendedAlert.oldestProduct} · {unattendedAlert.storeName}
            </div>
            <div className="mt-2 flex items-center gap-3">
              <button
                onClick={() => {
                  stopRingRef.current();
                  const leadId = unattendedAlert.oldestId;
                  navigate(`/leads/${leadId}`);
                }}
                className="text-xs font-semibold text-emerald-300 hover:underline"
              >
                Attend now →
              </button>
              <button
                onClick={() => {
                  stopRingRef.current();
                  lastUnattendedRingRef.current = Date.now();
                  setUnattendedAlert(null);
                }}
                className="text-xs text-rose-300 hover:text-white"
              >
                Snooze 5m
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
