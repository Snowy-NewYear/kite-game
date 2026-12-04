// 1000m 클리어 연출 시간표 (순수 함수). 화면 좌표는 논리 px (가로 320, 세로 H).
// 토끼 몸은 달 위에 그대로 두고, 앞팔만 뻗어 연 가운데에서 아래로 이어지는 연줄을 잡는다.
//
// 흐름 (CLEAR_SCENE):
//   0 ~ SETTLE       1000m 돌파 강조: 반짝, 달빛이 밝아지고 토끼는 하던 떡방아를 마저 내려놓는다
//   SETTLE ~ NOTICE  토끼가 고개를 들어 연을 알아챔 ('!'), 연은 달빛에 끌리듯 토끼 쪽으로 살며시 다가온다
//   NOTICE ~ GRAB    앞팔을 뻗어 연줄을 움켜쥔다
//   GRAB ~ PULL_END  줄을 당겨 연을 품으로 끌어온다 (연이 흔들리며 달로)
//   PULL_END ~       연이 토끼 손에 안착, 반짝, 깡충
//   RISE_FROM ~ RISE_TO  화면이 조금 더 위로 — 은하수·행성·별똥별이 펼쳐진다
//   BANNER           '클리어!'  →  END 결과

import { CLEAR_SCENE as T } from './constants';
import { POUNDING, settlePose, shoulderOnScreen, type RabbitPose } from './moonRabbit';

export const SCENE_W = 320;

/** 1000m에서 달의 화면 위치(비율)와 반지름(1배 px) */
export const MOON = { x: 0.4, y: 0.32, r: 50 } as const;
/** 달이 화면에 들어오기 시작하는 높이 (800m에 반쯤, 850m에 토끼까지 다 보인다) */
export const MOON_APPEAR = 740;
export const MOON_ZOOM_AT_TOP = 1.1;
/** 클리어 후 화면이 더 올라가는 높이 (m, 연출 전용) */
export const CLEAR_RISE = 70;

