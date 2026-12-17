// 상대 캐릭터 초상: SVG 플랫 일러스트.
// 프로필(나이대·성별·유형)로 머리·옷·안경을, 표정(Mood)으로 눈썹·눈·입·효과를 고른다.
// 표정은 숫자 없이 얼굴로만 보여 준다. 접근성용 설명은 화면의 표정 아이콘·글자가 맡고, 그림은 aria-hidden.
// 눈 깜빡임·숨쉬기는 CSS(.portrait …)가 맡고, 움직임 줄이기 설정이면 멈춘다.

import { useId } from "react";
import type { CounterpartProfile, Mood } from "../../shared/types";

export type Expression = Mood | "inner";

type Brow = "flat" | "soft" | "up" | "angry" | "sad" | "tired";
type Eyes = "open" | "smile" | "half" | "narrow" | "closed" | "wide";
type Mouth = "flat" | "smile" | "grin" | "frown" | "wobble" | "small" | "o";

interface Face {
  brow: Brow;
  eyes: Eyes;
  mouth: Mouth;
  blush?: number;
  anger?: boolean;
  sweat?: boolean;
  tear?: boolean;
  gloom?: boolean;
}

const FACES: Record<Exclude<Expression, "walked_out">, Face> = {
  neutral: { brow: "flat", eyes: "open", mouth: "flat" },
  warming: { brow: "soft", eyes: "open", mouth: "smile", blush: 0.35 },
  yielding: { brow: "up", eyes: "half", mouth: "small", sweat: true },
  annoyed: { brow: "angry", eyes: "narrow", mouth: "frown", anger: true },
  agreed: { brow: "soft", eyes: "smile", mouth: "grin", blush: 0.6 },
  broken: { brow: "sad", eyes: "half", mouth: "wobble", tear: true, gloom: true },
  tired: { brow: "tired", eyes: "half", mouth: "o", sweat: true },
  inner: { brow: "sad", eyes: "closed", mouth: "small", blush: 0.25 },
};

// ---------------------------------------------------------------- 색

const SKIN = "#F4D5BC";
const SKIN_SHADE = "#E6B999";
const SKIN_LINE = "#C98F6E";
const INK = "#2D2934";
const LIP = "#B0544A";
const BLUSH = "#F0907F";
const TEAR = "#8EC5EC";

const HAIR: Record<CounterpartProfile["ageBand"], [base: string, shine: string]> = {
  "20s": ["#2E2522", "#4A3C37"],
  "30s": ["#33292A", "#504241"],
  "40s": ["#3A302C", "#5A4D47"],
  "50s": ["#5D5550", "#7B726C"],
  "60s": ["#9C958F", "#B9B3AD"],
  "70s+": ["#D3CEC8", "#E9E5E0"],
};

// ---------------------------------------------------------------- 유형

type Outfit = "suit" | "cardigan" | "hoodie" | "vest" | "sweater";

function outfitOf(archetype: string): Outfit {
  if (/집주인|건물주/.test(archetype)) return "vest";
  if (/상사|팀장|임원|사장|직장|교수|선배|부장|과장/.test(archetype)) return "suit";
  if (/부모|엄마|아빠|어머니|아버지|가족|친척|시어머니|장모/.test(archetype)) return "cardigan";
  if (/이웃|세입자/.test(archetype)) return "hoodie";
  return "sweater";
}

const DEFAULT_PROFILE: CounterpartProfile = { ageBand: "40s", gender: "unspecified", archetype: "" };

const isOlder = (a: CounterpartProfile["ageBand"]) => a === "60s" || a === "70s+";
const isMiddle = (a: CounterpartProfile["ageBand"]) => a === "50s";

// ---------------------------------------------------------------- 머리

type HairStyle = "short" | "receding" | "long" | "perm" | "bob";

function hairStyleOf(p: CounterpartProfile): HairStyle {
  if (p.gender === "male") return isOlder(p.ageBand) ? "receding" : "short";
  if (p.gender === "female") return isOlder(p.ageBand) || isMiddle(p.ageBand) ? "perm" : "long";
  return outfitOf(p.archetype) === "suit" ? "short" : "bob";
}

