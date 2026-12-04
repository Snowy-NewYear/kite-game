// 높이별 하늘 오브젝트 — 연이 오르면 화면이 위로만 올라가고, 하늘에 떠 있는 것들이 아래로 지나간다.
//   구름 (높이마다 종류가 다르다)
//     0~150m   작은 뭉게구름 · 조각구름
//     150~350m 크게 솟은 뭉게구름
//     350~550m 길고 납작한 층구름 띠 · 양떼구름
//     550~1000m 가는 새털구름 (노을빛 → 달빛)
//   까치      300m 아래에서 날갯짓하며 가로질러 난다 (직접 찍은 도트)
//   300~800m 풍등: 마을 풍등(o_fly*) 몇 개가 천천히 떠오른다
//   300~680m 햇살: 구름 사이로 비스듬히 (달이 뜨기 전에 저문다)
// 모든 그림은 마을 팔레트로 1배 도트로 찍고, 늘이거나 복사해 잇지 않는다.

export interface CloudPalette {
  hi: string;
  base: string;
  shade: string;
  deep: string;
}

export const CLOUD_PAL = {
  day: { hi: '#ffffff', base: '#eef0fa', shade: '#c9cced', deep: '#a9acda' },
  day2: { hi: '#fdfbff', base: '#dcdff4', shade: '#aeb1de', deep: '#8f92c9' },
  alto: { hi: '#f3eefb', base: '#c8c6ea', shade: '#9a99cf', deep: '#7f7dbd' },
  dusk: { hi: '#ffdbe6', base: '#cdaed9', shade: '#9282bf', deep: '#6f63a6' },
  night: { hi: '#c6c3ee', base: '#7f7cc0', shade: '#57549c', deep: '#3f3c80' },
} as const satisfies Record<string, CloudPalette>;

/** 정해진 씨앗으로 늘 같은 하늘이 나오게 */
function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

type Puff = readonly [x: number, y: number, r: number];

/** 동그란 덩어리(퍼프)를 뒤(위)부터 겹쳐 찍은 구름. 위는 밝게, 아래는 디더 그림자, 바닥은 평평하게. */
export function puffCloud(puffs: readonly Puff[], P: CloudPalette): HTMLCanvasElement {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity;
  for (const [x, y, r] of puffs) {
    x0 = Math.min(x0, x - r);
    x1 = Math.max(x1, x + r);
    y0 = Math.min(y0, y - r);
  }
  const base = Math.max(...puffs.map((p) => p[1] + Math.round(p[2] * 0.45)));
  const w = x1 - x0 + 2;
  const h = base - y0 + 2;
  const [c, g] = canvas(w, h);
  const sorted = [...puffs].sort((a, b) => a[1] - b[1]);
  for (const [px, py, pr] of sorted) {
    for (let dy = -pr; dy <= pr; dy++) {
      if (py + dy > base) continue;
      const hw = Math.floor(Math.sqrt(pr * pr - dy * dy + pr * 0.6));
      const t = (dy + pr) / (2 * pr);
      const yy = py + dy - y0;
      for (let dx = -hw; dx <= hw; dx++) {
        const xx = px + dx - x0;
        let col: string = P.base;
        if (t < 0.3) col = P.hi;
        else if (t > 0.74) col = P.shade;
        else if (t > 0.6 && (xx + yy) % 2 === 0) col = P.shade;
        if (t < 0.3 && t > 0.15 && dx < -hw + 2) col = P.base;
        g.fillStyle = col;
        g.fillRect(xx, yy, 1, 1);
      }
    }
  }
  // 바닥선 한 줄 진한 그늘
  const d = g.getImageData(0, 0, w, h).data;
  const on = (x: number, y: number) => y >= 0 && y < h && x >= 0 && x < w && d[(y * w + x) * 4 + 3] > 0;
  g.fillStyle = P.deep;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y) && !on(x, y + 1)) g.fillRect(x, y, 1, 1);
  return c;
}

export function smallCumulus(P: CloudPalette, r: () => number, k = 1) {
  const n = 3 + Math.floor(r() * 3);
  const p: Puff[] = [];
  let x = 0;
  for (let i = 0; i < n; i++) {
    const rr = Math.round((6 + Math.floor(r() * 5) + (i > 0 && i < n - 1 ? 4 : 0)) * k);
    p.push([x, -Math.round(rr * 0.5), rr]);
    x += rr + 3 + Math.floor(r() * 3);
  }
  return puffCloud(p, P);
}

