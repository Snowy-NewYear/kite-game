import { useEffect, useRef } from 'react';

/**
 * 가운데 큰 버튼의 얼레 그림 (마을 연 가게에서 파는 '얼레'와 같은 색). 가로로 들고 손잡이는 오른쪽.
 *  · 누르고 있으면 연줄이 풀린다: 실 무늬가 굴러가고, 감긴 실이 점점 얇아진다
 *  · 떼면 연줄을 감는다: 실 무늬가 반대로 굴러가고, 감긴 실이 다시 두꺼워진다
 * 상태는 게임 루프가 매 프레임 state 객체에 적어 주고, 이 그림은 자기 requestAnimationFrame으로 그린다.
 */
export interface ReelState {
  /** +1 풀기(누름) · -1 감기(뗌) · 0 멈춤 */
  dir: number;
  /** 연줄이 연에 이어져 있는지 (STEP 2 비행 중) */
  flying: boolean;
}

// 마을 얼레 아이콘 색
const OUT = '#462c24';
// 마을 연 가게에서 산 얼레를 끼우면(sv_wear2.reel) 나무 판 색이 바뀐다
const REEL_COLORS: Record<string, [string, string, string]> = {
  spool: ['#be8250', '#d9a170', '#9c6638'],
  reel_red: ['#d8402a', '#f07a5a', '#8a2a1a'],
  reel_blue: ['#3a6ac8', '#6a9ae8', '#1e3a7a'],
  reel_green: ['#4aa060', '#7acc88', '#1e5a30'],
  reel_pink: ['#f08aa8', '#ffc0d0', '#a84a6a'],
  reel_purple: ['#8a5ab8', '#b88ae0', '#4a2a6a'],
  reel_gold: ['#e8b030', '#ffe070', '#8a6010'],
};
export function readReelColors(): [string, string, string] {
  try {
    const w = JSON.parse(window.localStorage.getItem('sv_wear2') ?? 'null') as { reel?: unknown } | null;
    const id = w && typeof w.reel === 'string' ? w.reel : 'spool';
    return REEL_COLORS[id] ?? REEL_COLORS.spool;
  } catch {
    return REEL_COLORS.spool;
  }
}
let [WOOD, WOOD_HI, WOOD_LO] = REEL_COLORS.spool;
const THREAD = '#f0ece0';
const STRIPE = '#c8c4b8';
const AXLE = '#8a5a3b';

// 가로로 든 얼레: 왼쪽·오른쪽 나무 판 + 가로 축에 감긴 실 + 오른쪽으로 뻗은 손잡이 (40×32 도트)
const W = 40;
const H = 32;
/** 감긴 실의 반쪽 두께: 가득(7) → 거의 다 풀림(2) */
const FULL = 7;
const LOW = 2;
const CY = 16;

export function drawReel(g: CanvasRenderingContext2D, roll: number, wound: number, wobble: number, flying: boolean) {
  g.clearRect(0, 0, W, H);
  // 손잡이: 오른쪽 판 가운데에서 오른쪽으로 (축 → 자루)
  g.fillStyle = OUT;
  g.fillRect(28, CY - 2, 4, 5);
  g.fillRect(31, CY - 4, 8, 9);
  g.fillStyle = WOOD_LO;
  g.fillRect(29, CY - 1, 3, 3);
  g.fillStyle = WOOD;
  g.fillRect(32, CY - 3, 6, 7);
  g.fillStyle = WOOD_HI;
  g.fillRect(32, CY - 3, 6, 1);
  g.fillStyle = WOOD_LO;
  g.fillRect(32, CY + 3, 6, 1);
  // 가운데 축 (실이 풀리면 드러난다)
  g.fillStyle = OUT;
  g.fillRect(9, CY - 4, 15, 9);
  g.fillStyle = AXLE;
  g.fillRect(9, CY - 3, 15, 7);
  // 감긴 실 (위아래로 두꺼워졌다 얇아졌다)
  const half = Math.round(LOW + (FULL - LOW) * wound);
  const y0 = CY - half;
  const h = half * 2 + 1;
  g.fillStyle = OUT;
  g.fillRect(9, y0 - 1, 15, h + 2);
  g.fillStyle = THREAD;
  g.fillRect(9, y0, 15, h);
  // 실 무늬: 가로 축으로 도니까 무늬 줄이 위아래로 굴러간다 (3칸마다 한 줄)
  g.fillStyle = STRIPE;
  const off = ((Math.floor(roll) % 3) + 3) % 3;
  for (let y = y0 + off; y < y0 + h; y += 3) g.fillRect(9, y, 15, 1);
  // 왼쪽·오른쪽 나무 판 (마을 아이콘의 판을 세운 모양)
  const flange = (x: number) => {
    g.fillStyle = OUT;
    g.fillRect(x, 4, 6, 25);
    g.fillStyle = WOOD;
    g.fillRect(x + 1, 5, 4, 23);
    g.fillStyle = WOOD_HI;
    g.fillRect(x + 1, 5, 1, 23);
    g.fillStyle = WOOD_LO;
    g.fillRect(x + 4, 5, 1, 23);
  };
  flange(3);
  flange(23);
  // 나무 판 결: 돌 때 함께 위아래로 움직인다
  g.fillStyle = WOOD_LO;
  const grain = ((Math.floor(roll * 1.5) % 6) + 6) % 6;
  for (let y = 6 + grain; y < 27; y += 6) {
    g.fillRect(5, y, 1, 2);
    g.fillRect(25, y, 1, 2);
  }
  // 연줄: 감긴 실 위쪽에서 하늘(오른쪽 위)로
  if (flying) {
    g.fillStyle = THREAD;
    const sx = 17;
    for (let i = 0; i <= y0; i++) {
      const y = y0 - 1 - i;
      if (y < 0) break;
      const x = sx + Math.round(i * 0.8) + (i > 2 && wobble ? Math.round(Math.sin(i * 0.9 + wobble)) : 0);
      g.fillRect(x, y, 1, 1);
    }
  }
}

export default function ReelFace({ state }: { state: { current: ReelState } }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    [WOOD, WOOD_HI, WOOD_LO] = readReelColors();
    let raf = 0;
    let last = performance.now();
    let roll = 0;
    let wound = 1;
    let spin = 0;
    let t = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const { dir, flying } = state.current;
      // 도는 빠르기는 부드럽게 따라간다
      spin += (dir * 14 - spin) * Math.min(1, dt * 10);
      roll += spin * dt;
      if (flying) wound = Math.max(0, Math.min(1, wound - dir * dt * 0.09));
      else wound += (1 - wound) * Math.min(1, dt * 3);
      drawReel(g, roll, wound, flying && dir > 0 ? t * 10 : 0, flying);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [state]);
  return <canvas ref={ref} className="reel-canvas" width={W} height={H} aria-hidden />;
}
