import { useEffect, useRef } from 'react';

/**
 * 가운데 큰 버튼의 얼레 그림 (마을 연 가게에서 파는 '얼레'와 같은 32×32 도트·같은 색).
 *  · 누르고 있으면 연줄이 풀린다: 실 무늬가 아래로 굴러가고, 감긴 실이 점점 얇아진다
 *  · 떼면 연줄을 감는다: 실 무늬가 위로 굴러가고, 감긴 실이 다시 두꺼워진다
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
const WOOD = '#be8250';
const WOOD_HI = '#d9a170';
const WOOD_LO = '#9c6638';
const THREAD = '#f0ece0';
const STRIPE = '#c8c4b8';
const AXLE = '#8a5a3b';

const SIZE = 32;
/** 감긴 실의 반쪽 너비: 가득(7) → 거의 다 풀림(2) */
const FULL = 7;
const LOW = 2;

export function drawReel(g: CanvasRenderingContext2D, roll: number, wound: number, wobble: number, flying: boolean) {
  g.clearRect(0, 0, SIZE, SIZE);
  // 위아래 나무 판 (마을 아이콘: x 4~28, y 4~9 / 23~28)
  const flange = (y: number) => {
    g.fillStyle = OUT;
    g.fillRect(4, y, 25, 6);
    g.fillStyle = WOOD;
    g.fillRect(5, y + 1, 23, 4);
    g.fillStyle = WOOD_HI;
    g.fillRect(5, y + 1, 23, 1);
    g.fillStyle = WOOD_LO;
    g.fillRect(5, y + 4, 23, 1);
  };
  // 가운데 축 (실이 풀리면 드러난다)
  g.fillStyle = OUT;
  g.fillRect(12, 10, 9, 13);
  g.fillStyle = AXLE;
  g.fillRect(13, 10, 7, 13);
  // 감긴 실
  const half = Math.round(LOW + (FULL - LOW) * wound);
  const x0 = 16 - half;
  const w = half * 2 + 1;
  g.fillStyle = OUT;
  g.fillRect(x0 - 1, 10, w + 2, 13);
  g.fillStyle = THREAD;
  g.fillRect(x0, 10, w, 13);
  // 실 무늬: 얼레가 돌면 위아래로 굴러간다 (3칸마다 한 줄)
  g.fillStyle = STRIPE;
  const off = ((Math.floor(roll) % 3) + 3) % 3;
  for (let y = 10 + off; y < 23; y += 3) g.fillRect(x0, y, w, 1);
  flange(4);
  flange(23);
  // 나무 판 결: 돌 때 함께 움직인다
  g.fillStyle = WOOD_LO;
  const grain = ((Math.floor(roll * 1.5) % 6) + 6) % 6;
  for (let x = 6 + grain; x < 27; x += 6) {
    g.fillRect(x, 6, 2, 1);
    g.fillRect(x, 25, 2, 1);
  }
  // 연줄: 감긴 실 오른쪽 위에서 하늘(오른쪽 위)로
  if (flying) {
    g.fillStyle = THREAD;
    const sx = x0 + w;
    for (let i = 0; i < 12; i++) {
      const x = sx + Math.round(i * 0.9);
      const y = 11 - i + (i > 3 ? Math.round(Math.sin(i * 0.9 + wobble) * (wobble ? 1 : 0)) : 0);
      if (y < 0) break;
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
  return <canvas ref={ref} className="reel-canvas" width={SIZE} height={SIZE} aria-hidden />;
}
