// 3D 인형 얼굴의 표정 값. 기존 그림(Portrait)의 FACES를 그대로 숫자로 바꾼다 (three.js 없이 테스트 가능).

import { FACES, type Expression, type Face } from "./Portrait";

export interface FaceParams {
  /** 눈썹 기울기: +면 화난 눈썹(안쪽이 내려감), -면 슬픈 눈썹 */
  browTilt: number;
  /** 눈썹 높이 */
  browY: number;
  /** 눈 뜬 정도 0~1 */
  eyeOpen: number;
  /** 눈을 감은 곡선: +1 웃는 눈(∩), -1 감은 눈(∪), 0 없음 */
  eyeArc: number;
  /** 입꼬리 -1(찡그림)~+1(웃음) */
  mouthCurve: number;
  /** 입 너비 배율 */
  mouthWidth: number;
  blush: number;
  anger: number;
  sweat: number;
  tear: number;
}

const BROW: Record<Face["brow"], [tilt: number, y: number]> = {
  flat: [0, 0],
  soft: [-0.05, 0.01],
  up: [-0.18, 0.035],
  angry: [0.38, -0.02],
  sad: [-0.36, 0.01],
  tired: [-0.16, -0.02],
};

const EYES: Record<Face["eyes"], [open: number, arc: number]> = {
  open: [1, 0],
  smile: [0, 1],
  half: [0.55, 0],
  narrow: [0.35, 0],
  closed: [0, -1],
};

export function faceParams(e: Expression): FaceParams {
  const f = FACES[e === "walked_out" ? "annoyed" : e];
  const [browTilt, browY] = BROW[f.brow];
  const [eyeOpen, eyeArc] = EYES[f.eyes];
  return {
    browTilt,
    browY,
    eyeOpen,
    eyeArc,
    mouthCurve: Math.max(-1, Math.min(1, f.mouth / 10)),
    mouthWidth: (f.mouthW ?? 15) / 15,
    blush: f.blush ? 1 : 0,
    anger: f.anger ? 1 : 0,
    sweat: f.sweat ? 1 : 0,
    tear: f.tear ? 1 : 0,
  };
}
