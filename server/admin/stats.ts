// 익명 이용 통계. 메모리에 모았다가 1분마다 한 번만 저장한다 (Firestore 쓰기를 아끼려고).
// 저장할 곳이 없으면(관리자 기능 꺼짐) 아무것도 세지 않는다.

import { dayKey, type Counter, type Counts } from "../../shared/adminStats";

export type SaveCounts = (day: string, delta: Counts) => Promise<void>;
export const FLUSH_MS = 60_000;

export class Stats {
  private pending = new Map<string, Counts>();
  private saving: Promise<void> | null = null;

  constructor(
    private save: SaveCounts | null,
    private now: () => number = Date.now,
  ) {}

  add(counter: Counter, n = 1) {
    if (!this.save || !(n > 0)) return;
    const c = this.today();
    c[counter] = (c[counter] ?? 0) + n;
  }

  /** 대화 시작. 직접 만든 상황은 내용을 알 수 없게 "custom"으로만 센다 */
  start(scenarioId: string) {
    if (!this.save) return;
    this.add("starts");
    const id = scenarioId.startsWith("custom-") ? "custom" : scenarioId;
    const s = (this.today().scenarios ??= {});
    s[id] = (s[id] ?? 0) + 1;
  }

  /** 모은 횟수를 저장한다. 실패하면 되돌려 놓고 다음에 다시 저장한다 */
  flush(): Promise<void> {
    return (this.saving ??= this.run().finally(() => (this.saving = null)));
  }

  private async run() {
    if (!this.save) return;
    const batch = this.pending;
    this.pending = new Map();
    for (const [day, delta] of batch) {
      try {
        await this.save(day, delta);
      } catch {
        console.error("[stats] 저장 실패, 다음에 다시 시도합니다");
        this.restore(day, delta);
      }
    }
  }

  private today(): Counts {
    return this.of(dayKey(this.now()));
  }
  private of(day: string): Counts {
    let c = this.pending.get(day);
    if (!c) this.pending.set(day, (c = {}));
    return c;
  }
  private restore(day: string, delta: Counts) {
    const c = this.of(day);
    const { scenarios, ...counts } = delta;
    for (const [k, v] of Object.entries(counts) as [Counter, number][]) c[k] = (c[k] ?? 0) + v;
    for (const [k, v] of Object.entries(scenarios ?? {})) (c.scenarios ??= {})[k] = (c.scenarios[k] ?? 0) + v;
  }
}
