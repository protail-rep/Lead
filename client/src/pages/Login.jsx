import React, { useState } from 'react';
import { api, setToken } from '../api';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSignIn(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(data.token);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Left dark panel */}
      <div className="lg:w-1/2 bg-slate-950 text-white p-8 sm:p-14 flex flex-col justify-between">
        <div>
          <div className="font-display text-2xl font-extrabold tracking-tight">
            <span className="text-[#C40030]">Protail</span>{' '}
            <span className="text-white">LMS</span>
          </div>
          <div className="text-[11px] font-semibold tracking-[0.2em] text-slate-400 uppercase mt-1">
            Enterprise Lead Management
          </div>
        </div>

        <div className="my-12 lg:my-0 max-w-md">
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight">
            Every customer. Every store. One pipeline.
          </h1>
          <p className="mt-4 text-slate-400 text-base leading-relaxed">
            Track leads across your Protail LG Best Shop network with role-based visibility, aging
            insights, and instant follow-ups.
          </p>
        </div>

        <div className="text-xs font-mono tracking-wider text-slate-500 uppercase">
          V1.0 · PHASE 1
        </div>
      </div>

      {/* Right white panel */}
      <div className="lg:w-1/2 bg-white p-8 sm:p-14 flex items-center justify-center">
        <div className="w-full max-w-md">
          <div className="text-[11px] font-semibold tracking-[0.18em] text-[#C40030] uppercase">
            Secure Access
          </div>
          <h2 className="mt-2 font-display text-3xl font-extrabold text-slate-900">Sign in.</h2>
          <p className="mt-2 text-sm text-slate-500">
            Enter your work email and password to access the Protail LMS workspace.
          </p>

          {error && (
            <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSignIn} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Work Email
              </label>
              <input
                required
                type="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#C40030] focus:outline-none focus:ring-2 focus:ring-[#C40030]/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-sm text-slate-900 focus:border-[#C40030] focus:outline-none focus:ring-2 focus:ring-[#C40030]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#C40030] hover:bg-[#9E0025] disabled:opacity-50 text-white font-semibold py-3 px-4 text-sm transition-colors"
            >
              <span>{loading ? 'Signing in…' : 'Sign in'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
