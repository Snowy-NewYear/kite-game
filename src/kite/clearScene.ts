// 1000m 클리어 연출 시간표 (순수 함수). 화면 좌표는 논리 px (가로 320, 세로 H).
//
// 1000m에서 달은 연 바로 왼쪽 위에 있고, 토끼는 절구 오른쪽(연 쪽)에 서 있다. 팔을 길게 뻗지 않는다.
// 흐름 (CLEAR_SCENE):
//   0 ~ SETTLE        1000m 돌파: 토끼가 '!' 하고 연을 알아챔 (연 둘레 반짝이)
//   ARM_IN ~          토끼가 앞발을 살짝 내밂
//   0.3 ~ KITE_UP     연이 토끼 앞발 바로 위까지 둥실 올라감
//   GRAB              토끼가 연줄을 받아 쥠 → 내 연줄은 놓아 줌(선물), 짧게 끊긴 줄만 연에 달랑
//   GRAB ~ PULL_END   연을 품으로 끌어와 꼭 안음 (앞을 보며, 하트)
//   PULL_END ~        깡충깡충 → 잠깐 고요
//   STARBURST ~       토끼 둘레로 별빛이 퍼지고, BANNER에 '달토끼에게 연을 선물했어요!' → END 결과

import { CLEAR_SCENE as T } from './constants';
import { RABBIT_CHEST, RABBIT_HAND, type RabbitPose } from './moonScene';

export const SCENE_W = 320;

/**
 * 달: 800m 즈음 화면 위에서 내려오기 시작해, 1000m에 연 바로 왼쪽 위에 닿는다
 * (연과 겹치지 않을 만큼만 떨어져서 — 토끼가 연을 바로 받을 수 있게).
 */
export const MOON = { x: 0.28, r: 46 } as const;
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

/** 높이 m(카메라)일 때 달 중심 (논리 px). 배율은 늘 1 — 도트가 흐려지지 않게. */
export function moonAt(m: number, H: number): Pt & { zoom: number } {
  const mm = Math.min(m, 1000);
  return { x: Math.round(SCENE_W * MOON.x), y: Math.round(H * (MOON_END_Y - (1000 - mm) * MOON_PER_M)), zoom: 1 };
}

/** 연 중심 → 연줄이 시작되는 곳 (연 크기 1배일 때) */
export const KITE_ANCHOR_DY = 10;
/** 토끼 앞발 위로 연이 떠 있는 높이 (짧은 연줄) */
const STRING_ABOVE = 18;

/** 1000m에서 토끼 앞발 (화면) */
export function handPoint(H: number): Pt {
  const moon = moonAt(1000, H);
  return { x: moon.x + RABBIT_HAND.x, y: moon.y + RABBIT_HAND.y - 1 };
}

export interface ClearFrame {
  /** 연 중심(px)·회전·크기 */
  kite: { x: number; y: number; rot: number; scale: number; alpha: number; visible: boolean };
  /** 달 위 토끼 자세 */
  pose: RabbitPose;
  /** 연 위에 그리는 토끼 앞발 (연을 쥐거나 안은 손). 화면 px */
  paws: Pt[];
  /** 내 연줄을 놓았는가 (놓은 뒤엔 연에 짧은 줄만 달랑) */
  released: boolean;
  /** 화면 반짝임 0~1 (쓰지 않음: 어두운 하늘에선 회색 막처럼 보여서) */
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
 * t초의 장면. kite0 = 클리어 순간 화면의 연 위치, H = 화면 높이, clock = 하트·깡충 박자용 시계.
 */
export function clearScene(t: number, H: number, kite0: Pt, clock = 0): ClearFrame {
  const moon = moonAt(1000, H);
  const hand = handPoint(H);
  const chest = { x: moon.x + RABBIT_CHEST.x, y: moon.y + RABBIT_CHEST.y };
  const kiteAtHand = { x: hand.x + 4, y: hand.y - STRING_ABOVE - KITE_ANCHOR_DY };
  const exclaim = span(t, 0.05, 0.2) * (1 - span(t, T.GRAB - 0.1, T.GRAB));
  const f: ClearFrame = {
    kite: { x: kite0.x, y: kite0.y, rot: 0, scale: 1, alpha: 1, visible: true },
    pose: { mode: t < T.ARM_IN ? 'look' : 'reach', lift: 0, impact: 0, exclaim, wave: clock },
    paws: [],
    released: false,
    flash: 0,
    starburst: t >= T.STARBURST ? span(t, T.STARBURST, T.STARBURST + 1.6) : 0,
    burstAt: { x: chest.x, y: chest.y - 6 },
    banner: span(t, T.BANNER, T.BANNER + 0.35),
    rise: 0,
    space: span(t, T.PULL_END, T.STARBURST + 0.6),
  };
  const k = f.kite;

  // 연이 토끼 앞발 바로 위까지 둥실 (살짝 호를 그리며)
  const up = easeInOut(span(t, 0.3, T.KITE_UP));
  k.x = Math.round(lerp(kite0.x, kiteAtHand.x, up) + Math.sin(up * Math.PI) * 6);
  k.y = Math.round(lerp(kite0.y, kiteAtHand.y, up) + Math.sin(t * 2.4) * 1.5 * (1 - up));
  k.rot = Math.sin(t * 2.6) * 0.08 * (1 - up) + Math.sin(up * Math.PI) * -0.2;
  if (t < T.GRAB) return f;

  // 받아 쥐고, 품으로 끌어와 안는다 (앞을 보며). 내 연줄은 놓아 준다.
  f.released = true;
  const s = easeInOut(span(t, T.GRAB, T.PULL_END));
  const hop = t >= T.PULL_END ? Math.abs(Math.sin((t - T.PULL_END) * 6)) * 2 * (1 - span(t, T.PULL_END, T.PULL_END + 1.2)) : 0;
  // 연은 배 앞에 안는다 (얼굴을 가리지 않게)
  const hugAt = { x: chest.x, y: chest.y + 14 - Math.round(hop) };
  const paw = { x: lerp(hand.x, hugAt.x, s), y: lerp(hand.y, hugAt.y, s) };
  if (s >= 0.5) f.pose = { ...f.pose, mode: 'hold', exclaim: 0, hop };
  k.scale = lerp(1, 0.6, s);
  const above = lerp(STRING_ABOVE, 2, s) + KITE_ANCHOR_DY * k.scale;
  const jolt = 1 - span(t, T.GRAB, T.GRAB + 0.2);
  k.x = Math.round(paw.x + lerp(4, 0, s) + Math.sin(t * 40) * 1.5 * jolt);
  k.y = Math.round(paw.y - above + 2 * jolt);
  k.rot = Math.sin(t * 30) * 0.25 * jolt + (t >= T.PULL_END ? Math.sin(t * 3) * 0.05 : 0);
  // 앞발: 쥔 손 하나 → 안으면 연 양옆을 두 손으로
  f.paws = s < 0.5 ? [paw] : [{ x: k.x - 7, y: k.y - 1 }, { x: k.x + 7, y: k.y - 1 }];
  return f;
}
