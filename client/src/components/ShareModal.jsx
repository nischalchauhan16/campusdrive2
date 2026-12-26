import { useEffect, useState, useCallback } from 'react';
import { X, Link2, Copy, Check, Trash2, Clock, Loader2, ExternalLink } from 'lucide-react';
import { api } from '../lib/api';
import { formatCountdown, formatDateTime } from '../lib/format';

export function ShareModal({ file, config, onClose, onChanged, onToast }) {
  const [shares, setShares] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState('');
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    if (!file) return;
    setLoading(true);
    try {
      const data = await api.listShares(file.id);
      setShares(data.shares || []);
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [file, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  // Live 1-second countdown ticker
  useEffect(() => {
    if (!file) return undefined;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [file]);

  if (!file) return null;

  const handleCreate = async () => {
    setCreating(true);
    try {
      const data = await api.createShareLink(file.id);
      await load();
      onChanged?.();
      try {
        await navigator.clipboard.writeText(data.share.url);
        setCopiedId(data.share.id);
        setTimeout(() => setCopiedId(''), 2500);
        onToast?.({
          type: 'success',
          message: `Share link created & copied! Expires in ${data.share.expiryMinutes} minutes.`,
        });
      } catch {
        onToast?.({
          type: 'success',
          message: `Share link created! Expires in ${data.share.expiryMinutes} minutes.`,
        });
      }
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (share) => {
    try {
      await navigator.clipboard.writeText(share.url);
      setCopiedId(share.id);
      setTimeout(() => setCopiedId(''), 2000);
      onToast?.({ type: 'info', message: 'Link copied to clipboard.' });
    } catch {
      onToast?.({ type: 'error', message: 'Could not copy automatically. Select the URL manually.' });
    }
  };

  const handleRevoke = async (shareId) => {
    try {
      await api.revokeShareLink(shareId);
      await load();
      onChanged?.();
      onToast?.({ type: 'success', message: 'Share link revoked (now returns HTTP 410).' });
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xl w-full overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-slate-900 truncate">Expiring Share Links</h2>
              <p className="text-[12px] text-slate-500 truncate">
                {file.name} · Links expire automatically after {config?.shareLinkExpiryMinutes || 10} minutes
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close share modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <button
            onClick={handleCreate}
            disabled={creating}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-[13px] font-semibold transition-colors"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
            Generate {config?.shareLinkExpiryMinutes || 10}-Minute Share Link
          </button>

          <div className="max-h-[45vh] overflow-y-auto space-y-2.5">
            {loading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading links…
              </div>
            ) : shares.length === 0 ? (
              <p className="text-center text-sm text-slate-400 py-6">
                No share links generated yet. Anyone with a valid link can download until it expires.
              </p>
            ) : (
              shares.map((s) => {
                const isExpired = new Date(s.expiresAt).getTime() <= Date.now();
                const isRevoked = Boolean(s.revokedAt);
                const inactive = isExpired || isRevoked;

                return (
                  <div
                    key={s.id}
                    className={`p-3.5 rounded-xl border ${
                      inactive ? 'bg-slate-50 border-slate-200 opacity-75' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                        <Clock className={`w-3.5 h-3.5 ${inactive ? 'text-rose-500' : 'text-emerald-600'}`} />
                        {isRevoked ? (
                          <span className="text-rose-600">Revoked (HTTP 410)</span>
                        ) : isExpired ? (
                          <span className="text-rose-600">Expired (HTTP 410)</span>
                        ) : (
                          <span className="text-emerald-700">{formatCountdown(s.expiresAt)}</span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {s.downloadCount} {s.downloadCount === 1 ? 'download' : 'downloads'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        readOnly
                        value={s.url}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11.5px] font-mono text-slate-700"
                      />
                      <button
                        onClick={() => handleCopy(s)}
                        className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600"
                        title="Copy URL"
                      >
                        {copiedId === s.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600"
                        title="Test link in new tab"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {!inactive && (
                        <button
                          onClick={() => handleRevoke(s.id)}
                          className="p-2 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600"
                          title="Revoke link"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="text-[10.5px] text-slate-400 mt-1.5">
                      Created by {s.createdByName} · Expires {formatDateTime(s.expiresAt)}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
