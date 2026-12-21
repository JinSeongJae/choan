// 배경음악과 효과음. 음원 파일 없이 브라우저(Web Audio)에서 바로 만든다 → 저작권 걱정이 없고 받을 파일도 없다.
// - 첫 화면·설정·결과·도감: 잔잔한 코드 + 작은 아르페지오 + 베이스
// - 대화 중: 코드만 아주 작게 (상대 목소리와 내 생각을 방해하지 않게)
// - 결과가 나올 때 짧은 알림음, 단계 해금·도감 카드에 효과음
// 브라우저는 사용자가 한 번 누르기 전에는 소리를 못 낸다. 그래서 첫 누름(키 입력)에서 시작한다.
// 켜고 끄기는 sound.ts의 music 설정을 따른다 (효과음도 함께 꺼진다).

import { useEffect } from "react";
import type { FeedbackReport } from "../shared/types";
import { useSoundPrefs } from "./sound";

export type Scene = "menu" | "chat";
export type Sting = "good" | "mixed" | "bad";
export type Effect = "unlock" | "card";

/** 결과 문구의 분위기 → 결과 알림음 */
export function stingFor(tone: FeedbackReport["headlineTone"]): Sting {
  if (tone === "win_keep" || tone === "better") return "good";
  if (tone === "lose_lose" || tone === "worse") return "bad";
  return "mixed";
}

/** 화면 → 배경음악 분위기 */
export function sceneFor(screen: string): Scene {
  return screen === "chat" || screen === "swap" ? "chat" : "menu";
}

// ── 음악 재료 ─────────────────────────────────────────────

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

/** 코드 진행 (MIDI 번호). Cmaj7 → Am7 → Fmaj7 → G6, 마디마다 하나 */
export const PROGRESSION: { bass: number; pad: number[]; arp: number[] }[] = [
  { bass: 36, pad: [60, 64, 67, 71], arp: [72, 76, 79, 83, 84] },
  { bass: 33, pad: [57, 60, 64, 67], arp: [69, 72, 76, 79, 81] },
  { bass: 29, pad: [57, 60, 64, 65], arp: [69, 72, 76, 77, 81] },
  { bass: 31, pad: [59, 62, 64, 67], arp: [71, 74, 76, 79, 83] },
];
/** 한 마디를 8칸(8분음표)으로 나눈다. 76BPM 정도 */
const STEP = 0.4;
const STEPS_PER_BAR = 8;
/** 아르페지오 순서 (마디 안 칸 → 코드 음 번호, -1은 쉼) */
const ARP_PATTERN = [0, 2, 1, 3, -1, 2, 4, -1];

/** 분위기별 음량 (0~1) */
const LEVELS: Record<Scene, { pad: number; arp: number; bass: number; tone: number }> = {
  menu: { pad: 1, arp: 1, bass: 1, tone: 2400 },
  chat: { pad: 0.45, arp: 0, bass: 0.35, tone: 900 },
};
const MASTER = 0.16;

// ── 재생기 ───────────────────────────────────────────────

class MusicEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private pad!: GainNode;
  private arp!: GainNode;
  private bass!: GainNode;
  private tone!: BiquadFilterNode;
  private sfx!: GainNode;
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private scene: Scene = "menu";
  private enabled = true;
  /** 사용자가 한 번 눌러서 소리를 낼 수 있게 됐는가 */
  private unlocked = false;

  setEnabled(on: boolean) {
    this.enabled = on;
    this.apply();
  }

  setScene(scene: Scene) {
    this.scene = scene;
    if (this.ctx) this.applyLevels(1.5);
  }

  /** 첫 누름에서 부른다 */
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    this.apply();
  }

  /** 화면이 가려지면 멈추고, 다시 보이면 이어서 */
  setHidden(hidden: boolean) {
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend();
    else if (this.enabled) void this.ctx.resume();
  }

  private apply() {
    const shouldPlay = this.enabled && this.unlocked;
    if (shouldPlay) {
      this.ensure();
      if (!this.ctx) return;
      void this.ctx.resume();
      this.fadeMaster(MASTER, 1.2);
      this.start();
    } else if (this.ctx) {
      this.fadeMaster(0, 0.4);
      // 다 줄어든 뒤 멈춘다
      window.setTimeout(() => {
        if (!(this.enabled && this.unlocked)) {
          this.stop();
          void this.ctx?.suspend();
        }
      }, 500);
    }
  }

  private ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return; // 소리를 못 내는 브라우저: 조용히 넘어간다
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    // 큰 소리가 겹쳐도 찢어지지 않게
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.Q.value = 0.5;
    this.tone.connect(this.master);

    // 공간감: 짧은 메아리
    const delay = ctx.createDelay(1);
    delay.delayTime.value = STEP * 1.5;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(this.tone);

    this.pad = ctx.createGain();
    this.arp = ctx.createGain();
    this.bass = ctx.createGain();
    this.pad.connect(this.tone);
    this.bass.connect(this.tone);
    this.arp.connect(this.tone);
    this.arp.connect(delay);

    // 효과음은 분위기와 상관없이 또렷하게
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 1;
    this.sfx.connect(this.master);
    this.sfx.connect(delay);

    this.applyLevels(0);
  }

  private fadeMaster(to: number, seconds: number) {
    if (!this.ctx) return;
    const g = this.master.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(to, now + seconds);
  }

  private applyLevels(seconds: number) {
    if (!this.ctx) return;
    const l = LEVELS[this.scene];
    const now = this.ctx.currentTime;
    const ramp = (p: AudioParam, v: number) => {
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.linearRampToValueAtTime(v, now + Math.max(seconds, 0.01));
    };
    ramp(this.pad.gain, l.pad * 0.5);
    ramp(this.arp.gain, l.arp * 0.22);
    ramp(this.bass.gain, l.bass * 0.55);
    ramp(this.tone.frequency, l.tone);
  }

  private start() {
    if (this.timer !== null || !this.ctx) return;
    // 마디 처음부터
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 50);
    this.schedule();
  }

  private stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  /** 앞으로 0.3초 안에 울릴 음을 미리 예약한다 */
  private schedule() {
    const ctx = this.ctx;
    if (!ctx) return;
    // 탭이 오래 멈췄다 돌아오면 밀린 음을 한꺼번에 울리지 않는다
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.3) {
      const bar = Math.floor(this.step / STEPS_PER_BAR) % PROGRESSION.length;
      const inBar = this.step % STEPS_PER_BAR;
      const chord = PROGRESSION[bar]!;
      const t = this.nextTime;
      if (inBar === 0) {
        for (const n of chord.pad) this.padNote(midi(n), t, STEP * STEPS_PER_BAR);
        this.bassNote(midi(chord.bass), t, STEP * 3.5);
      }
      if (inBar === 4) this.bassNote(midi(chord.bass + 7), t, STEP * 3);
      const a = ARP_PATTERN[inBar] ?? -1;
      // 조금씩 빼먹어서 기계적으로 들리지 않게
      if (a >= 0 && Math.random() > 0.18) this.pluck(this.arp, midi(chord.arp[a]!), t, 0.9, 0.5 + Math.random() * 0.5);
      this.nextTime += STEP;
      this.step++;
    }
  }

  /** 부드럽게 차오르고 빠지는 코드 음 (살짝 어긋난 두 소리) */
  private padNote(freq: number, t: number, length: number) {
    const ctx = this.ctx!;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.12, t + 0.9);
    env.gain.setValueAtTime(0.12, t + length - 0.4);
    env.gain.linearRampToValueAtTime(0, t + length + 1.2);
    env.connect(this.pad);
    for (const detune of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(env);
      o.start(t);
      o.stop(t + length + 1.3);
    }
  }

  private bassNote(freq: number, t: number, length: number) {
    const ctx = this.ctx!;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.5, t + 0.04);
    env.gain.exponentialRampToValueAtTime(0.001, t + length);
    env.connect(this.bass);
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq;
    o.connect(env);
    o.start(t);
    o.stop(t + length + 0.05);
  }

  /** 종소리 같은 짧은 음 */
  private pluck(out: AudioNode, freq: number, t: number, length: number, velocity = 1) {
    const ctx = this.ctx!;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.35 * velocity, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, t + length);
    env.connect(out);
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq;
    o.connect(env);
    // 맑은 배음
    const o2 = ctx.createOscillator();
    o2.type = "sine";
    o2.frequency.value = freq * 3;
    const g2 = ctx.createGain();
    g2.gain.value = 0.12;
    o2.connect(g2).connect(env);
    for (const x of [o, o2]) {
      x.start(t);
      x.stop(t + length + 0.05);
    }
  }

  /** 음 여러 개를 차례로 */
  private phrase(notes: number[], gap: number, length: number, velocity = 1) {
    if (!this.ready()) return;
    const t0 = this.ctx!.currentTime + 0.05;
    notes.forEach((n, i) => this.pluck(this.sfx, midi(n), t0 + i * gap, length, velocity));
  }

  private ready() {
    return this.enabled && this.unlocked && this.ctx !== null && this.ctx.state !== "closed";
  }

  sting(kind: Sting) {
    if (kind === "good") this.phrase([72, 76, 79, 84, 88], 0.11, 1.6);
    else if (kind === "mixed") this.phrase([72, 79, 77], 0.18, 1.4, 0.8);
    else this.phrase([71, 67, 64, 60], 0.22, 1.6, 0.7);
  }

  effect(kind: Effect) {
    if (kind === "unlock") this.phrase([79, 84, 88, 91, 96], 0.07, 1.2, 0.9);
    else this.phrase([88, 93], 0.12, 1.0, 0.7);
  }
}

const engine = typeof window === "undefined" ? null : new MusicEngine();

/** 결과 알림음 */
export function playSting(kind: Sting) {
  engine?.sting(kind);
}

/** 해금·도감 효과음 */
export function playEffect(kind: Effect) {
  engine?.effect(kind);
}

/** App에서 한 번 쓴다: 화면에 맞는 배경음악, 켜고 끄기, 첫 누름에서 시작 */
export function useMusic(scene: Scene) {
  const { music } = useSoundPrefs();

  useEffect(() => {
    engine?.setEnabled(music);
  }, [music]);

  useEffect(() => {
    engine?.setScene(scene);
  }, [scene]);

  useEffect(() => {
    if (!engine) return;
    const unlock = () => engine.unlock();
    const opts = { capture: true } as const;
    window.addEventListener("pointerdown", unlock, opts);
    window.addEventListener("keydown", unlock, opts);
    const onVis = () => engine.setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pointerdown", unlock, opts);
      window.removeEventListener("keydown", unlock, opts);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
}
