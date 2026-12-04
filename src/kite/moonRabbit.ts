// 달토끼: 달 표면에 앉아 절구에 떡방아를 찧는 토끼 (직접 찍은 도트, 달에 새겨진 듯한 회색 톤).
// 좌표는 '달 위 1배 픽셀'이고, 기준점은 토끼 발 가운데. 토끼는 오른쪽(절구 쪽)을 본다.
//
// 떡방아 동작: 양손이 절굿공이를 쥔 채로 팔·어깨·머리가 함께 움직인다.
//   들어올리기(천천히, 상체를 살짝 뒤로) → 잠깐 멈춤 → 내려치기(빠르게, 상체를 앞으로) → 떡이 톡 튄다

export const RB = {
  dark: '#8b8473',
  shade: '#aea792',
  base: '#cbc4ae',
  light: '#e4ddc6',
  wood: '#a39a83',
  woodDark: '#7c7462',
  mochi: '#f7f1e1',
  alert: '#d9453f',
} as const;

/** 달 중심 기준, 토끼 발 위치 (달 반지름 50 기준) */
export const RABBIT_FEET = { x: -2, y: 26 } as const;
/** 발 기준 앞쪽 어깨 */
export const SHOULDER = { x: 1, y: -12 } as const;
/** 발 기준 절구·절굿공이 가로 위치 */
const PX = 11;
/** 공이를 들어올리는 높이 (px) */
const LIFT_PX = 9;

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 떡방아 한 번(1초)의 진행: lift 0(절구 안)~1(가장 높이), impact 1→0 (내려친 직후) */
export function poundAt(clock: number): { lift: number; impact: number } {
  const ph = ((clock % 1) + 1) % 1;
  let lift = 0;
  if (ph < 0.5) lift = easeInOut(ph / 0.5);
  else if (ph < 0.62) lift = 1;
  else if (ph < 0.72) lift = 1 - Math.pow((ph - 0.62) / 0.1, 2);
  const impact = ph >= 0.72 && ph < 0.88 ? 1 - (ph - 0.72) / 0.16 : 0;
  return { lift, impact };
}

export interface RabbitPose {
  /** 공이 높이 0~1 */
  lift: number;
  /** 내려친 직후 0~1 (떡이 튐) */
  impact: number;
  /** 양손이 공이를 쥐고 있는가 (false면 팔을 내림) */
  hold: boolean;
  /** 고개를 들어 연 쪽을 봄 */
  look: boolean;
  /** 머리 위 '!' 진하기 0~1 */
  exclaim: number;
  /** 앞팔을 여기(달 좌표)서 그리지 않음 — 화면에서 따로 뻗는 팔을 그릴 때 */
  armOut: boolean;
  /** 상체 기울기 (-1 뒤로 ~ 1 앞으로) */
  lean: number;
  /** 깡충 (위로 px) */
  hop: number;
}

export const POUNDING = (clock: number): RabbitPose => {
  const { lift, impact } = poundAt(clock);
  return { lift, impact, hold: true, look: false, exclaim: 0, armOut: false, lean: lift > 0.6 ? -1 : impact > 0.3 ? 1 : 0, hop: 0 };
};

/** 화면에서 앞어깨 위치 (달 중심·확대 배율 기준) */
export function shoulderOnScreen(moon: { x: number; y: number; zoom: number }, pose: Pick<RabbitPose, 'lean' | 'hop' | 'lift'>) {
  const stretch = pose.lift > 0.5 ? 1 : 0;
  return {
    x: moon.x + (RABBIT_FEET.x + SHOULDER.x + pose.lean) * moon.zoom,
    y: moon.y + (RABBIT_FEET.y + SHOULDER.y - stretch - pose.hop) * moon.zoom,
  };
}

/** 굵은 도트 선 */
function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, color: string) {
  g.fillStyle = color;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    g.fillRect(Math.round(x0 + (x1 - x0) * t - (w - 1) / 2), Math.round(y0 + (y1 - y0) * t - (w - 1) / 2), w, w);
  }
}

