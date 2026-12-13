// 달과 달토끼. 달토끼는 눈꽃마을의 토끼 캐릭터 그림(world/chars/characters/rabbit)을 그대로 쓰고,
// 절구·떡메는 마을 떡집 절구 그림(world/tteok/o_mortar.png)을 몸통·떡메 머리로 나눠 쓴다.
// 모든 그림은 '달 위 1배 픽셀'에 그린 뒤 정수 배율로만 붙인다 (도트가 흐려지지 않게).
//
// 800m 언저리 달토끼 동작 (높이에 따라, render.ts가 rabbitPoseAt로 고른다):
//   1) 절구에 떡방아를 찧는다
//   2) 연이 가까워지면 떡메를 내려놓고 멈춘다
//   3) 고개를 들어 연 쪽(오른쪽 위)을 바라본다 ('!')
//   4) 앞을 보며 반갑게 손을 흔든다 (하트가 몽글몽글)
//   5) 더 높이 오르면 달과 함께 화면 아래로 자연스럽게 지나간다

import rabbitRightUrl from './assets/village/moon/rabbit_idle_right.png';
import rabbitDownUrl from './assets/village/moon/rabbit_idle_down.png';
import mortarUrl from './assets/village/moon/o_mortar_bowl.png';
import malletUrl from './assets/village/moon/o_mallet_head.png';

/** 토끼 그림의 색 (마을 토끼 캐릭터에서 뽑음) — 클리어 때 뻗는 팔도 같은 색으로 그린다 */
export const RABBIT_PAL = {
  outline: '#6e4638',
  fur: '#f7dfc8',
  furShade: '#e6c3a5',
  furLight: '#fdeedd',
  pink: '#ffafb6',
  pinkDeep: '#e8808e',
  belly: '#fffaf5',
  eye: '#35222a',
} as const;

/** 떡메 손잡이 색 (마을 절구 그림에서) */
const WOOD = { edge: '#733d2f', mid: '#b17043', light: '#da9a59' } as const;
const RICE = '#ece2d6';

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
  images ??= { right: img(rabbitRightUrl), down: img(rabbitDownUrl), mortar: img(mortarUrl), mallet: img(malletUrl) };
  return images;
}
const ok = (i: HTMLImageElement) => i.complete && i.naturalWidth > 0;

export type RabbitMode = 'pound' | 'look' | 'wave';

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

