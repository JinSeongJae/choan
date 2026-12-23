import { BookOpen, CircleUserRound, Moon, Music, Sun } from "lucide-react";
import { useState } from "react";
import type { FeedbackReport, Moment, SessionView } from "../shared/types";
import { Intro } from "./screens/Intro";
import { Setup } from "./screens/Setup";
import { Chat } from "./screens/Chat";
import { Swap } from "./screens/Swap";
import { Result } from "./screens/Result";
import { Collection } from "./screens/Collection";
import { Admin } from "./screens/Admin";
import { Account } from "./screens/Account";
import { useTheme } from "./theme";
import { startGuest, useAccount } from "./account";
import { api } from "./api";
import { setSoundPrefs, useSoundPrefs } from "./sound";
import { sceneFor, useMusic } from "./music";

type Screen =
  | { name: "intro" }
  | { name: "setup"; scenarioId?: string }
  | { name: "chat"; session: SessionView; hint?: Moment }
  | { name: "result"; session: SessionView }
  | { name: "swap"; session: SessionView; report: FeedbackReport }
  | { name: "collection" }
  | { name: "account" }
  | { name: "admin" };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: "intro" });
  const toIntro = () => setScreen({ name: "intro" });
  const toSetup = () => setScreen({ name: "setup" });
  const toCollection = () => setScreen({ name: "collection" });
  const toAccount = () => setScreen({ name: "account" });
  const sound = useSoundPrefs();
  const [theme, toggleTheme] = useTheme();
  const account = useAccount();
  useMusic(sceneFor(screen.name));

  async function nextStage(session: SessionView, goalIndex: number) {
    const view = await api.start({
      scenarioId: session.scenario.id,
      personality: session.personality.id,
      goalIndex,
    });
    setScreen({ name: "chat", session: view });
  }

  async function retry(session: SessionView, moment: Moment) {
    const view = await api.rewind(session.sessionId, moment.turn, session.attempt);
    setScreen({ name: "chat", session: view, hint: moment });
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>
          <button type="button" className="brand" onClick={toIntro}>
            초안
          </button>
        </h1>
        <div className="header-actions">
          <button
            type="button"
            className="icon-button plain"
            aria-label={theme === "dark" ? "밝은 화면으로 바꾸기" : "어두운 화면으로 바꾸기"}
            title={theme === "dark" ? "밝은 화면으로 바꾸기" : "어두운 화면으로 바꾸기"}
            onClick={toggleTheme}
          >
            {theme === "dark" ? <Sun className="ico" aria-hidden="true" /> : <Moon className="ico" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={`icon-button plain music-toggle${sound.music ? "" : " off"}`}
            aria-pressed={sound.music}
            aria-label={sound.music ? "배경음악·효과음 끄기" : "배경음악·효과음 켜기"}
            title={sound.music ? "배경음악·효과음 끄기" : "배경음악·효과음 켜기"}
            onClick={() => setSoundPrefs({ music: !sound.music })}
          >
            <Music className="ico" aria-hidden="true" />
          </button>
          {screen.name !== "collection" && screen.name !== "chat" && screen.name !== "swap" && (
            <button type="button" className="header-link" onClick={toCollection}>
              <BookOpen className="ico" aria-hidden="true" />{" "}
              <span className="label">도감</span>
            </button>
          )}
          {screen.name !== "chat" &&
            screen.name !== "swap" &&
            screen.name !== "account" &&
            (account.status === "signedOut" || account.status === "signedIn") && (
              <button
                type="button"
                className="header-link"
                onClick={toAccount}
                aria-label={account.status === "signedIn" ? "내 계정" : undefined}
                title={account.status === "signedIn" ? "내 계정" : undefined}
              >
                {account.status === "signedIn" ? <CircleUserRound className="ico" aria-hidden="true" /> : "로그인"}
              </button>
            )}
        </div>
      </header>
      <main className="app-main">
        {screen.name === "intro" && <Intro
            onStart={(scenarioId) => {
              setScreen({ name: "setup", scenarioId });
            }}
            member={account.status === "signedIn" && !account.guest}
          />}
        {screen.name === "setup" && (
          <Setup
            initialScenarioId={screen.scenarioId}
            member={account.status === "signedIn" && !account.guest}
            onStarted={(session) => {
              // 비회원 기록은 고지를 본 뒤 대화를 시작할 때 만든다.
              // 기다리지 않고 바로 넘어간다. 계정을 못 만들어도 연습은 할 수 있다
              void startGuest();
              setScreen({ name: "chat", session });
            }}
          />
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
            onOpenCollection={toCollection}
            onSwap={(report) => setScreen({ name: "swap", session: screen.session, report })}
          />
        )}
        {screen.name === "swap" && (
          <Swap
            session={screen.session}
            report={screen.report}
            onBack={() => setScreen({ name: "result", session: screen.session })}
            onRestart={toSetup}
          />
        )}
        {screen.name === "collection" && <Collection key={account.recordsVersion} onPractice={toSetup} />}
        {screen.name === "account" && <Account onDone={toIntro} onAdmin={() => setScreen({ name: "admin" })} />}
        {screen.name === "admin" && account.admin && <Admin />}
      </main>
    </div>
  );
}
