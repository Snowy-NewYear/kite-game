// 연 고르기: 시작 화면의 [연 선택하기]에서 날릴 연을 고른다. (조작·점수는 어떤 연이든 똑같다)
//  · 연습용 연: 누구나 (아직 연을 사지 않은 사람도 바로 놀 수 있게)
//  · 방패연·태극연·반달연·가오리연: 마을 '연 가게'에서 산 연만 (안 샀으면 회색 자물쇠)
//  · 내가 만든 연: 마을 '연 디자인 공방'에서 만든 내 연 (공방의 다른 연은 예시 작품이라 날릴 수 없다)

import { buildSprite, PALETTE } from './sprites';
import { buildDesignedKite, ownsVillageItem, readPlayerKite } from './village';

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
}

/** 고르기 화면의 칸 하나 */
export interface KiteOption {
  look: KiteLook;
  /** 아직 못 쓰는 연: 'shop'(연 가게에서 사야 함) · 'workshop'(공방에서 아직 안 만듦) */
  locked: null | 'shop' | 'workshop';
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
  n: '#2a3a6a',
  s: '#fff6d8',
  q: '#f08aa8',
};

// 태극 방패연: 방구멍 둘레에 빨강·파랑 태극
const TAEGEUK = [
  'kkkkkkkkkkkkk',
  'kwwwwwwwwwwwk',
  'kwnwwwwwwwnwk',
  'kwwwrrrrrwwwk',
  'kwwrrrrrrrwwk',
  'kwrrrrrrrbbwk',
  'kwrrr...bbbwk',
  'kwrrb...bbbwk',
  'kwrbb...bbbwk',
  'kwrbbbbbbbbwk',
  'kwwbbbbbbbwwk',
  'kwwwbbbbbwwwk',
  'kwnwwwwwwwnwk',
  'kwwwwwwwwwwwk',
  'kkkkkkkkkkkkk',
];

// 반달연: 꼭지에 노란 반달, 치마는 초록·분홍
const BANDAL = [
  'kkkkkkkkkkkkk',
  'kssyyyyyyyssk',
  'kssyyyyyyyssk',
  'kwsswyyywsswk',
  'kwwwwsssswwwk',
  'kwwwwwwwwwwwk',
  'kwwww...wwwwk',
  'kkkkk...kkkkk',
  'kwwww...wwwwk',
  'kwwkwwwwwkwwk',
  'kgwwkwwwkwwqk',
  'kggwwkwkwwqqk',
  'kgggwwkwwqqqk',
  'kggggwkwqqqqk',
  'kkkkkkkkkkkkk',
];

// 방패연: 빨간 꼭지 + 파란 허리띠 + 노란 치마 (마을 연 가게 아이콘과 같은 도안)
const BANGPAE = [
  'kkkkkkkkkkkkk',
  'kwwwwwkwwwwwk',
  'kkwrrwkwrrwkk',
  'kwkrrwkwrrkwk',
  'kwwkwwkwwkwwk',
  'kwwwkwkwkwwwk',
  'kbbbb...bbbbk',
  'kkkkk...kkkkk',
  'kbbbb...bbbbk',
  'kwwwkwkwkwwwk',
  'kwwkwwkwwkwwk',
  'kykwwwkwwwkyk',
  'kyykwwkwwkyyk',
  'kyyykwkwkyyyk',
  'kkkkkkkkkkkkk',
];

// 연습용 연: 무늬 없는 흰 한지 방패연
const PLAIN = [
  'kkkkkkkkkkkkk',
  'kwwwwwkwwwwwk',
  'kkwwwwkwwwwkk',
  'kwkwwwkwwwkwk',
  'kwwkwwkwwkwwk',
  'kwwwkwkwkwwwk',
  'kwwww...wwwwk',
  'kkkkk...kkkkk',
  'kwwww...wwwwk',
  'kwwwkwkwkwwwk',
  'kwwkwwkwwkwwk',
  'kwkwwwkwwwkwk',
  'kkwwwwkwwwwkk',
  'kwwwwwkwwwwwk',
  'kkkkkkkkkkkkk',
];

// 가오리연: 마름모 몸통에 긴 꼬리 하나
const GAORI = [
  '......k......',
  '.....kqk.....',
  '....kqqqk....',
  '...kqqwqqk...',
  '..kqqwwwqqk..',
  '.kqqwwrwwqqk.',
  'kbqqwrrrwqqok',
  'kbbqwwrwwqook',
  '.kbbqwwwqook.',
  '..kbbqwqook..',
  '...kbbqook...',
  '....kbbok....',
  '.....kkk.....',
  '......k......',
  '......k......',
];

const CORNER_TAIL: KiteTail = { kind: 'corners', colors: [PALETTE.blue, PALETTE.yellow] };

/** 연습용 연 (누구나) */
export const PRACTICE_ID = 'practice';

/** 연 가게 연: shop = 마을 상점 물건 id (ui_extra.js CAT / '연가게') */
export const SHOP_KITES: ReadonlyArray<{ id: string; shop: string; name: string; build: () => HTMLCanvasElement; tail: KiteTail }> = [
  { id: 'bangpae', shop: 'kite', name: '방패연', build: () => buildSprite(BANGPAE, BASE), tail: CORNER_TAIL },
  { id: 'taegeuk', shop: 'taegeuk', name: '태극연', build: () => buildSprite(TAEGEUK, BASE), tail: CORNER_TAIL },
  { id: 'bandal', shop: 'bandal', name: '반달연', build: () => buildSprite(BANDAL, BASE), tail: { kind: 'corners', colors: ['#6f9a6a', '#d98fa6'] } },
  { id: 'gaori', shop: 'gaori', name: '가오리연', build: () => buildSprite(GAORI, BASE), tail: { kind: 'center', colors: ['#f08aa8', '#e39a4f'] } },
];

/** 고르기 화면 목록: 연습용 연 → 연 가게 연 4가지 → 내가 만든 연 */
export function kiteOptions(win: Window = window): KiteOption[] {
  const mine = readPlayerKite();
  return [
    { look: { id: PRACTICE_ID, name: '연습용 연', sprite: buildSprite(PLAIN, BASE), tail: { kind: 'corners', colors: ['#c9b9a0', '#c9b9a0'] } }, locked: null },
    ...SHOP_KITES.map((k) => ({
      look: { id: k.id, name: k.name, sprite: k.build(), tail: k.tail },
      locked: ownsVillageItem(k.shop, win) ? null : ('shop' as const),
    })),
    {
      look: { id: 'mine', name: '내가 만든 연', sprite: mine ? buildDesignedKite(mine) : buildSprite(PLAIN, BASE), tail: CORNER_TAIL },
      locked: mine ? null : ('workshop' as const),
    },
  ];
}

const KEY = 'kite_choice';

/** 저장된 선택. 지금 쓸 수 없는 연(안 샀거나 팔았음)이면 연습용 연 */
export function readKiteChoice(options: KiteOption[]): KiteLook {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(KEY);
  } catch {
    /* 저장소가 막혀 있으면 연습용 연 */
  }
  const hit = options.find((o) => o.look.id === saved && !o.locked);
  return (hit ?? options[0]).look;
}

export function saveKiteChoice(k: KiteLook) {
  try {
    window.localStorage.setItem(KEY, k.id);
  } catch {
    /* 저장이 막혀도 이번 판에는 반영된다 */
  }
}
