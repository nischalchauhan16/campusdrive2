import { FileText, Layers, Sparkles, Upload, ArrowRight, Eye, Share2 } from 'lucide-react';
import { QuotaMeter } from '../components/QuotaMeter';
import { UsageChart } from '../components/UsageChart';
import { formatBytes, formatRelativeTime, getTypeBadgeClasses } from '../lib/format';

const ACTION_COLORS = {
  upload: 'bg-blue-50 text-blue-700 border-blue-200',
  download: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  share: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  restore: 'bg-amber-50 text-amber-700 border-amber-200',
  delete: 'bg-rose-50 text-rose-700 border-rose-200',
  tenant_created: 'bg-slate-100 text-slate-700 border-slate-200',
  member_joined: 'bg-cyan-50 text-cyan-700 border-cyan-200',
};

export function DashboardPage({
  tenant,
  usage,
  files,
  activities,
  onOpenUpload,
  onNavigate,
  onPreview,
  onShare,
}) {
  const recentFiles = files.slice(0, 5);
  const recentActivities = activities.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {tenant?.name || 'Workspace'} Overview
          </h1>
          <p className="text-[13.5px] text-slate-500 mt-0.5">
            Isolated tenant vault with real cloud object storage, versioning, and deduplication.
          </p>
        </div>
        <button
          onClick={onOpenUpload}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold shadow-sm"
        >
          <Upload className="w-4 h-4" />
          Upload File
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[12px] text-slate-500 font-medium">Total Files</div>
            <div className="text-xl font-bold text-slate-900">{usage?.fileCount ?? files.length}</div>
          </div>
        </div>
        <div className="card-surface p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[12px] text-slate-500 font-medium">Stored Versions</div>
            <div className="text-xl font-bold text-slate-900">{usage?.versionCount ?? 0}</div>
          </div>
        </div>
        <div className="card-surface p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[12px] text-slate-500 font-medium">Dedup Space Saved</div>
            <div className="text-xl font-bold text-indigo-700">
              {formatBytes(usage?.dedupSavedBytes || 0)}
            </div>
          </div>
        </div>
        <div className="card-surface p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Share2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[12px] text-slate-500 font-medium">Remaining Quota</div>
            <div className="text-xl font-bold text-emerald-700">
              {formatBytes(usage?.remainingBytes ?? 15 * 1024 * 1024)}
            </div>
          </div>
        </div>
      </div>

      {/* Quota + Usage Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5">
          <QuotaMeter usage={usage} />
        </div>
        <div className="lg:col-span-7">
          <UsageChart history={usage?.history || []} quotaBytes={usage?.quotaBytes} />
        </div>
      </div>

      {/* Recent files + activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-slate-900">Recent Files</h3>
            <button
              onClick={() => onNavigate('files')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-blue-600 hover:text-blue-700"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recentFiles.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No files uploaded yet. Click <strong>Upload File</strong> to store your first document.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentFiles.map((f) => (
                <div key={f.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border shrink-0 ${getTypeBadgeClasses(f.extension)}`}>
                      {f.extension}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-slate-900 truncate">{f.name}</div>
                      <div className="text-[11px] text-slate-500">
                        v{f.currentVersion} · {formatBytes(f.sizeBytes)} · {formatRelativeTime(f.updatedAt)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => onPreview(f)}
                      title="Preview"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onShare(f)}
                      title="Share"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 card-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-slate-900">Recent Activity</h3>
            <button
              onClick={() => onNavigate('activity')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-blue-600 hover:text-blue-700"
            >
              Full log <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recentActivities.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">No activity recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentActivities.map((a) => (
                <div key={a.id} className="px-5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                          ACTION_COLORS[a.action] || 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {a.action.replace('_', ' ')}
                      </span>
                      <span className="text-[12px] font-medium text-slate-900 truncate">
                        {a.fileName || a.userName}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {a.userName} · {formatRelativeTime(a.createdAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
