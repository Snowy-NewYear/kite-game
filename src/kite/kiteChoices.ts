// 연 고르기: 시작 화면에서 날릴 연을 고른다. (조작·점수는 어떤 연이든 똑같다)
// 기본 방패연 + 전통 연 몇 가지 + 마을 '연 디자인 공방'에서 내가 만든 연.

import { buildKiteSprite, buildSprite, PALETTE } from './sprites';
import { buildDesignedKite, readPlayerKite } from './village';

export type KiteChoiceId = 'bangpae' | 'taegeuk' | 'bandal' | 'gaori' | 'mine';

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

export const KITE_CHOICES: ReadonlyArray<{ id: Exclude<KiteChoiceId, 'mine'>; name: string; build: () => HTMLCanvasElement; tail: KiteTail }> = [
  { id: 'bangpae', name: '방패연', build: buildKiteSprite, tail: CORNER_TAIL },
  { id: 'taegeuk', name: '태극연', build: () => buildSprite(TAEGEUK, BASE), tail: CORNER_TAIL },
  { id: 'bandal', name: '반달연', build: () => buildSprite(BANDAL, BASE), tail: { kind: 'corners', colors: ['#6f9a6a', '#d98fa6'] } },
  { id: 'gaori', name: '가오리연', build: () => buildSprite(GAORI, BASE), tail: { kind: 'center', colors: [PALETTE.blue, '#e39a4f'] } },
];

/** 고를 수 있는 연 목록 (마을에서 만든 연이 있으면 맨 앞에 '내 연') */
export function availableKites(): KiteLook[] {
  const out: KiteLook[] = [];
  const mine = readPlayerKite();
  if (mine) out.push({ id: 'mine', name: '내가 만든 연', sprite: buildDesignedKite(mine), tail: CORNER_TAIL });
  for (const k of KITE_CHOICES) out.push({ id: k.id, name: k.name, sprite: k.build(), tail: k.tail });
  return out;
}

const KEY = 'kite_choice';

/** 저장된 선택. 없거나 고를 수 없는 연이면 첫 번째(내 연 → 방패연) */
export function readKiteChoice(list: KiteLook[]): KiteLook {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(KEY);
  } catch {
    /* 저장소가 막혀 있으면 기본 연 */
  }
  return list.find((k) => k.id === saved) ?? list[0];
}

export function saveKiteChoice(id: KiteChoiceId) {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    /* 저장이 막혀도 이번 판에는 반영된다 */
  }
}
