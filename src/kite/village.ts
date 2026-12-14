// 눈꽃마을(Snowy-NewYear/snow-village)과 같은 그림·캐릭터·연 디자인을 쓴다.
// - 그림: assets/village/ (마을 저장소 world/ 에서 가져온 원본 픽셀아트)
// - 내 캐릭터: 마을과 같은 localStorage 키 sv_char = {animal} (없으면 토끼)
// - 내 연: 마을 '연 디자인 공방'에서 만든 sv_kite (16×20 칸, -1=빈칸, 0~15=색)

import reelUrl from './assets/village/scene/o_reel.png';
import ridgeUrl from './assets/village/scene/sky_top.png';
import kiteMusicUrl from './assets/village/music/game_kite.mp3';

const charUrls = import.meta.glob('./assets/village/chars/*.png', { eager: true, query: '?url', import: 'default' }) as Record<
  string,
  string
>;

export const KITE_MUSIC_URL: string = kiteMusicUrl;

/** 마을의 12지 동물 (world/chars/characters) */
export const ANIMALS = [
  { id: 'rabbit', name: '토끼' },
  { id: 'tiger', name: '호랑이' },
  { id: 'dragon', name: '용' },
  { id: 'snake', name: '뱀' },
  { id: 'horse', name: '말' },
  { id: 'sheep', name: '양' },
  { id: 'monkey', name: '원숭이' },
  { id: 'chicken', name: '닭' },
  { id: 'dog', name: '개' },
  { id: 'pig', name: '돼지' },
  { id: 'mouse', name: '쥐' },
  { id: 'cow', name: '소' },
] as const;
export type AnimalId = (typeof ANIMALS)[number]['id'];

export function animalUrl(id: AnimalId, frame: 'idle' | 0 | 1 | 2 | 3): string {
  const name = frame === 'idle' ? `${id}_idle_right.png` : `${id}_walk_right_${frame}.png`;
  return charUrls[`./assets/village/chars/${name}`] ?? '';
}

// ───────── 내 캐릭터·내 연 (마을과 같은 저장 키) ─────────

const isAnimal = (v: unknown): v is AnimalId => ANIMALS.some((a) => a.id === v);

function readJSON(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** 내 동물. 마을에서 고른 sv_char.animal을 그대로 쓴다. */
export function readPlayerAnimal(): AnimalId {
  const c = readJSON('sv_char') as { animal?: unknown } | null;
  return c && isAnimal(c.animal) ? c.animal : 'rabbit';
}

/** 단독 실행 때 고른 동물을 마을과 같은 키에 저장 (다른 값은 그대로 둔다) */
export function savePlayerAnimal(animal: AnimalId) {
  try {
    const old = (readJSON('sv_char') as Record<string, unknown> | null) ?? {};
    window.localStorage.setItem('sv_char', JSON.stringify({ ...old, animal, t: Date.now() }));
  } catch {
    /* 저장이 막혀도 이번 판에는 반영된다 */
  }
}

/** 마을 연 디자인 공방의 16색 팔레트 (ui_extra.js와 같은 순서) */
export const KITE_PALETTE = [
  '#fffaf0', '#1f1a2e', '#d9453f', '#ef8a3c', '#f5d049', '#6dbb59', '#2f9e8f', '#3b7ddd',
  '#5b4bc4', '#c75fb5', '#f4a6bd', '#8a5a3b', '#b0b0b8', '#6b6b78', '#ffd9a8', '#a0e0f0',
];
export const KITE_GRID = { W: 16, H: 20 } as const;

/** 내가 만든 연 (sv_kite). 형식이 맞지 않거나 거의 비어 있으면 null → 기본 방패연 */
export function readPlayerKite(): number[] | null {
  return cleanKitePx(readJSON('sv_kite'), 20);
}

/** 연 디자인(16×20)을 1px=1칸 캔버스로 */
export function buildDesignedKite(px: number[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = KITE_GRID.W;
  c.height = KITE_GRID.H;
  const g = c.getContext('2d')!;
  px.forEach((n, i) => {
    if (n < 0) return;
    g.fillStyle = KITE_PALETTE[n];
    g.fillRect(i % KITE_GRID.W, Math.floor(i / KITE_GRID.W), 1, 1);
  });
  return c;
}

// ───────── 연 디자인 공방에서 만든 내 연 (sv_kite) ─────────
// 공방의 '만들어진 연 보기'에 있는 주민 연·다른 사람 연은 예시 작품이라 날릴 수 없다. 날릴 수 있는 건 내가 만든 연뿐.

const inKiteMask = (x: number, y: number) => !(x < 1 || x > 14 || y < 1 || y > 18);

/** 공방 형식(16×20, 색 0~15 / 빈칸 -1)인지 검사해서 정리한 그림. 칠한 칸이 minFilled보다 적으면 null */
export function cleanKitePx(v: unknown, minFilled = 1): number[] | null {
  if (!Array.isArray(v) || v.length !== KITE_GRID.W * KITE_GRID.H) return null;
  const px = v.map((c, i) => {
    const n = typeof c === 'number' && Number.isInteger(c) && c >= 0 && c < KITE_PALETTE.length ? c : -1;
    return inKiteMask(i % KITE_GRID.W, Math.floor(i / KITE_GRID.W)) ? n : -1;
  });
  return px.filter((c) => c >= 0).length >= minFilled ? px : null;
}

// ───────── 마을 연 가게에서 산 연 ─────────
// 마을과 같은 주소(snowy-newyear.github.io)라 마을 저장소를 그대로 읽는다.
// sv_inv = { 물건 id: 개수 } (마을 상점이 사고팔 때 쓰는 가방)

/** 마을 가방에 그 물건이 있는지 */
export function ownsVillageItem(id: string, win: Window = window): boolean {
  try {
    const inv = JSON.parse(win.localStorage.getItem('sv_inv') ?? 'null') as Record<string, unknown> | null;
    const n = inv && typeof inv === 'object' ? Number(inv[id]) : 0;
    return Number.isFinite(n) && n > 0;
  } catch {
    return false;
  }
}

function load(url: string): HTMLImageElement {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img;
}

export const ready = (img: HTMLImageElement | undefined): img is HTMLImageElement =>
  !!img && img.complete && img.naturalWidth > 0;

/** 뒷산과 얼레 그림 (연날리기 마당 자체는 kiteZone.ts) */
export interface VillageImages {
  /** 뒷산 (해 뜨는 산줄기) */
  ridge: HTMLImageElement;
  /** 얼레 */
  reel: HTMLImageElement;
}

export function loadVillageImages(onLoad: () => void): VillageImages {
  const imgs: VillageImages = { ridge: load(ridgeUrl), reel: load(reelUrl) };
  let left = Object.keys(imgs).length;
  for (const img of Object.values(imgs)) {
    const done = () => {
      left -= 1;
      if (left === 0) onLoad();
    };
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  }
  return imgs;
}

export interface AnimalFrames {
  idle: HTMLImageElement;
  walk: HTMLImageElement[];
}

export function loadAnimal(id: AnimalId): AnimalFrames {
  return { idle: load(animalUrl(id, 'idle')), walk: [0, 1, 2, 3].map((f) => load(animalUrl(id, f as 0 | 1 | 2 | 3))) };
}
