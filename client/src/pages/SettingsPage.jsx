import { useEffect, useState, useCallback } from 'react';
import { Copy, Check, RefreshCw, Users, Trash2, Sliders, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';

export function SettingsPage({ user, tenant, config, onTenantUpdate, onToast }) {
  const [members, setMembers] = useState([]);
  const [copied, setCopied] = useState(false);
  const [regenLoading, setRegenLoading] = useState(false);
  const isOwner = user?.role === 'owner';

  const loadMembers = useCallback(async () => {
    try {
      const data = await api.getMembers();
      setMembers(data.members || []);
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    }
  }, [onToast]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const handleCopyCode = async () => {
    if (!tenant?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(tenant.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      onToast?.({ type: 'success', message: 'Invite code copied!' });
    } catch {
      onToast?.({ type: 'error', message: 'Copy failed — please select the code manually.' });
    }
  };

  const handleRegenerate = async () => {
    setRegenLoading(true);
    try {
      const data = await api.regenerateInviteCode();
      onTenantUpdate?.({ inviteCode: data.inviteCode });
      onToast?.({ type: 'success', message: 'New invite code generated.' });
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setRegenLoading(false);
    }
  };

  const handleRemove = async (member) => {
    try {
      await api.removeMember(member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      onToast?.({ type: 'success', message: `Removed ${member.name} from workspace.` });
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Team & Settings</h1>
        <p className="text-[13.5px] text-slate-500 mt-0.5">
          Manage workspace members, invite codes, and inspect active system parameters.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Invite code card */}
        <div className="lg:col-span-6 card-surface p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-[14px] font-semibold text-slate-900">Workspace Invite Code</h3>
              <p className="text-[12px] text-slate-500">
                Share with members so they can join <strong>{tenant?.name}</strong>
              </p>
            </div>
          </div>

          {isOwner ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="flex-1 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-base font-bold tracking-widest text-slate-900 text-center">
                  {tenant?.inviteCode || '—'}
                </div>
                <button
                  onClick={handleCopyCode}
                  className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                  title="Copy invite code"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
                <button
                  onClick={handleRegenerate}
                  disabled={regenLoading}
                  className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50"
                  title="Regenerate invite code"
                >
                  <RefreshCw className={`w-4 h-4 ${regenLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
              <p className="text-[11.5px] text-slate-500">
                Regenerating immediately invalidates the previous code. New joiners receive the{' '}
                <strong>member</strong> role.
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-[13px] text-slate-600">
              Only the workspace <strong>owner</strong> can view or regenerate the invite code.
            </div>
          )}
        </div>

        {/* System Parameters (read-only from backend config file) */}
        <div className="lg:col-span-6 card-surface p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-[14px] font-semibold text-slate-900">Active System Parameters</h3>
              <p className="text-[12px] text-slate-500">
                Loaded from <code className="font-mono text-[11px] bg-slate-100 px-1 rounded">server/src/config/systemParams.js</code>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">Quota per tenant</div>
              <div className="font-bold text-slate-900 mt-0.5">{config?.quotaMB || 15} MB</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">Share-link expiry</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {config?.shareLinkExpiryMinutes || 10} minutes
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">Versions kept</div>
              <div className="font-bold text-slate-900 mt-0.5">{config?.maxVersionsKept || 3} latest</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">Object storage</div>
              <div className="font-bold text-slate-900 mt-0.5 capitalize">
                {config?.storageProvider || 'supabase'}
              </div>
            </div>
          </div>
          <div className="text-[12px] text-slate-500">
            Allowed file types:{' '}
            <strong className="text-slate-800">{(config?.allowedTypes || ['PDF', 'PNG', 'JPG', 'DOCX']).join(', ')}</strong>
          </div>
        </div>
      </div>

      {/* Team Members */}
      <div className="card-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2.5">
          <Users className="w-4 h-4 text-slate-500" />
          <h3 className="text-[14px] font-semibold text-slate-900">
            Members ({members.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-100">
          {members.map((m) => (
            <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {(m.name || 'U').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-slate-900 truncate">
                    {m.name} {m.id === user?.id && <span className="text-[11px] text-slate-400">(you)</span>}
                  </div>
                  <div className="text-[11.5px] text-slate-500 truncate">
                    {m.email} · Joined {formatDateTime(m.createdAt)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize border ${
                    m.role === 'owner'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {m.role}
                </span>
                {isOwner && m.role === 'member' && (
                  <button
                    onClick={() => handleRemove(m)}
                    title="Remove member"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