/** 토끼 팔 한 쪽 (진한 테두리 + 털색) */
export function drawArm(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, near: boolean, scale = 1) {
  const w = Math.max(2, Math.round(2 * scale));
  if (near) line(g, x0, y0, x1, y1, w + 1, RB.dark);
  line(g, x0, y0, x1, y1, w, near ? RB.base : RB.shade);
}

/** 앞발 (쥐면 작은 주먹) */
export function drawPaw(g: CanvasRenderingContext2D, x: number, y: number, holding: boolean, scale = 1) {
  const s = Math.max(3, Math.round(3 * scale));
  g.fillStyle = RB.dark;
  g.fillRect(Math.round(x - s / 2) - 1, Math.round(y - s / 2) - 1, s + 2, s + 2);
  g.fillStyle = holding ? RB.base : RB.light;
  g.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s);
}

/** 절구·공이·토끼를 (ox, oy)=발 가운데에 그린다 */
export function drawMoonRabbit(g: CanvasRenderingContext2D, ox: number, oy: number, pose: RabbitPose) {
  const p = (x: number, y: number, w: number, h: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(ox + x, oy + y, w, h);
  };
  const L = Math.round(pose.lean);
  const S = pose.lift > 0.5 ? 1 : 0;
  const hy = -Math.round(pose.hop);
  const yB = -6 - Math.round(LIFT_PX * pose.lift);

  // 꼬리·발
  p(-8, -8 + hy, 3, 3, RB.light);
  p(-8, -6 + hy, 3, 1, RB.shade);
  p(-5, -3 + hy, 10, 3, RB.base);
  p(-5, -1 + hy, 10, 1, RB.shade);
  p(-6, -2 + hy, 1, 2, RB.dark);
  p(5, -2 + hy, 1, 2, RB.dark);

  // 몸통 (위쪽은 기울기만큼 따라 움직인다)
  for (let y = -15; y <= -3; y++) {
    const dy = (y + 9) / 6.5;
    const hw = Math.round(5.5 * Math.sqrt(Math.max(0, 1 - dy * dy)));
    if (hw <= 0) continue;
    const sh = y < -9 ? L : 0;
    const x0 = -1 - hw + sh;
    const w = hw * 2 + 1;
    p(x0, y + hy, w, 1, RB.base);
    p(x0, y + hy, 2, 1, RB.shade);
    if (y > -9) p(x0 + w - 3, y + hy, 2, 1, RB.light);
    p(x0 - 1, y + hy, 1, 1, RB.dark);
    p(x0 + w, y + hy, 1, 1, RB.dark);
  }

  // 귀 (들어올릴 땐 살짝 뒤로 젖혀지고, 알아챌 땐 쫑긋)
  const tilt = pose.look ? 1 : pose.lift > 0.6 ? -1 : 0;
  const hx = 2 + L;
  const hyHead = -19 - S + hy - (pose.look ? 1 : 0);
  // 두 귀는 따로 떨어져 바깥쪽으로 살짝 벌어지고, 끝이 둥글다 (뒤쪽 귀는 그늘색)
  for (const [ex, top, spread, c, inner] of [
    [-3, -13, -1, RB.shade, RB.base],
    [1, -14, 1, RB.base, RB.light],
  ] as const) {
    for (let y = top; y <= -4; y++) {
      const up = (-4 - y) / (-4 - top); // 0(뿌리) ~ 1(끝)
      const x = hx + ex + Math.round(up * (spread + tilt));
      const tip = y === top;
      p(x - 1, hyHead + y, 1, 1, RB.dark);
      p(x + 2, hyHead + y, 1, 1, RB.dark);
      p(x, hyHead + y, 2, 1, c);
      if (!tip && y < -6) p(x + (ex < 0 ? 1 : 0), hyHead + y, 1, 1, inner);
      if (tip) p(x, hyHead + y - 1, 2, 1, RB.dark);
    }
  }

  // 머리
  for (let dy = -5; dy <= 5; dy++) {
    const hw = Math.round(Math.sqrt(25 - dy * dy) + 0.3);
    p(hx - hw, hyHead + dy, hw * 2 + 1, 1, RB.base);
    p(hx - hw - 1, hyHead + dy, 1, 1, RB.dark);
    p(hx + hw + 1, hyHead + dy, 1, 1, RB.dark);
  }
  p(hx - 4, hyHead - 6, 9, 1, RB.dark);
  p(hx - 4, hyHead + 6, 9, 1, RB.dark);
  p(hx + 2, hyHead + (pose.look ? -1 : 0), 3, 2, RB.light); // 주둥이
  p(hx + 2, hyHead - 2 - (pose.look ? 1 : 0), 1, 1, RB.dark); // 눈
  p(hx + 5, hyHead + (pose.look ? -1 : 0), 1, 1, RB.dark); // 코

  // 머리 위 '!'
  if (pose.exclaim > 0) {
    g.globalAlpha *= pose.exclaim;
    p(hx + 4, hyHead - 26, 2, 5, RB.alert);
    p(hx + 4, hyHead - 20, 2, 2, RB.alert);
    g.globalAlpha /= pose.exclaim;
  }

  // 어깨와 손
  const sy = SHOULDER.y - S + hy;
  const nearS = { x: SHOULDER.x + L, y: sy };
  const farS = { x: SHOULDER.x - 2 + L, y: sy - 1 };
  const nearH = pose.hold ? { x: PX, y: yB - 9 } : { x: nearS.x + 3, y: nearS.y + 6 };
  const farH = pose.hold ? { x: PX + 1, y: yB - 13 } : { x: farS.x + 2, y: farS.y + 6 };

  // 뒤팔 → 공이 → 절구 → 앞팔 (손이 공이를 감싸 쥔 것처럼)
  drawArm(g, ox + farS.x, oy + farS.y, ox + farH.x, oy + farH.y, false);
  p(PX, yB - 18, 2, 18, RB.wood);
  p(PX + 1, yB - 18, 1, 18, RB.woodDark);
  p(PX - 1, yB - 4, 4, 4, RB.wood);
  p(PX - 1, yB - 1, 4, 1, RB.woodDark);
  p(PX - 1, yB - 20, 4, 2, RB.woodDark);
  // 절구 (떡이 봉긋)
  p(PX - 5, -10, 12, 1, RB.mochi);
  if (pose.impact <= 0.4) p(PX - 3, -11, 8, 1, RB.mochi);
  p(PX - 8, -9, 18, 1, RB.dark);
  p(PX - 7, -8, 16, 2, RB.light);
  p(PX - 6, -6, 14, 3, RB.base);
  p(PX - 6, -6, 2, 3, RB.shade);
  p(PX - 5, -3, 12, 2, RB.shade);
  p(PX - 3, -1, 8, 1, RB.dark);
  p(PX - 7, -6, 1, 3, RB.dark);
  p(PX + 8, -6, 1, 3, RB.dark);
  // 떡이 톡 튄다
  if (pose.impact > 0) {
    const up = Math.round((1 - pose.impact) * 5);
    p(PX - 6, -12 - up, 1, 1, RB.mochi);
    p(PX + 7, -13 - up, 1, 1, RB.mochi);
    p(PX + 1, -15 - up, 1, 1, RB.mochi);
  }
  if (pose.hold) {
    drawArm(g, ox + nearS.x, oy + nearS.y, ox + nearH.x, oy + nearH.y, true);
    p(nearH.x - 1, nearH.y - 1, 3, 3, RB.light);
    p(farH.x, farH.y - 1, 2, 3, RB.base);
  } else if (!pose.armOut) {
    drawArm(g, ox + nearS.x, oy + nearS.y, ox + nearH.x, oy + nearH.y, true);
    p(nearH.x - 1, nearH.y - 1, 3, 3, RB.light);
  }
}

/** 클리어 직전 공이를 내려놓는 동안: 떡방아 → 멈춤 (t: 0~1) */
export function settlePose(clock: number, t: number): RabbitPose {
  const base = POUNDING(clock);
  const k = 1 - clamp01(t);
  return { ...base, lift: base.lift * k, impact: base.impact * k, lean: Math.round(base.lean * k) };
}
