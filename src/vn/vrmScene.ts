// 3D 캐릭터(VRM)를 그리는 부분. three.js가 커서 이 파일은 모델이 있을 때만 불러온다(동적 import).
// API는 설치된 @pixiv/three-vrm 3.x의 타입 정의 기준: VRMLoaderPlugin, vrm.update(delta),
// vrm.expressionManager.setValue(name, weight), vrm.humanoid.getNormalizedBoneNode(name), VRMUtils.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";
import { vrmExpression, type VrmPreset } from "./modelPick";
import type { Expression } from "./Portrait";

const PRESETS: VrmPreset[] = ["happy", "angry", "sad", "relaxed", "surprised", "neutral"];

export interface VrmHandle {
  setExpression(e: Expression): void;
  dispose(): void;
}

export async function mountVrm(
  container: HTMLElement,
  url: string,
  opts: { reducedMotion: boolean },
): Promise<VrmHandle> {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.loadAsync(url);
  const vrm = gltf.userData.vrm as VRM | undefined;
  if (!vrm) throw new Error("VRM 모델이 아닙니다");

  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm); // 옛 형식(VRM0) 모델도 앞을 보게

  // 장면
  const scene = new THREE.Scene();
  scene.add(vrm.scene);
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(0.6, 1.4, 1.6);
  scene.add(sun);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.className = "vrm-canvas";
  container.appendChild(renderer.domElement);

  // 팔 내리기: T자 자세 → 차렷. 모델마다 축이 다를 수 있어, 손이 어깨보다 내려가는 방향을 실제로 확인한다.
  lowerArm(vrm, "left");
  lowerArm(vrm, "right");
  vrm.update(0);

  // 상반신이 보이게 카메라를 머리 기준으로 맞춘다
  const head = vrm.humanoid.getNormalizedBoneNode("head");
  const headPos = new THREE.Vector3();
  head?.getWorldPosition(headPos);
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 20);
  const aim = new THREE.Vector3(headPos.x, headPos.y - 0.22, headPos.z);
  camera.position.set(aim.x, aim.y + 0.04, aim.z + 2.1);
  camera.lookAt(aim);
  if (vrm.lookAt) vrm.lookAt.target = camera; // 눈이 사용자를 보게

  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // 화면이 좁으면 조금 물러나서 어깨가 잘리지 않게
    camera.position.z = aim.z + (w / h < 1 ? 2.6 : 2.1);
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // 표정은 목표값으로 부드럽게 옮겨 간다
  const current: Record<VrmPreset, number> = { happy: 0, angry: 0, sad: 0, relaxed: 0, surprised: 0, neutral: 0 };
  let target: Partial<Record<VrmPreset, number>> = vrmExpression("neutral");
  let turnedAway = false;

  const spine = vrm.humanoid.getNormalizedBoneNode("spine");
  const neck = vrm.humanoid.getNormalizedBoneNode("neck");
  const clock = new THREE.Clock();
  let t = 0;
  let nextBlink = 1.5 + Math.random() * 3;
  let raf = 0;

  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (document.hidden) return;
    const dt = Math.min(clock.getDelta(), 0.1);
    t += dt;

    const em = vrm.expressionManager;
    if (em) {
      for (const p of PRESETS) {
        current[p] += ((target[p] ?? 0) - current[p]) * Math.min(1, dt * 6);
        em.setValue(p, current[p]);
      }
      // 눈 깜빡임 (웃는 표정일 때는 이미 눈이 감기므로 생략)
      let blink = 0;
      if (t > nextBlink) {
        const k = (t - nextBlink) / 0.16;
        blink = k < 1 ? Math.sin(k * Math.PI) : 0;
        if (k >= 1) nextBlink = t + 2.5 + Math.random() * 3.5;
      }
      em.setValue("blink", current.happy > 0.5 ? 0 : blink);
    }

    // 숨쉬기·살짝 흔들림 (움직임 줄이기 설정이면 멈춤)
    if (!opts.reducedMotion) {
      if (spine) spine.rotation.x = Math.sin(t * 1.7) * 0.012;
      if (neck) neck.rotation.y = Math.sin(t * 0.45) * 0.05;
    }
    const wantY = turnedAway ? Math.PI : 0;
    vrm.scene.rotation.y += (wantY - vrm.scene.rotation.y) * Math.min(1, dt * 4);

    vrm.update(dt);
    renderer.render(scene, camera);
  };
  tick();

  return {
    setExpression(e) {
      target = vrmExpression(e);
      turnedAway = e === "walked_out";
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.remove(vrm.scene);
      VRMUtils.deepDispose(vrm.scene);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

function lowerArm(vrm: VRM, side: "left" | "right") {
  const upper = vrm.humanoid.getNormalizedBoneNode(side === "left" ? "leftUpperArm" : "rightUpperArm");
  const hand = vrm.humanoid.getNormalizedBoneNode(side === "left" ? "leftHand" : "rightHand");
  if (!upper || !hand) return;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const handBelow = () => {
    vrm.scene.updateMatrixWorld(true);
    upper.getWorldPosition(a);
    hand.getWorldPosition(b);
    return b.y < a.y - 0.1;
  };
  const angle = 1.2;
  upper.rotation.z = side === "left" ? -angle : angle;
  if (!handBelow()) upper.rotation.z = -upper.rotation.z;
}
