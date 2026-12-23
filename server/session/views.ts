// 브라우저로 나가는 값은 전부 여기서 만든다. 필드를 하나하나 골라 담고, 객체를 통째로 넘기지 않는다.

import { PERSONALITIES, type PersonalityId } from "../../shared/personalities";
import type { Mood, PublicPersonality, PublicScenario, SessionView } from "../../shared/types";
import type { EngineState, Stance } from "../engine/engine";
import type { Scenario } from "../scenarios/schema";
import type { Session } from "./store";
import { endTextOf } from "./ending";
import { safetyNotice } from "../../shared/safety";
import { requiredGoalIndex } from "../scenarios/stage";

export function publicPersonality(id: PersonalityId): PublicPersonality {
  const p = PERSONALITIES[id];
  return { id: p.id, label: p.label, example: p.example };
}

export function publicScenario(s: Scenario): PublicScenario {
  const custom = s.id.startsWith("custom-");
  return {
    id: s.id,
    title: s.title,
    category: s.category,
    userRole: s.userRole,
    counterpartRole: s.counterpartRole,
    relationship: s.relationship,
    situation: s.situation,
    goals: s.goalOptions.map((g, index) => ({
      index,
      label: g.label,
      stage: g.stage ?? null,
      requires: requiredGoalIndex(s, index),
    })),
    personalities: s.personalityOptions.map(publicPersonality),
    profile: s.counterpartProfile
      ? {
          ageBand: s.counterpartProfile.ageBand,
          gender: s.counterpartProfile.gender,
          archetype: s.counterpartProfile.archetype,
        }
      : null,
    custom,
  };
}

export function moodOf(state: EngineState, stance: Stance | null): Mood {
  switch (state.ended) {
    case "agreed":
      return "agreed";
    case "no_deal":
      return "neutral";
    case "walked_out":
      return "walked_out";
    case "broken":
      return "broken";
    case "turn_limit":
      return "tired";
  }
  switch (stance) {
    case "softening":
      return "warming";
    case "conceding":
      return "yielding";
    case "annoyed":
      return "annoyed";
    default:
      return "neutral";
  }
}

export function sessionView(s: Session, voice = false): SessionView {
  const last = s.log.at(-1);
  return {
    sessionId: s.id,
    attempt: s.attempt,
    rewoundFrom: s.rewoundFrom,
    scenario: publicScenario(s.scenario),
    personality: publicPersonality(s.personality),
    goalIndex: s.goalIndex,
    goalLabel: s.scenario.goalOptions[s.goalIndex]!.label,
    stage: s.scenario.goalOptions[s.goalIndex]!.stage ?? null,
    history: s.history.map((l) => ({ speaker: l.speaker, text: l.text })),
    turn: s.state.turn,
    maxTurns: s.rules.maxTurns,
    mood: moodOf(s.state, last?.directive.stance ?? null),
    ended: s.state.ended,
    endText: endTextOf(s),
    safety: s.safetyStop ? safetyNotice(s.safetyStop) : null,
    voice,
  };
}
