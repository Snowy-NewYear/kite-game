// 달과 달토끼. 달토끼는 눈꽃마을의 토끼 캐릭터 그림(world/chars/characters/rabbit)을,
// 절구·떡메는 마을 떡집 절구 그림(world/tteok/o_mortar.png)을 몸통·떡메 머리로 나눠 쓴다.
// 달에 새겨진 그림자처럼 보이도록 모두 회색 톤으로 바꿔 그린다 (모양·비율·픽셀은 원본 그대로).
// 모든 그림은 '달 위 1배 픽셀'에 그린 뒤 정수 배율로만 붙인다 (도트가 흐려지지 않게).
//
// 달토끼 동작 (높이에 따라, render.ts가 rabbitPoseAt로 고른다):
//   1) 절구에 떡방아를 찧는다
//   2) 연이 달에 가까워지면 떡메를 내려놓고 멈춘다
//   3) 고개를 들어 연 쪽(오른쪽)을 바라본다 ('!')
//   4) 앞을 보며 반갑게 손을 흔든다 (하트가 몽글몽글)
//   5) 1000m: 바로 옆까지 날아온 연을 앞발로 받아(reach) 품에 꼭 안는다(hold) — clearScene.ts
// 토끼는 절구 오른쪽(연이 나는 쪽)에 서 있어서, 연이 오면 팔을 길게 뻗지 않고 바로 받는다.

import rabbitRightUrl from './assets/village/moon/rabbit_idle_right.png';
import rabbitLeftUrl from './assets/village/moon/rabbit_idle_left.png';
import rabbitDownUrl from './assets/village/moon/rabbit_idle_down.png';
import mortarUrl from './assets/village/moon/o_mortar_bowl.png';
import malletUrl from './assets/village/moon/o_mallet_head.png';

/** 회색 톤 단계 (어두움 → 밝음). 달 표면에 새겨진 듯한 따뜻한 회색 */
export const GRAY_RAMP = ['#5f5a4f', '#7c7565', '#a29b87', '#c2bba5', '#dcd5bf', '#efe9d6'] as const;

/** 원본 색의 밝기로 회색 단계를 고른다 (원본의 명암 차이는 그대로 남는다) */
export function grayLevel(r: number, g: number, b: number): number {
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  return lum < 60 ? 0 : lum < 105 ? 1 : lum < 150 ? 2 : lum < 205 ? 3 : lum < 238 ? 4 : 5;
}

/** 토끼 팔·손을 그리는 회색 (회색으로 바꾼 토끼 그림과 같은 단계) */
export const RABBIT_PAL = {
  outline: GRAY_RAMP[1],
  fur: GRAY_RAMP[4],
  furShade: GRAY_RAMP[3],
  furLight: GRAY_RAMP[5],
  pink: GRAY_RAMP[3],
  pinkDeep: '#e8808e',
  belly: GRAY_RAMP[5],
  eye: GRAY_RAMP[0],
} as const;

/** 떡메 손잡이 색 (회색) */
const WOOD = { edge: GRAY_RAMP[1], mid: GRAY_RAMP[2], light: GRAY_RAMP[3] } as const;
const RICE = GRAY_RAMP[5];

// ───────── 달 그림 (임시 디자인) ─────────
// ※ 달 표면 세부 디자인은 레퍼런스 이미지를 받은 뒤 확정할 예정이다.
//   크기·색·크레이터·바다 무늬는 모두 아래 MOON_ART 한 곳에서만 바꾸면 된다 (그리는 코드는 그대로).
//   크레이터는 토끼·절구가 앉는 아래쪽 가운데(RABBIT_AREA)를 비워 둔다.

export interface Crater {
  /** 달 중심 기준 위치 (1배 px) */
  x: number;
  y: number;
  /** 가로·세로 반지름 — 서로 다르게 해서 찌그러진 모양 */
  rx: number;
  ry: number;
  /** 0~1: 클수록 안쪽 그늘이 짙다 */
  depth: number;
}

