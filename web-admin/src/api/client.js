import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || '/api';
// Gốc để ghép URL ảnh /uploads/...
export const FILE_BASE = API_URL.startsWith('http') ? API_URL.replace(/\/api\/?$/, '') : '';
export const fileUrl = (u) => (!u ? null : u.startsWith('http') ? u : `${FILE_BASE}${u}`);

const KEY = 'shuttleup_admin_auth';
const storage = window.sessionStorage;
export const tokenStore = {
  get: () => {
    try {
      return JSON.parse(storage.getItem(KEY)) || null;
    } catch {
      return null;
    }
  },
  set: (v) => {
    try {
      storage.setItem(KEY, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  },
  clear: () => {
    try {
      storage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};

const api = axios.create({ baseURL: API_URL, timeout: 20000 });

api.interceptors.request.use((config) => {
  const t = tokenStore.get();
  if (t?.accessToken) config.headers.Authorization = `Bearer ${t.accessToken}`;
  return config;
});

// Tự làm mới access token khi hết hạn (một request refresh dùng chung)
let refreshing = null;
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const code = error.response?.data?.code;
    const t = tokenStore.get();
    if (status === 401 && !original._retry && t?.refreshToken && !original.url.includes('/auth/')) {
      original._retry = true;
      try {
        refreshing = refreshing || axios.post(`${API_URL}/auth/refresh`, { refreshToken: t.refreshToken }).finally(() => setTimeout(() => (refreshing = null), 0));
        const { data } = await refreshing;
        tokenStore.set({ ...t, ...data });
        original.headers.Authorization = `Bearer ${data.accessToken}`;
        return api(original);
      } catch {
        tokenStore.clear();
        window.location.href = '/login';
      }
    }
    if (code === 'ACCOUNT_LOCKED') {
      tokenStore.clear();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export const errMsg = (e) => e?.response?.data?.message || e?.message || 'Có lỗi xảy ra';

export default api;
