import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api, getStoredToken, setStoredToken } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [tenant, setTenant] = useState(null);
  const [config, setConfig] = useState({
    quotaMB: 15,
    quotaBytes: 15 * 1024 * 1024,
    shareLinkExpiryMinutes: 10,
    maxVersionsKept: 3,
    allowedTypes: ['PDF', 'PNG', 'JPG', 'DOCX'],
    allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg', 'docx'],
    storageProvider: 'supabase',
    dbProvider: 'postgres',
    aiEnabled: false,
  });
  const [loading, setLoading] = useState(true);

  const hydrate = useCallback(async () => {
    try {
      const cfg = await api.getConfig();
      if (cfg) setConfig(cfg);
    } catch {
      // keep defaults if unreachable temporarily
    }

    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const data = await api.me();
      setUser(data.user);
      setTenant(data.tenant);
    } catch {
      setStoredToken('');
      setUser(null);
      setTenant(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const setSession = (data) => {
    setStoredToken(data.token);
    setUser(data.user);
    setTenant(data.tenant);
  };

  const updateTenant = (patch) => {
    setTenant((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const logout = () => {
    setStoredToken('');
    setUser(null);
    setTenant(null);
  };

  return (
    <AuthContext.Provider value={{ user, tenant, config, loading, setSession, updateTenant, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
