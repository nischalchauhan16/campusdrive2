import { useState } from 'react';
import {
  Cloud,
  LayoutDashboard,
  FolderOpen,
  History,
  Settings,
  LogOut,
  Upload,
  Menu,
  X,
  ShieldCheck,
} from 'lucide-react';
import { formatBytes } from '../lib/format';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'files', label: 'File Vault', icon: FolderOpen },
  { id: 'activity', label: 'Activity Log', icon: History },
  { id: 'settings', label: 'Team & Settings', icon: Settings },
];

export function Layout({ user, tenant, usage, activeTab, onTabChange, onOpenUpload, onLogout, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const usedPercent = usage?.usedPercent ?? 0;
  const barColor =
    usedPercent >= 90 ? 'bg-rose-500' : usedPercent >= 70 ? 'bg-amber-500' : 'bg-blue-600';

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shadow-sm">
            <Cloud className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-bold text-[15px] tracking-tight text-slate-900 leading-none">
              CampusDrive
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              ABES Cloud Vault
            </div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Tenant badge */}
      <div className="px-4 pb-3">
        <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-blue-700">
            <ShieldCheck className="w-3 h-3" />
            Isolated Workspace
          </div>
          <div className="text-[13px] font-semibold text-slate-900 truncate mt-0.5">
            {tenant?.name || 'Workspace'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 capitalize">
            Role: <span className="font-medium text-slate-700">{user?.role}</span>
          </div>
        </div>
      </div>

      {/* Upload CTA */}
      <div className="px-4 pb-4">
        <button
          onClick={() => {
            onOpenUpload();
            setMobileOpen(false);
          }}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold text-[13px] shadow-sm transition-colors"
        >
          <Upload className="w-4 h-4" />
          Upload File
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => {
                onTabChange(id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
              {label}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Quota summary */}
      <div className="px-4 pt-3 pb-3 border-t border-slate-100">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1.5">
          <span>Storage used</span>
          <span className="font-semibold text-slate-900">{usedPercent.toFixed(1)}%</span>
        </div>
        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
            style={{ width: `${Math.max(usedPercent > 0 ? 2 : 0, Math.min(100, usedPercent))}%` }}
          />
        </div>
        <div className="text-[11px] text-slate-500 mt-1.5">
          {formatBytes(usage?.usedBytes || 0)} of {formatBytes(usage?.quotaBytes || 15 * 1024 * 1024)}
        </div>
      </div>

      {/* User Footer */}
      <div className="p-3 border-t border-slate-200 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
          {(user?.name || 'U').slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold text-slate-900 truncate">{user?.name}</div>
          <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
        </div>
        <button
          onClick={onLogout}
          title="Sign out"
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
          aria-label="Sign out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f6fa]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[82vw] h-full z-10">{SidebarContent}</div>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar (mobile) */}
        <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen(true)}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-bold text-[15px] text-slate-900">CampusDrive</span>
          </div>
          <button
            onClick={onOpenUpload}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
