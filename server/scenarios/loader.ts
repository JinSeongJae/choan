import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ScenarioSchema, type Scenario } from "./schema";
import { stageProblems } from "./stage";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(here, "data");

let cache: Map<string, Scenario> | null = null;

/** scenarios/data/*.json을 읽어 zod로 검증한다. 하나라도 틀리면 서버가 뜨지 않게 예외를 던진다. */
export function loadScenarios(): Map<string, Scenario> {
  if (cache) return cache;
  const map = new Map<string, Scenario>();
  const files = fs.readdirSync(DATA_DIR).filter((f) => f.endsWith(".json")).sort();
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8"));
    const result = ScenarioSchema.safeParse(raw);
    if (!result.success) {
      throw new Error(`시나리오 ${file}가 스키마에 맞지 않습니다:\n${result.error.message}`);
    }
    const problems = stageProblems(result.data);
    if (problems.length > 0) {
      throw new Error(`시나리오 ${file}의 도전 단계 설정이 잘못됐습니다:\n${problems.join("\n")}`);
    }
    if (map.has(result.data.id)) throw new Error(`시나리오 id 중복: ${result.data.id}`);
    map.set(result.data.id, result.data);
  }
  const orders = [...map.values()].flatMap((s) => (s.unlockOrder === undefined ? [] : [s.unlockOrder])).sort((a, b) => a - b);
  if (orders.some((n, i) => n !== i + 1)) throw new Error(`잠긴 상황의 unlockOrder는 1부터 빠짐없이, 겹치지 않게: ${orders.join(",")}`);
  cache = map;
  return map;
}

export function getScenario(id: string): Scenario {
  const s = loadScenarios().get(id);
  if (!s) throw new Error(`없는 시나리오: ${id}`);
  return s;
}