export function bigCumulus(P: CloudPalette, r: () => number, wd = 90) {
  const p: Puff[] = [];
  for (let x = 0; x < wd; x += 9 + Math.floor(r() * 4)) {
    const mid = 1 - Math.abs(x / wd - 0.5) * 2;
    const rr = 8 + Math.floor(r() * 4) + Math.round(mid * 6);
    p.push([x, -rr + 4, rr]);
    if (mid > 0.3) p.push([x + 3, -rr - 7 - Math.round(mid * 16), rr - 2 + Math.floor(r() * 3)]);
    if (mid > 0.65) p.push([x - 2, -rr - 22 - Math.round(mid * 12), rr - 3]);
  }
  return puffCloud(p, P);
}

export function pieceCloud(P: CloudPalette, r: () => number) {
  return puffCloud([[0, 0, 4 + Math.floor(r() * 2)], [6, 1, 3 + Math.floor(r() * 2)], [-5, 1, 2]], P);
}

export function stratusCloud(P: CloudPalette, r: () => number, L = 200) {
  const p: Puff[] = [];
  for (let x = 0; x < L; x += 4) {
    const e = Math.min(x, L - x) / L;
    const rr = 3 + Math.round(e * 10) + Math.floor(r() * 2);
    p.push([x, Math.round(-rr * 0.3 + Math.sin(x / 17) * 1.5), rr]);
  }
  return puffCloud(p, P);
}

/** 양떼구름: 작은 덩어리들이 비늘처럼 모인 한 무리 */
export function flockCloud(P: CloudPalette, r: () => number, cols = 10, rows = 6) {
  const [c, g] = canvas(cols * 14 + 20, rows * 9 + 14);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const e = 1 - Math.hypot((i - cols / 2) / cols, (j - rows / 2) / rows) * 1.6;
      if (e < 0.1 || r() < 0.15) continue;
      const rr = 2 + Math.round(e * 3);
      g.drawImage(puffCloud([[0, 0, rr], [rr + 1, 1, Math.max(1, rr - 1)]], P), i * 14 + (j % 2) * 7 + 2, j * 9 + 2);
    }
  }
  return c;
}

/** 새털구름: 가늘게 휘어진 줄기에 짧은 깃털이 비스듬히 달린다 */
export function cirrusCloud(line: string, feather: string, L: number, flip: 1 | -1) {
  const [c, g] = canvas(L + 6, 30);
  const y = 14;
  for (let i = 0; i < L; i++) {
    const t = i / L;
    const yy = Math.round(y + Math.sin(t * 2.6) * 6 * flip - t * t * 6);
    const th = t < 0.15 || t > 0.85 ? 1 : 2;
    g.fillStyle = line;
    g.fillRect(i + 4, yy, 1, th);
    if (i % 6 === 3 && t > 0.1 && t < 0.9) {
      g.fillStyle = feather;
      for (let k = 1; k < 5; k++) g.fillRect(i + 4 - k, yy + th + k - 1, 1, 1);
    }
  }
  return c;
}

// ───────── 하늘에 놓인 구름들 ─────────

export interface SkyCloud {
  /** 화면 가운데쯤 오는 카메라 높이 (m) */
  alt: number;
  /** 0~1 시작 x (화면 폭 기준) */
  fx: number;
  /** 패럴랙스 (작을수록 멀고 느리게 지나감) */
  par: number;
  /** 옆으로 흐르는 속도 (px/s) */
  speed: number;
  alpha: number;
  img: HTMLCanvasElement;
}

const palAt = (a: number): CloudPalette =>
  a < 180 ? CLOUD_PAL.day : a < 350 ? CLOUD_PAL.day2 : a < 560 ? CLOUD_PAL.alto : a < 800 ? CLOUD_PAL.dusk : CLOUD_PAL.night;

