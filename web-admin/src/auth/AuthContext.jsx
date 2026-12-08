import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { tokenStore } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => tokenStore.get()?.user || null);
  const [loading, setLoading] = useState(!!tokenStore.get());

  useEffect(() => {
    if (!tokenStore.get()) return;
    api
      .get('/auth/me')
      .then(({ data }) => {
        setUser(data);
        tokenStore.set({ ...tokenStore.get(), user: data });
      })
      .catch(() => {
        tokenStore.clear();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (identifier, password) => {
    const { data } = await api.post('/auth/login', { identifier, password, scope: 'admin' });
    tokenStore.set({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    const t = tokenStore.get();
    try {
      await api.post('/auth/logout', { refreshToken: t?.refreshToken });
    } catch {
      /* ignore */
    }
    tokenStore.clear();
    setUser(null);
  }, []);

  // ADMIN (quản trị hệ thống) và MANAGER (quản lý cơ sở) có mọi quyền; phạm vi cơ sở do backend giới hạn
  const can = useCallback((...perms) => !!user && (['ADMIN', 'MANAGER'].includes(user.role) || perms.some((p) => user.permissions?.includes(p))), [user]);

  const value = useMemo(() => ({ user, loading, login, logout, can, isManager: user?.role === 'MANAGER', isAdmin: user?.role === 'ADMIN' }), [user, loading, login, logout, can]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