export const MOON_ART = {
  /** 반지름 (1배 px) */
  r: 46,
  /** 표면 기본색 → 가장자리로 갈수록 짙어지는 고리 (입체감) */
  base: '#fff1c2',
  light: '#fffae6',
  limb: ['#fbe8b0', '#f3da9c', '#e7c987'] as readonly string[],
  /** 크레이터 색: 바닥·안쪽 그늘·밝은 테두리 */
  craterFloor: '#efdca6',
  craterShadow: '#dcc48a',
  craterDeep: '#c9ae75',
  craterRim: '#fffbe9',
  /** 옅은 '바다'(넓고 얕은 얼룩) */
  mare: '#f6e4b0',
  maria: [
    { x: -14, y: -20, rx: 15, ry: 9 },
    { x: 18, y: -6, rx: 11, ry: 13 },
    { x: -30, y: 4, rx: 7, ry: 10 },
  ] as ReadonlyArray<{ x: number; y: number; rx: number; ry: number }>,
  craters: [
    { x: -20, y: -26, rx: 7, ry: 6, depth: 1 },
    { x: 10, y: -34, rx: 4, ry: 3, depth: 0.6 },
    { x: 24, y: -22, rx: 5, ry: 5, depth: 0.8 },
    { x: -35, y: -10, rx: 4, ry: 5, depth: 0.7 },
    { x: 33, y: 2, rx: 6, ry: 4, depth: 0.9 },
    { x: -4, y: -14, rx: 3, ry: 3, depth: 0.5 },
    { x: 2, y: -40, rx: 2, ry: 2, depth: 0.4 },
    { x: -38, y: 14, rx: 2, ry: 3, depth: 0.4 },
    { x: 38, y: -12, rx: 2, ry: 2, depth: 0.4 },
    { x: 14, y: -14, rx: 2, ry: 2, depth: 0.3 },
  ] as readonly Crater[],
  /** 토끼·절구가 앉는 자리 (크레이터를 두지 않는다) */
  RABBIT_AREA: { x0: -36, y0: -2, x1: 36, y1: 40 },
} as const;

/** 달 캔버스 여백: 떡메를 들어올리거나 '!'·하트가 달 밖으로 나가도 잘리지 않게 */
export const MOON_PAD = 26;
export const moonCanvasSize = () => MOON_ART.r * 2 + 2 + MOON_PAD * 2;

function ellipse(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, color: string) {
  g.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
    g.fillRect(cx - hw, cy + dy, hw * 2 + 1, 1);
  }
}

/** 달 본체: 기본색 + 가장자리 그늘 고리(오른쪽 아래가 더 짙음) + 바다 + 크레이터 */
export function drawMoonDisc(g: CanvasRenderingContext2D, c: number) {
  const A = MOON_ART;
  const r = A.r;
  for (let dy = -r; dy <= r; dy++) {
    const hw = Math.round(Math.sqrt(r * r - dy * dy));
    g.fillStyle = A.base;
    g.fillRect(c - hw, c + dy, hw * 2 + 1, 1);
  }
  // 가장자리 그늘: 빛이 왼쪽 위에서 온다고 보고, 오른쪽 아래 가장자리를 겹겹이 짙게
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > r + 0.3) continue;
      const lit = (-dx - dy) / (r * 1.41); // -1(그늘 쪽) ~ 1(빛 쪽)
      const edge = d / r;
      let level = -1;
      if (edge > 0.93 - lit * 0.06) level = 0;
      if (edge > 0.97 && lit < 0.2) level = 1;
      if (edge > 0.86 && lit < -0.45) level = Math.max(level, 1);
      if (edge > 0.95 && lit < -0.55) level = 2;
      if (level >= 0) {
        g.fillStyle = A.limb[level];
        g.fillRect(c + dx, c + dy, 1, 1);
      } else if (lit > 0.55 && edge > 0.55 && edge < 0.85 && (dx + dy * 3) % 5 === 0) {
        g.fillStyle = A.light; // 빛 받는 쪽의 반짝이는 결
        g.fillRect(c + dx, c + dy, 1, 1);
      }
    }
  }
  for (const m of A.maria) ellipse(g, c + m.x, c + m.y, m.rx, m.ry, A.mare);
  const area = A.RABBIT_AREA;
  for (const cr of A.craters) {
    if (cr.x + cr.rx > area.x0 && cr.x - cr.rx < area.x1 && cr.y + cr.ry > area.y0 && cr.y - cr.ry < area.y1) continue;
    drawCrater(g, c + cr.x, c + cr.y, cr);
  }
}

