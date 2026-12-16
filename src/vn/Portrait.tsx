// 상대 캐릭터 초상 (SVG로 그린 임시 그림).
// 나중에 그림 라이브러리(유형 × 표정)로 바꿀 때는 이 파일만 바꾸면 된다.
// 표정은 숫자 없이 얼굴로만 보여 준다. 접근성용 설명은 화면의 표정 아이콘·글자가 맡고, 그림은 aria-hidden.

import type { CounterpartProfile, Mood } from "../../shared/types";

export type Expression = Mood | "inner";

export type Brow = "flat" | "soft" | "up" | "angry" | "sad" | "tired";
export type Eyes = "open" | "smile" | "half" | "narrow" | "closed";

export interface Face {
  brow: Brow;
  eyes: Eyes;
  /** 입꼬리: +면 웃음, -면 찡그림 */
  mouth: number;
  mouthW?: number;
  blush?: boolean;
  anger?: boolean;
  sweat?: boolean;
  tear?: boolean;
}

export const FACES: Record<Exclude<Expression, "walked_out">, Face> = {
  neutral: { brow: "flat", eyes: "open", mouth: -2, sweat: true },
  warming: { brow: "soft", eyes: "open", mouth: 6 },
  yielding: { brow: "up", eyes: "half", mouth: 4 },
  annoyed: { brow: "angry", eyes: "narrow", mouth: -8, anger: true },
  agreed: { brow: "soft", eyes: "smile", mouth: 10, blush: true },
  broken: { brow: "sad", eyes: "half", mouth: -8, tear: true },
  tired: { brow: "tired", eyes: "half", mouth: -1, mouthW: 9, sweat: true },
  inner: { brow: "sad", eyes: "closed", mouth: 0, mouthW: 10 },
};

const SKIN = "#f1d2b6";
const INK = "#2b2420";

export function hairColor(age: CounterpartProfile["ageBand"]): string {
  switch (age) {
    case "20s":
    case "30s":
      return "#2b2118";
    case "40s":
      return "#3b3029";
    case "50s":
      return "#6e655d";
    case "60s":
      return "#a9a39b";
    case "70s+":
      return "#d6d2cb";
  }
}

export type Outfit = "suit" | "cardigan" | "hoodie" | "sweater";
export function outfitOf(archetype: string): Outfit {
  if (/상사|팀장|임원|사장|직장|교수|선배/.test(archetype)) return "suit";
  if (/부모|엄마|아빠|어머니|아버지|가족|친척/.test(archetype)) return "cardigan";
  if (/이웃|집주인|세입자/.test(archetype)) return "hoodie";
  return "sweater";
}

const DEFAULT_PROFILE: CounterpartProfile = { ageBand: "40s", gender: "unspecified", archetype: "" };

/** 왼쪽 눈썹 경로 (오른쪽은 좌우 반전) */
function browPath(kind: Brow): string {
  switch (kind) {
    case "flat":
      return "M70 95 L92 95";
    case "soft":
      return "M70 95 Q81 91 92 95";
    case "up":
      return "M70 93 Q81 87 92 92";
    case "angry":
      return "M70 90 L92 98";
    case "sad":
      return "M70 97 L92 89";
    case "tired":
      return "M70 97 L92 93";
  }
}

function Eye({ cx, kind }: { cx: number; kind: Eyes }) {
  const y = 111;
  switch (kind) {
    case "open":
      return (
        <g>
          <ellipse cx={cx} cy={y} rx={4.6} ry={6} fill={INK} />
          <circle cx={cx + 1.5} cy={y - 2} r={1.4} fill="#fff" />
        </g>
      );
    case "smile":
      return <path d={`M${cx - 6} ${y + 1} Q${cx} ${y - 6} ${cx + 6} ${y + 1}`} stroke={INK} strokeWidth={3} fill="none" strokeLinecap="round" />;
    case "half":
      return (
        <g>
          <ellipse cx={cx} cy={y + 1.5} rx={4.6} ry={4} fill={INK} />
          <path d={`M${cx - 7} ${y - 2.5} L${cx + 7} ${y - 2.5}`} stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
        </g>
      );
    case "narrow":
      return <ellipse cx={cx} cy={y + 1} rx={5} ry={2.6} fill={INK} />;
    case "closed":
      return <path d={`M${cx - 6} ${y} Q${cx} ${y + 5} ${cx + 6} ${y}`} stroke={INK} strokeWidth={3} fill="none" strokeLinecap="round" />;
  }
}

function Hair({ p, back }: { p: CounterpartProfile; back: boolean }) {
  const c = hairColor(p.ageBand);
  const older = p.ageBand === "60s" || p.ageBand === "70s+";
  if (back) {
    // 뒤돌아선 모습: 얼굴 없이 머리만
    return <ellipse cx={100} cy={102} rx={51} ry={59} fill={c} />;
  }
  if (p.gender === "female" && older) {
    // 짧은 파마
    const curls = [
      [62, 78], [74, 62], [90, 54], [108, 53], [125, 60], [138, 76], [58, 96], [142, 95], [82, 66], [118, 65],
    ];
    return (
      <g fill={c}>
        {curls.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={15} />
        ))}
      </g>
    );
  }
  if (p.gender === "female") {
    return (
      <g fill={c}>
        <path d="M50 105 Q48 50 100 46 Q152 50 150 105 L152 150 Q140 156 132 148 L134 100 Q100 82 66 100 L68 148 Q60 156 48 150 Z" />
      </g>
    );
  }
  if (p.gender === "male") {
    return <path d="M53 102 Q50 52 100 48 Q150 52 147 102 Q140 78 100 74 Q60 78 53 102 Z" fill={c} />;
  }
  // 성별 미지정: 옆가르마 단발
  return <path d="M51 112 Q46 50 100 47 Q154 50 149 112 Q146 86 128 78 Q100 92 72 80 Q55 88 51 112 Z" fill={c} />;
}

