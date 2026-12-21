import { describe, expect, it } from "vitest";
import { addNote, analyzeHabits, parseNotes, type PlayNote } from "../shared/habits";
import { afterListening, MAX_EMPTY } from "../src/call";
import type { MomentKind } from "../shared/types";

const play = (i: number, ...kinds: MomentKind[]): PlayNote => ({ id: `${i}`, at: i, kinds });

describe("내 말버릇", () => {
  it("3판부터 분석한다", () => {
    expect(analyzeHabits([])).toEqual({ plays: 0, needed: 3, habits: [] });
    expect(analyzeHabits([play(1, "retreat"), play(2, "retreat")])).toMatchObject({ needed: 1, habits: [] });
    expect(analyzeHabits([play(1, "retreat"), play(2, "retreat"), play(3)]).habits).toMatchObject([
      { kind: "retreat", count: 2 },
    ]);
  });

  it("2판 이상 나온 것만, 많은 순서로 최대 3개, 최근 10판만 본다", () => {
    const old = [play(1, "honorific"), play(2, "honorific")];
    const recent = Array.from({ length: 10 }, (_, i) =>
      play(i + 3, "missed", ...(i < 5 ? (["retreat"] as const) : []), ...(i < 4 ? (["swayed"] as const) : []), ...(i < 3 ? (["aggressive"] as const) : []), ...(i < 1 ? (["too_indirect"] as const) : [])),
    );
    const r = analyzeHabits([...old, ...recent]);
    expect(r.plays).toBe(10);
    expect(r.habits.map((h) => [h.kind, h.count])).toEqual([["missed", 10], ["retreat", 5], ["swayed", 4]]);
  });

  it("같은 결과는 한 번만, 되감은 판은 되감은 턴부터만 센다", () => {
    const m = [{ turn: 1, kind: "retreat" as const }, { turn: 3, kind: "missed" as const }, { turn: 4, kind: "missed" as const }];
    const one = addNote([], "a-1", m, null, 1);
    expect(one[0]!.kinds).toEqual(["retreat", "missed"]);
    expect(addNote(one, "a-1", m, null, 2)).toBe(one);
    expect(addNote(one, "a-2", m, 3, 2)[1]!.kinds).toEqual(["missed"]);
  });

  it("대화 원문은 저장하지 않고, 틀린 모양은 버린다", () => {
    const moments = [{ turn: 1, kind: "retreat" as const, quote: "비밀 이야기" }];
    expect(JSON.stringify(addNote([], "a", moments, null, 1))).toBe('[{"id":"a","at":1,"kinds":["retreat"]}]');
    expect(parseNotes([{ id: "a", at: 1, kinds: ["retreat", "toString"], quote: "x" }, null, { id: 1 }])).toEqual([
      { id: "a", at: 1, kinds: ["retreat"] },
    ]);
    expect(parseNotes({})).toEqual([]);
  });
});

describe("음성 통화 규칙", () => {
  it("들은 말이 있으면 보내고, 없으면 몇 번 다시 듣다가 멈춘다", () => {
    expect(afterListening("안녕하세요", "network", 0)).toBe("send");
    expect(afterListening(" ", "no-speech", 0)).toBe("relisten");
    expect(afterListening("", null, MAX_EMPTY)).toBe("pause");
    expect(afterListening("", "not-allowed", 0)).toBe("pause");
  });
});