/** 크레이터 하나: 밝은 테두리(아래 오른쪽) → 바닥 → 안쪽 그늘(위 왼쪽 벽) → 깊은 곳 */
function drawCrater(g: CanvasRenderingContext2D, x: number, y: number, cr: Crater) {
  const A = MOON_ART;
  ellipse(g, x + 1, y + 1, cr.rx, cr.ry, A.craterRim);
  ellipse(g, x, y, cr.rx, cr.ry, A.craterFloor);
  // 안쪽 그늘: 위·왼쪽 벽이 그늘진다 (빛이 왼쪽 위에서 오므로)
  g.fillStyle = A.craterShadow;
  for (let dy = -cr.ry; dy <= cr.ry; dy++) {
    const hw = Math.round(cr.rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (cr.ry * cr.ry))));
    if (hw <= 0) continue;
    const shadowW = Math.max(1, Math.round(hw * (0.55 + 0.4 * cr.depth) * (dy < 0 ? 1 : 0.6)));
    g.fillRect(x - hw, y + dy, shadowW, 1);
    if (dy === -cr.ry || dy === -cr.ry + 1) g.fillRect(x - hw, y + dy, hw * 2 + 1, 1);
  }
  if (cr.depth > 0.6 && cr.rx >= 4) {
    g.fillStyle = A.craterDeep;
    g.fillRect(x - cr.rx + 1, y - cr.ry + 1, Math.max(1, Math.round(cr.rx * 0.6)), 1);
    g.fillRect(x - cr.rx + 1, y - cr.ry + 2, 1, Math.max(1, cr.ry - 1));
  }
}

// ───────── 달토끼 ─────────

interface MoonImages {
  right: HTMLImageElement;
  left: HTMLImageElement;
  down: HTMLImageElement;
  mortar: HTMLImageElement;
  mallet: HTMLImageElement;
}

let images: MoonImages | null = null;
function img(src: string) {
  const i = new Image();
  i.src = src;
  return i;
}
export function moonImages(): MoonImages {
  images ??= { right: img(rabbitRightUrl), left: img(rabbitLeftUrl), down: img(rabbitDownUrl), mortar: img(mortarUrl), mallet: img(malletUrl) };
  return images;
}
const ok = (i: HTMLImageElement) => i.complete && i.naturalWidth > 0;