/** 달토끼가 동작을 바꾸는 높이 (카메라 높이 m) */
export const RABBIT_STAGES = {
  /** 이 높이부터 떡방아를 멈춘다 (연이 달 옆으로 가까워짐) */
  STOP: 838,
  /** 이 높이부터 연을 바라본다 */
  LOOK: 846,
  /** 이 높이부터 앞을 보며 손을 흔든다 */
  WAVE: 866,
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

/** 달 캔버스 위 배치 (달 중심 c 기준, 1배 px) */
const FEET_Y = 30;
const RABBIT_X = -36;
const MORTAR_X = -6;

/** 토끼·절구·떡메를 달 캔버스에 그린다 */
export function drawRabbitScene(g: CanvasRenderingContext2D, c: number, pose: RabbitPose) {
  const im = moonImages();
  const feet = c + FEET_Y;
  const rx = c + RABBIT_X;
  const bob = pose.mode === 'pound' ? (pose.lift > 0.6 ? -1 : pose.impact > 0.5 ? 1 : 0) : pose.mode === 'look' ? -1 : 0;
  const ry = feet - 31 + bob;
  const mx = c + MORTAR_X;
  const my = feet - 33;
  const bowlCx = mx + 20;

  // 발밑 그림자 (달 표면에 앉아 있는 느낌)
  g.fillStyle = MOON_ART.limb[0];
  g.fillRect(rx + 6, feet + 1, 20, 1);
  g.fillRect(mx + 4, feet + 1, 34, 1);

  // 떡메: 머리 위치 (내림: 절구 안 / 들어올림: 절구 위쪽, 살짝 토끼 쪽으로 호를 그림)
  const lift = pose.lift;
  const headDown = { x: bowlCx + 1, y: my + 3 };
  const headUp = { x: bowlCx - 7, y: my - 21 };
  const arc = Math.sin(lift * Math.PI) * 3;
  const head = {
    x: Math.round(headDown.x + (headUp.x - headDown.x) * lift + arc),
    y: Math.round(headDown.y + (headUp.y - headDown.y) * lift),
  };
  const grip = pose.mode === 'pound' ? { x: rx + 25, y: ry + 22 - Math.round(lift * 3) } : { x: rx + 30, y: ry + 6 };

  // 그리는 순서: 토끼 → 절구 → 떡메 손잡이 → 떡메 머리 → 손 (손이 손잡이를 감싸 쥔다)
  const sprite = pose.mode === 'wave' ? im.down : im.right;
  if (ok(sprite)) g.drawImage(sprite, rx, ry);
  if (ok(im.mortar)) g.drawImage(im.mortar, mx, my);
  // 떡이 톡 튄다
  if (pose.impact > 0) {
    const up = Math.round((1 - pose.impact) * 6);
    g.fillStyle = RICE;
    g.fillRect(bowlCx - 9, my + 2 - up, 2, 1);
    g.fillRect(bowlCx + 8, my + 1 - up, 1, 1);
    g.fillRect(bowlCx + 2, my - 2 - up, 1, 1);
  }
  handle(g, grip.x, grip.y, head.x, head.y + 3);
  if (ok(im.mallet)) g.drawImage(im.mallet, head.x - 6, head.y - 3);

  if (pose.mode === 'pound') {
    // 두 손으로 떡메 손잡이를 쥔다
    paw(g, grip.x - 1, grip.y, false);
    paw(g, grip.x + 2, grip.y - 3, false);
  }
  if (pose.mode === 'look') {
    // 떡메를 절구에 기대 두고, 고개를 들어 연 쪽을 본다 (오른쪽 위)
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
  if (pose.mode === 'wave') {
    // 반갑게 손 흔들기: 오른손을 머리 옆으로 들고 좌우로
    const w = Math.sin(pose.wave * 9);
    const px = rx + 28 + Math.round(w * 1.5);
    const py = ry + 13 - Math.round(Math.abs(w));
    arm(g, rx + 26, ry + 21, px, py + 3);
    paw(g, px, py, true);
    // 하트가 몽글몽글
    for (let i = 0; i < 2; i++) {
      const t = (pose.wave * 0.7 + i * 0.5) % 1;
      g.globalAlpha = Math.min(1, (1 - t) * 1.6);
      heart(g, rx + 4 + i * 6 + Math.round(Math.sin(t * 6 + i) * 2), ry - 2 - Math.round(t * 14));
      g.globalAlpha = 1;
    }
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

// ───────── 클리어: 화면 아래(달)에서 쑥 올라오는 달토끼 팔 ─────────
// 마을 토끼와 같은 색·테두리. 논리 화면(1배 px)에 그린다.

/** 굵은 팔: 갈색 테두리 + 털색, 아래쪽은 그늘색 */
export function drawRabbitArm(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }) {
  const P = RABBIT_PAL;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
  const disc = (r: number, color: string, ox = 0, oy = 0) => {
    ctx.fillStyle = color;
    for (let i = 0; i <= n; i++) {
      const x = Math.round(from.x + (dx * i) / n + ox);
      const y = Math.round(from.y + (dy * i) / n + oy);
      ctx.fillRect(x - r, y - r + 1, r * 2 + 1, r * 2 - 1);
      ctx.fillRect(x - r + 1, y - r, r * 2 - 1, r * 2 + 1);
    }
  };
  disc(6, P.outline);
  disc(5, P.furShade);
  disc(4, P.fur, -1, -1);
  // 팔 위쪽 밝은 결
  ctx.fillStyle = P.furLight;
  for (let i = 0; i <= n; i += 2) ctx.fillRect(Math.round(from.x + (dx * i) / n) - 2, Math.round(from.y + (dy * i) / n) - 2, 1, 1);
}

/** 손: 펴면 분홍 발바닥 셋, 쥐면 작은 주먹 */
export function drawRabbitPaw(ctx: CanvasRenderingContext2D, x: number, y: number, holding: boolean) {
  const P = RABBIT_PAL;
  x = Math.round(x);
  y = Math.round(y);
  const w = holding ? 9 : 11;
  const h = holding ? 8 : 9;
  const x0 = x - Math.floor(w / 2);
  const y0 = y - Math.floor(h / 2);
  ctx.fillStyle = P.outline;
  ctx.fillRect(x0 - 1, y0, w + 2, h);
  ctx.fillRect(x0, y0 - 1, w, h + 2);
  ctx.fillStyle = P.fur;
  ctx.fillRect(x0, y0, w, h);
  ctx.fillStyle = P.furShade;
  ctx.fillRect(x0, y0 + h - 2, w, 2);
  if (holding) {
    // 쥔 손가락 사이 선
    ctx.fillStyle = P.outline;
    ctx.fillRect(x0 + 3, y0, 1, 3);
    ctx.fillRect(x0 + 6, y0, 1, 3);
  } else {
    ctx.fillStyle = P.pink;
    ctx.fillRect(x0 + 1, y0 + 1, 2, 2);
    ctx.fillRect(x0 + 4, y0, 3, 2);
    ctx.fillRect(x0 + 8, y0 + 1, 2, 2);
    ctx.fillRect(x0 + 3, y0 + 4, 5, 3);
  }
}
