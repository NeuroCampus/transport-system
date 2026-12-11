import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bus, MapPin, Shield, Zap, Users, Bell, Eye, EyeOff, ArrowRight, Radio } from 'lucide-react';
import { getCurrentUser, signInWithEmail } from '@/src/lib/api';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@college.edu', password: 'admin123', badge: 'bg-blue-50 text-[#0B1437] border-blue-200' },
  { role: 'Driver', email: 'driver1@college.edu', password: 'driver123', badge: 'bg-sky-50 text-sky-900 border-sky-200' },
  { role: 'Student', email: 'student1@college.edu', password: 'student123', badge: 'bg-emerald-50 text-emerald-900 border-emerald-200' },
  { role: 'Parent', email: 'parent1@college.edu', password: 'parent123', badge: 'bg-indigo-50 text-indigo-900 border-indigo-200' },
];

const FEATURES = [
  { icon: MapPin, title: 'Live GPS Tracking', desc: 'Real-time bus updates every 5s' },
  { icon: Zap, title: 'Smart ETA', desc: 'Live arrival calculations' },
  { icon: Shield, title: 'SOS Emergency', desc: 'Instant driver & student alerts' },
  { icon: Users, title: 'QR Attendance', desc: 'Rotating 2-min boarding QR' },
  { icon: Bell, title: 'Smart Alerts', desc: 'Delay & battery warnings' },
  { icon: Radio, title: 'Heartbeat Monitor', desc: 'Continuous connectivity check' },
];

function routeForRole(role: string) {
  if (role === 'admin' || role === 'transport_head') return '/admin';
  if (role === 'driver') return '/driver';
  if (role === 'parent') return '/parent';
  return '/student';
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getCurrentUser().then((user) => {
      if (user) navigate(routeForRole(user.role), { replace: true });
    });
  }, [navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const user = await signInWithEmail(email, password);
      navigate(routeForRole(user.role));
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
    <main className="min-h-screen bg-[#f0f4f8] text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="h-16 px-4 sm:px-8 bg-white border-b border-slate-200/80 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-2xl bg-[#0B1437] flex items-center justify-center shadow-xs">
            <Bus className="w-4 h-4 text-white" />
          </div>
          <div>
            <span className="font-bold text-slate-900 text-base leading-none block">Where Is My Bus</span>
            <span className="text-[10px] font-semibold text-slate-400 tracking-wider uppercase">Smart Campus Transit</span>
          </div>
        </div>
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-3 py-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 pulse-dot inline-block" />
          System Online
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-10">
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Hero Banner (HMS #0B1437 -> #082925) */}
          <div className="lg:col-span-7 rounded-3xl bg-gradient-to-br from-[#0B1437] to-[#082925] text-white p-8 sm:p-10 flex flex-col justify-between shadow-sm">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300 bg-white/10 border border-white/15 rounded-full px-3.5 py-1.5 mb-6">
                <Radio className="w-3.5 h-3.5" />
                Live Campus Transport Portal
              </div>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-tight mb-4">
                Know exactly where your bus is, right now.
              </h1>
              <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-xl mb-8">
                Real-time GPS tracking, rotating QR boarding attendance, parent notifications, and emergency SOS alerts — unified in one modern transit platform.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {FEATURES.map((f) => (
                  <div key={f.title} className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/10 border border-white/10 backdrop-blur-xs">
                    <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                      <f.icon className="w-4 h-4 text-emerald-300" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">{f.title}</div>
                      <div className="text-[11px] text-slate-300 mt-0.5">{f.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-4 text-center">
              {[['3', 'Bus Routes'], ['3', 'Active Buses'], ['100+', 'Students']].map(([n, l]) => (
                <div key={l}>
                  <div className="text-2xl font-extrabold text-white">{n}</div>
                  <div className="text-xs text-slate-300">{l}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Sign-In Card */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 sm:p-8 flex flex-col justify-center">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Sign in to your portal</h2>
              <p className="text-slate-500 text-sm mt-1">Access your role-based transit dashboard</p>
            </div>

            {/* Quick Demo Access */}
            <div className="mb-6">
              <p className="text-[11px] text-slate-400 mb-2 font-bold uppercase tracking-wider">Quick Demo Access</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.role}
                    type="button"
                    onClick={() => fillDemo(acc)}
                    className={`py-2 px-2.5 rounded-2xl border text-center transition-all hover:shadow-xs cursor-pointer ${acc.badge}`}
                  >
                    <div className="text-xs font-bold">{acc.role}</div>
                    <div className="text-[10px] opacity-75">fill</div>
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@college.edu"
                  required
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0B1437] focus:bg-white transition-all text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => navigate('/forgot-password')}
                    className="text-xs font-semibold text-[#0D3833] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0B1437] focus:bg-white transition-all text-sm pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3">
                  <Shield className="w-4 h-4 shrink-0" />
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-6 rounded-full bg-[#0B1437] text-white font-bold flex items-center justify-center gap-2 hover:bg-[#111f54] shadow-sm transition-all disabled:opacity-60 cursor-pointer"
              >
                {loading ? (
                  <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>Sign In <ArrowRight className="w-4 h-4" /></>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </main>
  );
}
