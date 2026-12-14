import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Shield, Bus, MapPin, QrCode, ShieldAlert } from 'lucide-react';
import { signInWithEmail } from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';
import { validateEmail } from '@/lib/utils';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@college.edu', password: 'admin123' },
  { role: 'Driver', email: 'driver1@college.edu', password: 'driver123' },
  { role: 'Student', email: 'student1@college.edu', password: 'student123' },
  { role: 'Parent', email: 'parent@gmail.com', password: 'student123' },
];

function routeForRole(role: string) {
  if (role === 'admin' || role === 'transport_head') return '/admin';
  if (role === 'driver') return '/driver';
  return '/student';
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) navigate(routeForRole(user.role), { replace: true });
  }, [user, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailErr = validateEmail(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    if (!password || password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const loggedIn = await signInWithEmail(email.trim(), password);
      setUser(loggedIn);
      navigate(routeForRole(loggedIn.role));
    } catch (err: any) {
      setError(err?.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (acc: typeof DEMO_ACCOUNTS[0]) => {
    setEmail(acc.email);
    setPassword(acc.password);
    setError('');
  };

  return (
    <main
      className="min-h-screen relative flex items-center justify-center p-6 sm:p-10 bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/amc-campus-bg.jpg')" }}
    >
      {/* Soft frosted overlay over campus background */}
      <div className="absolute inset-0 bg-gradient-to-br from-white/80 via-slate-50/75 to-white/85 backdrop-blur-[2px]" />

      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Left: Clean Editorial Transportation Info (hidden on mobile) */}
        <div className="hidden lg:block lg:col-span-6 space-y-6 text-left pr-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-indigo-100/90 text-[#1e29b8] text-[11px] font-bold tracking-wider uppercase">
            <Bus className="w-3.5 h-3.5" />
            AMC Institutions · NAAC A+ | NBA Accredited
          </div>

          <div className="space-y-3">
            <h1 className="text-4xl xl:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
              Campus <span className="text-[#1e29b8]">Transport</span>
            </h1>
            <p className="text-slate-600 text-base leading-relaxed max-w-md">
              Real-time college bus tracking, QR boarding attendance, and instant SOS alerts — all synced live.
            </p>
          </div>

          <div className="space-y-3.5 pt-2">
            <div className="flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-indigo-100/80 text-[#1e29b8] flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">Live GPS &amp; Smart ETA</div>
                <div className="text-xs text-slate-500">Track every campus bus route in real time</div>
              </div>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-indigo-100/80 text-[#1e29b8] flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">QR Code Boarding</div>
                <div className="text-xs text-slate-500">Rotating 2-minute attendance verification</div>
              </div>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-indigo-100/80 text-[#1e29b8] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">SOS &amp; Parent Alerts</div>
                <div className="text-xs text-slate-500">Instant emergency &amp; delay notifications</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Sign-In Card */}
        <div className="lg:col-span-6 flex justify-center lg:justify-end">
          <div className="w-full max-w-[400px] bg-white rounded-2xl shadow-xl border border-slate-100 p-7 sm:p-8">
            <div className="text-center mb-6">
              <img
                src="/amc-institutions-logo.jpg"
                alt="AMC Institutions"
                className="h-14 mx-auto object-contain mb-4"
              />
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                Sign in to continue
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                AMC Transport System
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@amceducation.in"
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1e29b8] focus:ring-2 focus:ring-[#1e29b8]/15 transition-all text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1e29b8] focus:ring-2 focus:ring-[#1e29b8]/15 transition-all text-sm pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-[#1e29b8] hover:bg-[#172096] text-white text-sm font-semibold shadow-sm transition-all disabled:opacity-60 cursor-pointer flex items-center justify-center"
              >
                {loading ? (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  'Sign in'
                )}
              </button>
            </form>

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => navigate('/forgot-password')}
                className="text-xs text-[#1e29b8] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>

            {/* Quick Demo Access */}
            <div className="mt-5 pt-4 border-t border-slate-100">
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider text-center mb-2">
                Quick Demo Access
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.role}
                    type="button"
                    onClick={() => fillDemo(acc)}
                    className="py-1.5 px-2 rounded-md border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 text-slate-700 hover:text-[#1e29b8] text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    {acc.role}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
