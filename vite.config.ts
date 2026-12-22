import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // 브라우저는 Claude API를 직접 부르지 않는다. 모든 /api 요청은 Express 서버로 보낸다.
    proxy: { "/api": "http://localhost:8787" },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    // 보안 규칙 테스트는 Firestore 에뮬레이터가 필요해서 npm run test:rules로 따로 돌린다
    exclude: process.env.FIRESTORE_EMULATOR_HOST ? [] : ["tests/rules/**"],
    environment: "node",
    // 대화 API 열쇠(X-Session-Key)를 supertest 요청에 자동으로 붙인다
    setupFiles: ["tests/setup/session-key.ts"],
  },
});
