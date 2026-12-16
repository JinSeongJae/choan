// 사용자가 만든 연습 상황을 잠깐만 메모리에 둔다 (저장하지 않음). 세션과 같은 6시간 뒤 사라진다.

import type { Scenario } from "../scenarios/schema";

const TTL_MS = 6 * 60 * 60 * 1000;
const MAX = 300;

export class CustomScenarioStore {
  private items = new Map<string, { scenario: Scenario; createdAt: number }>();

  add(scenario: Scenario): void {
    this.sweep();
    this.items.set(scenario.id, { scenario, createdAt: Date.now() });
  }

  get(id: string): Scenario | undefined {
    const it = this.items.get(id);
    if (!it) return undefined;
    if (Date.now() - it.createdAt > TTL_MS) {
      this.items.delete(id);
      return undefined;
    }
    return it.scenario;
  }

  private sweep() {
    const now = Date.now();
    for (const [id, it] of this.items) {
      if (now - it.createdAt > TTL_MS) this.items.delete(id);
    }
    while (this.items.size >= MAX) {
      const oldest = this.items.keys().next().value;
      if (oldest === undefined) break;
      this.items.delete(oldest);
    }
  }
}