export interface Pt {
  x: number;
  y: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

/** 높이 m(카메라)일 때 달 중심과 확대 배율. 800m 언저리에 위에서 내려와 1000m에 제자리. */
export function moonAt(m: number, H: number): Pt & { zoom: number } {
  const y = MOON.y * H - (1000 - m) * 0.0016 * H;
  const zoom = 1 + (MOON_ZOOM_AT_TOP - 1) * clamp01((m - 800) / 200);
  return { x: Math.round(SCENE_W * MOON.x), y: Math.round(y), zoom };
}

/** 토끼가 연줄을 잡는 곳: 앞어깨에서 오른쪽 위로 팔 한 뼘 (달 1배 px) */
export const REACH = { x: 12, y: -6 } as const;
/** 연 중심 → 연줄이 시작되는 곳 (연 크기 1배일 때) */
export const KITE_ANCHOR_DY = 10;
/** 잡는 곳 위로 연이 떠 있는 높이 (연줄 길이, px) */
const STRING_ABOVE_GRAB = 44;
/** 연은 잡는 곳보다 조금 오른쪽에 (토끼 머리·귀를 가리지 않게) */
const KITE_SIDE = 12;
/** 당겨 온 뒤 손 위치 (어깨 기준, 달 1배 px): 팔을 들어 얼굴 옆 오른쪽 위에서 연줄을 쥔다 */
const HOLD = { x: 9, y: -6 } as const;
/** 품에 안은 연: 손에서 오른쪽·위로 (토끼 얼굴을 가리지 않게) */
const HELD_RIGHT = 10;
const HELD_ABOVE = 8;

function grabPoint(moon: Pt & { zoom: number }, pose: Pick<RabbitPose, 'lean' | 'hop' | 'lift'>): Pt {
  const s = shoulderOnScreen(moon, pose);
  return { x: Math.round(s.x + REACH.x * moon.zoom), y: Math.round(s.y + REACH.y * moon.zoom) };
}

/** 1000m에서 연이 날고 있을 자리 (달 오른쪽 위, 토끼가 잡을 곳보다 조금 오른쪽) — logic.ts가 비율로 따라간다 */
export function kiteAtMoon(H: number): Pt {
  const g = grabPoint(moonAt(1000, H), { ...POUNDING(0), lean: 0, hop: 0, lift: 0 });
  return { x: g.x + KITE_SIDE + 4, y: g.y - STRING_ABOVE_GRAB - KITE_ANCHOR_DY - 4 };
}

export interface ClearFrame {
  /** 연 중심(px)·회전·크기·불투명도 */
  kite: { x: number; y: number; rot: number; scale: number; alpha: number };
  /** 달 위 토끼 자세 */
  pose: RabbitPose;
  /** 화면에서 뻗은 앞팔 (어깨 → 손끝). null이면 팔은 달 그림 안에 */
  arm: null | { from: Pt; to: Pt; holding: boolean };
  /** 연줄이 지나가는 손끝 (쥔 뒤에만) */
  grip: Pt | null;
  /** 달빛 0~1 */
  glow: number;
  /** 화면 반짝임 0~1 */
  flash: number;
  /** 클리어 배너 0~1 */
  banner: number;
  /** 연출용으로 더 올라간 높이 (m) */
  rise: number;
  /** 우주 풍경 세기 0~1 */
  space: number;
}

/**
 * t초의 장면. kite0 = 클리어 순간 화면의 연 위치, H = 화면 높이, clock = 떡방아 박자용 시계.
 * 달 위치는 rise만큼 더 올라간 높이로 계산한다 (토끼·연이 달과 함께 움직인다).
 */
export function clearScene(t: number, H: number, kite0: Pt, clock: number): ClearFrame {
  const rise = CLEAR_RISE * easeInOut(span(t, T.RISE_FROM, T.RISE_TO));
  const moon = moonAt(1000 + rise, H);
  const f: ClearFrame = {
    kite: { x: kite0.x, y: kite0.y + Math.sin(t * 2.2) * 1.5, rot: Math.sin(t * 2.6) * 0.06, scale: 1, alpha: 1 },
    pose: settlePose(clock, span(t, 0.1, T.SETTLE)),
    arm: null,
    grip: null,
    glow: 0.6 + 0.4 * easeOut(span(t, 0, 0.6)),
    flash: Math.max(0, 1 - t / 0.5) * 0.6,
    banner: span(t, T.BANNER, T.BANNER + 0.35),
    rise,
    space: span(t, T.RISE_FROM + 0.3, T.RISE_TO),
  };
  const k = f.kite;
  if (t < T.SETTLE) return f;

  // ── 알아챔: 공이를 놓고 고개를 들어 연을 본다. 연은 토끼 손이 닿을 곳으로 살며시 ──
  const pose: RabbitPose = { lift: 0, impact: 0, hold: false, look: true, exclaim: 0, armOut: false, lean: 0, hop: 0 };
  f.pose = pose;
  pose.exclaim = span(t, T.SETTLE, T.SETTLE + 0.15) * (1 - span(t, T.NOTICE + 0.2, T.NOTICE + 0.4));
  const grab = grabPoint(moon, { ...pose, lean: 1 });
  const kiteAtGrab = { x: grab.x + KITE_SIDE, y: grab.y - STRING_ABOVE_GRAB - KITE_ANCHOR_DY };
  const drift = easeInOut(span(t, T.SETTLE, T.NOTICE));
  k.x = Math.round(lerp(kite0.x, kiteAtGrab.x, drift));
  k.y = Math.round(lerp(kite0.y, kiteAtGrab.y, drift) + Math.sin(t * 2.2) * 1.5 * (1 - drift));
  if (t < T.NOTICE) return f;

  // ── 팔 뻗기: 몸은 달 위에 둔 채 앞팔만 연줄까지 ──
  pose.armOut = true;
  pose.lean = 1;
  const shoulder = shoulderOnScreen(moon, pose);
  if (t < T.GRAB) {
    const e = Math.min(1.06, easeOutBack(span(t, T.NOTICE, T.GRAB)));
    f.arm = { from: shoulder, to: { x: lerp(shoulder.x, grab.x, e), y: lerp(shoulder.y, grab.y, e) }, holding: false };
    k.x = kiteAtGrab.x;
    k.y = kiteAtGrab.y;
    return f;
  }

  // ── 쥐고 당기기: 손이 품으로 돌아오며 연이 흔들리며 끌려온다 ──
  const s = span(t, T.GRAB + 0.15, T.PULL_END);
  const e = easeInOut(s);
  pose.lean = s > 0 && s < 1 ? -1 : 0;
  const sh = shoulderOnScreen(moon, pose);
  const pawEnd = { x: sh.x + HOLD.x * moon.zoom, y: sh.y + HOLD.y * moon.zoom };
  const paw = { x: lerp(grab.x, pawEnd.x, e), y: lerp(grab.y, pawEnd.y, e) };
  if (t < T.PULL_END) {
    f.arm = { from: sh, to: paw, holding: true };
    f.grip = paw;
    const jolt = 1 - span(t, T.GRAB, T.GRAB + 0.25);
    const sway = (1 - s) * (1 - s);
    k.scale = lerp(1, 0.6, e);
    const above = lerp(STRING_ABOVE_GRAB, HELD_ABOVE, e) + KITE_ANCHOR_DY * k.scale;
    k.x = Math.round(paw.x + lerp(KITE_SIDE, HELD_RIGHT, e) + Math.sin(t * 7.5) * 5 * sway + Math.sin(t * 40) * 2 * jolt);
    k.y = Math.round(paw.y - above + 4 * jolt);
    k.rot = Math.sin(t * 6.8) * 0.35 * sway + Math.sin(t * 30) * 0.3 * jolt;
    f.flash = Math.max(f.flash, 0.2 * jolt);
    return f;
  }

  // ── 안착: 토끼가 연을 품에 안고 깡충 ──
  pose.lean = 0;
  pose.hop = Math.abs(Math.sin((t - T.PULL_END) * 6)) * 2 * (1 - span(t, T.PULL_END, T.PULL_END + 1.6));
  const sh2 = shoulderOnScreen(moon, pose);
  const paw2 = { x: sh2.x + HOLD.x * moon.zoom, y: sh2.y + HOLD.y * moon.zoom };
  f.arm = { from: sh2, to: paw2, holding: true };
  f.grip = paw2;
  k.scale = 0.6;
  k.x = Math.round(paw2.x + HELD_RIGHT);
  k.y = Math.round(paw2.y - HELD_ABOVE - KITE_ANCHOR_DY * k.scale);
  k.rot = Math.sin(t * 3) * 0.05;
  f.flash = Math.max(0, 0.5 - span(t, T.PULL_END, T.PULL_END + 0.6) * 0.5);
  return f;
}