/** 얼굴 뒤에 그리는 머리 (긴 머리·단발의 뒷부분) */
function backHair(style: HairStyle): string | null {
  switch (style) {
    case "long":
      return "M52 100 C46 50 72 28 100 28 C128 28 154 50 148 100 L152 182 C140 192 126 188 118 178 L82 178 C74 188 60 192 48 182 Z";
    case "bob":
      return "M53 104 C45 52 72 31 100 31 C128 31 155 52 147 104 L150 140 C142 148 130 146 126 138 L74 138 C70 146 58 148 50 140 Z";
    default:
      return null;
  }
}

/** 파마 머리: 머리 둘레를 따라 둥근 컬을 이어 붙인 모양 */
function permPath(): string {
  const n = 11;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (1.02 + (0.96 * i) / n); // 왼쪽 옆 → 위 → 오른쪽 옆
    pts.push([100 + 52 * Math.cos(a), 96 + 58 * Math.sin(a)]);
  }
  let d = `M${pts[0]![0].toFixed(1)} ${(pts[0]![1] + 14).toFixed(1)} `;
  d += `L${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)} `;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]!;
    const [x1, y1] = pts[i]!;
    // 바깥으로 볼록한 반원 컬
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const nx = mx - 100;
    const ny = my - 96;
    const len = Math.hypot(nx, ny);
    const cx = mx + (nx / len) * 10;
    const cy = my + (ny / len) * 10;
    d += `Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)} `;
  }
  const last = pts[pts.length - 1]!;
  d += `L${last[0].toFixed(1)} ${(last[1] + 14).toFixed(1)} `;
  // 이마선: 옆가르마로 살짝 넘긴 모양
  d += "C140 84 132 72 120 70 C110 76 94 78 84 70 C72 72 62 82 " + `${pts[0]![0].toFixed(1)} ${(pts[0]![1] + 14).toFixed(1)} Z`;
  return d;
}

/** 얼굴 위에 그리는 머리 (앞머리·윗머리) */
function frontHair(style: HairStyle): string {
  switch (style) {
    case "short":
      return "M55 104 C46 56 72 30 104 32 C138 34 156 60 146 104 L141 104 C140 86 135 74 127 66 C110 78 82 80 68 64 C62 76 59 90 60 104 Z";
    case "receding":
      return "M56 104 C52 72 62 50 80 44 C86 52 114 52 120 44 C138 50 148 72 144 104 L139 104 C138 88 134 74 124 66 C110 60 90 60 76 66 C66 74 62 88 61 104 Z";
    case "long":
      return "M55 102 C50 56 74 36 100 36 C126 36 150 56 145 102 C141 84 134 72 124 66 C118 78 102 82 90 78 C84 84 72 86 64 82 C60 88 57 94 55 102 Z";
    case "bob":
      return "M55 104 C50 56 74 38 100 38 C126 38 150 56 145 104 C140 88 134 78 126 72 C122 80 114 84 106 81 C102 76 98 72 94 72 C90 80 80 84 72 80 C64 86 58 94 55 104 Z";
    case "perm":
      return permPath();
  }
}

/** 윗머리의 윤기 (밝은 띠) */
function hairShine(style: HairStyle): string | null {
  switch (style) {
    case "short":
      return "M80 44 C94 38 114 38 128 46";
    case "long":
    case "bob":
      return "M78 46 C92 40 110 40 124 46";
    case "perm":
      return "M82 48 C94 42 108 42 120 47";
    default:
      return null;
  }
}

// ---------------------------------------------------------------- 얼굴 부품

const EYE_Y = 108;
const EYE_L = 83;
const EYE_R = 117;

function browPath(kind: Brow): string {
  // 왼쪽 눈썹 (오른쪽은 좌우 반전)
  switch (kind) {
    case "flat":
      return "M73 93 Q82 90 92 93";
    case "soft":
      return "M73 93 Q82 88 92 92";
    case "up":
      return "M73 91 Q82 84 92 88";
    case "angry":
      return "M73 88 Q83 91 93 97";
    case "sad":
      return "M73 96 Q83 92 92 87";
    case "tired":
      return "M73 96 Q82 93 92 94";
  }
}

