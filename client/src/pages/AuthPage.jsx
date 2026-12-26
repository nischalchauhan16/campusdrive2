import { useState } from 'react';
import { Cloud, ShieldCheck, Layers, Link2, Sparkles, Loader2, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function AuthPage() {
  const { setSession, config } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'create' | 'join'
  const [form, setForm] = useState({
    tenantName: '',
    inviteCode: '',
    name: '',
    email: '',
    password: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const update = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      let data;
      if (mode === 'login') {
        data = await api.login({ email: form.email, password: form.password });
      } else if (mode === 'create') {
        data = await api.registerTenant({
          tenantName: form.tenantName,
          name: form.name,
          email: form.email,
          password: form.password,
        });
      } else {
        data = await api.joinTenant({
          inviteCode: form.inviteCode,
          name: form.name,
          email: form.email,
          password: form.password,
        });
      }
      setSession(data);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6fa] grid lg:grid-cols-2">
      {/* Left branding panel */}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 text-white relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(59,130,246,0.28),transparent_45%),radial-gradient(circle_at_80%_80%,rgba(99,102,241,0.25),transparent_45%)] pointer-events-none" />

        <div className="relative flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center">
            <Cloud className="w-5 h-5 text-blue-300" />
          </div>
          <div>
            <div className="font-bold text-lg tracking-tight leading-none">CampusDrive</div>
            <div className="text-xs text-blue-200/80 mt-0.5">Cloud Hackathon 2026 · Problem 3</div>
          </div>
        </div>

        <div className="relative max-w-md space-y-6">
          <h1 className="text-4xl font-extrabold tracking-tight leading-tight">
            One deployment.
            <br />
            <span className="text-blue-300">Private vaults</span> for every ABES club.
          </h1>
          <p className="text-slate-300 text-[15px] leading-relaxed">
            A stateless, multi-tenant SaaS file vault backed by real cloud object storage, strict tenant isolation, SHA-256 deduplication, file versioning, and expiring share links.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              { icon: ShieldCheck, title: 'Strict Isolation', desc: 'Zero cross-tenant access' },
              { icon: Layers, title: `${config.maxVersionsKept}-Version History`, desc: 'Restore & auto-prune' },
              { icon: Link2, title: `${config.shareLinkExpiryMinutes}-Min Share Links`, desc: 'HTTP 410 after expiry' },
              { icon: Sparkles, title: 'Deduplication', desc: 'SHA-256 hash reuse' },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="p-3.5 rounded-xl bg-white/5 border border-white/10">
                <Icon className="w-4 h-4 text-blue-300 mb-2" />
                <div className="text-[13px] font-semibold text-white">{title}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative text-xs text-slate-400 flex items-center gap-4">
          <span>Quota: {config.quotaMB} MB / tenant</span>
          <span>•</span>
          <span>Types: {config.allowedTypes.join(', ')}</span>
          <span>•</span>
          <span>Zero local disk</span>
        </div>
      </div>

      {/* Right auth form panel */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile header */}
          <div className="lg:hidden flex items-center gap-2.5 justify-center">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center">
              <Cloud className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-lg text-slate-900">CampusDrive</span>
          </div>

          <div className="card-surface p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {mode === 'login'
                  ? 'Sign in to your vault'
                  : mode === 'create'
                    ? 'Create a club workspace'
                    : 'Join with an invite code'}
              </h2>
              <p className="text-[13px] text-slate-500 mt-1">
                {mode === 'login'
                  ? 'Access your club or department’s isolated files.'
                  : mode === 'create'
                    ? 'Become the workspace owner and get an invite code.'
                    : 'Enter the code shared by your workspace owner.'}
              </p>
            </div>

            {/* Mode tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
              {[
                { id: 'login', label: 'Sign In' },
                { id: 'create', label: 'New Club' },
                { id: 'join', label: 'Join Club' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    setError('');
                  }}
                  className={`py-2 px-2 rounded-lg text-[12px] font-semibold transition-all ${
                    mode === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {error && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[12.5px]">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'create' && (
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                    Club / Department Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ABES ACM Student Chapter"
                    value={form.tenantName}
                    onChange={update('tenantName')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              )}

              {mode === 'join' && (
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                    Tenant Invite Code
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="ABES-XXXXXXXX"
                    value={form.inviteCode}
                    onChange={update('inviteCode')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-[13.5px] uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              )}

              {mode !== 'login' && (
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Your name"
                    value={form.name}
                    onChange={update('name')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  placeholder="you@abes.ac.in"
                  value={form.email}
                  onChange={update('email')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="At least 6 characters"
                  value={form.password}
                  onChange={update('password')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold text-[13.5px] shadow-sm transition-colors"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {mode === 'login'
                  ? 'Sign In'
                  : mode === 'create'
                    ? 'Create Workspace'
                    : 'Join Workspace'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
