import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.VITE_BACKEND_URL || 'http://localhost:4000';
  return {
    plugins: [react()],
    server: {
      port: 5173,
      // Proxy để gọi API cùng origin khi dev (không vướng CORS)
      proxy: { '/api': target, '/uploads': target },
    },
  };
});
