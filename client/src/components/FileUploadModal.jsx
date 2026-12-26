import { useState, useRef } from 'react';
import { UploadCloud, X, AlertCircle, CheckCircle2, FileText, Sparkles, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';

export function FileUploadModal({ open, onClose, config, usage, onUploaded }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const inputRef = useRef(null);

  if (!open) return null;

  const allowedTypes = config?.allowedTypes || ['PDF', 'PNG', 'JPG', 'DOCX'];
  const acceptStr = (config?.allowedExtensions || ['pdf', 'png', 'jpg', 'jpeg', 'docx'])
    .map((e) => `.${e}`)
    .join(',');

  const reset = () => {
    setSelectedFile(null);
    setError('');
    setResult(null);
    setUploading(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const pickFile = (file) => {
    if (!file) return;
    setError('');
    setResult(null);
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError('');
    setResult(null);

    try {
      const data = await api.uploadFile(selectedFile);
      setResult(data);
      onUploaded?.(data);
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-bold text-slate-900">Upload to Vault</h2>
            <p className="text-[12px] text-slate-500 mt-0.5">
              Same filename creates a new version (latest {config?.maxVersionsKept || 3} kept).
            </p>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close upload modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              pickFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => inputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-8 text-center transition-colors cursor-pointer ${
              dragActive
                ? 'border-blue-500 bg-blue-50/60'
                : 'border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/30'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept={acceptStr}
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
            <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mx-auto mb-3">
              <UploadCloud className="w-6 h-6" />
            </div>
            <p className="text-[14px] font-semibold text-slate-900">
              Drop a file here or click to browse
            </p>
            <p className="text-[12px] text-slate-500 mt-1">
              Allowed: <span className="font-semibold text-slate-700">{allowedTypes.join(', ')}</span> · Remaining:{' '}
              <span className="font-semibold text-emerald-700">
                {formatBytes(usage?.remainingBytes ?? (config?.quotaBytes || 15 * 1024 * 1024))}
              </span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1.5">
              Stored directly in cloud object storage — never on server disk
            </p>
          </div>

          {/* Selected file */}
          {selectedFile && !result && (
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <FileText className="w-5 h-5 text-blue-600 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-slate-900 truncate">{selectedFile.name}</div>
                <div className="text-[11px] text-slate-500">
                  {formatBytes(selectedFile.size)} ({selectedFile.size.toLocaleString()} bytes)
                </div>
              </div>
              <button
                onClick={reset}
                className="text-xs font-medium text-slate-500 hover:text-rose-600"
              >
                Clear
              </button>
            </div>
          )}

          {/* Error alert (shows EXACT server quota numbers / type rejection) */}
          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px]">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="break-words leading-snug">{error}</div>
            </div>
          )}

          {/* Success summary */}
          {result && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Uploaded {result.file.name} (v{result.version.versionNumber})
              </div>
              <div className="text-[12px] text-emerald-800 space-y-1">
                {result.deduplicated && (
                  <div className="flex items-center gap-1.5 text-indigo-700 font-medium">
                    <Sparkles className="w-3.5 h-3.5" />
                    Deduplicated! Identical content hash already stored — 0 extra bytes counted.
                  </div>
                )}
                {result.prunedVersions?.length > 0 && (
                  <div>
                    Auto-deleted older {result.prunedVersions.length === 1 ? 'version' : 'versions'}:{' '}
                    {result.prunedVersions.map((v) => `v${v.versionNumber}`).join(', ')} (max{' '}
                    {config?.maxVersionsKept || 3} kept).
                  </div>
                )}
                {result.file.aiTags?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-1">
                    <span className="text-[11px] font-semibold text-emerald-700">Auto-tags:</span>
                    {result.file.aiTags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[11px] font-medium text-emerald-800"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            onClick={handleClose}
            className="px-4 py-2 rounded-xl text-[13px] font-medium text-slate-600 hover:bg-slate-200/70"
          >
            {result ? 'Done' : 'Cancel'}
          </button>
          {result ? (
            <button
              onClick={reset}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold"
            >
              Upload Another
            </button>
          ) : (
            <button
              onClick={handleUpload}
              disabled={!selectedFile || uploading}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-[13px] font-semibold transition-colors"
            >
              {uploading && <Loader2 className="w-4 h-4 animate-spin" />}
              {uploading ? 'Uploading…' : 'Upload File'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