/** 그림을 회색 톤으로 바꾼 캔버스 (한 번 만들어 두고 다시 쓴다) */
const grayCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
function gray(i: HTMLImageElement): HTMLCanvasElement | null {
  if (!ok(i)) return null;
  let c = grayCache.get(i);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = i.naturalWidth;
  c.height = i.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(i, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  for (let k = 0; k < d.length; k += 4) {
    if (d[k + 3] === 0) continue;
    const hex = GRAY_RAMP[grayLevel(d[k], d[k + 1], d[k + 2])];
    d[k] = parseInt(hex.slice(1, 3), 16);
    d[k + 1] = parseInt(hex.slice(3, 5), 16);
    d[k + 2] = parseInt(hex.slice(5, 7), 16);
  }
  g.putImageData(data, 0, 0);
  grayCache.set(i, c);
  return c;
}

export type RabbitMode = 'pound' | 'look' | 'wave' | 'reach' | 'hold';

export interface RabbitPose {
  mode: RabbitMode;
  /** 떡메 높이 0(절구 안)~1(가장 높이) */
  lift: number;
  /** 내려친 직후 1→0 (떡이 톡 튐) */
  impact: number;
  /** 머리 위 '!' 진하기 0~1 */
  exclaim: number;
  /** 손 흔들기 박자 (초) */
  wave: number;
  /** 깡충 (위로 px) */
  hop?: number;
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 떡방아 한 번(1.1초): 천천히 들어올림 → 잠깐 멈춤 → 빠르게 내려침 → 떡이 튐 */
export function poundAt(clock: number): { lift: number; impact: number } {
  const ph = (((clock / 1.1) % 1) + 1) % 1;
  let lift = 0;
  if (ph < 0.48) lift = easeInOut(ph / 0.48);
  else if (ph < 0.6) lift = 1;
  else if (ph < 0.7) lift = 1 - Math.pow((ph - 0.6) / 0.1, 2);
  const impact = ph >= 0.7 && ph < 0.88 ? 1 - (ph - 0.7) / 0.18 : 0;
  return { lift, impact };
}

/** 달토끼가 동작을 바꾸는 높이 (카메라 높이 m). 달은 1000m까지 화면 위쪽에 머물고, 연이 달에 가까워질수록 */
export const RABBIT_STAGES = {
  /** 이 높이부터 떡방아를 멈춘다 (연이 달에 가까워짐) */
  STOP: 922,
  /** 이 높이부터 연을 바라본다 */
  LOOK: 932,
  /** 이 높이부터 앞을 보며 손을 흔든다 */
  WAVE: 958,
} as const;

/** 높이(m)에 따른 달토끼 자세. 아래로 다시 내려가면 다시 떡방아를 찧는다. */
export function rabbitPoseAt(m: number, clock: number): RabbitPose {
  const S = RABBIT_STAGES;
  if (m < S.LOOK) {
    // 떡방아 → STOP~LOOK 사이에 떡메를 천천히 내려놓는다
    const p = poundAt(clock);
    const k = 1 - clamp01((m - S.STOP) / (S.LOOK - S.STOP));
    return { mode: 'pound', lift: p.lift * k, impact: p.impact * k, exclaim: 0, wave: 0 };
  }
  if (m < S.WAVE) {
    const into = (m - S.LOOK) / (S.WAVE - S.LOOK);
    return { mode: 'look', lift: 0, impact: 0, exclaim: clamp01(into * 6) * clamp01((0.85 - into) * 6), wave: 0 };
  }
  return { mode: 'wave', lift: 0, impact: 0, exclaim: 0, wave: clock };
}

/** 달 캔버스 위 배치 (달 중심 c 기준, 1배 px): 왼쪽에 절구, 오른쪽(연 쪽)에 토끼 */
const FEET_Y = 30;
const MORTAR_X = -36;
const RABBIT_X = 3;
/** 달 중심 기준 토끼 앞발(오른쪽을 볼 때, 몸통 앞) — 클리어 때 연줄을 받는 곳 */
export const RABBIT_HAND = { x: RABBIT_X + 28, y: FEET_Y - 31 + 22 } as const;
/** 달 중심 기준 토끼 가슴(앞을 볼 때) — 연을 안는 곳 */
export const RABBIT_CHEST = { x: RABBIT_X + 16, y: FEET_Y - 31 + 25 } as const;

/** 토끼·절구·떡메를 달 캔버스에 그린다 */
export function drawRabbitScene(g: CanvasRenderingContext2D, c: number, pose: RabbitPose) {
  const im = moonImages();
  const feet = c + FEET_Y;
  const rx = c + RABBIT_X;
  const bob = pose.mode === 'pound' ? (pose.lift > 0.6 ? -1 : pose.impact > 0.5 ? 1 : 0) : pose.mode === 'look' || pose.mode === 'reach' ? -1 : 0;
  const ry = feet - 31 + bob - Math.round(pose.hop ?? 0);
  const mx = c + MORTAR_X;
  const my = feet - 33;
  const bowlCx = mx + 20;

  // 발밑 그림자 (달 표면에 앉아 있는 느낌)
  g.fillStyle = MOON_ART.limb[0];
  g.fillRect(rx + 6, feet + 1, 20, 1);
  g.fillRect(mx + 4, feet + 1, 34, 1);

  // 떡메: 머리 위치 (내림: 절구 안 / 들어올림: 절구 위, 토끼 쪽(오른쪽)으로 호를 그림)
  const lift = pose.lift;
  const headDown = { x: bowlCx - 1, y: my + 3 };
  const headUp = { x: bowlCx + 7, y: my - 21 };
  const arc = Math.sin(lift * Math.PI) * 3;
  const head = {
    x: Math.round(headDown.x + (headUp.x - headDown.x) * lift - arc),
    y: Math.round(headDown.y + (headUp.y - headDown.y) * lift),
  };
  // 떡방아 중엔 두 손이 손잡이를 쥐고(왼쪽 절구를 보며), 손을 놓으면 떡메는 절구 안에 왼쪽으로 비스듬히 세워 둔다
  const pounding = pose.mode === 'pound';
  const grip = pounding ? { x: rx + 7, y: ry + 22 - Math.round(lift * 3) } : { x: bowlCx - 10, y: my - 18 };

  // 그리는 순서: 절구 → 떡메 → 토끼 → 손 (토끼가 절구 앞쪽 오른편에 선다)
  const sprite = gray(pounding ? im.left : pose.mode === 'wave' || pose.mode === 'hold' ? im.down : im.right);
  const mortar = gray(im.mortar);
  const mallet = gray(im.mallet);
  if (mortar) g.drawImage(mortar, mx, my);
  // 떡이 톡 튄다
  if (pose.impact > 0) {
    const up = Math.round((1 - pose.impact) * 6);
    g.fillStyle = RICE;
    g.fillRect(bowlCx - 9, my + 2 - up, 2, 1);
    g.fillRect(bowlCx + 8, my + 1 - up, 1, 1);
    g.fillRect(bowlCx + 2, my - 2 - up, 1, 1);
  }
  handle(g, grip.x, grip.y, head.x, head.y + 3);
  if (mallet) g.drawImage(mallet, head.x - 6, head.y - 3);
  if (sprite) g.drawImage(sprite, rx, ry);

  if (pounding) {
    // 두 손으로 떡메 손잡이를 쥔다
    paw(g, grip.x + 1, grip.y, false);
    paw(g, grip.x - 2, grip.y - 3, false);
  }
  if (pose.mode === 'look' || pose.mode === 'reach') {
    // 고개를 들어 연 쪽(오른쪽)을 본다 '!'
    const ex = pose.exclaim;
    if (ex > 0) {
      g.globalAlpha = ex;
      g.fillStyle = RABBIT_PAL.outline;
      g.fillRect(rx + 25, ry - 9, 4, 8);
      g.fillStyle = '#d9453f';
      g.fillRect(rx + 26, ry - 8, 2, 4);
      g.fillRect(rx + 26, ry - 3, 2, 1);
      g.globalAlpha = 1;
    }
  }
  if (pose.mode === 'reach') {
    // 앞발을 살짝 내밀어 연줄을 받을 준비 (팔을 길게 뻗지 않는다)
    paw(g, rx + RABBIT_HAND.x - RABBIT_X, ry + 22, true);
  }
  if (pose.mode === 'wave' || pose.mode === 'hold') {
    // 하트가 몽글몽글
    for (let i = 0; i < 2; i++) {
      const t = (pose.wave * 0.7 + i * 0.5) % 1;
      g.globalAlpha = Math.min(1, (1 - t) * 1.6);
      heart(g, rx + 6 + i * 12 + Math.round(Math.sin(t * 6 + i) * 2), ry - 2 - Math.round(t * 14));
      g.globalAlpha = 1;
    }
  }
  if (pose.mode === 'wave') {
    // 반갑게 손 흔들기: 오른손(연 쪽)을 들고 좌우로
    const w = Math.sin(pose.wave * 9);
    const px = rx + 28 + Math.round(w * 1.5);
    const py = ry + 16 - Math.round(Math.abs(w));
    arm(g, rx + 22, ry + 26, px, py + 3);
    paw(g, px, py, true);
  }
}

/** 떡메 손잡이 (테두리 + 나무색, 2px) */
function handle(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  g.fillStyle = WOOD.edge;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    g.fillRect(Math.round(x0 + (x1 - x0) * t) - 1, Math.round(y0 + (y1 - y0) * t) - 1, 3, 3);
  }
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = Math.round(x0 + (x1 - x0) * t);
    const y = Math.round(y0 + (y1 - y0) * t);
    g.fillStyle = WOOD.mid;
    g.fillRect(x, y, 1, 1);
    g.fillStyle = WOOD.light;
    g.fillRect(x - 1, y, 1, 1);
  }
}

