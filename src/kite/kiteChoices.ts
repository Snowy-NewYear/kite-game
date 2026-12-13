// 연 고르기: 시작 화면에서 날릴 연을 고른다. (조작·점수는 어떤 연이든 똑같다)
// 기본 전통 연 4가지 + 마을 '연 디자인 공방'에서 만든 연(내 연·다른 유저 연·주민 연) 중 하나.

import { buildKiteSprite, buildSprite, PALETTE } from './sprites';
import { buildDesignedKite, cleanKitePx, readPlayerKite, type WorkshopKite } from './village';

/** 기본 연: 'bangpae' 등 / 공방 연: 'mine', 'ws:res:0', 'ws:user:…' */
export type KiteChoiceId = string;

/** 꼬리 모양: 아래 양 귀퉁이 두 줄(방패연) 또는 아래 꼭지 한 줄(가오리연) */
export interface KiteTail {
  kind: 'corners' | 'center';
  colors: readonly string[];
}

export interface KiteLook {
  id: KiteChoiceId;
  name: string;
  sprite: HTMLCanvasElement;
  tail: KiteTail;
  /** 공방에서 만든 연이면 그 그림 (다시 열어도 같은 연으로 날 수 있게 저장한다) */
  px?: number[];
  by?: WorkshopKite['by'];
}

const BASE: Record<string, string> = {
  k: '#5e4a3a',
  w: '#f4efe4',
  r: PALETTE.red,
  b: PALETTE.blue,
  y: PALETTE.yellow,
  g: '#6f9a6a',
  p: '#d98fa6',
  o: '#e39a4f',
};

// 태극 방패연: 방구멍 둘레에 빨강·파랑 태극
const TAEGEUK = [
  'kkkkkkkkkkkkk',
  'kwwwwwwwwwwwk',
  'kkwwwwwwwwwkk',
  'kwkwrrrrrwkwk',
  'kwwrrrrrrrwwk',
  'kwrrrrrrrbbwk',
  'kwrrr...bbbwk',
  'kkrrb...bbbkk',
  'kwrbb...bbbwk',
  'kwrbbbbbbbbwk',
  'kwwbbbbbbbwwk',
  'kbkwbbbbbwkyk',
  'kbbwwwkwwwyyk',
  'kbbbwwkwwyyyk',
  'kkkkkkkkkkkkk',
];

// 반달연: 꼭지에 노란 반달, 치마는 초록·분홍
const BANDAL = [
  'kkkkkkkkkkkkk',
  'kwwyyyyyyywwk',
  'kkwwyyyyywwkk',
  'kwkwwyyywwkwk',
  'kwwkwwkwwkwwk',
  'kwwwkwkwkwwwk',
  'kwwww...wwwwk',
  'kkkkk...kkkkk',
  'kwwww...wwwwk',
  'kwwwkwkwkwwwk',
  'kwwkwwkwwkwwk',
  'kgkwwwkwwwkpk',
  'kggwwwkwwwppk',
  'kgggwwkwwpppk',
  'kkkkkkkkkkkkk',
];

// 가오리연: 마름모 몸통에 긴 꼬리 하나
const GAORI = [
  '......k......',
  '.....kwk.....',
  '....kwrwk....',
  '...kwrrrwk...',
  '..kwwrrrwwk..',
  '.kwwwwrwwwwk.',
  'kwwwwwkwwwwwk',
  'kbwwwwkwwwwok',
  '.kbwwwkwwwok.',
  '..kbwwkwwok..',
  '...kbwkwok...',
  '....kbkok....',
  '.....kkk.....',
  '......k......',
  '......k......',
];

const CORNER_TAIL: KiteTail = { kind: 'corners', colors: [PALETTE.blue, PALETTE.yellow] };

export const KITE_CHOICES: ReadonlyArray<{ id: string; name: string; build: () => HTMLCanvasElement; tail: KiteTail }> = [
  { id: 'bangpae', name: '방패연', build: buildKiteSprite, tail: CORNER_TAIL },
  { id: 'taegeuk', name: '태극연', build: () => buildSprite(TAEGEUK, BASE), tail: CORNER_TAIL },
  { id: 'bandal', name: '반달연', build: () => buildSprite(BANDAL, BASE), tail: { kind: 'corners', colors: ['#6f9a6a', '#d98fa6'] } },
  { id: 'gaori', name: '가오리연', build: () => buildSprite(GAORI, BASE), tail: { kind: 'center', colors: [PALETTE.blue, '#e39a4f'] } },
];

/** 기본 연 목록 (전통 연 4가지) */
export function availableKites(): KiteLook[] {
  return KITE_CHOICES.map((k) => ({ id: k.id, name: k.name, sprite: k.build(), tail: k.tail }));
}

/** 공방 연 → 고를 수 있는 연 */
export function workshopLook(k: WorkshopKite): KiteLook {
  return { id: k.key, name: k.name, sprite: buildDesignedKite(k.px), tail: CORNER_TAIL, px: k.px, by: k.by };
}

const KEY = 'kite_choice';
/** 공방 연을 골랐을 때 그 그림과 이름 (다음에 열었을 때 목록을 불러오기 전이라도 바로 쓰게) */
const KEY_WS = 'kite_choice_ws';

/**
 * 저장된 선택. 기본 연이면 그 연, 공방 연이면 저장해 둔 그림으로 만든다.
 * 없거나 못 쓰는 값이면: 내가 만든 연이 있으면 그 연, 없으면 방패연.
 */
export function readKiteChoice(list: KiteLook[]): KiteLook {
  let saved: string | null = null;
  let ws: unknown = null;
  try {
    saved = window.localStorage.getItem(KEY);
    ws = JSON.parse(window.localStorage.getItem(KEY_WS) ?? 'null');
  } catch {
    /* 저장소가 막혀 있으면 기본 연 */
  }
  const basic = list.find((k) => k.id === saved);
  if (basic) return basic;
  const mine = readPlayerKite();
  if (saved === 'mine' && mine) return workshopLook({ key: 'mine', name: '내가 만든 연', px: mine, by: 'me' });
  if (saved && saved.startsWith('ws:') && ws && typeof ws === 'object') {
    const w = ws as { key?: unknown; name?: unknown; px?: unknown; by?: unknown };
    const px = cleanKitePx(w.px);
    if (px && w.key === saved) {
      const by = w.by === 'user' || w.by === 'resident' ? w.by : 'resident';
      return workshopLook({ key: saved, name: String(w.name ?? '공방 연').slice(0, 10), px, by });
    }
  }
  if (mine && saved === null) return workshopLook({ key: 'mine', name: '내가 만든 연', px: mine, by: 'me' });
  return list[0];
}

export function saveKiteChoice(k: KiteLook) {
  try {
    window.localStorage.setItem(KEY, k.id);
    if (k.px && k.id.startsWith('ws:')) window.localStorage.setItem(KEY_WS, JSON.stringify({ key: k.id, name: k.name, px: k.px, by: k.by }));
  } catch {
    /* 저장이 막혀도 이번 판에는 반영된다 */
  }
}
