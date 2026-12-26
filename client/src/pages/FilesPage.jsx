import { useState } from 'react';
import {
  Search,
  Upload,
  Eye,
  Download,
  History,
  Share2,
  Trash2,
  Sparkles,
  FolderOpen,
} from 'lucide-react';
import { formatBytes, formatRelativeTime, getTypeBadgeClasses } from '../lib/format';
import { triggerBrowserDownload } from '../lib/api';

const FILTER_TYPES = ['ALL', 'PDF', 'PNG', 'JPG', 'DOCX'];

export function FilesPage({
  files,
  config,
  onOpenUpload,
  onPreview,
  onVersions,
  onShare,
  onDelete,
  onToast,
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const filtered = files.filter((f) => {
    const matchesSearch = !search.trim() || f.name.toLowerCase().includes(search.trim().toLowerCase());
    const matchesType =
      typeFilter === 'ALL' ||
      f.extension.toLowerCase() === typeFilter.toLowerCase() ||
      (typeFilter === 'JPG' && f.extension.toLowerCase() === 'jpeg');
    return matchesSearch && matchesType;
  });

  const handleDownload = async (file) => {
    try {
      await triggerBrowserDownload(file.id, file.name);
      onToast?.({ type: 'success', message: `Downloaded ${file.name}` });
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">File Vault</h1>
          <p className="text-[13.5px] text-slate-500 mt-0.5">
            Accepted types: {config?.allowedTypes?.join(', ') || 'PDF, PNG, JPG, DOCX'} · Max{' '}
            {config?.maxVersionsKept || 3} versions kept per file.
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

      {/* Controls */}
      <div className="card-surface p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files by name…"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-[13px] focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {FILTER_TYPES.map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors ${
                typeFilter === t
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="card-surface overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-14 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <FolderOpen className="w-6 h-6" />
            </div>
            <h3 className="font-semibold text-slate-900">
              {files.length === 0 ? 'Your vault is empty' : 'No matching files'}
            </h3>
            <p className="text-[13px] text-slate-500 mt-1">
              {files.length === 0
                ? 'Upload PDF, PNG, JPG, or DOCX documents to share securely.'
                : 'Try adjusting your search or type filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-5">File</th>
                  <th className="py-3 px-4">Versions</th>
                  <th className="py-3 px-4">Latest Size</th>
                  <th className="py-3 px-4">Updated</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {filtered.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border shrink-0 ${getTypeBadgeClasses(f.extension)}`}
                        >
                          {f.extension}
                        </span>
                        <div className="min-w-0">
                          <button
                            onClick={() => onPreview(f)}
                            className="font-semibold text-slate-900 hover:text-blue-600 text-left truncate max-w-xs block"
                          >
                            {f.name}
                          </button>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {f.isDeduplicated && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                <Sparkles className="w-2.5 h-2.5" />
                                Deduplicated
                              </span>
                            )}
                            {f.activeShares > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {f.activeShares} active {f.activeShares === 1 ? 'link' : 'links'}
                              </span>
                            )}
                            {f.aiTags?.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        onClick={() => onVersions(f)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-amber-50 hover:text-amber-700 text-slate-700 text-[12px] font-semibold transition-colors"
                      >
                        <History className="w-3.5 h-3.5" />
                        v{f.currentVersion} ({f.versionCount}/{config?.maxVersionsKept || 3})
                      </button>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-700 whitespace-nowrap">
                      {formatBytes(f.sizeBytes)}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                      <div>{formatRelativeTime(f.updatedAt)}</div>
                      <div className="text-[11px] text-slate-400">by {f.uploadedByName}</div>
                    </td>
                    <td className="py-3.5 px-5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => onPreview(f)}
                          title="Preview"
                          className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDownload(f)}
                          title="Download"
                          className="p-2 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onVersions(f)}
                          title="Versions"
                          className="p-2 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onShare(f)}
                          title="Share link"
                          className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onDelete(f)}
                          title="Delete file"
                          className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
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
