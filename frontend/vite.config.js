import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true, // backend-ის CORS (CLIENT_URL) ამ მისამართს ელოდება
  },
});
