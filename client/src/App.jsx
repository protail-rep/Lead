import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { api, getToken, setToken, getCachedUser, setCachedUser } from './api';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Leads from './pages/Leads';
import LeadDetail from './pages/LeadDetail';
import Stores from './pages/Stores';
import Users from './pages/Users';
import Settings from './pages/Settings';
import CsvImport from './pages/CsvImport';
import DeletedLeads from './pages/DeletedLeads';
import QuickLead from './pages/QuickLead';

export default function App() {
  const [user, setUser] = useState(() => (getToken() ? getCachedUser() : null));
  const [checking, setChecking] = useState(() => Boolean(getToken() && !getCachedUser()));

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('protail:unauthorized', onUnauthorized);
    return () => window.removeEventListener('protail:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setCachedUser(null);
      setChecking(false);
      return;
    }
    let active = true;
    let retryTimer = null;
    const verifySession = () => {
      api('/api/auth/me')
        .then((u) => {
          if (!active) return;
          setUser(u);
          setCachedUser(u);
        })
        .catch((err) => {
          if (!active) return;
          if (err?.status === 401) {
            setToken('');
            setCachedUser(null);
            setUser(null);
          } else {
            // Transient network/server restart error — keep session & retry
            retryTimer = setTimeout(verifySession, 5000);
          }
        })
        .finally(() => {
          if (active) setChecking(false);
        });
    };
    verifySession();
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  function handleLogin(u) {
    setCachedUser(u);
    setUser(u);
  }

  async function handleLogout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setToken('');
    setCachedUser(null);
    setUser(null);
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading Protail LMS…
      </div>
    );
  }

  if (!user) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/quick-lead" element={<QuickLead />} />
          <Route path="*" element={<Login onLogin={handleLogin} />} />
        </Routes>
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/quick-lead" element={<QuickLead />} />
        <Route
          path="*"
          element={
            <Layout user={user} onLogout={handleLogout}>
              <Routes>
                <Route path="/dashboard" element={<Dashboard user={user} />} />
                <Route path="/leads" element={<Leads user={user} />} />
                <Route
                  path="/leads/import"
                  element={
                    ['Super Admin', 'Area Sales Manager'].includes(user.role) ? (
                      <CsvImport type="leads" />
                    ) : (
                      <Navigate to="/leads" replace />
                    )
                  }
                />
                <Route path="/leads/:id" element={<LeadDetail user={user} />} />
                <Route
                  path="/stores"
                  element={user.role === 'Super Admin' ? <Stores /> : <Navigate to="/dashboard" replace />}
                />
                <Route
                  path="/stores/import"
                  element={
                    user.role === 'Super Admin' ? (
                      <CsvImport type="stores" />
                    ) : (
                      <Navigate to="/dashboard" replace />
                    )
                  }
                />
                <Route
                  path="/users"
                  element={
                    user.role === 'Super Admin' ? (
                      <Users user={user} />
                    ) : (
                      <Navigate to="/dashboard" replace />
                    )
                  }
                />
                <Route
                  path="/users/import"
                  element={
                    user.role === 'Super Admin' ? (
                      <CsvImport type="users" />
                    ) : (
                      <Navigate to="/dashboard" replace />
                    )
                  }
                />
                <Route
                  path="/settings"
                  element={
                    user.role === 'Super Admin' ? <Settings /> : <Navigate to="/dashboard" replace />
                  }
                />
                <Route
                  path="/deleted-leads"
                  element={
                    user.role === 'Super Admin' ? <DeletedLeads /> : <Navigate to="/dashboard" replace />
                  }
                />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </Layout>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