function Body({ outfit }: { outfit: Outfit }) {
  const shoulders = "M28 240 C28 192 60 174 100 174 C140 174 172 192 172 240 Z";
  switch (outfit) {
    case "suit":
      return (
        <g>
          <path d={shoulders} fill="#2f3a4f" />
          <path d="M84 174 L100 214 L116 174 Z" fill="#f4f4f2" />
          <path d="M96 182 L104 182 L107 214 L100 224 L93 214 Z" fill="#8a2f3b" />
          <path d="M84 174 L100 214 L74 196 Z M116 174 L100 214 L126 196 Z" fill="#26303f" />
        </g>
      );
    case "cardigan":
      return (
        <g>
          <path d={shoulders} fill="#b4674a" />
          <path d="M86 174 Q100 196 114 174 L110 240 L90 240 Z" fill="#efe3cf" />
          <circle cx={96} cy={206} r={2.4} fill="#7a3f2a" />
          <circle cx={96} cy={224} r={2.4} fill="#7a3f2a" />
        </g>
      );
    case "hoodie":
      return (
        <g>
          <path d={shoulders} fill="#5f7466" />
          <path d="M70 178 Q100 200 130 178 Q122 196 100 200 Q78 196 70 178 Z" fill="#4e6155" />
          <path d="M92 196 L90 226 M108 196 L110 226" stroke="#e8e4da" strokeWidth={2.5} strokeLinecap="round" />
        </g>
      );
    case "sweater":
      return (
        <g>
          <path d={shoulders} fill="#6b6f9a" />
          <path d="M82 174 Q100 192 118 174" stroke="#565a82" strokeWidth={6} fill="none" />
        </g>
      );
  }
}

export function Portrait({
  profile,
  expression,
  className,
}: {
  profile: CounterpartProfile | null;
  expression: Expression;
  className?: string;
}) {
  const p = profile ?? DEFAULT_PROFILE;
  const outfit = outfitOf(p.archetype);
  const older = p.ageBand === "50s" || p.ageBand === "60s" || p.ageBand === "70s+";
  const back = expression === "walked_out";
  const face = back ? null : FACES[expression];
  const w = face?.mouthW ?? 15;

  return (
    <svg
      viewBox="0 0 200 240"
      className={`portrait${back ? " away" : ""}${className ? ` ${className}` : ""}`}
      aria-hidden="true"
      focusable="false"
    >
      {/* 단발·긴 머리의 뒷부분은 얼굴보다 먼저 그린다 */}
      <Body outfit={outfit} />
      <rect x={88} y={150} width={24} height={28} rx={8} fill={SKIN} />
      {back ? (
        <Hair p={p} back />
      ) : (
        <g>
          <ellipse cx={51} cy={114} rx={7} ry={11} fill={SKIN} />
          <ellipse cx={149} cy={114} rx={7} ry={11} fill={SKIN} />
          <ellipse cx={100} cy={108} rx={48} ry={56} fill={SKIN} />
          <Hair p={p} back={false} />

          {older && (
            <g stroke="#c9a68a" strokeWidth={1.6} fill="none" strokeLinecap="round">
              <path d="M84 76 Q100 73 116 76" />
              <path d="M74 128 Q72 138 76 146 M126 128 Q128 138 124 146" />
            </g>
          )}

          {face && (
            <g>
              <path d={browPath(face.brow)} stroke={INK} strokeWidth={3.4} strokeLinecap="round" fill="none" />
              <path
                d={browPath(face.brow)}
                transform="translate(200 0) scale(-1 1)"
                stroke={INK}
                strokeWidth={3.4}
                strokeLinecap="round"
                fill="none"
              />
              <Eye cx={82} kind={face.eyes} />
              <Eye cx={118} kind={face.eyes} />
              <path d="M100 116 Q97 126 101 129" stroke="#c99b7c" strokeWidth={2} fill="none" strokeLinecap="round" />
              <path
                d={`M${100 - w} 141 Q100 ${141 + face.mouth} ${100 + w} 141`}
                stroke="#8a4b3c"
                strokeWidth={3.2}
                fill="none"
                strokeLinecap="round"
              />
              {face.blush && (
                <g fill="#f09a8a" opacity={0.55}>
                  <ellipse cx={70} cy={128} rx={9} ry={5} />
                  <ellipse cx={130} cy={128} rx={9} ry={5} />
                </g>
              )}
              {face.sweat && <path d="M146 74 Q152 84 146 90 Q140 84 146 74 Z" fill="#9cc7e6" stroke="#5e95bd" strokeWidth={1} />}
              {face.tear && <path d="M80 120 Q76 132 80 136 Q84 132 80 120 Z" fill="#9cc7e6" stroke="#5e95bd" strokeWidth={1} />}
              {face.anger && (
                <g stroke="#c0392b" strokeWidth={3} strokeLinecap="round">
                  <path d="M140 60 L146 66 M152 60 L146 66 M146 66 L146 72" />
                </g>
              )}
            </g>
          )}

          {outfit === "suit" && !back && (
            <g stroke="#3c3c3c" strokeWidth={2.2} fill="none">
              <rect x={70} y={102} width={24} height={18} rx={6} />
              <rect x={106} y={102} width={24} height={18} rx={6} />
              <path d="M94 110 L106 110" />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
