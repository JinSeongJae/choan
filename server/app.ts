import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { PERSONALITY_IDS } from "../shared/personalities";
import type {
  ApiErrorBody,
  ChatLine,
  ClientConfig,
  CustomScenarioResponse,
  FirebaseWebConfig,
  SwapView,
  TurnResponse,
} from "../shared/types";
import { SESSION_KEY_HEADER } from "../shared/types";
import { adminFromEnv, purgeGuests, type AdminDeps } from "./admin/firebase";
import { FLUSH_MS, Stats } from "./admin/stats";
import { accountRouter, adminRouter } from "./admin/routes";
import { serviceLogEnabled, ServiceLogs } from "./admin/serviceLogs";
import { parseLog } from "../shared/serviceLog";
import { firebaseConfigFromEnv } from "./firebase";
import { initState, closeNow, step } from "./engine/engine";
import { resolveRules } from "./engine/rules";
import { loadScenarios } from "./scenarios/loader";
import { applyStageRules, scenarioForGoal, stageRulesFor } from "./scenarios/stage";
import { judgeUtterance, type JudgeInput, type JudgeOutput } from "./llm/judge";
import { act, type ActInput, type ActOutput } from "./llm/actor";
import { SessionStore, type Session } from "./session/store";
import { rewind, RewindError } from "./session/rewind";
import { detectRiskKeywords } from "./safety/detect";
import { safetyNotice, type SafetyCategory } from "../shared/safety";
import { buildReport, llmCoach, type Coach } from "./feedback/report";
import {
  llmSwapActor,
  llmSwapReflector,
  reflect,
  swapLine,
  SWAP_TURNS,
  type SwapActor,
  type SwapReflector,
  type SwapState,
} from "./swap/swap";
import { moodOf, publicScenario, sessionView } from "./session/views";
import { endTextOf } from "./session/ending";
import { llmGenerateScenario, toScenario, type ScenarioGenerator } from "./custom/generate";
import { CustomScenarioStore } from "./custom/store";
import { eul, eun } from "../shared/josa";
import { detectPersonalInfo } from "./custom/privacy";
import { RateLimiter, limitsFromEnv } from "./ratelimit";
import { describeUsage, onUsage, withUsage } from "./llm/usage";
import { googleSynthesize, ttsEnabled, type Synthesizer } from "./tts/google";
import { speakingRate, voiceFor } from "./tts/voice";

export interface AppDeps {
  judge: (input: JudgeInput) => Promise<JudgeOutput>;
  act: (input: ActInput) => Promise<ActOutput>;
  store: SessionStore;
  coach: Coach;
  swapActor: SwapActor;
  swapReflector: SwapReflector;
  generateScenario: ScenarioGenerator;
  customScenarios: CustomScenarioStore;
  limiter: RateLimiter;
  /** 상대 대사 음성 합성 (없으면 음성 기능을 끈다) */
  synthesize: Synthesizer | null;
  /** 로그인(Firebase) 설정 (없으면 로그인 기능을 끈다) */
  firebase: FirebaseWebConfig | null;
  /** 관리자 기능 (서비스 계정 키나 관리자 이메일이 없으면 끈다) */
  admin: AdminDeps | null;
  /** 이용 로그를 받을지 (VITE_SERVICE_LOG=1) */
  serviceLog: boolean;
}

export const MAX_UTTERANCE = 500;

const StartBody = z.object({
  scenarioId: z.string(),
  personality: z.enum(PERSONALITY_IDS),
  goalIndex: z.number().int().min(0),
});

const TurnBody = z.object({
  text: z.string().trim().min(1, "할 말을 입력해 주세요").max(MAX_UTTERANCE, `${MAX_UTTERANCE}자 이내로 입력해 주세요`),
  /** 이 말이 몇 번째 턴인지. 이미 처리한 턴이면 다시 처리하지 않고 그때의 대답을 준다 (응답만 끊긴 경우) */
  turn: z.number().int().min(1).optional(),
});

const RewindBody = z.object({
  turn: z.number().int().min(1),
  /** 브라우저가 보고 있는 시도 번호. 서버가 한 번 앞서 있으면 되감기의 응답만 끊긴 것이다 */
  attempt: z.number().int().min(1).optional(),
});

