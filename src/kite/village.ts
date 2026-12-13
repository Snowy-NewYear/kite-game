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

// ───────── 연 디자인 공방에서 만든 연 ─────────
// 눈꽃마을 '연 공방'(world/merge/ui_extra.js viewKites)의 '만들어진 연 보기'와 같은 목록:
//   내 연(sv_kite) + 다른 유저 연(마을이 window.SV_KITE_API를 채웠을 때) + 마을 주민 연 8개
// 연날리기는 마을과 같은 주소(snowy-newyear.github.io)에서 열리므로 내 연은 같은 저장소에서 읽고,
// 다른 유저 연은 마을 창(부모 창)의 SV_KITE_API.list()로 받는다. API가 없으면 내 연·주민 연만.

export interface WorkshopKite {
  /** 고르기에 쓰는 이름표 (같은 연은 같은 값) */
  key: string;
  name: string;
  px: number[];
  by: 'me' | 'user' | 'resident';
}

const inKiteMask = (x: number, y: number) => !(x < 1 || x > 14 || y < 1 || y > 18);

/** 마을 주민 연 (마을 공방의 KP와 같은 무늬 — 마을 쪽을 바꾸면 여기도 같이) */
const RESIDENT_KITES: ReadonlyArray<[string, (x: number, y: number) => number]> = [
  ['양 사장님', (x, y) => (x === 1 || x === 14 || y === 1 || y === 18 ? 1 : y < 10 ? 2 : 7)],
  ['아기 양', (_x, y) => [2, 3, 4, 5, 7, 8][Math.floor((y - 1) / 3) % 6]],
  ['쥐 사장님', (x, y) => (((x >> 1) + (y >> 1)) % 2 ? 4 : 5)],
  ['호랑이 사장님', (x, y) => ((x + y) % 4 < 2 ? 3 : 1)],
  ['소 아저씨', (x, y) => (x === 1 || x === 14 || y === 1 || y === 18 ? 2 : Math.abs(x - 7.5) + Math.abs(y - 9.5) < 6 ? 4 : 0)],
  ['돼지 사장님', (x, y) => ((x + y) % 3 ? 10 : 0)],
  ['용 사장님', (x) => (x < 8 ? 6 : 15)],
  ['훈장님', (_x, y) => (y % 4 < 2 ? 12 : 13)],
];

function residentPx(f: (x: number, y: number) => number): number[] {
  const a = new Array(KITE_GRID.W * KITE_GRID.H).fill(-1);
  for (let y = 0; y < KITE_GRID.H; y++) for (let x = 0; x < KITE_GRID.W; x++) if (inKiteMask(x, y)) a[y * KITE_GRID.W + x] = f(x, y);
  return a;
}

/** 공방 연 그림이 맞는 모양인지 (16×20, 색 번호 0~15, 칠한 칸이 있어야) → 정리된 배열 또는 null */
export function cleanKitePx(v: unknown, minFilled = 1): number[] | null {
  if (!Array.isArray(v) || v.length !== KITE_GRID.W * KITE_GRID.H) return null;
  const px = v.map((n) => (Number.isInteger(n) && n >= 0 && n < KITE_PALETTE.length ? (n as number) : -1));
  return px.filter((n) => n >= 0).length >= minFilled ? px : null;
}

/** 같은 그림이면 같은 값 (다른 유저 연을 다시 불러와도 고른 연이 유지되게) */
export function kitePxKey(px: readonly number[]): string {
  let h = 2166136261;
  for (const n of px) h = Math.imul(h ^ (n + 2), 16777619) >>> 0;
  return h.toString(36);
}

/** 마을 주민 연 (언제나 있음) */
export function residentKites(): WorkshopKite[] {
  return RESIDENT_KITES.map(([name, f], i) => ({ key: `ws:res:${i}`, name, px: residentPx(f), by: 'resident' as const }));
}

type KiteApi = { list?: () => Promise<unknown> | unknown };

/** 마을 창(부모)이나 이 창에 연 공유 API가 있으면 */
function kiteApi(win: Window = window): KiteApi | null {
  const look = (w: Window | null | undefined): KiteApi | null => {
    try {
      const api = (w as unknown as { SV_KITE_API?: KiteApi } | null)?.SV_KITE_API;
      return api && typeof api.list === 'function' ? api : null;
    } catch {
      return null; // 다른 주소의 창은 들여다볼 수 없다
    }
  };
  return look(win) ?? (win.parent !== win ? look(win.parent) : null);
}

/** 다른 유저가 만든 연 (API가 없거나 실패하면 빈 목록) */
export async function otherUserKites(win: Window = window): Promise<WorkshopKite[]> {
  const api = kiteApi(win);
  if (!api?.list) return [];
  try {
    const raw = await api.list();
    if (!Array.isArray(raw)) return [];
    const mine = readPlayerKite();
    const mineKey = mine ? kitePxKey(mine) : '';
    const seen = new Set<string>();
    const out: WorkshopKite[] = [];
    for (const k of raw) {
      const px = cleanKitePx((k as { px?: unknown })?.px);
      if (!px) continue;
      const key = kitePxKey(px);
      if (key === mineKey || seen.has(key)) continue; // 내 연·같은 그림은 한 번만
      seen.add(key);
      const name = String((k as { name?: unknown }).name ?? '익명').slice(0, 10) || '익명';
      out.push({ key: `ws:user:${key}`, name, px, by: 'user' });
    }
    return out.slice(0, 60);
  } catch {
    return [];
  }
}

/** 공방 연 전체 (내 연 → 다른 유저 연 → 주민 연), 공방 갤러리와 같은 순서 */
export async function workshopKites(win: Window = window): Promise<WorkshopKite[]> {
  const mine = readPlayerKite();
  const own: WorkshopKite[] = mine ? [{ key: 'mine', name: '내가 만든 연', px: mine, by: 'me' }] : [];
  return [...own, ...(await otherUserKites(win)), ...residentKites()];
}

// ───────── 그림 불러오기 ─────────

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