function Eye({ cx, kind }: { cx: number; kind: Eyes }) {
  const y = EYE_Y;
  const line = { stroke: INK, strokeWidth: 2.8, fill: "none", strokeLinecap: "round" as const };
  switch (kind) {
    case "open":
    case "wide":
      return (
        <g>
          <ellipse cx={cx} cy={y} rx={kind === "wide" ? 5 : 4.4} ry={kind === "wide" ? 6.6 : 5.8} fill={INK} />
          <circle cx={cx + 1.6} cy={y - 2.2} r={1.6} fill="#fff" />
          <circle cx={cx - 1.4} cy={y + 2.4} r={0.7} fill="#fff" opacity={0.7} />
        </g>
      );
    case "smile":
      return <path d={`M${cx - 6} ${y + 1.5} Q${cx} ${y - 5} ${cx + 6} ${y + 1.5}`} {...line} />;
    case "half":
      return (
        <g>
          <path d={`M${cx - 4.4} ${y - 0.5} L${cx + 4.4} ${y - 0.5} A4.4 4.6 0 0 1 ${cx - 4.4} ${y - 0.5} Z`} fill={INK} />
          <path d={`M${cx - 6.5} ${y - 1} Q${cx} ${y - 2.6} ${cx + 6.5} ${y - 1}`} {...line} strokeWidth={2.4} />
          <circle cx={cx + 1.5} cy={y + 1.2} r={1.1} fill="#fff" />
        </g>
      );
    case "narrow":
      return (
        <g>
          <ellipse cx={cx} cy={y + 1} rx={4.6} ry={2.4} fill={INK} />
          <path d={`M${cx - 6.5} ${y - 1.5} L${cx + 6.5} ${y - 1.5}`} {...line} strokeWidth={2.2} />
        </g>
      );
    case "closed":
      return <path d={`M${cx - 6} ${y} Q${cx} ${y + 5} ${cx + 6} ${y}`} {...line} />;
  }
}

function MouthShape({ kind }: { kind: Mouth }) {
  const y = 132;
  const line = { stroke: LIP, strokeWidth: 2.8, fill: "none", strokeLinecap: "round" as const };
  switch (kind) {
    case "flat":
      return <path d={`M93 ${y} Q100 ${y + 1} 107 ${y}`} {...line} />;
    case "smile":
      return <path d={`M90 ${y - 1} Q100 ${y + 7} 110 ${y - 1}`} {...line} />;
    case "small":
      return <path d={`M95 ${y} Q100 ${y + 3} 105 ${y}`} {...line} />;
    case "grin":
      return (
        <g>
          <path d={`M88 ${y - 2} Q100 ${y - 1} 112 ${y - 2} Q110 ${y + 11} 100 ${y + 11} Q90 ${y + 11} 88 ${y - 2} Z`} fill="#7A2E2A" />
          <path d={`M93 ${y + 7} Q100 ${y + 3} 107 ${y + 7} Q104 ${y + 11} 100 ${y + 11} Q96 ${y + 11} 93 ${y + 7} Z`} fill="#E98C80" />
          <path d={`M89 ${y - 1.5} Q100 ${y + 1.5} 111 ${y - 1.5}`} stroke="#fff" strokeWidth={2.2} fill="none" strokeLinecap="round" />
        </g>
      );
    case "frown":
      return <path d={`M90 ${y + 4} Q100 ${y - 4} 110 ${y + 4}`} {...line} strokeWidth={3} />;
    case "wobble":
      return <path d={`M89 ${y + 3} Q93 ${y - 1} 97 ${y + 2} Q100 ${y + 4} 103 ${y + 1} Q107 ${y - 1} 111 ${y + 3}`} {...line} />;
    case "o":
      return <ellipse cx={100} cy={y + 1} rx={4} ry={3.4} fill="#7A2E2A" />;
  }
}

// ---------------------------------------------------------------- 옷

const SHOULDERS = "M24 250 C24 198 52 178 100 175 C148 178 176 198 176 250 Z";

