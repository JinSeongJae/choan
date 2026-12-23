// 대화가 끝났을 때 보여 줄 말. 거절된 채 끝난 것을 "합의"라고 하지 않는다.

import { ro } from "../../shared/josa";
import type { Session } from "./store";

export function endTextOf(s: Pick<Session, "state" | "scenario" | "goalIndex">): string | null {
  const st = s.state;
  const label = s.scenario.outcomeLadder[st.offerLevel]!;
  switch (st.ended) {
    case null:
      return null;
    case "agreed":
      return st.offerLevel >= s.scenario.goalOptions[s.goalIndex]!.target
        ? "목표를 이뤘어요"
        : `‘${label}’${ro(label).slice(label.length)} 이야기를 마무리했어요`;
    case "no_deal":
      return "목표를 이루지 못하고 끝났어요";
    case "walked_out":
      return "상대가 대화를 끊었어요";
    case "broken":
      return "관계가 크게 상해서 끝났어요";
    case "turn_limit":
      return "정해진 턴을 다 써서 끝났어요";
  }
}
