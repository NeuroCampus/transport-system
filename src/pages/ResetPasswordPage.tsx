import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bus, Lock, Eye, EyeOff, CheckCircle, Shield, AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';

type PageState = 'loading' | 'ready' | 'success' | 'invalid';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [pageState, setPageState] = useState<PageState>('loading');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const hash = window.location.hash.substring(1);
    const params = new URLSearchParams(hash);
    const type = params.get('type');
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');

    if (type === 'recovery' && accessToken && refreshToken) {
      supabase.auth
        .setSession({ access_token: accessToken, refresh_token: refreshToken })
        .then(({ error }) => {
          if (error) {
            setPageState('invalid');
          } else {
            setPageState('ready');
            window.history.replaceState(null, '', '/reset-password');
          }
        });
    } else {
      setPageState('invalid');
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
      } else {
        await supabase.auth.signOut();
        setPageState('success');
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#f0f4f8] text-slate-900 flex flex-col">
      <header className="h-16 px-4 sm:px-8 bg-white border-b border-slate-200/80 flex items-center gap-3">
        <div className="w-9 h-9 rounded-2xl bg-[#0B1437] flex items-center justify-center">
          <Bus className="w-4 h-4 text-white" />
        </div>
        <div>
          <span className="font-bold text-slate-900 text-base leading-none block">Where Is My Bus</span>
          <span className="text-[10px] font-semibold text-slate-400 tracking-wider uppercase">Smart Campus Transit</span>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 sm:p-8 space-y-6">
          {pageState === 'loading' && (
            <div className="flex flex-col items-center gap-4 py-8">
              <span className="w-8 h-8 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
              <p className="text-sm text-slate-500">Verifying reset link…</p>
            </div>
          )}

          {pageState === 'invalid' && (
            <div className="space-y-4 text-center">
              <div className="w-14 h-14 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-7 h-7 text-rose-600" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 mb-1">Invalid or expired link</h1>
                <p className="text-sm text-slate-500">
                  This password reset link is invalid or has already been used. Please request a new one.
                </p>
              </div>
              <button
                onClick={() => navigate('/forgot-password')}
                className="w-full py-2.5 rounded-full bg-[#0B1437] text-white font-bold text-sm hover:bg-[#111f54] transition-all"
              >
                Request New Link
              </button>
            </div>
          )}

          {pageState === 'success' && (
            <div className="space-y-4 text-center">
              <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle className="w-7 h-7 text-emerald-600" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 mb-1">Password reset!</h1>
                <p className="text-sm text-slate-500">
                  Your password has been updated. You can now log in with your new password.
                </p>
              </div>
              <button
                onClick={() => navigate('/')}
                className="w-full py-2.5 rounded-full bg-[#0B1437] text-white font-bold text-sm hover:bg-[#111f54] transition-all"
              >
                Go to Login
              </button>
            </div>
          )}

          {pageState === 'ready' && (
            <>
              <div>
                <h1 className="text-2xl font-bold text-slate-900 mb-1">Set new password</h1>
                <p className="text-sm text-slate-500">Choose a strong password for your account.</p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="text-xs text-slate-700 block mb-1.5 font-semibold uppercase tracking-wider">New Password</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-10 pr-10 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0B1437] focus:bg-white transition-colors"
                      placeholder="Minimum 6 characters"
                      required
                      autoFocus
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(p => !p)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs text-slate-700 block mb-1.5 font-semibold uppercase tracking-wider">Confirm New Password</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-10 pr-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0B1437] focus:bg-white transition-colors"
                      placeholder="Repeat new password"
                      required
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                {error && (
                  <div className="flex items-center gap-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-4 py-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={saving || !password || !confirmPassword}
                  className="w-full py-3 rounded-full bg-[#0B1437] text-white font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#111f54] disabled:opacity-60 transition-all"
                >
                  {saving
                    ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    : <><Shield className="w-4 h-4" /> Reset Password</>
                  }
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
