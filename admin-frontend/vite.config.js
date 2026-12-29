import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// strictPort: backend-ის CORS (ADMIN_URL) ამ მისამართს ელოდება — სხვა პორტზე ჩუმად გადასვლა გაუგებარ შეცდომას მოგვცემდა
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, strictPort: true },
  preview: { port: 5174, strictPort: true },
});
