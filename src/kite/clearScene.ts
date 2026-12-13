// 1000m 클리어 연출 시간표 (순수 함수). 화면 좌표는 논리 px (가로 320, 세로 H).
//
// 흐름 (CLEAR_SCENE):
//   0 ~ SETTLE        1000m 돌파: 반짝, 달토끼가 '!' 하고 알아챔
//   0.3 ~ KITE_UP     연이 마지막 자리에서 달 옆(토끼 손이 닿는 곳)까지 날아오른다
//   ARM_IN ~ GRAB     달토끼가 팔을 뻗어 연줄을 향해
//   GRAB              연줄을 덥석 (연이 움찔)
//   GRAB ~ PULL_END   연을 품으로 끌어온다 (흔들리며 작아짐)
//   PULL_END ~        연을 꼭 안고 깡충 → 잠깐 고요
//   STARBURST ~       별빛이 퍼지고, BANNER에 '달토끼에게 연을 선물했어요!' → END 결과

import { CLEAR_SCENE as T } from './constants';
import { RABBIT_SHOULDER, type RabbitPose } from './moonScene';

export const SCENE_W = 320;

/**
 * 달: 800m 즈음 화면 위에서 내려오기 시작해, 1000m에 화면 왼쪽 위(연을 가리지 않는 자리)에 닿는다.
 * 연은 늘 같은 자리에서 나니까, 오를수록 달이 연 쪽으로 다가오는 것처럼 보인다.
 */
export const MOON = { x: 0.19, r: 46 } as const;
/** 달이 화면 위로 들어오기 시작하는 높이 */
export const MOON_APPEAR = 780;
/** 1000m에서 달 중심의 세로 자리 (화면 높이 비율) */
const MOON_END_Y = 0.2;
/** 1m 아래일 때 달이 화면에서 위로 올라가 있는 양 (화면 높이 비율) */
const MOON_PER_M = 0.0014;

