import React, { useEffect, useState, useRef } from 'react';
import { Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

export default function AuthPage() {
  const { login, register, loginWithGoogleCredential, oauthError, setOauthError } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ fullName: '', email: '', password: '', organizationName: '' });
  const [googleStatus, setGoogleStatus] = useState({ checked: false, enabled: false, mode: 'disabled', clientId: null });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const gsiBtnRef = useRef(null);

  useEffect(() => {
    api
      .get('/auth/providers')
      .then((res) => {
        const g = res.data.data?.google || {};
        setGoogleStatus({
          checked: true,
          enabled: Boolean(g.enabled),
          mode: g.mode || 'disabled',
          clientId: g.clientId || null,
        });
      })
      .catch(() => setGoogleStatus({ checked: true, enabled: false, mode: 'disabled', clientId: null }));
  }, []);

  // Load Google Identity Services button when using secretless ID-token mode (GOOGLE_CLIENT_ID only)
  useEffect(() => {
    if (!googleStatus.enabled || googleStatus.mode !== 'id_token' || !googleStatus.clientId) return;

    const initGsi = () => {
      if (!window.google?.accounts?.id || !gsiBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleStatus.clientId,
        callback: async (response) => {
          setError('');
          setSubmitting(true);
          try {
            await loginWithGoogleCredential(response.credential);
          } catch (err) {
            setError(err.message);
          } finally {
            setSubmitting(false);
          }
        },
      });
      gsiBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(gsiBtnRef.current, {
        theme: document.documentElement.classList.contains('dark') ? 'filled_black' : 'outline',
        size: 'large',
        width: 350,
        text: mode === 'login' ? 'continue_with' : 'signup_with',
        shape: 'rectangular',
      });
    };

    if (window.google?.accounts?.id) {
      initGsi();
      return;
    }

    const existing = document.getElementById('google-gsi-script');
    if (existing) {
      existing.addEventListener('load', initGsi, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = 'google-gsi-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.head.appendChild(script);
  }, [googleStatus, mode, loginWithGoogleCredential]);

  useEffect(() => {
    if (oauthError) {
      setError(oauthError);
      setOauthError('');
    }
  }, [oauthError, setOauthError]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(form.email, form.password);
      } else {
        await register({
          fullName: form.fullName,
          email: form.email,
          password: form.password,
          organizationName: form.organizationName || undefined,
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleRedirect = () => {
    setError('');
    if (!googleStatus.enabled) {
      setError('Add GOOGLE_CLIENT_ID to server/.env and restart the backend to enable Google sign-in.');
      return;
    }
    window.location.href = '/api/v1/auth/google';
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Shield className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">AgentShield AI</h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">Your AI workspace. Your agents. Your security.</p>
        </div>

        <div className="surface rounded-2xl p-6 space-y-5">
          <div className="flex rounded-lg bg-[var(--bg-subtle)] p-1 text-sm">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`flex-1 rounded-md py-1.5 font-medium cursor-pointer transition-colors ${mode === 'login' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)]'}`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); }}
              className={`flex-1 rounded-md py-1.5 font-medium cursor-pointer transition-colors ${mode === 'register' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)]'}`}
            >
              Create account
            </button>
          </div>

          {/* Real Google Sign-In: renders official GIS button when GOOGLE_CLIENT_ID-only, or redirect button when full OAuth secret is set */}
          {googleStatus.enabled && googleStatus.mode === 'id_token' ? (
            <div className="flex justify-center">
              <div ref={gsiBtnRef} />
            </div>
          ) : (
            <button
              type="button"
              onClick={handleGoogleRedirect}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              <GoogleLogo />
              <span>{mode === 'login' ? 'Continue with Google' : 'Sign up with Google'}</span>
            </button>
          )}

          <div className="relative flex items-center">
            <div className="flex-1 border-t border-[var(--border-subtle)]" />
            <span className="px-3 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">or</span>
            <div className="flex-1 border-t border-[var(--border-subtle)]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Full name</label>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="input-clean w-full px-3 py-2 text-sm"
                    placeholder="Alex Morgan"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Workspace name (optional)</label>
                  <input
                    value={form.organizationName}
                    onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                    className="input-clean w-full px-3 py-2 text-sm"
                    placeholder="My AI Team"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Email</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="input-clean w-full px-3 py-2 text-sm"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="input-clean w-full px-3 py-2 text-sm"
                placeholder={mode === 'register' ? 'At least 8 characters' : '••••••••'}
              />
            </div>

            {error && (
              <div className="rounded-lg border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                {error}
              </div>
            )}

            <button disabled={submitting} type="submit" className="btn-primary w-full rounded-lg py-2.5 text-sm font-medium cursor-pointer">
              {submitting ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create workspace'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
