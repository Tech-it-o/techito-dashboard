/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
    proxy: {
      // ผู้ช่วย AI (tts-server/assistant.py) — npm run ai
      '/api/assistant': 'http://127.0.0.1:8766',
      // เซิร์ฟเวอร์ TTS ในเครื่อง (tts-server/server.py) — npm run tts
      '/api': 'http://127.0.0.1:8765',
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
