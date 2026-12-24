// 이용 로그. 메모리에 모았다가 1분마다 묶어서 한 문서로 저장한다 (Firestore 쓰기는 회원 기록과 한도를 나눠 쓴다).
// 저장할 곳이 없거나 꺼 두었으면 아무것도 받지 않는다.

import type { LogBody, ServiceLog } from "../../shared/serviceLog";

export interface ServiceLogStore {
  addServiceLogs(logs: ServiceLog[]): Promise<void>;
  /** 최근에 저장한 묶음부터, 묶음 안은 받은 순서대로 */
  getServiceLogs(): Promise<ServiceLog[][]>;
}

/** 한 문서에 담는 최대 개수 */
const BUNDLE = 200;
/** 저장이 계속 실패해도 이만큼만 들고 있는다 */
const MAX_PENDING = 1000;
/** 서버 전체가 하루에 받는 최대 개수 */
export const MAX_PER_DAY = 20_000;
const SHOW = 100;

/** 켜고 끄는 값 하나를 화면 빌드와 서버가 함께 본다 */
export const serviceLogEnabled = (env: NodeJS.ProcessEnv = process.env) => env.VITE_SERVICE_LOG?.trim() === "1";

export class ServiceLogs {
  private pending: ServiceLog[] = [];
  private saving: Promise<void> | null = null;
  private day = "";
  private count = 0;

  constructor(
    private store: ServiceLogStore | null,
    private now: () => number = Date.now,
  ) {}

  get enabled() {
    return this.store !== null;
  }

  /** 받았으면 true, 한도를 넘었거나 꺼져 있으면 false */
  add(b: LogBody): boolean {
    if (!this.store || this.pending.length >= MAX_PENDING) return false;
    const today = new Date(this.now()).toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.count = 0;
    }
    if (this.count >= MAX_PER_DAY) return false;
    this.count++;
    this.pending.push({
      event: b.event,
      level: b.level,
      page: b.page,
      durationMs: b.durationMs ?? null,
      code: b.code ?? null,
      at: b.occurredAt,
    });
    return true;
  }

  /** 모은 로그를 저장한다. 실패하면 남겨 두고 다음에 다시 저장한다 */
  flush(): Promise<void> {
    return (this.saving ??= this.run().finally(() => (this.saving = null)));
  }

  private async run() {
    while (this.store && this.pending.length > 0) {
      const bundle = this.pending.slice(0, BUNDLE);
      try {
        await this.store.addServiceLogs(bundle);
      } catch {
        console.error("[log] 저장 실패, 다음에 다시 시도합니다");
        return;
      }
      this.pending.splice(0, bundle.length);
    }
  }

  /** 최근 것부터 100개 */
  async recent(problemsOnly: boolean): Promise<ServiceLog[]> {
    if (!this.store) return [];
    await this.flush();
    const all = (await this.store.getServiceLogs()).flatMap((b) => [...b].reverse());
    return all.filter((l) => !problemsOnly || l.level !== "info").slice(0, SHOW);
  }
}
