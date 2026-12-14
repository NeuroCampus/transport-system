import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bus, Mail, ArrowLeft, CheckCircle, Send } from 'lucide-react';
import { sendPasswordReset } from '@/src/lib/api';
import { validateEmail } from '@/lib/utils';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailErr = validateEmail(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    setLoading(true);
    setError('');
    try {
      await sendPasswordReset(email.trim());
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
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
          <div>
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-900 transition-colors mb-5"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to login
            </button>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mb-1">Forgot password?</h1>
            <p className="text-sm text-slate-500">
              Enter your registered email and we&apos;ll send you a reset link.
            </p>
          </div>

          {success ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-700 font-bold">
                <CheckCircle className="w-5 h-5" />
                Reset link sent!
              </div>
              <p className="text-sm text-slate-600">
                If <span className="text-slate-900 font-semibold">{email}</span> is registered, you&apos;ll receive a password reset email shortly.
              </p>
              <button
                onClick={() => navigate('/')}
                className="w-full mt-2 py-2.5 rounded-full bg-[#0B1437] text-white font-bold text-sm hover:bg-[#111f54] transition-all"
              >
                Back to Login
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="text-xs text-slate-700 block mb-1.5 font-semibold uppercase tracking-wider">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-10 pr-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0B1437] focus:bg-white transition-colors"
                    placeholder="you@college.edu"
                    required
                    autoFocus
                    autoComplete="email"
                  />
                </div>
              </div>

              {error && (
                <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-4 py-2.5">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !email}
                className="w-full py-3 rounded-full bg-[#0B1437] text-white font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#111f54] disabled:opacity-60 transition-all cursor-pointer"
              >
                {loading
                  ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  : <><Send className="w-4 h-4" /> Send Reset Link</>
                }
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