/** 0~1000m 하늘에 높이별 구름을 깐다 (늘 같은 배치) */
export function buildSkyClouds(): SkyCloud[] {
  const r = rng(2027);
  const out: SkyCloud[] = [];
  // 너무 붐비지 않게 (예전의 1/3 정도)
  for (let a = 18; a < 1000; a += 36 + r() * 30) {
    const P = palAt(a);
    const roll = r();
    let img: HTMLCanvasElement;
    let par = 0.7 + r() * 0.3;
    let alpha = 1;
    if (a < 150) {
      if (roll < 0.7) img = smallCumulus(P, r, a < 50 ? 0.9 : 1.2 + r() * 0.4);
      else (img = pieceCloud(P, r)), (par = 0.6 + r() * 0.15);
    } else if (a < 350) {
      if (roll < 0.5) (img = bigCumulus(P, r, 90 + Math.round(r() * 70))), (par = 0.85 + r() * 0.15);
      else if (roll < 0.78) img = smallCumulus(P, r, 1.2 + r() * 0.4);
      else (img = pieceCloud(P, r)), (par = 0.6 + r() * 0.15);
    } else if (a < 560) {
      if (roll < 0.45) img = stratusCloud(P, r, 150 + Math.round(r() * 170));
      else if (roll < 0.75) (img = flockCloud(P, r, 8 + Math.floor(r() * 4), 5 + Math.floor(r() * 2))), (par = 0.65 + r() * 0.2);
      else (img = pieceCloud(P, r)), (par = 0.6 + r() * 0.15);
    } else {
      const night = a >= 800;
      if (night && roll < 0.35) continue;
      if (!night && roll < 0.22) {
        img = stratusCloud(P, r, 140 + Math.round(r() * 100));
        alpha = 0.85;
      } else {
        const line = night ? 'rgba(198,195,238,0.55)' : 'rgba(255,219,230,0.85)';
        const feather = night ? 'rgba(127,124,192,0.5)' : 'rgba(205,174,217,0.75)';
        img = cirrusCloud(line, feather, 100 + Math.round(r() * 90), r() < 0.5 ? 1 : -1);
        alpha = night ? 0.8 : 1;
      }
    }
    out.push({ alt: a, fx: r(), par, speed: 2 + r() * 5, alpha, img });
  }
  return out;
}

// ───────── 까치 (직접 찍은 도트, 오른쪽을 본다) ─────────

const MAG = {
  black: '#23202e',
  blue: '#34507f',
  sheen: '#5f86c2',
  white: '#f6eff7',
  shade: '#cfc4e6',
} as const;

/** 까치 두 장: 날개 위 / 날개 아래 (20×12) */
export function buildMagpie(): [HTMLCanvasElement, HTMLCanvasElement] {
  const frame = (up: boolean) => {
    const [c, g] = canvas(20, 12);
    const px = (col: string, x: number, y: number, w = 1, h = 1) => {
      g.fillStyle = col;
      g.fillRect(x, y, w, h);
    };
    // 긴 꽁지 (푸른 윤기)
    px(MAG.black, 0, 5, 7, 1);
    px(MAG.black, 1, 6, 6, 1);
    px(MAG.blue, 0, 5, 3, 1);
    px(MAG.sheen, 1, 5, 1, 1);
    // 몸통: 등은 검정, 배는 흰색
    px(MAG.black, 6, 4, 8, 2);
    px(MAG.black, 6, 6, 2, 1);
    px(MAG.white, 8, 6, 5, 2);
    px(MAG.shade, 9, 7, 3, 1);
    // 머리와 부리
    px(MAG.black, 13, 3, 4, 3);
    px(MAG.black, 14, 2, 2, 1);
    px(MAG.black, 17, 4, 2, 1);
    px(MAG.white, 15, 3, 1, 1);
    if (up) {
      px(MAG.blue, 8, 1, 4, 3);
      px(MAG.sheen, 8, 0, 2, 1);
      px(MAG.sheen, 9, 1, 2, 1);
      px(MAG.white, 10, 3, 3, 1);
      px(MAG.black, 7, 3, 1, 1);
    } else {
      px(MAG.blue, 7, 6, 4, 2);
      px(MAG.blue, 8, 8, 3, 1);
      px(MAG.blue, 9, 9, 2, 1);
      px(MAG.sheen, 8, 7, 1, 1);
      px(MAG.white, 9, 5, 3, 1);
    }
    return c;
  };
  return [frame(true), frame(false)];
}

