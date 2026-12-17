import { useState } from "react";
import type { Moment, SessionView } from "../shared/types";
import { Intro } from "./screens/Intro";
import { Setup } from "./screens/Setup";
import { Chat } from "./screens/Chat";
import { Result } from "./screens/Result";
import { api } from "./api";

type Screen =
  | { name: "intro" }
  | { name: "setup" }
  | { name: "chat"; session: SessionView; hint?: Moment }
  | { name: "result"; session: SessionView };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: "intro" });
  const toIntro = () => setScreen({ name: "intro" });
  const toSetup = () => setScreen({ name: "setup" });

  async function nextStage(session: SessionView, goalIndex: number) {
    const view = await api.start({
      scenarioId: session.scenario.id,
      personality: session.personality.id,
      goalIndex,
    });
    setScreen({ name: "chat", session: view });
  }

  async function retry(session: SessionView, moment: Moment) {
    const view = await api.rewind(session.sessionId, moment.turn);
    setScreen({ name: "chat", session: view, hint: moment });
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>
          <button type="button" className="brand" onClick={toIntro}>
            어려운 대화 리허설
          </button>
        </h1>
      </header>
      <main className="app-main">
        {screen.name === "intro" && <Intro onStart={toSetup} />}
        {screen.name === "setup" && (
          <Setup onStarted={(session) => setScreen({ name: "chat", session })} />
        )}
        {screen.name === "chat" && (
          <Chat
            key={`${screen.session.sessionId}-${screen.session.attempt}`}
            initial={screen.session}
            hint={screen.hint}
            onRestart={toSetup}
            onFinished={() => setScreen({ name: "result", session: screen.session })}
          />
        )}
        {screen.name === "result" && (
          <Result
            key={`${screen.session.sessionId}-${screen.session.attempt}`}
            session={screen.session}
            onRestart={toSetup}
            onRetry={(m) => retry(screen.session, m)}
            onNextStage={(g) => nextStage(screen.session, g)}
          />
        )}
      </main>
    </div>
  );
}
