import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { config } from "./config";
import { createApp } from "./app";

const isProd = process.env.NODE_ENV === "production";
// 배포(Render 등)에서는 외부 접속을 받아야 하므로 0.0.0.0, 내 컴퓨터 개발 중에는 127.0.0.1만
const host = process.env.HOST ?? (isProd ? "0.0.0.0" : "127.0.0.1");

const app = createApp();

if (isProd) {
  // 배포에서는 서버 하나가 빌드된 화면(dist)과 /api를 함께 제공한다
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
  const index = path.join(dist, "index.html");
  if (!fs.existsSync(index)) {
    throw new Error("dist/index.html이 없습니다. 먼저 npm run build를 실행하세요");
  }
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  // 화면 주소는 모두 index.html로 (API 주소는 위에서 이미 처리됨)
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(index);
  });
}

app.listen(config.port, host, () => {
  console.log(
    `서버: http://${host}:${config.port}  (${isProd ? "배포" : "개발"}, 공급자 ${config.provider}, 판정 ${config.models.judge}, 연기 ${config.models.actor})`,
  );
});

// 90일 동안 쓰지 않은 비회원 계정을 켤 때와 하루에 한 번 지운다
const purge = () =>
  (app.locals.purgeGuests as () => Promise<number>)()
    .then((n) => n > 0 && console.log(`[guest] 오래된 비회원 계정 ${n}개를 지웠습니다`))
    .catch(() => console.error("[guest] 오래된 비회원 계정을 정리하지 못했습니다"));
// 30일 지난 이용 로그도 함께 지운다 (수집을 꺼도 남은 로그는 지워지게)
const purgeLogs = () =>
  (app.locals.purgeServiceLogs as () => Promise<void>)().catch(() => console.error("[log] 오래된 이용 로그를 지우지 못했습니다"));
if (isProd) {
  setTimeout(purgeLogs, 60_000).unref();
  setInterval(purgeLogs, 86_400_000).unref();
  setTimeout(purge, 60_000).unref();
  setInterval(purge, 86_400_000).unref();
}

// Render는 배포하거나 재울 때 SIGTERM을 보낸다. 아직 저장하지 않은 통계를 저장하고 끈다 (최대 5초)
process.once("SIGTERM", () => {
  const flush = (app.locals.flushStats as () => Promise<unknown>)();
  const timeout = new Promise((r) => setTimeout(r, 5000));
  void Promise.race([flush, timeout]).finally(() => process.exit(0));
});
