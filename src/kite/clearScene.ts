// 1000m 클리어 연출 시간표 (순수 함수). 화면 좌표는 논리 px (가로 320, 세로 H).
//
// 흐름 (CLEAR_SCENE):
//   0 ~ SETTLE        1000m 돌파: 반짝, 연이 살짝 멈칫하며 둥실
//   ARM_IN ~ GRAB     화면 왼쪽 밖(달이 지나간 쪽)에서 달토끼 팔이 쑥 들어와 연줄을 향해 뻗는다
//   GRAB              연줄을 덥석 (연이 움찔)
//   GRAB ~ PULL_END   연을 쥔 팔이 화면 왼쪽 아래 밖으로 쏙 사라진다 (연이 흔들리며 끌려간다)
//   PULL_END ~ STARBURST  잠깐 고요한 우주
//   STARBURST ~       별빛이 퍼지고, BANNER에 '달토끼에게 연을 선물했어요!' → END 결과

import { CLEAR_SCENE as T } from './constants';

export const SCENE_W = 320;

/**
 * 달: 화면 왼쪽(연을 가리지 않는 자리)을 위에서 아래로 지나간다.
 * 860m 즈음 연과 같은 높이에서 가장 가깝고, 그 위로 오르면 달은 화면 아래로 사라진다.
 */
export const MOON = { x: 0.19, r: 46 } as const;
/** 달이 화면 위로 들어오기 시작하는 높이 */
export const MOON_APPEAR = 740;
/** 달이 연(화면 높이 0.3)과 나란해지는 높이 */
export const MOON_LEVEL_AT = 860;
/** 1m 오를 때 달이 화면에서 내려가는 양 (화면 높이 비율) */
const MOON_PER_M = 0.0062;
/** 클리어 뒤 화면이 조금 더 올라가는 높이 (m, 연출 전용 — 달을 화면 밖으로 보낸다) */
export const CLEAR_RISE = 40;

export interface Pt {
  x: number;
  y: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeIn = (t: number) => t * t * t;
const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

/** 높이 m(카메라)일 때 달 중심 (논리 px). 배율은 늘 1 — 도트가 흐려지지 않게 정수 배율만 쓴다. */
export function moonAt(m: number, H: number): Pt & { zoom: number } {
  return { x: Math.round(SCENE_W * MOON.x), y: Math.round(H * (0.3 + (m - MOON_LEVEL_AT) * MOON_PER_M)), zoom: 1 };
}

/** 연 중심 → 연줄이 시작되는 곳 (연 크기 1배일 때) */
export const KITE_ANCHOR_DY = 10;
/** 팔이 잡는 곳: 연 아래 연줄 위 (연 중심 기준) */
const GRAB_BELOW = 30;

export interface ClearFrame {
  /** 연 중심(px)·회전·크기·불투명도. visible=false면 그리지 않는다 (화면 밖으로 끌려감) */
  kite: { x: number; y: number; rot: number; scale: number; alpha: number; visible: boolean };
  /** 화면 밖에서 뻗은 달토끼 팔 (어깨 → 팔꿈치 → 손). null이면 없음 */
  arm: null | { from: Pt; elbow: Pt; to: Pt; holding: boolean };
  /** 화면 반짝임 0~1 */
  flash: number;
  /** 별빛 퍼짐 진행 0~1 (0이면 아직) */
  starburst: number;
  /** 문구 0~1 */
  banner: number;
  /** 연출용으로 더 올라간 높이 (m) */
  rise: number;
  /** 우주 풍경 세기 0~1 */
  space: number;
}

/** 팔꿈치: 어깨와 손 사이에서 아래로 살짝 굽힌 자리 */
function elbowOf(a: Pt, b: Pt, bend: number): Pt {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  // 진행 방향의 수직(아래쪽)으로 bend만큼
  return { x: Math.round(mx - (dy / len) * bend), y: Math.round(my + (dx / len) * bend) };
}

/**
 * t초의 장면. kite0 = 클리어 순간 화면의 연 위치, H = 화면 높이.
 */
export function clearScene(t: number, _H: number, kite0: Pt, _clock = 0): ClearFrame {
  const rise = CLEAR_RISE * easeInOut(span(t, T.PULL_END - 0.6, T.STARBURST + 0.4));
  const f: ClearFrame = {
    kite: { x: kite0.x, y: kite0.y + Math.round(Math.sin(t * 2.2) * 1.5), rot: Math.sin(t * 2.6) * 0.06, scale: 1, alpha: 1, visible: true },
    arm: null,
    flash: Math.max(0, 1 - t / 0.5) * 0.6,
    starburst: t >= T.STARBURST ? span(t, T.STARBURST, T.STARBURST + 1.6) : 0,
    banner: span(t, T.BANNER, T.BANNER + 0.35),
    rise,
    space: span(t, T.PULL_END, T.STARBURST + 0.6),
  };
  const k = f.kite;
  const grab = { x: kite0.x - 3, y: kite0.y + GRAB_BELOW };
  // 팔은 화면 왼쪽 밖, 연보다 조금 아래에서 들어온다
  const shoulder = { x: -26, y: Math.round(grab.y + 54) };
  if (t < T.ARM_IN) return f;

  if (t < T.GRAB) {
    const e = Math.min(1.05, easeOutBack(span(t, T.ARM_IN, T.GRAB)));
    const to = { x: lerp(shoulder.x, grab.x, e), y: lerp(shoulder.y, grab.y, e) };
    f.arm = { from: shoulder, elbow: elbowOf(shoulder, to, 10 * e), to, holding: false };
    return f;
  }

  // 덥석 쥐고, 왼쪽 아래 화면 밖으로 쏙 당겨 간다 (연이 줄에 매달려 흔들리며 끌려간다)
  const s = span(t, T.GRAB + 0.2, T.PULL_END);
  const e = easeIn(s);
  const jolt = 1 - span(t, T.GRAB, T.GRAB + 0.25);
  const paw = { x: lerp(grab.x, -60, e), y: lerp(grab.y, grab.y + 140, e) };
  const sh = { x: shoulder.x - Math.round(e * 40), y: shoulder.y + Math.round(e * 120) };
  if (t < T.PULL_END) {
    f.arm = { from: sh, elbow: elbowOf(sh, paw, 10), to: paw, holding: true };
    const sway = Math.sin(t * 9) * 4 * (1 - s) + Math.sin(t * 40) * 2 * jolt;
    k.x = Math.round(paw.x + 3 + sway);
    k.y = Math.round(paw.y - GRAB_BELOW + 3 * jolt);
    k.rot = Math.sin(t * 7) * 0.3 * (1 - s) + Math.sin(t * 30) * 0.3 * jolt - 0.4 * e;
    f.flash = Math.max(f.flash, 0.18 * jolt);
    return f;
  }
  k.visible = false;
  return f;
}
