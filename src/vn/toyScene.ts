// 코드로 만든 3D 인형 캐릭터 (외부 모델 파일 없음).
// 프로필(나이·성별·역할)로 머리·옷을 고르고, 표정은 toyFace의 값을 부드럽게 따라간다.

import * as THREE from "three";
import type { CounterpartProfile } from "../../shared/types";
import { hairColor, outfitOf, type Expression } from "./Portrait";
import { faceParams, type FaceParams } from "./toyFace";

export interface ToyHandle {
  setExpression(e: Expression): void;
  dispose(): void;
}

const SKIN = 0xf1cfb2;
const INK = 0x2b2420;

const mat = (color: number | string, rough = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });

export function mountToy(
  container: HTMLElement,
  profile: CounterpartProfile,
  opts: { reducedMotion: boolean },
): ToyHandle {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6ee, 0x8a7fa8, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(1.2, 2.4, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc9b8ff, 1.6);
  rim.position.set(-2, 2, -2);
  scene.add(rim);

  const root = new THREE.Group();
  scene.add(root);
  const body = new THREE.Group();
  root.add(body);
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.18, 0);
  body.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, 0.46, 0);
  head.scale.setScalar(1.22); // 머리를 크게: 귀여운 인형 비율
  headPivot.add(head);

  const skin = mat(SKIN, 0.55);
  const ink = mat(INK, 0.4);

  // ---------- 몸·옷 ----------
  const outfit = outfitOf(profile.archetype);
  const clothColor = { suit: 0x2f3a4f, cardigan: 0xb4674a, hoodie: 0x5f7466, sweater: 0x6b6f9a }[outfit];
  const cloth = mat(clothColor, 0.8);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.55, 8, 24), cloth);
  torso.scale.set(1.3, 1, 0.78);
  torso.position.y = 0.45;
  body.add(torso);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.62, 6, 16), cloth);
    arm.position.set(s * 0.68, 0.42, 0);
    arm.rotation.z = s * 0.12;
    body.add(arm);
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.3, 16), skin);
  neck.position.y = 1.12;
  body.add(neck);

  const front = 0.46 * 0.78; // 몸통 앞면 z
  if (outfit === "suit") {
    const shirt = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 3), mat(0xf4f4f2, 0.7));
    shirt.rotation.set(Math.PI, 0, 0);
    shirt.scale.z = 0.2;
    shirt.position.set(0, 0.86, front + 0.02);
    body.add(shirt);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.03), mat(0x8a2f3b, 0.5));
    tie.position.set(0, 0.8, front + 0.06);
    body.add(tie);
  } else if (outfit === "cardigan") {
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.6, 0.04), mat(0xefe3cf, 0.8));
    inner.position.set(0, 0.68, front + 0.02);
    body.add(inner);
    for (const y of [0.78, 0.6]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), mat(0x7a3f2a, 0.4));
      b.position.set(0.16, y, front + 0.05);
      body.add(b);
    }
  } else if (outfit === "hoodie") {
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.09, 12, 32), mat(0x4e6155, 0.85));
    hood.rotation.x = Math.PI / 2.4;
    hood.position.set(0, 1.0, -0.05);
    body.add(hood);
    for (const s of [-1, 1]) {
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 8), mat(0xe8e4da));
      str.position.set(s * 0.08, 0.8, front + 0.04);
      body.add(str);
    }
  } else {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 10, 28), mat(0x565a82, 0.85));
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.0;
    body.add(collar);
  }

  // ---------- 머리 ----------
  const R = 0.42;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), skin);
  skull.scale.set(1, 1.06, 0.96);
  head.add(skull);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), skin);
    ear.scale.set(0.6, 1, 0.8);
    ear.position.set(s * R * 0.98, -0.02, 0);
    head.add(ear);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 12), mat(0xe9bd9c, 0.55));
  nose.position.set(0, -0.06, R * 0.96);
  head.add(nose);

  // 머리카락
  const hairMat = mat(hairColor(profile.ageBand), 0.75);
  const older = profile.ageBand === "60s" || profile.ageBand === "70s+";
  {
    // 뒤통수 전체를 덮는 뒷머리 (뒤돌아섰을 때 피부가 비치지 않게)
    const back = new THREE.Mesh(new THREE.SphereGeometry(R * 1.04, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    back.rotation.x = -Math.PI / 2 - 0.25;
    back.position.set(0, 0.01, -0.02);
    head.add(back);
  }
  if (profile.gender === "female" && older) {
    // 짧은 파마: 작은 공을 모자처럼
    const curls = 26;
    for (let i = 0; i < curls; i++) {
      const phi = Math.acos(1 - (i / curls) * 1.15); // 위쪽만
      const th = i * 2.4;
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), hairMat);
      c.position.set(Math.sin(phi) * Math.cos(th) * R * 1.02, Math.cos(phi) * R * 1.05 + 0.02, Math.sin(phi) * Math.sin(th) * R * 0.98 - 0.04);
      if (c.position.z > 0.25 && c.position.y < 0.25) continue; // 얼굴은 가리지 않게
      head.add(c);
    }
  } else {
    const cover = profile.gender === "male" ? 0.4 : 0.47;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(R * 1.06, 40, 20, 0, Math.PI * 2, 0, Math.PI * cover), hairMat);
    cap.scale.set(1, 1.08, 1);
    cap.rotation.x = -0.32; // 이마가 보이게 뒤로 젖힘
    cap.position.y = 0.02;
    head.add(cap);
    // 옆·뒤 머리
    if (profile.gender === "female") {
      const longHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.5, 8, 20), hairMat);
      longHair.scale.set(1.15, 1, 0.6);
      longHair.position.set(0, -0.38, -0.18);
      head.add(longHair);
    } else if (profile.gender === "unspecified") {
      const bang = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), hairMat);
      bang.scale.set(1.5, 0.55, 0.6);
      bang.position.set(-0.14, 0.3, R * 0.8);
      bang.rotation.z = 0.35;
      head.add(bang);
    }
  }

  // ---------- 얼굴 ----------
  const face = new THREE.Group();
  face.position.z = R * 0.9;
  head.add(face);

  const eyes: THREE.Group[] = [];
  const eyeArcs: THREE.Mesh[] = [];
  const brows: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * 0.15, 0.05, 0.02);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.052, 20, 14), ink);
    ball.scale.set(0.85, 1.2, 0.45);
    eye.add(ball);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), mat(0xffffff, 0.2));
    glint.position.set(0.016, 0.022, 0.02);
    eye.add(glint);
    face.add(eye);
    eyes.push(eye);

    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 8, 20, Math.PI), ink);
    arc.position.set(s * 0.15, 0.04, 0.03);
    face.add(arc);
    eyeArcs.push(arc);

    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.1, 4, 8), ink);
    brow.rotation.z = Math.PI / 2;
    const browHolder = new THREE.Mesh();
    browHolder.position.set(s * 0.15, 0.16, 0.0);
    browHolder.add(brow);
    face.add(browHolder);
    brows.push(browHolder);
  }

  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.013, 8, 24, Math.PI), mat(0x8a4b3c, 0.5));
  mouth.position.set(0, -0.17, -0.005);
  face.add(mouth);

  const blushMat = new THREE.MeshBasicMaterial({ color: 0xf09a8a, transparent: true, opacity: 0, depthWrite: false });
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), blushMat);
    b.scale.y = 0.55;
    b.position.set(s * 0.22, -0.08, -0.02);
    b.rotation.y = s * 0.45;
    face.add(b);
  }

  const dropMat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.15, transparent: true, opacity: 0 });
  const sweatMat = dropMat(0x9cc7e6);
  const sweat = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 10), sweatMat);
  sweat.scale.set(0.8, 1.3, 0.8);
  sweat.position.set(0.36, 0.22, 0.12);
  head.add(sweat);
  const tearMat = dropMat(0x9cc7e6);
  const tear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), tearMat);
  tear.scale.set(0.8, 1.4, 0.8);
  tear.position.set(-0.17, -0.04, 0.05);
  face.add(tear);
  const angerMat = new THREE.MeshStandardMaterial({ color: 0xd23b2b, roughness: 0.4, transparent: true, opacity: 0 });
  const anger = new THREE.Group();
  for (const r of [0.6, -0.6, Math.PI / 2]) {
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.05, 4, 6), angerMat);
    bar.rotation.z = r;
    anger.add(bar);
  }
  anger.position.set(0.3, 0.33, 0.24);
  head.add(anger);

  if (outfit === "suit") {
    const frame = mat(0x3c3c3c, 0.3);
    for (const s of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.009, 8, 28), frame);
      lens.scale.y = 0.78;
      lens.position.set(s * 0.15, 0.05, 0.06);
      face.add(lens);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.08, 6), frame);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.06, 0.07);
    face.add(bridge);
  }

  // ---------- 화면 ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.className = "vrm-canvas";
  container.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 30);
  const aim = new THREE.Vector3(0, 1.32, 0);
  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // 위쪽은 머리 위 여백, 아래쪽은 가슴까지 보이게. 화면이 좁으면 뒤로 물러난다
    const dist = w / h < 1 ? 7.6 : 6.2;
    camera.position.set(0, aim.y + 0.2, dist);
    camera.lookAt(aim.x, aim.y - 0.08, aim.z);
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // ---------- 움직임 ----------
  let target: FaceParams = faceParams("neutral");
  const cur: FaceParams = { ...target };
  let turnedAway = false;
  let nextBlink = 1.5 + Math.random() * 3;
  const clock = new THREE.Clock();
  let t = 0;
  let raf = 0;

  const apply = (blink: number) => {
    const open = Math.max(0, cur.eyeOpen * (1 - blink));
    eyes.forEach((e) => {
      e.scale.y = Math.max(0.06, open);
      e.visible = open > 0.04;
    });
    const arcStrength = Math.abs(cur.eyeArc);
    eyeArcs.forEach((a) => {
      a.visible = arcStrength > 0.3 || (blink > 0.6 && cur.eyeOpen > 0.3);
      // TorusGeometry의 반원은 ∩ 모양. 감은 눈은 ∪로 뒤집는다
      a.rotation.z = cur.eyeArc >= 0 && arcStrength > 0.3 ? 0 : Math.PI;
      a.scale.y = 0.6;
    });
    brows.forEach((b, i) => {
      const side = i === 0 ? -1 : 1;
      b.rotation.z = side * cur.browTilt;
      b.position.y = 0.16 + cur.browY;
    });
    const c = cur.mouthCurve;
    mouth.rotation.z = c >= 0 ? Math.PI : 0;
    mouth.scale.set(cur.mouthWidth, Math.max(0.12, Math.abs(c)) * 0.9, 1);
    mouth.position.y = -0.17 + (c >= 0 ? 0.03 * Math.abs(c) : -0.03 * Math.abs(c));
    blushMat.opacity = cur.blush * 0.55;
    sweatMat.opacity = cur.sweat;
    tearMat.opacity = cur.tear;
    angerMat.opacity = cur.anger;
  };

  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (document.hidden) return;
    const dt = Math.min(clock.getDelta(), 0.1);
    t += dt;
    const k = Math.min(1, dt * 7);
    for (const key of Object.keys(cur) as (keyof FaceParams)[]) cur[key] += (target[key] - cur[key]) * k;

    let blink = 0;
    if (t > nextBlink) {
      const p = (t - nextBlink) / 0.16;
      blink = p < 1 ? Math.sin(p * Math.PI) : 0;
      if (p >= 1) nextBlink = t + 2.5 + Math.random() * 3.5;
    }
    apply(blink);

    if (!opts.reducedMotion) {
      body.scale.y = 1 + Math.sin(t * 1.8) * 0.006; // 숨쉬기
      headPivot.rotation.y = Math.sin(t * 0.45) * 0.07;
      headPivot.rotation.z = Math.sin(t * 0.32) * 0.025 - cur.mouthCurve * 0.02;
      headPivot.rotation.x = cur.eyeOpen < 0.6 ? 0.08 : 0; // 기운 없을 때 고개를 숙임
      sweat.position.y = 0.22 - ((t * 0.08) % 0.06);
    }
    const wantY = turnedAway ? Math.PI : 0;
    root.rotation.y += (wantY - root.rotation.y) * Math.min(1, dt * 4);

    renderer.render(scene, camera);
  };
  apply(0);
  tick();

  return {
    setExpression(e) {
      target = faceParams(e);
      turnedAway = e === "walked_out";
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mm = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mm)) mm.forEach((x) => x.dispose());
        else mm?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
