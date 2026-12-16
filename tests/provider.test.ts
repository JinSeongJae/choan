import { describe, expect, it } from "vitest";
import { toGeminiSchema } from "../server/llm/provider";
import { JudgmentSchema } from "../server/engine/judgment";

// Gemini responseJsonSchema가 지원하는 키 (SDK 타입 설명에 적힌 목록)
const ALLOWED = new Set([
  "$id", "$defs", "$ref", "$anchor", "type", "format", "title", "description", "enum",
  "items", "prefixItems", "minItems", "maxItems", "minimum", "maximum", "anyOf", "oneOf",
  "properties", "additionalProperties", "required", "propertyOrdering",
]);

function keysDeep(node: unknown, out = new Set<string>(), inProps = false): Set<string> {
  if (Array.isArray(node)) node.forEach((n) => keysDeep(n, out));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (!inProps) out.add(k);
      // properties 아래의 키는 필드 이름이지 스키마 키워드가 아니다
      if (k === "properties" && v && typeof v === "object") {
        for (const child of Object.values(v)) keysDeep(child, out);
      } else keysDeep(v, out, false);
    }
  }
  return out;
}

describe("Gemini 판정 스키마", () => {
  const schema = toGeminiSchema(JudgmentSchema);

  it("지원하지 않는 JSON Schema 키워드를 쓰지 않는다", () => {
    const unsupported = [...keysDeep(schema)].filter((k) => !ALLOWED.has(k));
    expect(unsupported).toEqual([]);
  });

  it("판정 필드가 모두 필수로 들어간다", () => {
    expect((schema.required as string[]).sort()).toEqual(Object.keys(JudgmentSchema.shape).sort());
  });
});