const field = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${eul(label)} 입력해 주세요`)
    .max(max, `${eun(label)} ${max}자 이내로 써 주세요`);

const CustomBody = z.object({
  counterpart: field("상대", 30),
  relationship: field("관계", 80),
  situation: field("상황", 600).refine((s) => s.length >= 10, "상황을 조금 더 자세히 써 주세요 (10자 이상)"),
  want: field("원하는 것", 150),
});

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function createApp(partial: Partial<AppDeps> = {}) {
  const deps: AppDeps = {
    judge: judgeUtterance,
    act,
    store: new SessionStore(),
    coach: llmCoach,
    swapActor: llmSwapActor,
    swapReflector: llmSwapReflector,
    generateScenario: llmGenerateScenario,
    customScenarios: new CustomScenarioStore(),
    limiter: new RateLimiter(limitsFromEnv()),
    synthesize: ttsEnabled() ? googleSynthesize : null,
    firebase: firebaseConfigFromEnv(),
    serviceLog: serviceLogEnabled(),
    ...partial,
    admin: partial.admin !== undefined ? partial.admin : adminFromEnv(),
  };
  const view = (s: Session) => sessionView(s, deps.synthesize !== null);
  /** 주소의 대화 번호와 X-Session-Key 열쇠가 모두 맞는 대화. 번호만 알아서는 남의 대화를 열 수 없다 */
  const sessionOf = (req: Request) => deps.store.open(String(req.params.id), req.get(SESSION_KEY_HEADER));
  const stats = new Stats(deps.admin ? deps.admin.backend.addCounts : null);
  const serviceLogs = new ServiceLogs(deps.serviceLog && deps.admin ? deps.admin.backend : null);
  if (deps.admin) {
    onUsage((t) => {
      stats.add("aiCalls");
      stats.add("aiInput", t.inputTokens);
      stats.add("aiOutput", t.outputTokens);
    });
    setInterval(() => void Promise.all([stats.flush(), serviceLogs.flush()]), FLUSH_MS).unref();
  }
  const scenarios = loadScenarios();
  const app = express();
  /** 서버가 꺼지기 전에 index.ts가 부른다 */
  app.locals.flushStats = () => Promise.all([stats.flush(), serviceLogs.flush()]);
  app.locals.purgeServiceLogs = async () => deps.admin?.backend.purgeServiceLogs();
  app.locals.purgeGuests = async () => (deps.admin ? purgeGuests(deps.admin.backend) : 0);
  // Render 같은 곳에서는 프록시 뒤에 있으므로, 사용자 IP는 X-Forwarded-For의 첫 프록시 값으로 본다
  app.set("trust proxy", 1);
  const limit = (kind: Parameters<RateLimiter["middleware"]>[0]) => deps.limiter.middleware(kind);
  app.use(express.json({ limit: "16kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/config", (_req, res) => {
    const body: ClientConfig = { firebase: deps.firebase };
    res.json(body);
  });

  // 방문 횟수. 숫자만 더하고 누구인지는 받지도 남기지도 않는다
  app.post("/api/visit", limit("visit"), (_req, res) => {
    stats.add("visits");
    res.json({ ok: true });
  });

  // 이용 로그. 허용 목록에 있는 값만 받고, IP나 계정은 함께 저장하지 않는다
  app.post("/api/logs", limit("log"), (req, res) => {
    // 다른 사이트의 화면에서 보낸 요청은 받지 않는다 (요즘 브라우저는 이 헤더를 스스로 붙인다)
    const site = req.get("Sec-Fetch-Site");
    if (site && site !== "same-origin") throw new HttpError(403, "이 사이트에서만 보낼 수 있습니다");
    if (!serviceLogs.enabled) throw new HttpError(404, "로그를 받지 않습니다");
    const log = parseLog(req.body, Date.now());
    if (!log) throw new HttpError(400, "로그 형식이 올바르지 않습니다");
    if (!serviceLogs.add(log)) throw new HttpError(429, "로그가 너무 많습니다");
    res.status(204).end();
  });

  app.get("/api/scenarios", (_req, res) => {
    // 모든 상황은 처음부터 열려 있다 (단계만 앞 단계를 깨야 열린다). 보여 주는 순서만 정한다
    const order = ["salary", "holiday", "noise", "resign", "loan", "jeonse", "wedding"];
    const rank = (s: { id: string }) => (order.includes(s.id) ? order.indexOf(s.id) : order.length);
    const list = [...scenarios.values()].sort((a, b) => rank(a) - rank(b));
    res.json(list.map(publicScenario));
  });

  // 내 상황 직접 넣기: 입력 검사 → AI로 상황 만들기 → 검증 → 공개 정보만 돌려준다
  let generating = 0;
  app.post("/api/custom-scenarios", limit("custom"), async (req, res) => {
    const body = CustomBody.safeParse(req.body);
    if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "입력이 올바르지 않습니다");
    const input = body.data;
    const all = [input.counterpart, input.relationship, input.situation, input.want].join("\n");

    const pii = detectPersonalInfo(all);
    if (pii) throw new HttpError(400, pii);

    const safety = (category: SafetyCategory): CustomScenarioResponse => {
      console.warn(`[safety] 상황 만들기 중단: ${category}`);
      return { scenario: null, openingLine: null, safety: safetyNotice(category) };
    };
    const keywordRisk = detectRiskKeywords(all);
    if (keywordRisk) {
      res.json(safety(keywordRisk));
      return;
    }

    // 비용과 부하를 막는 최소한의 제한 (서버 전체 동시 생성 수)
    if (generating >= 3) throw new HttpError(429, "지금 상황을 만드는 사람이 많아요. 잠시 후 다시 시도해 주세요");
    generating++;
    try {
      for (let attempt = 1; attempt <= 2; attempt++) {
        let gen;
        try {
          gen = await deps.generateScenario(input);
        } catch (e) {
          console.error("[custom] 생성 실패:", e instanceof Error ? e.message : e);
          gen = null;
        }
        if (!gen) continue;
        if (gen.risk !== "none") {
          res.json(safety(gen.risk));
          return;
        }
        if (gen.unusable) {
          throw new HttpError(422, gen.unusableReason.trim() || "이 내용으로는 대화 연습 상황을 만들기 어려워요. 다르게 써 주세요");
        }
        const scenario = toScenario(gen);
        if (!scenario) {
          console.warn(`[custom] ${attempt}번째 결과가 검증을 통과하지 못함`);
          continue;
        }
        deps.customScenarios.add(scenario);
        const out: CustomScenarioResponse = {
          scenario: publicScenario(scenario),
          openingLine: scenario.openingLine,
          safety: null,
        };
        res.status(201).json(out);
        return;
      }
      throw new HttpError(502, "연습 상황을 만들지 못했어요. 잠시 후 다시 시도해 주세요");
    } finally {
      generating--;
    }
  });

  app.post("/api/sessions", limit("session"), (req, res) => {
    const body = StartBody.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "설정 값이 올바르지 않습니다");
    const scenario = scenarios.get(body.data.scenarioId) ?? deps.customScenarios.get(body.data.scenarioId);
    if (!scenario) throw new HttpError(404, "없는 상황입니다");
    if (!scenario.personalityOptions.includes(body.data.personality)) {
      throw new HttpError(400, "이 상황에서 고를 수 없는 성격입니다");
    }
    const goal = scenario.goalOptions[body.data.goalIndex];
    if (!goal) throw new HttpError(400, "없는 목표입니다");

    // 도전 단계면 그 단계의 숨은 설정(상한·인내심·새 조건)을 쌓은 시나리오로 대화한다.
    // 단계 잠금은 브라우저가 기록을 보고 판단한다 (로그인 전이라 서버는 기록이 없다).
    // 잠긴 단계를 억지로 시작해도 숨은 조건은 결과 화면 전까지 나가지 않는다.
    const staged = scenarioForGoal(scenario, body.data.goalIndex);
    const rules = applyStageRules(
      resolveRules(staged.rules, body.data.personality),
      stageRulesFor(scenario, body.data.goalIndex),
    );
    const session = deps.store.create({
      scenario: staged,
      personality: body.data.personality,
      goalIndex: body.data.goalIndex,
      rules,
      state: initState(staged, goal.target),
      history: [{ speaker: "counterpart", text: staged.openingLine }],
    });
    stats.start(scenario.id);
    // 열쇠는 대화를 시작한 브라우저에 이때 한 번만 준다
    res.status(201).json({ ...view(session), sessionKey: session.key });
  });

  app.get("/api/sessions/:id", (req, res) => {
    const s = sessionOf(req);
    if (!s) throw new HttpError(404, "대화를 찾을 수 없습니다. 처음부터 다시 시작해 주세요");
    res.json(view(s));
  });

  const stopped = (s: Session, category: SafetyCategory): TurnResponse => ({
    reply: null,
    turn: s.state.turn,
    maxTurns: s.rules.maxTurns,
    mood: "neutral",
    ended: null,
    endText: null,
    askClose: false,
    safety: safetyNotice(category),
  });

  app.post("/api/sessions/:id/turns", limit("turn"), async (req, res) => {
    const s = sessionOf(req);
    if (!s) throw new HttpError(404, "대화를 찾을 수 없습니다. 처음부터 다시 시작해 주세요");
    const body = TurnBody.safeParse(req.body);
    const asked = body.data?.turn;
    // 응답만 끊긴 턴을 다시 보냈다: 턴을 더 쓰지 않고 그때의 대답(또는 안전 안내)을 다시 준다
    const done = asked === undefined ? undefined : s.log.find((l) => l.turn === asked);
    if (done) {
      const again: TurnResponse = {
        reply: done.reply,
        turn: done.turn,
        maxTurns: s.rules.maxTurns,
        mood: moodOf(done.after, done.directive.stance),
        ended: done.after.ended,
        endText: done.after.ended ? endTextOf(s) : null,
        askClose: done.events.askClose,
        safety: null,
        replayOf: done.userText,
      };
      res.json(again);
      return;
    }
    if (s.safetyStop && asked !== undefined) {
      res.json(stopped(s, s.safetyStop));
      return;
    }
    if (s.safetyStop) throw new HttpError(409, "안전 안내로 연습이 멈춘 대화입니다");
    if (s.state.ended) throw new HttpError(409, "이미 끝난 대화입니다");
    if (s.busy) throw new HttpError(409, "앞의 말에 대한 대답을 기다리는 중입니다");
    if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "입력이 올바르지 않습니다");
    const text = body.data.text;

    // 위험 신호로 연습을 멈춘다. 상대 대사는 만들지 않고, 이 발언은 대화 기록에도 남기지 않는다.
    const stop = (category: SafetyCategory): TurnResponse => {
      s.safetyStop = category;
      console.warn(`[safety] 연습 중단: ${category}`);
      return stopped(s, category);
    };

    // 1) 분명한 위험 표현은 LLM을 부르지 않고 바로 멈춘다
    const keywordRisk = detectRiskKeywords(text);
    if (keywordRisk) {
      res.json(stop(keywordRisk));
      return;
    }

    s.busy = true;
    try {
      // LLM 호출이 모두 끝난 뒤에만 세션을 바꾼다 (중간에 실패하면 이 턴은 없던 일)
      const judged = await withUsage(s.usage, () => deps.judge({
        scenario: s.scenario,
        personality: s.personality,
        history: s.history,
        utterance: text,
      }));
      // 2) 판정 LLM이 돌려 말한 위험 신호를 잡으면 멈춘다
      if (judged.judgment.risk !== "none") {
        res.json(stop(judged.judgment.risk));
        return;
      }
      const before = s.state;
      const result = step(before, judged.judgment, s.scenario, s.rules);
      const history: ChatLine[] = [...s.history, { speaker: "user", text }];
      const line = await withUsage(s.usage, () => deps.act({
        scenario: s.scenario,
        personality: s.personality,
        history,
        directive: result.directive,
      }));

      s.history = [...history, { speaker: "counterpart", text: line.text }];
      s.state = result.state;
      s.log.push({
        turn: result.state.turn,
        userText: text,
        reply: line.text,
        judgment: judged.judgment,
        judgeFallback: judged.fallback,
        events: result.events,
        directive: result.directive,
        replySource: line.source,
        before,
        after: result.state,
      });

      if (result.state.ended && s.attempt === 1) stats.add("finishes");

      const out: TurnResponse = {
        reply: line.text,
        turn: result.state.turn,
        maxTurns: s.rules.maxTurns,
        mood: moodOf(result.state, result.directive.stance),
        ended: result.state.ended,
        endText: endTextOf(s),
        askClose: result.events.askClose,
        safety: null,
      };
      res.json(out);
    } catch (e) {
      console.error("[turn] LLM 호출 실패:", e instanceof Error ? e.message : e);
      throw new HttpError(502, "상대의 대답을 만들지 못했습니다. 잠시 후 같은 말을 다시 보내 주세요");
    } finally {
      s.busy = false;
    }
  });

  // 사용자가 직접 끝낸다. 이미 끝난 대화면 그대로 돌려준다 (응답만 끊겨 다시 누른 경우)
  app.post("/api/sessions/:id/end", limit("rewind"), (req, res) => {
    const s = sessionOf(req);
    if (!s) throw new HttpError(404, "대화를 찾을 수 없습니다. 처음부터 다시 시작해 주세요");
    if (s.safetyStop) throw new HttpError(409, "안전 안내로 연습이 멈춘 대화입니다");
    if (s.busy) throw new HttpError(409, "앞의 말에 대한 대답을 기다리는 중입니다");
    if (!s.state.ended) {
      if (s.state.turn === 0) throw new HttpError(409, "한 번 이상 말한 뒤에 끝낼 수 있어요");
      s.state = closeNow(s.state, s.scenario);
      if (s.attempt === 1) stats.add("finishes");
    }
    res.json(view(s));
  });

  // 숨은 조건 공개는 여기서만, 대화가 끝난 뒤에만 한다
  app.get("/api/sessions/:id/feedback", limit("feedback"), async (req, res) => {
    const s = sessionOf(req);
    if (!s) throw new HttpError(404, "대화를 찾을 수 없습니다. 처음부터 다시 시작해 주세요");
    if (s.safetyStop) throw new HttpError(409, "안전 안내로 연습이 멈춘 대화입니다");
    if (!s.state.ended) throw new HttpError(409, "대화가 끝난 뒤에 결과를 볼 수 있습니다");
    if (!s.feedback) {
      s.feedback = withUsage(s.usage, () => buildReport(s, deps.coach));
      // 한 판(되감기 포함)이 끝날 때마다 지금까지 쓴 토큰을 남긴다. 대화 내용은 남기지 않는다.
      const usage = s.usage;
      const tag = `[usage] ${s.scenario.id} 목표${s.goalIndex} ${s.attempt}차 ${s.state.turn}턴`;
      void s.feedback.then(
        () => console.log(`${tag}: ${describeUsage(usage)}`),
        () => {},
      );
    }
    try {
      res.json(await s.feedback);
    } catch (e) {
      s.feedback = undefined;
      console.error("[feedback] 실패:", e instanceof Error ? e.message : e);
      throw new HttpError(502, "결과를 만들지 못했습니다. 잠시 후 다시 시도해 주세요");
    }
  });

  app.post("/api/sessions/:id/rewind", limit("rewind"), (req, res) => {
    const s = sessionOf(req);
    if (!s) throw new HttpError(404, "대화를 찾을 수 없습니다. 처음부터 다시 시작해 주세요");
    if (s.busy) throw new HttpError(409, "처리 중입니다. 잠시 후 다시 시도해 주세요");
    if (s.safetyStop) throw new HttpError(409, "안전 안내로 연습이 멈춘 대화입니다");
    const body = RewindBody.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "되감을 턴이 올바르지 않습니다");
    // 이미 되감았는데 응답만 끊겼다 (아직 새로 말하지 않은 상태): 다시 되감지 않고 그 화면을 다시 준다
    if (body.data.attempt === s.attempt - 1 && s.rewoundFrom !== null && s.state.turn === s.rewoundFrom - 1) {
      if (body.data.turn !== s.rewoundFrom) throw new HttpError(409, `이미 ${s.rewoundFrom}턴 직전으로 되감았어요. ${s.rewoundFrom}턴에서 다시 하기를 눌러 주세요`);
      res.json(view(s));
      return;
    }
    try {
      rewind(s, body.data.turn);
    } catch (e) {
      if (e instanceof RewindError) throw new HttpError(409, e.message);
      throw e;
    }
    stats.add("rewinds");
    res.json(view(s));
  });

  /** 결과를 볼 수 있는(끝났고, 안전 안내로 멈추지 않은) 대화만 */
  function finished(req: Request): Session {
    const s = sessionOf(req);
    if (!s) throw new HttpError(404, "대화를 찾을 수 없습니다. 처음부터 다시 시작해 주세요");
    if (s.safetyStop) throw new HttpError(409, "안전 안내로 연습이 멈춘 대화입니다");
    if (!s.state.ended) throw new HttpError(409, "대화가 끝난 뒤에 쓸 수 있습니다");
    return s;
  }

  // 역할 바꾸기: 상대 자리에서 대화해 본다. 속마음이 공개된 뒤라 숨길 것이 없다.
  const swapView = (s: Session, w: SwapState): SwapView => ({
    myRole: s.scenario.counterpartRole,
    aiRole: s.scenario.userRole,
    history: w.history,
    turn: w.turn,
    maxTurns: SWAP_TURNS,
    ended: w.ended,
    safety: w.safetyStop ? safetyNotice(w.safetyStop) : null,
  });
  function swapOf(s: Session): SwapState {
    if (!s.swap) throw new HttpError(404, "역할 바꾸기를 먼저 시작해 주세요");
    if (s.swap.safetyStop) throw new HttpError(409, "안전 안내로 연습이 멈춘 대화입니다");
    return s.swap;
  }

  app.post("/api/sessions/:id/swap", limit("turn"), async (req, res) => {
    const s = finished(req);
    if (s.busy) throw new HttpError(409, "처리 중입니다. 잠시 후 다시 시도해 주세요");
    s.busy = true;
    try {
      const history: ChatLine[] = [{ speaker: "user", text: s.scenario.openingLine }];
      const line = await withUsage(s.usage, () => swapLine(s, history, 0, deps.swapActor));
      s.swap = {
        history: [...history, { speaker: "counterpart", text: line.reply }],
        turn: 0,
        ended: false,
        safetyStop: null,
        busy: false,
      };
      stats.add("swaps");
      res.status(201).json(swapView(s, s.swap));
    } catch (e) {
      console.error("[swap] 시작 실패:", e instanceof Error ? e.message : e);
      throw new HttpError(502, "역할 바꾸기를 시작하지 못했어요. 잠시 후 다시 시도해 주세요");
    } finally {
      s.busy = false;
    }
  });

  app.post("/api/sessions/:id/swap/turns", limit("turn"), async (req, res) => {
    const s = finished(req);
    const body = TurnBody.safeParse(req.body);
    const asked = body.data?.turn;
    // 응답만 끊긴 턴을 다시 보냈다: 턴을 더 쓰지 않고 지금 상태를 다시 준다
    if (asked !== undefined && s.swap && (s.swap.safetyStop || asked <= s.swap.turn)) {
      res.json(swapView(s, s.swap));
      return;
    }
    const w = swapOf(s);
    if (w.ended) throw new HttpError(409, "이미 끝난 대화입니다");
    if (w.busy) throw new HttpError(409, "앞의 말에 대한 대답을 기다리는 중입니다");
    if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "입력이 올바르지 않습니다");
    const text = body.data.text;
    const stop = (category: SafetyCategory) => {
      console.warn(`[safety] 역할 바꾸기 중단: ${category}`);
      w.safetyStop = category;
      res.json(swapView(s, w));
    };
    const keywordRisk = detectRiskKeywords(text);
    if (keywordRisk) return stop(keywordRisk);

    w.busy = true;
    try {
      const history: ChatLine[] = [...w.history, { speaker: "user", text }];
      const turn = w.turn + 1;
      const line = await withUsage(s.usage, () => swapLine(s, history, turn, deps.swapActor));
      if (line.risk !== "none") return stop(line.risk);
      w.history = [...history, { speaker: "counterpart", text: line.reply }];
      w.turn = turn;
      w.ended = line.done || turn >= SWAP_TURNS;
      res.json(swapView(s, w));
    } catch (e) {
      console.error("[swap] 턴 실패:", e instanceof Error ? e.message : e);
      throw new HttpError(502, "대답을 만들지 못했어요. 같은 말을 다시 보내 주세요");
    } finally {
      w.busy = false;
    }
  });

  // 돌아보기: 한 번이라도 대답했으면 중간에 끝내고 볼 수 있다
  app.post("/api/sessions/:id/swap/reflection", limit("feedback"), async (req, res) => {
    const s = finished(req);
    const w = swapOf(s);
    if (w.busy) throw new HttpError(409, "앞의 말에 대한 대답을 기다리는 중입니다");
    if (w.turn === 0) throw new HttpError(409, "한 번 이상 대답한 뒤에 볼 수 있어요");
    w.ended = true;
    const pending = (w.reflection ??= withUsage(s.usage, () => reflect(s, w.history, deps.swapReflector)));
    try {
      res.json(await pending);
    } catch (e) {
      if (w.reflection === pending) w.reflection = undefined;
      console.error("[swap] 돌아보기 실패:", e instanceof Error ? e.message : e);
      throw new HttpError(502, "돌아보기를 만들지 못했어요. 잠시 후 다시 시도해 주세요");
    }
  });

  // 음성 통화는 브라우저에서만 일어나므로, 켰다는 사실만 알려 준다 (대화마다 한 번만 센다)
  app.post("/api/sessions/:id/call", limit("rewind"), (req, res) => {
    const s = sessionOf(req);
    if (!s) throw new HttpError(404, "대화를 찾을 수 없습니다. 처음부터 다시 시작해 주세요");
    if (!s.callCounted) stats.add("calls");
    s.callCounted = true;
    res.json({ ok: true });
  });

  // 상대 대사를 음성으로. 이 대화에 실제로 나온 상대 대사(번호로 지정)만 읽는다: 아무 문장이나 읽히는 데 키가 쓰이지 않게.
  app.get("/api/sessions/:id/speech/:index", limit("speech"), async (req, res) => {
    if (!deps.synthesize) throw new HttpError(404, "음성 기능이 꺼져 있습니다");
    const s = sessionOf(req);
    if (!s) throw new HttpError(404, "대화를 찾을 수 없습니다. 처음부터 다시 시작해 주세요");
    const index = Number(req.params.index);
    const line = Number.isInteger(index) ? s.history[index] : undefined;
    if (!line || line.speaker !== "counterpart") throw new HttpError(404, "없는 대사입니다");

    // 0번은 첫 대사, 2k번은 k턴의 대답 → 그 턴의 태도로 말 속도를 정한다
    const stance = index === 0 ? null : (s.log.find((l) => l.turn === index / 2)?.directive.stance ?? null);
    const voice = voiceFor(s.scenario.counterpartProfile, s.personality);
    const rate = speakingRate(stance);
    const key = `${voice}|${rate}|${line.text}`;
    let audio = s.speech.get(key);
    if (!audio) {
      try {
        audio = await deps.synthesize({ text: line.text, voice, speakingRate: rate });
      } catch (e) {
        console.error("[tts] 실패:", e instanceof Error ? e.message : e);
        throw new HttpError(502, "목소리를 만들지 못했어요");
      }
      s.usage.ttsCalls += 1;
      s.usage.ttsChars += line.text.length;
      stats.add("ttsChars", line.text.length);
      // 다시 듣기용으로 최근 몇 개만 기억한다 (메모리 절약)
      s.speech.set(key, audio);
      while (s.speech.size > 3) s.speech.delete(s.speech.keys().next().value!);
    }
    res.set("Content-Type", "audio/mpeg");
    res.set("Cache-Control", "private, max-age=3600");
    res.send(audio);
  });

  app.use("/api/account", limit("account"), accountRouter(deps.admin, (status, message) => new HttpError(status, message)));
  app.use("/api/admin", limit("admin"), adminRouter(deps.admin, (status, message) => new HttpError(status, message), stats, () => deps.limiter.aiToday(), serviceLogs));

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "없는 주소입니다")));

  // 오류는 한국어 메시지만 돌려준다 (내부 정보·스택은 보내지 않음)
  app.use((err: unknown, _req: Request, res: Response<ApiErrorBody>, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if ((err as { type?: string } | null)?.type === "entity.too.large") {
      res.status(413).json({ error: "내용이 너무 길어요. 줄여서 다시 보내 주세요" });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: "요청 형식이 올바르지 않습니다" });
      return;
    }
    console.error(err);
    res.status(500).json({ error: "서버 오류가 났습니다" });
  });

  return app;
}
