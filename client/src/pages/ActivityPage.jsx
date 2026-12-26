import { useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { formatDateTime } from '../lib/format';

const FILTERS = [
  { id: 'all', label: 'All Events' },
  { id: 'upload', label: 'Uploads' },
  { id: 'download', label: 'Downloads' },
  { id: 'share', label: 'Shares' },
  { id: 'restore', label: 'Restores' },
  { id: 'delete', label: 'Deletes' },
];

const BADGE_STYLE = {
  upload: 'bg-blue-50 text-blue-700 border-blue-200',
  download: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  share: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  restore: 'bg-amber-50 text-amber-700 border-amber-200',
  delete: 'bg-rose-50 text-rose-700 border-rose-200',
  tenant_created: 'bg-slate-100 text-slate-700 border-slate-200',
  member_joined: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  member_removed: 'bg-rose-50 text-rose-700 border-rose-200',
  invite_regenerated: 'bg-purple-50 text-purple-700 border-purple-200',
};

function summarizeDetails(a) {
  const d = a.details || {};
  if (a.action === 'upload') {
    const parts = [];
    if (d.versionNumber) parts.push(`v${d.versionNumber}`);
    if (d.sizeFormatted) parts.push(d.sizeFormatted);
    if (d.isDeduplicated) parts.push('deduplicated');
    if (d.prunedVersions?.length) parts.push(`pruned v${d.prunedVersions.join(', v')}`);
    return parts.join(' · ');
  }
  if (a.action === 'download') {
    return `${d.via === 'share_link' ? 'via expiring share link' : 'from vault'}${d.versionNumber ? ` · v${d.versionNumber}` : ''}`;
  }
  if (a.action === 'share') {
    return d.expiryMinutes ? `Expires in ${d.expiryMinutes} min` : 'Share link created';
  }
  if (a.action === 'restore') {
    return `Restored v${d.restoredFromVersion} as v${d.newVersionNumber}`;
  }
  if (a.action === 'delete') {
    return d.freedFormatted ? `Freed ${d.freedFormatted}` : 'Deleted file';
  }
  if (a.action === 'member_joined') return d.email || '';
  if (a.action === 'member_removed') return d.removedEmail || '';
  return '';
}

export function ActivityPage({ activities, onRefresh }) {
  const [filter, setFilter] = useState('all');
  const filtered =
    filter === 'all' ? activities : activities.filter((a) => a.action.toLowerCase() === filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Activity Log</h1>
          <p className="text-[13.5px] text-slate-500 mt-0.5">
            Tenant-scoped audit trail of every upload, download, share, restore, and delete.
          </p>
        </div>
        <button
          onClick={onRefresh}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-700"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      <div className="card-surface p-3 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors ${
              filter === f.id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="card-surface overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-14 text-center">
            <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-500">No events match this filter yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-5">Action</th>
                  <th className="py-3 px-4">File</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Details</th>
                  <th className="py-3 px-5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-5 whitespace-nowrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold uppercase border ${
                          BADGE_STYLE[a.action] || 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {a.action.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{a.fileName || '—'}</td>
                    <td className="py-3 px-4 text-slate-600">
                      <span className="font-medium text-slate-800">{a.userName}</span>{' '}
                      <span className="text-[11px] text-slate-400">({a.userRole})</span>
                    </td>
                    <td className="py-3 px-4 text-[12px] text-slate-500">{summarizeDetails(a) || '—'}</td>
                    <td className="py-3 px-5 text-right text-[12px] text-slate-500 whitespace-nowrap">
                      {formatDateTime(a.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