function Body({ outfit }: { outfit: Outfit }) {
  switch (outfit) {
    case "suit":
      return (
        <g>
          <path d={SHOULDERS} fill="#2E3A52" />
          <path d="M82 176 L100 222 L118 176 Z" fill="#F5F5F2" />
          <path d="M96 184 L104 184 L108 216 L100 228 L92 216 Z" fill="#C2524B" />
          <path d="M96 184 L104 184 L102 190 L98 190 Z" fill="#9E3F3A" />
          <path d="M82 176 L100 222 L70 200 L76 180 Z M118 176 L100 222 L130 200 L124 180 Z" fill="#26304A" />
          <path d="M136 210 L150 210 L148 214 L138 214 Z" fill="#E8C766" />
        </g>
      );
    case "cardigan":
      return (
        <g>
          <path d={SHOULDERS} fill="#C9805F" />
          <path d="M84 176 Q100 198 116 176 L112 250 L88 250 Z" fill="#F3E8D6" />
          <path d="M84 176 Q100 198 116 176" stroke="#B36E50" strokeWidth={3} fill="none" />
          <path d="M88 250 L86 190 M112 250 L114 190" stroke="#B36E50" strokeWidth={3} />
          {[206, 222].map((y) => (
            <circle key={y} cx={84} cy={y} r={2.6} fill="#8A4A30" />
          ))}
          <path d="M40 224 Q46 214 56 212" stroke="#B36E50" strokeWidth={2.4} fill="none" strokeLinecap="round" />
        </g>
      );
    case "hoodie":
      return (
        <g>
          <path d="M64 182 Q100 160 136 182 Q130 196 100 198 Q70 196 64 182 Z" fill="#5A7466" />
          <path d={SHOULDERS} fill="#6E8B7B" />
          <path d="M68 180 Q100 204 132 180 Q124 198 100 202 Q76 198 68 180 Z" fill="#5A7466" />
          <path d="M93 200 L91 228 M107 200 L109 228" stroke="#EDE8DD" strokeWidth={2.6} strokeLinecap="round" />
          <circle cx={91} cy={229} r={2.2} fill="#EDE8DD" />
          <circle cx={109} cy={229} r={2.2} fill="#EDE8DD" />
          <path d="M76 250 L80 222 L120 222 L124 250" stroke="#5A7466" strokeWidth={2.4} fill="none" />
        </g>
      );
    case "vest":
      return (
        <g>
          <path d={SHOULDERS} fill="#D9D3C4" />
          <path d="M86 176 L100 196 L114 176" stroke="#BDB5A3" strokeWidth={3} fill="none" />
          <path d="M60 186 C70 180 80 178 88 178 L96 250 L46 250 C46 214 50 196 60 186 Z" fill="#4D5A48" />
          <path d="M140 186 C130 180 120 178 112 178 L104 250 L154 250 C154 214 150 196 140 186 Z" fill="#4D5A48" />
          <g stroke="#3F4A3B" strokeWidth={1.6}>
            <path d="M56 204 L92 200 M52 222 L94 218 M144 204 L108 200 M148 222 L106 218" />
          </g>
          <circle cx={100} cy={204} r={2} fill="#BDB5A3" />
        </g>
      );
    case "sweater":
      return (
        <g>
          <path d={SHOULDERS} fill="#7479B4" />
          <path d="M80 177 Q100 196 120 177" stroke="#5F64A0" strokeWidth={7} fill="none" strokeLinecap="round" />
          <path d="M50 222 Q56 212 64 210 M150 222 Q144 212 136 210" stroke="#5F64A0" strokeWidth={2.4} fill="none" strokeLinecap="round" />
        </g>
      );
  }
}

// ---------------------------------------------------------------- 그림

const FACE = "M58 98 C58 60 76 44 100 44 C124 44 142 60 142 98 C142 130 126 154 100 154 C74 154 58 130 58 98 Z";

