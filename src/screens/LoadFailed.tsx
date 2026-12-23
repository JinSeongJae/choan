/** 화면에 필요한 정보를 받지 못했을 때: 이유와 다시 시도 버튼 */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="load-failed">
      <p role="alert" className="error">
        {message}
      </p>
      <button type="button" className="primary" onClick={onRetry}>
        다시 시도
      </button>
    </div>
  );
}
