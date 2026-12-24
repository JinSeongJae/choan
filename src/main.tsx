import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { api } from "./api";
import { watchErrors } from "./log";
import { ErrorBoundary } from "./screens/ErrorBoundary";
import "./styles.css";

watchErrors();

// 방문 횟수를 익명으로 한 번 센다. 같은 탭에서 새로 고친 것은 다시 세지 않는다
try {
  if (!sessionStorage.getItem("ttr.visited")) {
    sessionStorage.setItem("ttr.visited", "1");
    api.visit().catch(() => {});
  }
} catch {
  // 저장소를 막아 둔 브라우저에서는 세지 않는다
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
