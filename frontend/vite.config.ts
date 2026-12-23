import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Inlined fonts would be refused by the server's content security policy.
  build: { assetsInlineLimit: 0 },
  server: {
    port: 5173,
    strictPort: true,
    // The page and the API share one origin, in development and in production.
    proxy: { '/api': 'http://localhost:3000', '/mcp': 'http://localhost:3000' },
  },
});
