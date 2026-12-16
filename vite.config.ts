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
    environment: "node",
  },
});
