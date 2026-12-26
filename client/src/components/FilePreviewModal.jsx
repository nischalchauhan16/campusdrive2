import { useEffect, useState } from 'react';
import { X, Download, Sparkles, Loader2, FileText, AlertCircle } from 'lucide-react';
import { api, triggerBrowserDownload } from '../lib/api';
import { formatBytes, getTypeBadgeClasses } from '../lib/format';

export function FilePreviewModal({ file, onClose, onToast }) {
  const [blobUrl, setBlobUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const ext = (file?.extension || '').toLowerCase();
  const isPdf = ext === 'pdf';
  const isImage = ext === 'png' || ext === 'jpg' || ext === 'jpeg';
  const canPreview = isPdf || isImage;

  useEffect(() => {
    if (!file || !canPreview) return undefined;
    let cancelled = false;
    let url = '';

    setLoading(true);
    setError('');
    setBlobUrl('');

    api
      .previewFileBlob(file.id)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setBlobUrl(url);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load preview.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, canPreview]);

  if (!file) return null;

  const handleDownload = async () => {
    try {
      await triggerBrowserDownload(file.id, file.name);
      onToast?.({ type: 'success', message: `Downloaded ${file.name}` });
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[2px]">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${getTypeBadgeClasses(ext)}`}>
              {ext}
            </span>
            <h2 className="text-[15px] font-bold text-slate-900 truncate">{file.name}</h2>
            <span className="text-[12px] text-slate-400 shrink-0">
              v{file.currentVersion} · {formatBytes(file.sizeBytes)}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* AI Summary / Tags bar for PDFs */}
        {(file.aiSummary || file.aiTags?.length > 0) && (
          <div className="px-5 py-3 bg-indigo-50/70 border-b border-indigo-100 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
              <Sparkles className="w-3.5 h-3.5" />
              {file.aiSource === 'huggingface' ? 'AI Summary (Hugging Face)' : 'Auto-Generated Summary & Tags'}
            </div>
            {file.aiSummary && (
              <p className="text-[12.5px] text-slate-700 leading-relaxed">{file.aiSummary}</p>
            )}
            {file.aiTags?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {file.aiTags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-[11px] font-medium text-indigo-700"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-[380px] bg-slate-100 flex items-center justify-center overflow-auto p-4">
          {!canPreview ? (
            <div className="text-center max-w-sm bg-white p-8 rounded-2xl border border-slate-200">
              <FileText className="w-10 h-10 text-blue-600 mx-auto mb-3" />
              <h3 className="font-semibold text-slate-900">Inline preview unavailable for .{ext}</h3>
              <p className="text-xs text-slate-500 mt-1.5">
                Browser previews support PDF, PNG, and JPG files. Click download to open this DOCX document locally.
              </p>
              <button
                onClick={handleDownload}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                <Download className="w-3.5 h-3.5" />
                Download {file.name}
              </button>
            </div>
          ) : loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              Loading preview from object storage…
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-sm text-rose-700 bg-rose-50 px-4 py-3 rounded-xl border border-rose-200">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          ) : isImage ? (
            <img
              src={blobUrl}
              alt={file.name}
              className="max-h-[68vh] max-w-full object-contain rounded-lg shadow-sm bg-white"
            />
          ) : (
            <iframe
              src={blobUrl}
              title={file.name}
              className="w-full h-[68vh] rounded-lg border border-slate-200 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
