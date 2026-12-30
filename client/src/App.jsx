import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { api, getToken, setToken } from './api';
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
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setChecking(false);
      return;
    }
    api('/api/auth/me')
      .then(setUser)
      .catch(() => setToken(''))
      .finally(() => setChecking(false));
  }, []);

  async function handleLogout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setToken('');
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
          <Route path="*" element={<Login onLogin={setUser} />} />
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
