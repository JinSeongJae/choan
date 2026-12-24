import { Component, type ReactNode } from "react";
import { logProgramError } from "../log";

/** 화면을 그리다 오류가 나면 빈 화면 대신 안내와 새로고침 버튼을 보여 준다 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(e: unknown) {
    logProgramError(e);
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="app">
        <main className="app-main load-failed" role="alert">
          <h2>화면을 보여 주지 못했어요</h2>
          <p>새로고침하면 처음 화면부터 다시 시작해요. 진행하던 대화는 이어지지 않아요.</p>
          <button type="button" className="primary" onClick={() => window.location.reload()}>
            새로고침
          </button>
        </main>
      </div>
    );
  }
}