export interface Pt {
  x: number;
  y: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

/** 높이 m(카메라)일 때 달 중심 (논리 px). 배율은 늘 1 — 도트가 흐려지지 않게. */
export function moonAt(m: number, H: number): Pt & { zoom: number } {
  const mm = Math.min(m, 1000);
  return { x: Math.round(SCENE_W * MOON.x), y: Math.round(H * (MOON_END_Y - (1000 - mm) * MOON_PER_M)), zoom: 1 };
}

/** 연 중심 → 연줄이 시작되는 곳 (연 크기 1배일 때) */
export const KITE_ANCHOR_DY = 10;
/** 토끼가 잡는 곳: 앞어깨에서 오른쪽 위로 팔 한 뼘 */
const REACH = { x: 22, y: -10 } as const;
/** 잡는 곳 위로 연이 떠 있는 높이 (연줄 길이) */
const STRING_ABOVE = 34;
/** 연은 잡는 곳보다 조금 오른쪽 (토끼 머리를 가리지 않게) */
const KITE_SIDE = 10;
/** 품에 안았을 때 손 위치 (어깨 기준) */
const HOLD = { x: 9, y: -5 } as const;

/** 화면에서 토끼 앞어깨 (달 중심 기준 + 깡충) */
export function shoulderOnScreen(moon: Pt, hop = 0): Pt {
  return { x: moon.x + RABBIT_SHOULDER.x, y: moon.y + RABBIT_SHOULDER.y - 1 - Math.round(hop) };
}

/** 1000m에서 토끼가 연줄을 잡는 곳 */
export function grabPoint(H: number): Pt {
  const s = shoulderOnScreen(moonAt(1000, H));
  return { x: s.x + REACH.x, y: s.y + REACH.y };
}

export interface ClearFrame {
  /** 연 중심(px)·회전·크기 */
  kite: { x: number; y: number; rot: number; scale: number; alpha: number; visible: boolean };
  /** 달 위 토끼 자세 */
  pose: RabbitPose;
  /** 토끼가 뻗은 앞팔 (어깨 → 손). null이면 없음 */
  arm: null | { from: Pt; to: Pt; holding: boolean };
  /** 화면 반짝임 0~1 */
  flash: number;
  /** 별빛 퍼짐 진행 0~1 (0이면 아직) */
  starburst: number;
  /** 별빛이 퍼지는 가운데 (px) */
  burstAt: Pt;
  /** 문구 0~1 */
  banner: number;
  /** 연출용으로 더 올라간 높이 (m) — 달이 제자리에 머물도록 0 */
  rise: number;
  /** 우주 풍경 세기 0~1 */
  space: number;
}

/**
 * t초의 장면. kite0 = 클리어 순간 화면의 연 위치, H = 화면 높이, clock = 깡충 박자용 시계.
 */
export function clearScene(t: number, H: number, kite0: Pt, clock = 0): ClearFrame {
  const moon = moonAt(1000, H);
  const grab = grabPoint(H);
  const kiteAtGrab = { x: grab.x + KITE_SIDE, y: grab.y - STRING_ABOVE - KITE_ANCHOR_DY };
  const exclaim = span(t, 0.05, 0.25) * (1 - span(t, T.ARM_IN, T.ARM_IN + 0.2));
  const f: ClearFrame = {
    kite: { x: kite0.x, y: kite0.y, rot: 0, scale: 1, alpha: 1, visible: true },
    pose: { mode: 'reach', lift: 0, impact: 0, exclaim, wave: clock },
    arm: null,
    flash: Math.max(0, 1 - t / 0.5) * 0.6,
    starburst: t >= T.STARBURST ? span(t, T.STARBURST, T.STARBURST + 1.6) : 0,
    burstAt: { x: moon.x + 22, y: moon.y + 4 },
    banner: span(t, T.BANNER, T.BANNER + 0.35),
    rise: 0,
    space: span(t, T.PULL_END, T.STARBURST + 0.6),
  };
  const k = f.kite;

  // 연이 마지막 자리에서 달 옆까지 둥실 날아오른다 (살짝 호를 그리며)
  const up = easeInOut(span(t, 0.3, T.KITE_UP));
  k.x = Math.round(lerp(kite0.x, kiteAtGrab.x, up) + Math.sin(up * Math.PI) * 10);
  k.y = Math.round(lerp(kite0.y, kiteAtGrab.y, up) + Math.sin(t * 2.4) * 1.5 * (1 - up));
  k.rot = Math.sin(t * 2.6) * 0.08 + Math.sin(up * Math.PI) * -0.25;
  if (t < T.ARM_IN) return f;

  // 팔 뻗기
  const shoulder = shoulderOnScreen(moon);
  if (t < T.GRAB) {
    const e = Math.min(1.06, easeOutBack(span(t, T.ARM_IN, T.GRAB)));
    f.arm = { from: shoulder, to: { x: lerp(shoulder.x, grab.x, e), y: lerp(shoulder.y, grab.y, e) }, holding: false };
    return f;
  }

  // 덥석 쥐고 품으로 끌어온다
  const s = span(t, T.GRAB + 0.15, T.PULL_END);
  const e = easeInOut(s);
  const pawEnd = { x: shoulder.x + HOLD.x, y: shoulder.y + HOLD.y };
  if (t < T.PULL_END) {
    const paw = { x: lerp(grab.x, pawEnd.x, e), y: lerp(grab.y, pawEnd.y, e) };
    f.arm = { from: shoulder, to: paw, holding: true };
    const jolt = 1 - span(t, T.GRAB, T.GRAB + 0.25);
    const sway = (1 - s) * (1 - s);
    k.scale = lerp(1, 0.6, e);
    const above = lerp(STRING_ABOVE, 6, e) + KITE_ANCHOR_DY * k.scale;
    k.x = Math.round(paw.x + lerp(KITE_SIDE, 8, e) + Math.sin(t * 7.5) * 4 * sway + Math.sin(t * 40) * 2 * jolt);
    k.y = Math.round(paw.y - above + 3 * jolt);
    k.rot = Math.sin(t * 6.8) * 0.3 * sway + Math.sin(t * 30) * 0.3 * jolt;
    f.flash = Math.max(f.flash, 0.18 * jolt);
    return f;
  }

  // 연을 꼭 안고 깡충
  const hop = Math.abs(Math.sin((t - T.PULL_END) * 6)) * 2 * (1 - span(t, T.PULL_END, T.PULL_END + 1.4));
  f.pose = { ...f.pose, mode: 'hold', exclaim: 0, hop };
  const sh = shoulderOnScreen(moon, hop);
  const paw = { x: sh.x + HOLD.x, y: sh.y + HOLD.y };
  f.arm = { from: sh, to: paw, holding: true };
  k.scale = 0.6;
  k.x = Math.round(paw.x + 8);
  k.y = Math.round(paw.y - 6 - KITE_ANCHOR_DY * k.scale);
  k.rot = Math.sin(t * 3) * 0.05;
  f.flash = Math.max(0, 0.4 - span(t, T.PULL_END, T.PULL_END + 0.6) * 0.4);
  return f;
}
