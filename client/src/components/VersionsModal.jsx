import { useEffect, useState, useCallback } from 'react';
import { X, History, RotateCcw, Download, Sparkles, Loader2 } from 'lucide-react';
import { api, triggerBrowserDownload } from '../lib/api';
import { formatBytes, formatDateTime } from '../lib/format';

export function VersionsModal({ file, onClose, onRestored, onToast }) {
  const [versions, setVersions] = useState([]);
  const [maxKept, setMaxKept] = useState(3);
  const [loading, setLoading] = useState(false);
  const [restoringId, setRestoringId] = useState('');

  const load = useCallback(async () => {
    if (!file) return;
    setLoading(true);
    try {
      const data = await api.getVersions(file.id);
      setVersions(data.versions || []);
      setMaxKept(data.maxVersionsKept || 3);
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [file, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  if (!file) return null;

  const handleRestore = async (v) => {
    setRestoringId(v.id);
    try {
      const res = await api.restoreVersion(file.id, v.id);
      setVersions(res.versions || []);
      onToast?.({
        type: 'success',
        message: `Restored v${v.versionNumber} as new latest v${res.restoredVersion.versionNumber}`,
      });
      onRestored?.();
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setRestoringId('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xl w-full overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-slate-900 truncate">Version History</h2>
              <p className="text-[12px] text-slate-500 truncate">
                {file.name} · Latest {maxKept} versions kept automatically
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close versions modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 max-h-[60vh] overflow-y-auto space-y-2.5">
          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading versions…
            </div>
          ) : versions.length === 0 ? (
            <p className="text-center text-sm text-slate-500 py-8">No versions found.</p>
          ) : (
            versions.map((v, idx) => {
              const isLatest = idx === 0;
              return (
                <div
                  key={v.id}
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                    isLatest ? 'bg-blue-50/50 border-blue-200' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13px] font-bold text-slate-900">
                        v{v.versionNumber}
                      </span>
                      {isLatest && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-600 text-white">
                          Latest
                        </span>
                      )}
                      {v.restoredFromVersion && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                          Restored from v{v.restoredFromVersion}
                        </span>
                      )}
                      {v.isDeduplicated && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          <Sparkles className="w-2.5 h-2.5" />
                          Deduped
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] text-slate-500 mt-1">
                      {formatBytes(v.sizeBytes)} · by {v.uploadedByName} · {formatDateTime(v.createdAt)}
                    </div>
                    {v.sha256Hash && (
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                        sha256: {v.sha256Hash.slice(0, 16)}…
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => triggerBrowserDownload(file.id, file.name, v.id)}
                      title="Download this version"
                      className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 border border-transparent hover:border-blue-100"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    {!isLatest && (
                      <button
                        onClick={() => handleRestore(v)}
                        disabled={restoringId === v.id}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-[11px] font-semibold"
                      >
                        {restoringId === v.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3 h-3" />
                        )}
                        Restore
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
