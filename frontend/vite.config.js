import { defineConfig } from 'vite';

const proxy = { '/api': process.env.SPENDWISE_API_URL || 'http://127.0.0.1:8081' };
export default defineConfig({
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
  preview: { host: '127.0.0.1', proxy },
  optimizeDeps: { include: ['react', 'react-dom/client', 'react/jsx-dev-runtime'] },
  esbuild: { jsx: 'automatic' },
});
