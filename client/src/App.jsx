import { useState, useEffect, useCallback } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { api } from './lib/api';
import { Layout } from './components/Layout';
import { ToastStack } from './components/Toast';
import { FileUploadModal } from './components/FileUploadModal';
import { FilePreviewModal } from './components/FilePreviewModal';
import { VersionsModal } from './components/VersionsModal';
import { ShareModal } from './components/ShareModal';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { FilesPage } from './pages/FilesPage';
import { ActivityPage } from './pages/ActivityPage';
import { SettingsPage } from './pages/SettingsPage';

function WorkspaceApp() {
  const { user, tenant, config, loading, updateTenant, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [usage, setUsage] = useState(null);
  const [files, setFiles] = useState([]);
  const [activities, setActivities] = useState([]);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);
  const [versionsFile, setVersionsFile] = useState(null);
  const [shareFile, setShareFile] = useState(null);
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type: 'info', ...toast }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshAll = useCallback(async () => {
    if (!tenant?.id) return;
    try {
      const [u, f, a] = await Promise.all([
        api.getUsage(tenant.id),
        api.listFiles(),
        api.getActivity({ limit: 150 }),
      ]);
      setUsage(u);
      setFiles(f.files || []);
      setActivities(a.activities || []);
    } catch (err) {
      addToast({ type: 'error', message: err.message });
    }
  }, [tenant?.id, addToast]);

  useEffect(() => {
    if (user && tenant?.id) {
      refreshAll();
    }
  }, [user, tenant?.id, refreshAll]);

  const handleDeleteFile = async (file) => {
    const confirmed = window.confirm(
      `Delete "${file.name}" and all its stored versions? This immediately frees its quota space.`
    );
    if (!confirmed) return;

    try {
      const res = await api.deleteFile(file.id);
      addToast({
        type: 'success',
        message: `Deleted ${file.name} and freed ${res.freedFormatted} immediately.`,
      });
      refreshAll();
    } catch (err) {
      addToast({ type: 'error', message: err.message });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6fa] text-slate-600 gap-2 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        Loading CampusDrive…
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthPage />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <Layout
        user={user}
        tenant={tenant}
        usage={usage}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenUpload={() => setUploadOpen(true)}
        onLogout={logout}
      >
        {activeTab === 'dashboard' && (
          <DashboardPage
            tenant={tenant}
            usage={usage}
            files={files}
            activities={activities}
            onOpenUpload={() => setUploadOpen(true)}
            onNavigate={setActiveTab}
            onPreview={setPreviewFile}
            onShare={setShareFile}
          />
        )}
        {activeTab === 'files' && (
          <FilesPage
            files={files}
            config={config}
            onOpenUpload={() => setUploadOpen(true)}
            onPreview={setPreviewFile}
            onVersions={setVersionsFile}
            onShare={setShareFile}
            onDelete={handleDeleteFile}
            onToast={addToast}
          />
        )}
        {activeTab === 'activity' && (
          <ActivityPage activities={activities} onRefresh={refreshAll} />
        )}
        {activeTab === 'settings' && (
          <SettingsPage
            user={user}
            tenant={tenant}
            config={config}
            onTenantUpdate={updateTenant}
            onToast={addToast}
          />
        )}
      </Layout>

      <FileUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        config={config}
        usage={usage}
        onUploaded={() => refreshAll()}
      />

      <FilePreviewModal
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        onToast={addToast}
      />

      <VersionsModal
        file={versionsFile}
        onClose={() => setVersionsFile(null)}
        onRestored={() => refreshAll()}
        onToast={addToast}
      />

      <ShareModal
        file={shareFile}
        config={config}
        onClose={() => setShareFile(null)}
        onChanged={() => refreshAll()}
        onToast={addToast}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceApp />
    </AuthProvider>
  );
}