export interface Magpie {
  alt: number;
  fx: number;
  par: number;
  /** 1 = 오른쪽으로, -1 = 왼쪽으로 */
  dir: 1 | -1;
  speed: number;
  phase: number;
  /** 2 = 가까이 날아서 2배로 */
  scale: 1 | 2;
}

/** 20~290m에 까치 몇 마리 (둘씩 짝지어 나는 것도) */
export function buildMagpies(): Magpie[] {
  const r = rng(88);
  const out: Magpie[] = [];
  for (let a = 40; a < 290; a += 100 + r() * 70) {
    const dir: 1 | -1 = r() < 0.5 ? 1 : -1;
    const near = r() < 0.45;
    const m: Magpie = { alt: a, fx: r(), par: near ? 1 : 0.8 + r() * 0.12, dir, speed: (near ? 30 : 20) + r() * 14, phase: r() * 10, scale: near ? 2 : 1 };
    out.push(m);
    if (r() < 0.45) out.push({ ...m, alt: a + 4, fx: m.fx - 0.06 * dir, phase: m.phase + 0.35 });
  }
  return out;
}

// ───────── 풍등 (마을 풍등 그림) ─────────

const lanternUrls = import.meta.glob('./assets/village/lantern/*.png', { eager: true, query: '?url', import: 'default' }) as Record<
  string,
  string
>;

export function loadLanterns(): HTMLImageElement[] {
  return ['o_flyA', 'o_flyB', 'o_flyC', 'o_lS'].map((n) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = lanternUrls[`./assets/village/lantern/${n}.png`] ?? '';
    return img;
  });
}

export interface Lantern {
  /** 떠오르기 시작한 높이 (m). 시간이 지나면 천천히 더 올라간다 */
  alt: number;
  fx: number;
  par: number;
  /** 0~2 큰 풍등, 3 = 멀리 있는 작은 풍등 */
  kind: number;
  rise: number;
  phase: number;
}

export const LANTERN_BAND = { from: 290, to: 820 } as const;

export function buildLanterns(): Lantern[] {
  const r = rng(515);
  const out: Lantern[] = [];
  for (let a = LANTERN_BAND.from + 10; a < LANTERN_BAND.to; a += 78 + r() * 60) {
    const far = r() < 0.4;
    out.push({ alt: a, fx: 0.06 + r() * 0.88, par: far ? 0.55 + r() * 0.12 : 0.78 + r() * 0.2, kind: far ? 3 : Math.floor(r() * 3), rise: 0.5 + r() * 0.6, phase: r() * 6 });
  }
  return out;
}

/** 지금 이 풍등의 높이 (시간에 따라 떠올라 띠 안을 돈다) */
export function lanternAlt(l: Lantern, clock: number): number {
  const span = LANTERN_BAND.to - LANTERN_BAND.from;
  const v = (l.alt - LANTERN_BAND.from + clock * l.rise) % span;
  return LANTERN_BAND.from + (v < 0 ? v + span : v);
}

// ───────── 가게 애들 응원 (시작할 때) ─────────

/** 연날리기 마당 가게: 마당 좌표 x(가게 가운데)와 응원 한마디 */
export const SHOP_CHEERS: ReadonlyArray<{ who: string; x: number; lines: readonly string[] }> = [
  { who: '소', x: 95, lines: ['군고구마 먹고 힘내요~', '연 날리기 딱 좋은 날!'] },
  { who: '강아지', x: 185, lines: ['우리 가게 연이라 튼튼해요~', '높이높이 날려 봐요! 멍!'] },
  { who: '양', x: 275, lines: ['내가 그린 연, 하늘까지~', '실 꽉 잡아~ 메에~'] },
];
/** 한 명이 말하는 시간 (s). 소 → 강아지 → 양 순서로 돌아간다 */
export const CHEER_TURN = 2.4;

export function cheerAt(clock: number): { shop: number; line: string; t: number } {
  const turn = Math.floor(clock / CHEER_TURN);
  const shop = turn % SHOP_CHEERS.length;
  const s = SHOP_CHEERS[shop];
  const line = s.lines[Math.floor(turn / SHOP_CHEERS.length) % s.lines.length];
  return { shop, line, t: clock / CHEER_TURN - turn };
}
