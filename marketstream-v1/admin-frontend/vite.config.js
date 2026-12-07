import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.BACKEND_URL || 'http://127.0.0.1:8000';
  const proxy = {
    '/api': { target, changeOrigin: false },
    '/ws': { target, ws: true, changeOrigin: false },
  };
  return {
    server: { host: 'localhost', port: 5174, strictPort: true, proxy },
    preview: { host: 'localhost', port: 5174, strictPort: true, proxy },
  };
});
