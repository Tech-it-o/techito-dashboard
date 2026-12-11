/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// อ่าน env ผ่าน globalThis เพราะโปรเจกต์ไม่ได้ลง @types/node
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const ttsPort = env.TTS_PORT ?? '8765';
const assistantPort = env.ASSISTANT_PORT ?? '8766';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
    // ให้เปิดผ่านชื่อ Tailscale ได้ (https://<เครื่อง>.<tailnet>.ts.net) ใช้กับ vite preview ด้วย (npm run online)
    allowedHosts: ['.ts.net'],
    // โฟลเดอร์ server/ มี .venv/โมเดลเสียงใหญ่หลาย GB และ data/state.json ที่ถูกเขียนบ่อย หน้าเว็บไม่ได้ใช้ไฟล์ในนั้น
    // ไม่ต้องเฝ้าดู ไม่งั้นตัวเฝ้าไฟล์กินซีพียูสูงเมื่อเปิดทิ้งไว้นาน
    watch: { ignored: ['**/server/**'] },
    proxy: {
      // ผู้ช่วย AI (server/assistant.py) — npm run ai
      '/api/assistant': `http://127.0.0.1:${assistantPort}`,
      // เซิร์ฟเวอร์ TTS ในเครื่อง (server/server.py) — npm run tts
      // เปลี่ยน port ได้ด้วย TTS_PORT (เช่น ทดสอบเซิร์ฟเวอร์ตัวที่สองโดยไม่ต้องปิดตัวหลัก)
      '/api': `http://127.0.0.1:${ttsPort}`,
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