/** 토끼 손 (테두리 + 털색, 펴면 분홍 발바닥) */
function paw(g: CanvasRenderingContext2D, x: number, y: number, open: boolean) {
  const P = RABBIT_PAL;
  g.fillStyle = P.outline;
  g.fillRect(x - 2, y - 1, 5, 4);
  g.fillRect(x - 1, y - 2, 3, 6);
  g.fillStyle = P.fur;
  g.fillRect(x - 1, y - 1, 3, 3);
  g.fillRect(x, y - 1, 1, 4);
  if (open) {
    g.fillStyle = P.pink;
    g.fillRect(x, y, 1, 1);
  }
}

/** 토끼 팔 (달 위 짧은 팔) */
function arm(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const P = RABBIT_PAL;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  g.fillStyle = P.outline;
  for (let i = 0; i <= n; i++) g.fillRect(Math.round(x0 + ((x1 - x0) * i) / n) - 2, Math.round(y0 + ((y1 - y0) * i) / n) - 1, 4, 3);
  g.fillStyle = P.fur;
  for (let i = 0; i <= n; i++) g.fillRect(Math.round(x0 + ((x1 - x0) * i) / n) - 1, Math.round(y0 + ((y1 - y0) * i) / n), 2, 1);
}

function heart(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = RABBIT_PAL.pinkDeep;
  g.fillRect(x, y, 2, 1);
  g.fillRect(x + 3, y, 2, 1);
  g.fillRect(x - 1, y + 1, 7, 1);
  g.fillRect(x, y + 2, 5, 1);
  g.fillRect(x + 1, y + 3, 3, 1);
  g.fillRect(x + 2, y + 4, 1, 1);
  g.fillStyle = RABBIT_PAL.pink;
  g.fillRect(x, y + 1, 1, 1);
}

// ───────── 클리어: 연을 안은 토끼의 앞발 (연 위에 그린다) ─────────

/** 손: 펴면 발바닥, 쥐면 작은 주먹 (회색, 달 위 토끼 크기) */
export function drawRabbitPaw(ctx: CanvasRenderingContext2D, x: number, y: number, holding: boolean) {
  paw(ctx, Math.round(x), Math.round(y), !holding);
}
