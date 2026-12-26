import { HardDrive, Sparkles } from 'lucide-react';
import { formatBytes, formatExactBytes } from '../lib/format';

export function QuotaMeter({ usage }) {
  const quotaBytes = usage?.quotaBytes || 15 * 1024 * 1024;
  const usedBytes = usage?.usedBytes || 0;
  const remainingBytes = usage?.remainingBytes ?? quotaBytes;
  const dedupSavedBytes = usage?.dedupSavedBytes || 0;
  const pct = Math.min(100, quotaBytes > 0 ? (usedBytes / quotaBytes) * 100 : 0);

  const barClass =
    pct >= 90
      ? 'from-rose-500 to-red-600'
      : pct >= 70
        ? 'from-amber-400 to-orange-500'
        : 'from-blue-500 to-indigo-600';

  const statusPill =
    pct >= 90
      ? { label: 'Almost full', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
      : pct >= 70
        ? { label: 'Filling up', cls: 'bg-amber-50 text-amber-700 border-amber-200' }
        : { label: 'Healthy', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };

  return (
    <div className="card-surface p-5">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <HardDrive className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-[14px] font-semibold text-slate-900">Tenant Storage Quota</h3>
            <p className="text-[12px] text-slate-500">
              Counts unique stored objects across all versions
            </p>
          </div>
        </div>
        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusPill.cls}`}>
          {statusPill.label}
        </span>
      </div>

      {/* Meter bar */}
      <div className="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden mb-3">
        <div
          className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${barClass}`}
          style={{ width: `${Math.max(usedBytes > 0 ? 1.5 : 0, pct)}%` }}
        />
      </div>

      <div className="grid grid-cols-3 gap-3 pt-1">
        <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
          <div className="text-[11px] font-medium text-slate-500">Used</div>
          <div className="text-[15px] font-bold text-slate-900 mt-0.5">{formatBytes(usedBytes)}</div>
          <div className="text-[10px] text-slate-400 font-mono">{formatExactBytes(usedBytes)}</div>
        </div>
        <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
          <div className="text-[11px] font-medium text-slate-500">Remaining</div>
          <div className="text-[15px] font-bold text-emerald-700 mt-0.5">{formatBytes(remainingBytes)}</div>
          <div className="text-[10px] text-slate-400 font-mono">{formatExactBytes(remainingBytes)}</div>
        </div>
        <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
          <div className="text-[11px] font-medium text-slate-500">Limit</div>
          <div className="text-[15px] font-bold text-slate-900 mt-0.5">{formatBytes(quotaBytes)}</div>
          <div className="text-[10px] text-slate-400 font-mono">{formatExactBytes(quotaBytes)}</div>
        </div>
      </div>

      {dedupSavedBytes > 0 && (
        <div className="mt-3 px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-100 flex items-center gap-2 text-[12px] text-indigo-800">
          <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span>
            SHA-256 deduplication saved <strong className="font-semibold">{formatBytes(dedupSavedBytes)}</strong> ({usage?.dedupCount || 0} reused {usage?.dedupCount === 1 ? 'version' : 'versions'}).
          </span>
        </div>
      )}
    </div>
  );
}