export function Portrait({
  profile,
  expression,
  className,
}: {
  profile: CounterpartProfile | null;
  expression: Expression;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const p = profile ?? DEFAULT_PROFILE;
  const outfit = outfitOf(p.archetype);
  const style = hairStyleOf(p);
  const [hair, shine] = HAIR[p.ageBand];
  const back = expression === "walked_out";
  const face = back ? null : FACES[expression];
  const glasses = outfit === "suit" || (outfit === "vest" && isOlder(p.ageBand));
  const lines = isOlder(p.ageBand) || isMiddle(p.ageBand);
  const bh = backHair(style);
  const clip = `face-${uid}`;

  return (
    <svg
      viewBox="0 0 200 240"
      className={`portrait${back ? " away" : ""}${className ? ` ${className}` : ""}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={clip}>
          <path d={FACE} />
        </clipPath>
      </defs>

      <g className="pt-body">
        {bh && <path d={bh} fill={hair} />}
        {/* 목과 턱 그림자 (옷깃이 덮도록 옷보다 먼저) */}
        <path d="M87 140 L113 140 L114 172 Q100 180 86 172 Z" fill={SKIN} />
        <path d="M87 150 Q100 162 113 150 L113 160 Q100 168 87 160 Z" fill={SKIN_SHADE} />
        <g transform="translate(0 -8)">
          <Body outfit={outfit} />
        </g>
      </g>

      <g className="pt-head">
        {back ? (
          <>
            <path d={FACE} fill={hair} />
            <path d={frontHair(style)} fill={hair} />
            <path d="M70 70 C84 58 116 58 130 70" stroke={shine} strokeWidth={4} fill="none" strokeLinecap="round" opacity={0.6} />
          </>
        ) : (
          <>
            {/* 귀 */}
            <ellipse cx={58} cy={106} rx={7} ry={10} fill={SKIN} />
            <ellipse cx={142} cy={106} rx={7} ry={10} fill={SKIN} />
            <ellipse cx={58} cy={107} rx={3} ry={5} fill={SKIN_SHADE} />
            <ellipse cx={142} cy={107} rx={3} ry={5} fill={SKIN_SHADE} />

            <path d={FACE} fill={SKIN} />
            {/* 앞머리가 이마에 드리우는 그림자 */}
            <path d={frontHair(style)} fill={SKIN_SHADE} transform="translate(0 5)" clipPath={`url(#${clip})`} />
            <path d={frontHair(style)} fill={hair} />
            {hairShine(style) && (
              <path d={hairShine(style)!} stroke={shine} strokeWidth={4} fill="none" strokeLinecap="round" opacity={0.8} />
            )}

            {lines && (
              <g stroke={SKIN_LINE} strokeWidth={1.4} fill="none" strokeLinecap="round" opacity={0.55}>
                <path d="M76 124 Q74 132 78 140" />
                <path d="M124 124 Q126 132 122 140" />
                {isOlder(p.ageBand) && <path d="M76 116 Q83 119 90 116 M110 116 Q117 119 124 116" />}
              </g>
            )}

            {face && (
              <>
                {face.gloom && (
                  <g stroke="#6F7FB0" strokeWidth={1.6} opacity={0.45} clipPath={`url(#${clip})`}>
                    {[80, 88, 96, 104, 112, 120].map((x) => (
                      <path key={x} d={`M${x} 74 L${x} 90`} />
                    ))}
                  </g>
                )}
                <g fill={BLUSH} opacity={face.blush ?? 0.18}>
                  <ellipse cx={72} cy={124} rx={9} ry={5} />
                  <ellipse cx={128} cy={124} rx={9} ry={5} />
                </g>
                <g stroke={INK} strokeWidth={3.2} strokeLinecap="round" fill="none">
                  <path d={browPath(face.brow)} />
                  <path d={browPath(face.brow)} transform="translate(200 0) scale(-1 1)" />
                </g>
                <g className={face.eyes === "open" || face.eyes === "wide" ? "pt-eyes" : undefined}>
                  <Eye cx={EYE_L} kind={face.eyes} />
                  <Eye cx={EYE_R} kind={face.eyes} />
                </g>
                {/* 코 */}
                <path d="M101 114 Q97 121 99 124 Q101 125 104 124" stroke={SKIN_LINE} strokeWidth={2} fill="none" strokeLinecap="round" />
                <MouthShape kind={face.mouth} />

                {face.tear && (
                  <path
                    className="pt-tear"
                    d={`M${EYE_L - 3} 114 Q${EYE_L - 8} 126 ${EYE_L - 3} 130 Q${EYE_L + 2} 126 ${EYE_L - 3} 114 Z`}
                    fill={TEAR}
                  />
                )}
                {face.sweat && (
                  <path className="pt-sweat" d="M140 66 Q148 78 140 84 Q132 78 140 66 Z" fill={TEAR} stroke="#5E9BC9" strokeWidth={1} />
                )}
                {face.anger && (
                  <g className="pt-anger" stroke="#D9473B" strokeWidth={3.2} strokeLinecap="round" fill="none">
                    <path d="M136 52 Q142 58 136 64 M150 52 Q144 58 150 64 M137 50 Q143 56 149 50 M137 66 Q143 60 149 66" />
                  </g>
                )}
              </>
            )}

            {glasses && (
              <g stroke="#3A3A44" strokeWidth={2.2} fill="#fff" fillOpacity={0.12}>
                <rect x={71} y={98} width={24} height={19} rx={7} />
                <rect x={105} y={98} width={24} height={19} rx={7} />
                <path d="M95 106 Q100 103 105 106 M71 104 L60 102 M129 104 L140 102" fill="none" />
              </g>
            )}
          </>
        )}
      </g>
    </svg>
  );
}
