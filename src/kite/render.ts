// 눈꽃마을 그림체로 그리는 연날리기 화면.
// 논리 해상도 가로 LOGICAL_WIDTH(320)px — 마을 원본 픽셀아트(캐릭터 32px, 초가집 200px)를 1:1로 그린 뒤 CSS로 확대한다.
// 연·게이지처럼 직접 그린 작은 도트는 2배(SPRITE_SCALE)로 그려 마을 그림과 픽셀 크기를 맞춘다.
//
// 높이(m)별 풍경 — 장면을 갈아 끼우지 않고, 화면이 위로만 올라간다 (마을 그림은 그대로 아래로 지나간다):
//   0~100   연날리기 마당 (마을 그림 그대로)
//   하늘색은 마을 하늘(연보라 파랑)에서 높을수록 점점 짙어진다: 파랑 → 남색 → 노을빛 보라 → 밤하늘
//   구름은 높이마다 종류가 다르다 (skyObjects.ts): 작은 뭉게 → 큰 뭉게 → 층구름·양떼 → 새털구름
//   300m 아래 까치 / 300~680m 구름 사이 햇살 / 300~800m 풍등 / 560m~ 별 / 740m~ 달토끼
//   1000    클리어: 달토끼가 연줄을 낚아채 달로 (clearScene.ts)

import { Camera, PARALLAX, SCREENS_PER_100M } from './camera';
import { clearScene, KITE_ANCHOR_DY, MOON, MOON_APPEAR, moonAt, type ClearFrame } from './clearScene';
import { CLEAR_SCENE, SPACE, STEP1, STEP2 } from './constants';
import { eventIcon, type EventIconKey } from './eventIcons';
import { drawLook, myLook, type MyLook } from './look';
import { drawMoonDisc, drawRabbitPaw, drawRabbitScene, MOON_ART, MOON_PAD, moonCanvasSize, moonImages, rabbitPoseAt } from './moonScene';
import { composeKiteZone, drawKiteFlyers, loadKiteZone, TOP_PAD, ZONE_H, ZONE_STAIRS_X, ZONE_STAND_Y, ZONE_W, ZONE_WALL_Y, type KiteZoneArt } from './kiteZone';
import { highSky, spaceRamp, zoneCenterNow } from './logic';
import {
  buildLanterns,
  buildMagpie,
  buildMagpies,
  buildSkyClouds,
  cheerAt,
  CHEER_TURN,
  LANTERN_BAND,
  lanternAlt,
  loadLanterns,
  SHOP_CHEERS,
} from './skyObjects';
import { ghostScreenPos, type Ghost } from './multiplayer';
import { buildGhostKiteSprites, GHOST_COLORS, PALETTE as P } from './sprites';
import type { KiteLook, KiteTail } from './kiteChoices';
import type { Sim } from './types';
import {
  loadAnimal,
  loadVillageImages,
  ready,
  type AnimalFrames,
  type AnimalId,
  type VillageImages,
} from './village';

export const LOGICAL_WIDTH = 320;
/** 직접 그린 도트(연·게이지)를 몇 배로 그릴지 */
const S = 2;

type RGB = readonly [number, number, number];

interface Flake { x: number; y: number; vy: number; size: number; phase: number }
interface Streak { x: number; y: number; len: number; life: number; speed: number }
interface Spark { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number }
interface Star { x: number; y: number; tw: number; big: boolean }
interface Meteor { x: number; y: number; life: number; speed: number }

/** 화면 비율 사각형 (UI 배치용) */
export interface RatioRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 화면 비율로 정한 레이아웃. 연의 위치(logic.ts)와 맞물린다. */
export function sceneLayout(W: number, H: number) {
  // 눈꽃마을 연날리기 마당(460×290)을 화면 아래에 붙인다. 마당 좌표 y=0 이 groundTop.
  // 내 캐릭터는 마을에서 연 날리는 사람들이 서는 줄(돌담 위 눈밭)에 선다.
  const groundTop = H - ZONE_H;
  return {
    feetY: groundTop + ZONE_STAND_Y,
    groundTop,
    wallTop: groundTop + ZONE_WALL_Y,
    /** 화면 왼쪽 끝이 마당의 어느 x인지 (계단이 화면 가운데쯤 오게) */
    zoneX: Math.max(0, Math.min(ZONE_W - W, ZONE_STAIRS_X - Math.round(W * 0.55))),
    charX: Math.round(W * 0.12),
    gauge: {
      // 게이지는 반 해상도로 그린 뒤 2배로 붙인다 (예전 도트 크기 그대로)
      x: W - 2 * 24,
      y: Math.round(H * 0.14),
      w: 16,
      h: Math.round((H * 0.6) / 2),
    },
  };
}

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clampN = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const rgb = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** 높이(m)별 하늘색 (위, 아래). 마을 하늘(연보라 파랑)에서 시작해 높을수록 점점 짙어진다 */
const SKY_STOPS: ReadonlyArray<{ m: number; top: RGB; bottom: RGB }> = [
  { m: 0, top: [110, 124, 196], bottom: [141, 146, 207] }, // 마을 뒷산 그림(sky_top) 하늘색과 이어지게
  { m: 200, top: [90, 102, 186], bottom: [126, 136, 206] },
  { m: 400, top: [70, 76, 166], bottom: [112, 112, 192] },
  { m: 600, top: [52, 50, 134], bottom: [132, 96, 170] }, // 노을빛 보라
  { m: 800, top: [30, 28, 88], bottom: [68, 52, 126] },
  { m: 1000, top: [12, 12, 40], bottom: [34, 28, 80] },
];

function skyAt(m: number): { top: RGB; bottom: RGB } {
  const s = SKY_STOPS;
  if (m <= s[0].m) return s[0];
  for (let i = 0; i < s.length - 1; i++) {
    if (m <= s[i + 1].m) {
      const t = (m - s[i].m) / (s[i + 1].m - s[i].m);
      return { top: mixRGB(s[i].top, s[i + 1].top, t), bottom: mixRGB(s[i].bottom, s[i + 1].bottom, t) };
    }
  }
  return s[s.length - 1];
}

/** 마을 팔레트 (눈꽃마을 그림에서 뽑은 색) */
/**
 * 마을 뒷산 그림(sky_top)에서 그림에 붙어 있는 하늘을 투명하게 오려 낸다.
 * 세로줄마다 위에서부터 '산(눈 덮인 봉우리·해)' 픽셀이 6개 이상 이어지는 곳까지를 하늘로 보고 지운다.
 * 산 뒤의 해(노랑·주황 원)와 그 둘레 반짝임 점도 하늘과 함께 지운다. → 우리 하늘(높이마다 색이 바뀜) 위에 산만 얹힌다.
 */
function cutRidgeSky(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  const at = (x: number, y: number) => (y * c.width + x) * 4;
  const isSky = (i: number) => d[i + 2] - d[i] >= 25 && d[i] < 185 && d[i + 1] >= 125;
  // 해와 해빛 빗금: (255,222,160) (255,200,130) (250,186,116) 노랑·주황, (255,238,200) (255,214,196) 옅은 해빛
  const isSun = (i: number) => d[i] >= 245 && d[i + 1] >= 170 && d[i + 2] <= 205;
  const orig = new Uint8ClampedArray(d);
  const tops: number[] = [];
  for (let x = 0; x < c.width; x++) {
    let top = c.height;
    for (let y = 0; y < c.height; y++) {
      let run = 0;
      while (run < 6 && y + run < c.height && !isSky(at(x, y + run)) && !isSun(at(x, y + run))) run++;
      if (run >= 6 || y + run >= c.height) {
        top = y;
        break;
      }
    }
    tops.push(top);
  }
  // 산 윤곽은 매끈하다: 둘레보다 툭 솟은 가는 기둥(해빛 자국)은 둘레 높이로 깎는다
  const raw = [...tops];
  for (let x = 0; x < c.width; x++) {
    const win = raw.slice(Math.max(0, x - 5), x + 6).sort((p, q) => p - q);
    const med = win[Math.floor(win.length / 2)];
    if (raw[x] < med - 5) tops[x] = med;
  }
  for (let x = 0; x < c.width; x++) for (let y = 0; y < tops[x]; y++) d[at(x, y) + 3] = 0;
  // 산비탈에 남은 해빛 빗금은 같은 줄의 가장 가까운 산 색으로 칠한다
  for (let x = 0; x < c.width; x++) {
    for (let y = tops[x]; y < c.height; y++) {
      const i = at(x, y);
      if (d[i + 3] === 0 || !isSun(i)) continue;
      let src = -1;
      for (let k = 1; k <= 16 && src < 0; k++) {
        for (const xx of [x - k, x + k]) {
          if (xx < 0 || xx >= c.width || y < tops[xx]) continue;
          const j = at(xx, y);
          if (d[j + 3] > 0 && !isSun(j) && !isSky(j)) {
            src = j;
            break;
          }
        }
      }
      if (src < 0) d[i + 3] = 0;
      else for (let q = 0; q < 3; q++) d[i + q] = d[src + q];
    }
  }
  fillSunValley(d, orig, c.width, c.height, tops, isSky);
  g.putImageData(data, 0, 0);
  return c;
}

/**
 * 해가 있던 자리는 양옆 산의 비탈이 해에 가려져 있었다. 해를 지운 뒤 생긴 네모난 빈칸을
 * 왼쪽 산의 오른쪽 비탈과 오른쪽 산의 왼쪽 비탈을 그 기울기대로 이어 그려 골짜기로 채운다.
 * 윤곽선 → 눈 띠 → 산 몸통(같은 줄의 양옆 산 색) 순서로, 늘이거나 복사해 붙이지 않고 한 줄씩 칠한다.
 */
function fillSunValley(
  d: Uint8ClampedArray,
  orig: Uint8ClampedArray,
  w: number,
  h: number,
  tops: number[],
  isSky: (i: number) => boolean,
) {
  const at = (x: number, y: number) => (y * w + x) * 4;
  // 해 원반(진한 노랑·주황)과 그 앞을 지나던 분홍 구름이 있던 가로 범위 (지우기 전 그림에서 잰다)
  const isDisk = (i: number) => orig[i] >= 245 && orig[i + 1] >= 170 && orig[i + 2] <= 175;
  const isCloud = (i: number) =>
    (orig[i] === 255 && orig[i + 1] === 238 && orig[i + 2] === 238) ||
    (orig[i] === 252 && orig[i + 1] === 224 && orig[i + 2] === 226) ||
    (orig[i] === 236 && orig[i + 1] === 176 && orig[i + 2] === 196);
  let x0 = w;
  let x1 = -1;
  let y0 = h;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (isDisk(at(x, y))) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        break;
      }
    }
  }
  if (x1 < 0) return;
  const hasCloud = (x: number) => {
    for (let y = y0; y < h; y++) if (isCloud(at(x, y))) return true;
    return false;
  };
  while (x0 > 8 && hasCloud(x0 - 1)) x0--;
  while (x1 < w - 9 && hasCloud(x1 + 1)) x1++;
  const L = Math.max(8, x0 - 2);
  const R = Math.min(w - 9, x1 + 2);
  // 오른쪽 산의 드러난 왼쪽 비탈 기울기를 재서, 왼쪽 산도 같은 기울기로 내려오게 한다 (산 둘이 마주 보는 V자 골짜기)
  const slope = clampN((tops[R] - tops[Math.min(w - 1, R + 12)]) / 12, 0.55, 0.9);
  const color = (x: number, y: number): [number, number, number] => {
    const i = at(x, y);
    return [d[i], d[i + 1], d[i + 2]];
  };
  const outline = color(L, tops[L]);
  const snow = color(L, Math.min(h - 1, tops[L] + 2));
  // 산 몸통 색: 양옆 산 안쪽의 같은 높이 색을 가져와 가로로 섞는다 (위아래·좌우 그라데이션이 끊기지 않게)
  const isBody = (i: number) => d[i + 3] > 0 && !isSky(i) && d[i + 2] > 150 && Math.abs(d[i] - d[i + 2]) < 70;
  const sample = (y: number, from: number, dir: -1 | 1): [number, number, number] | null => {
    for (let k = 0; k < 30; k++) {
      const xx = from + dir * k;
      if (xx < 0 || xx >= w) break;
      const yy = Math.min(h - 1, Math.max(y, tops[xx] + 6));
      if (isBody(at(xx, yy))) return color(xx, yy);
    }
    return null;
  };
  for (let x = L + 1; x < R; x++) {
    const top = Math.round(Math.min(tops[L] + slope * (x - L), tops[R] + slope * (R - x)));
    tops[x] = top;
    const t = (x - L) / (R - L);
    for (let y = 0; y < h; y++) {
      const i = at(x, y);
      if (y < top) {
        d[i + 3] = 0;
        continue;
      }
      const depth = y - top;
      let col: [number, number, number];
      if (depth === 0) col = outline;
      else if (depth <= 3 + ((x * 7) % 3 === 0 ? 1 : 0)) col = snow;
      else {
        const cl = sample(y, L - 3, -1);
        const cr = sample(y, R + 3, 1);
        const p = cl ?? cr ?? snow;
        const q = cr ?? p;
        col = [0, 1, 2].map((k) => Math.round(p[k] + (q[k] - p[k]) * t)) as [number, number, number];
      }
      d[i] = col[0];
      d[i + 1] = col[1];
      d[i + 2] = col[2];
      d[i + 3] = 255;
    }
  }
}

const V = {
  snow: '#f6eff7',
  snowShade: '#ddd2ec',
  snowDeep: '#c9bde2',
  peak: '#ab9cd9',
  peakShade: '#9786c9',
  peakGlow: '#f1cfe3',
  cloud: '#fff7fb',
  cloudShade: '#e6d8f0',
  cloudSwirl: '#c9b4e4',
  string: '#6a4a5a',
  moon: '#fff1c2',
  moonGlow: 'rgba(255,240,190,0.18)',
  // 달 표면의 크레이터처럼 보이는 회색 (토끼·절구도 이 색으로 달에 새겨진 그림자처럼)
  crater: '#bdb7a6',
  craterDeep: '#a29c8c',
  craterRim: '#e3dcc3',
  planet: '#f4a6bd',
  planetShade: '#d77c9c',
  ring: '#f5d049',
  galaxy: 'rgba(214,196,255,0.10)',
} as const;

type LayerName = 'peaks' | 'ridge' | 'hall' | 'houses' | 'front';

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private W = LOGICAL_WIDTH;
  private H = 560;
  private layers: Partial<Record<LayerName, HTMLCanvasElement>> = {};
  private cheer: { x: number; y: number; line: string } | null = null;
  private art: VillageImages;
  private zone: KiteZoneArt;
  private animal: AnimalFrames;
  private animalId: AnimalId;
  private kiteSprite: HTMLCanvasElement;
  private kiteTail: KiteTail;
  private ghostKites = buildGhostKiteSprites();
  private gaugeCanvas = document.createElement('canvas');
  private flakes: Flake[] = [];
  private streaks: Streak[] = [];
  private skyClouds = buildSkyClouds();
  private magpieFrames = buildMagpie();
  private magpies = buildMagpies();
  private lanternImgs = loadLanterns();
  private lanterns = buildLanterns();
  private sparks: Spark[] = [];
  private stars: Star[] = [];
  private meteors: Meteor[] = [];
  private lastClock = 0;
  private ridgeCut: HTMLCanvasElement | null = null;
  private moonCanvas = document.createElement('canvas');
  /** 연이 카메라보다 높거나 낮은 만큼 화면에서 위아래로 비켜 그린 양 (px) */
  private kiteLag = 0;
  /** 마지막으로 그린 연 위치 (px) */
  private lastKite = { x: 0, y: 0 };
  /** 클리어가 시작된 순간 화면의 연 위치 (px) */
  private clearKite0: { x: number; y: number } | null = null;
  readonly camera = new Camera();

  constructor(
    private canvas: HTMLCanvasElement,
    animal: AnimalId,
    kite: KiteLook,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.art = loadVillageImages(() => this.buildLayers());
    this.zone = loadKiteZone(() => this.buildLayers());
    this.animalId = animal;
    this.animal = loadAnimal(animal);
    this.kiteSprite = kite.sprite;
    this.kiteTail = kite.tail;
    moonImages();
  }

  /** 새 판: 연출용 입자·클리어 상태를 모두 비운다 (재시작 때 이전 판 효과가 남지 않게) */
  reset() {
    this.sparks = [];
    this.meteors = [];
    this.streaks = [];
    this.clearKite0 = null;
    this.kiteLag = 0;
    this.camera.alt = 0;
  }

  /**
   * 화면 위 UI가 피해야 할 곳 (화면 비율): 연(흔들리는 범위 포함), 달(+달토끼), 게이지.
   * 이벤트 안내 카드가 연·달을 가리지 않는 자리를 고를 때 쓴다.
   */
  uiLayout(): { kite: RatioRect; moon: RatioRect | null; gauge: RatioRect } {
    const { W, H } = this;
    const k = this.lastKite;
    const kite = { x0: (k.x - 28) / W, y0: (k.y - 30) / H, x1: (k.x + 28) / W, y1: (k.y + 44) / H };
    let moon: RatioRect | null = null;
    const m = this.camera.alt;
    if (m >= MOON_APPEAR) {
      const mo = moonAt(m, H);
      const rr = MOON_ART.r + 6;
      // 달빛(테두리 빛)까지 피한다
      const gr = rr + 16;
      if (mo.y + gr > 0 && mo.y - gr < H) moon = { x0: (mo.x - gr) / W, y0: (mo.y - gr - 10) / H, x1: (mo.x + gr) / W, y1: (mo.y + gr) / H };
    }
    const g = sceneLayout(W, H).gauge;
    const gauge = { x0: (g.x - 26) / W, y0: (g.y - 44) / H, x1: 1, y1: (g.y + g.h * S + 8) / H };
    return { kite, moon, gauge };
  }

  /** 내 동물이 바뀌었을 때 (시작 화면에서 고르기) */
  setAnimal(id: AnimalId) {
    if (id === this.animalId) return;
    this.animalId = id;
    this.animal = loadAnimal(id);
  }

  /** 시작 화면에서 고른 연 */
  setKite(kite: KiteLook) {
    this.kiteSprite = kite.sprite;
    this.kiteTail = kite.tail;
  }

  /** 컨테이너 비율에 맞춰 논리 해상도를 정한다 (가로 고정, 세로 가변) */
  resize(cssW: number, cssH: number) {
    const H = Math.max(440, Math.min(820, Math.round((LOGICAL_WIDTH * cssH) / Math.max(1, cssW))));
    if (H === this.H && this.layers.front) return;
    this.H = H;
    this.canvas.width = this.W;
    this.canvas.height = H;
    this.ctx.imageSmoothingEnabled = false;
    this.buildLayers();
    this.seedParticles();
  }

  /** 반짝임 효과 (화면 비율 좌표) */
  burst(fx: number, fy: number, kind: 'good' | 'perfect' | 'combo' | 'star') {
    const x = fx * this.W;
    const y = fy * this.H;
    const n = kind === 'good' ? 10 : kind === 'perfect' ? 18 : kind === 'star' ? 30 : 26;
    const colors = kind === 'star' ? ['#fff8d0', '#c9e4ff', '#e7d4ff'] : [P.sparkle, P.snow, P.yellow];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 28 + Math.random() * (kind === 'combo' || kind === 'star' ? 70 : 46);
      this.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 12, life: 0.7 + Math.random() * 0.4, color: colors[i % 3], size: i % 4 === 0 ? 2 : 1 });
    }
  }

  /** 지금 화면에 그려진 연 자리에서 반짝 */
  burstAtKite(sim: Sim, kind: 'good' | 'perfect' | 'combo' | 'star') {
    const p = this.kiteScreen(sim);
    this.burst(p.x, p.y, kind);
  }

  private seedParticles() {
    const { W, H } = this;
    this.flakes = Array.from({ length: 90 }, (_, i) => ({
      x: hash(i) * W,
      y: hash(i + 99) * H,
      vy: 16 + hash(i + 7) * 26,
      size: hash(i + 3) > 0.8 ? 2 : 1,
      phase: hash(i + 5) * Math.PI * 2,
    }));
    this.stars = Array.from({ length: 110 }, (_, i) => ({
      x: Math.round(hash(i + 900) * W),
      y: Math.round(hash(i + 950) * H),
      tw: hash(i + 990) * Math.PI * 2,
      big: hash(i + 1010) > 0.88,
    }));
    this.streaks = [];
    this.sparks = [];
    this.meteors = [];
  }

  // ───────── 배경 레이어 (마을 그림 + 먼 산봉우리, 크기가 바뀌거나 그림을 다 불러오면 다시 그림) ─────────

  private newLayer(): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas');
    c.width = this.W;
    c.height = this.H;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    return [c, g];
  }

  private buildLayers() {
    const { W, H, art } = this;
    if (!this.canvas.width) return;
    const L = sceneLayout(W, H);

    // 해 뜨는 뒷산 (마을 sky_top 그림): 해가 화면 오른쪽에 오도록 잘라 쓰고, 아래는 산 밑동 색으로 채운다
    // 그림에 붙은 하늘은 오려 내고(cutRidgeSky), 산 아래는 산 밑동 색으로 화면 끝까지 채운다 (세로 줄무늬 없이)
    const [ridge, rg] = this.newLayer();
    if (ready(art.ridge)) {
      this.ridgeCut ??= cutRidgeSky(art.ridge);
      const sx = 470;
      const rh = art.ridge.naturalHeight;
      const ry = Math.round(H * 0.5) - rh;
      rg.drawImage(this.ridgeCut, sx, 0, W, rh, 0, ry, W, rh);
      // 산 밑동은 구름에 잠긴다: 몽실한 구름 띠로 이음매를 덮고, 그 아래는 구름색으로 끝까지
      const base = ry + rh - 6;
      for (let i = -1; i < W / 22 + 1; i++) {
        const rr = 9 + Math.round(hash(i + 400) * 7);
        const cx = i * 22 + Math.round(hash(i + 410) * 8);
        const cy = base + Math.round(hash(i + 420) * 4);
        for (let yy = -rr; yy <= 0; yy++) {
          const hw = Math.round(Math.sqrt(rr * rr - yy * yy));
          rg.fillStyle = yy > -3 ? V.cloud : yy > -5 ? V.cloudShade : V.cloud;
          rg.fillRect(cx - hw, cy + yy, hw * 2, 1);
        }
      }
      rg.fillStyle = V.cloud;
      rg.fillRect(0, base, W, H);
    }

    // 가까운 풍경은 마을 연날리기 마당 하나에 다 들어 있다 (hall·houses 레이어는 비워 둔다)
    const [hall] = this.newLayer();
    const [houses] = this.newLayer();

    // 연날리기 마당: 마을과 똑같은 배치로 합성한 그림을 화면 아래에 붙인다
    const [front, g] = this.newLayer();
    const zone = composeKiteZone(this.zone);
    g.drawImage(zone, L.zoneX, 0, W, zone.height, 0, L.groundTop - TOP_PAD, W, zone.height);
    g.fillStyle = V.snowShade;
    for (let i = 0; i < 6; i++) g.fillRect(L.charX - 20 + i * 11, L.feetY + 3 + (i % 2) * 3, 3, 2); // 발자국

    this.layers = { ridge, hall, houses, front };
  }

  // ───────── 프레임 그리기 ─────────

  draw(sim: Sim, ghosts: readonly Ghost[] = []) {
    const { W, H } = this;
    if (!this.layers.front) return;
    const dt = Math.max(0, Math.min(0.05, sim.clock - this.lastClock));
    this.lastClock = sim.clock;
    this.camera.update(sim, dt);
    const m = this.camera.alt;
    const clear = this.clearFrame(sim, m);
    // 클리어 뒤 우주 풍경은 화면이 조금 더 올라가서 보인다 (기록 높이는 1000m 그대로)
    const view = m + (clear ? clear.rise : 0);
    const offset = (f: number) => Math.round(((view * SCREENS_PER_100M) / 100) * H * f);
    const L = sceneLayout(W, H);

    // 뒤에서 앞으로: 하늘 → 별·우주 → 달 → 햇살 → 구름 → 마을(뒷산+마당, 같이 아래로) → 까치·풍등
    this.drawSky(view);
    this.drawStars(view, sim);
    this.drawSpace(view, dt, sim, clear);
    this.drawMoon(view, sim.clock, clear);
    this.drawSunRays(view, sim.clock);
    this.drawSkyClouds(view, sim.clock);
    const frontOff = offset(PARALLAX.front);
    this.drawLayer('ridge', frontOff);
    this.drawLayer('front', frontOff);
    // 마을처럼 옆에서 연을 날리는 호랑이·용·토끼
    const zoneTop = L.groundTop + frontOff;
    if (zoneTop - 60 < H && this.zone) drawKiteFlyers(this.ctx, this.zone, -L.zoneX, zoneTop, sim.clock * 1000);

    // 내 캐릭터 (마을 동물) + 얼레
    const charTop = L.feetY - 32 + frontOff;
    const hand = cryTime(sim) >= 0 ? { x: L.charX + 36, y: charTop + 28 } : { x: L.charX + 26, y: charTop + 18 };
    if (charTop < H) this.drawPlayer(sim, L.charX, charTop);
    this.drawMagpies(view, sim.clock);
    this.drawLanterns(view, sim.clock);
    this.drawCheers(sim, L, frontOff);

    // 고도가 오르내리면 연이 먼저 움직이고 배경(카메라)이 뒤따라온다:
    // 카메라보다 높이 있으면 화면에서 그만큼 위에, 낮으면 아래에 그린다 (PERFECT로 20m 쑥 → 연이 위로 쑥)
    this.kiteLag = this.lagFor(sim, m);
    const flying = sim.phase === 'step2' || sim.phase === 'crash' || sim.phase === 'launch' || sim.phase === 'timeup' || sim.phase === 'clear';
    if (ghosts.length && flying) this.drawGhosts(ghosts, m);

    const kx = clear ? clear.kite.x : Math.round(sim.kite.x * W);
    const ky = clear ? clear.kite.y : Math.round(sim.kite.y * H + this.kiteLag);
    const kRot = clear ? clear.kite.rot : sim.kite.rot;
    const kScale = clear ? clear.kite.scale : 1;
    if (!clear || clear.kite.visible) {
      this.lastKite = { x: kx, y: ky };
      this.drawString(sim, hand, kx, ky, kScale, clear);
      this.drawRibbons(sim, kx, ky, kScale, kRot);
      this.drawKite(kx, ky, kRot, kScale);
    }
    // 연을 쥔·안은 토끼 앞발은 연 위에 그린다 (손이 줄·연을 감싸 쥔다)
    if (clear) for (const p of clear.paws) drawRabbitPaw(this.ctx, p.x, p.y, true);

    this.drawSnow(dt, sim, view);
    this.drawWind(dt, sim, view);
    this.drawSparks(dt, sim.paused);
    if (sim.phase === 'step2' || sim.phase === 'crash' || sim.phase === 'timeup') this.drawGauge(sim, L.gauge);
    if (clear) this.drawClearOverlay(clear, sim.clock);
  }

  /** 클리어 연출 중(또는 클리어 후 결과 화면)이면 그 장면. 시작 순간 화면의 연 자리를 기억해 거기서부터 이어 간다. */
  private clearFrame(sim: Sim, m: number): ClearFrame | null {
    const inClear = sim.phase === 'clear' || (sim.phase === 'result' && sim.endReason === 'clear');
    if (!inClear) {
      this.clearKite0 = null;
      return null;
    }
    if (!this.clearKite0) {
      this.clearKite0 = { x: Math.round(sim.kite.x * this.W), y: Math.round(sim.kite.y * this.H + this.lagFor(sim, m)) };
    }
    const t = sim.phase === 'clear' ? sim.phaseTime : CLEAR_SCENE.END;
    return clearScene(t, this.H, this.clearKite0, sim.clock);
  }

  /** 연과 카메라의 높이 차 → 화면 px (위로는 넉넉히, 아래로는 조금만) */
  private lagFor(sim: Sim, cameraAlt: number): number {
    const flying = sim.phase === 'step2' || sim.phase === 'crash' || sim.phase === 'timeup' || sim.phase === 'clear';
    if (!flying) return 0;
    const H = this.H;
    const lag = (cameraAlt - sim.altitude) * ((H * SCREENS_PER_100M) / 100);
    return Math.round(clampN(lag, -H * 0.16, H * 0.1));
  }

  /** 지금 화면에 그려진 연 위치 (화면 비율) — 반짝임 효과를 연 자리에 터뜨릴 때 */
  kiteScreen(_sim: Sim): { x: number; y: number } {
    return { x: this.lastKite.x / this.W, y: this.lastKite.y / this.H };
  }

  private drawLayer(name: LayerName, off: number) {
    const layer = this.layers[name];
    if (layer && off < this.H) this.ctx.drawImage(layer, 0, off);
  }

  private drawPlayer(sim: Sim, x: number, top: number) {
    const { ctx, art } = this;
    const cry = cryTime(sim);
    if (cry >= 0) {
      // 얼레는 손에서 놓쳐 발 앞 땅바닥에 (눈물이 가려지지 않게 먼저 그린다)
      if (ready(art.reel)) ctx.drawImage(art.reel, x + 31, top + 32 - art.reel.height);
      this.drawCrying(x, top, cry);
      return;
    }
    // 연을 띄우는 동안에는 제자리 달리기, 평소엔 서 있기
    const running = sim.phase === 'step1' || sim.phase === 'launch' || sim.phase === 'countdown';
    this.drawMe(running ? 1 + (Math.floor(sim.clock * 8) % 4) : 0, x, top);
    if (ready(art.reel)) ctx.drawImage(art.reel, x + 22, top + 16);
  }

  /** 오른쪽을 보는 내 캐릭터. frame: 0 서기 · 1~4 걷기. 마을에서 입은 옷까지 그대로 (넘겨받은 그림이 없으면 기본 동물) */
  private drawMe(frame: number, x: number, y: number) {
    const mine = myLook(this.animalId);
    if (mine) {
      drawLook(this.ctx, mine, 2, frame, x, y);
      return;
    }
    const im = frame ? this.animal.walk[frame - 1] : this.animal.idle;
    if (ready(im)) this.ctx.drawImage(im, x, y);
  }

  /** 옷 입은 모습에서: 머리 위로 솟은 높이(모자 등)와, 눈이 안경·탈 등에 가려졌는지 (한 번만 잰다) */
  private lookInfo = new WeakMap<MyLook, { rise: number; eyeHidden: boolean }>();
  private measureLook(): { rise: number; eyeHidden: boolean } {
    const mine = myLook(this.animalId);
    const base = this.animal.idle;
    if (!mine || !ready(base)) return { rise: 0, eyeHidden: false };
    let r = this.lookInfo.get(mine);
    if (!r) {
      const px = (paint: (g: CanvasRenderingContext2D) => void) => {
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 32 + mine.oy;
        const g = c.getContext('2d')!;
        paint(g);
        return g.getImageData(0, 0, c.width, c.height).data;
      };
      const a = px((g) => drawLook(g, mine, 2, 0, 0, mine.oy));
      const b = px((g) => g.drawImage(base, 0, mine.oy));
      const top = (d: Uint8ClampedArray) => {
        for (let i = 3; i < d.length; i += 4) if (d[i] > 200) return Math.floor(i / 4 / 32);
        return 0;
      };
      const eye = CRY_EYES[this.animalId];
      let diff = 0;
      for (let ey = 0; ey < 3; ey++)
        for (let ex = 0; ex < 2; ex++) {
          const i = ((mine.oy + eye.y + ey) * 32 + eye.x + ex) * 4;
          if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) diff++;
        }
      r = { rise: Math.max(0, top(b) - top(a)), eyeHidden: diff > 0 };
      this.lookInfo.set(mine, r);
    }
    return r;
  }

  /** 'ㅠㅠ' 말풍선: 흰 풍선 안에 파란 ㅠ 두 개, 눈물 부분이 아래로 늘어났다 줄었다 */
  private drawCryBubble(x: number, y: number, t: number) {
    const { ctx } = this;
    const w = 19;
    const h = 11;
    ctx.fillStyle = '#2e1d14';
    ctx.fillRect(x + 1, y, w - 2, 1);
    ctx.fillRect(x + 1, y + h - 1, w - 2, 1);
    ctx.fillRect(x, y + 1, 1, h - 2);
    ctx.fillRect(x + w - 1, y + 1, 1, h - 2);
    ctx.fillRect(x + 3, y + h, 3, 1);
    ctx.fillRect(x + 3, y + h + 1, 1, 1);
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillRect(x + 4, y + h - 1, 2, 1);
    const drip = Math.floor(t * 3) % 2;
    for (const gx of [x + 3, x + 11]) {
      ctx.fillStyle = '#2e1d14';
      ctx.fillRect(gx, y + 3, 5, 1);
      ctx.fillStyle = CRY_TEAR;
      ctx.fillRect(gx + 1, y + 4, 1, 3 + drip);
      ctx.fillRect(gx + 3, y + 4, 1, 3 + (1 - drip));
    }
  }

  /**
   * 연 띄우기 실패: 내 캐릭터가 엉엉 운다.
   * 어깨가 들썩이고(1px 위아래), 눈을 질끈 감고, 눈물 줄기가 볼을 타고 흐르며
   * 눈물방울이 앞뒤로 톡톡 튀어 발밑에 작은 웅덩이가 생긴다.
   */
  private drawCrying(x: number, top: number, t: number) {
    const { ctx } = this;
    const eye = CRY_EYES[this.animalId];
    // 흐느낌: 1.1초마다 0.7초 동안 들썩
    const sobbing = t % 1.1 < 0.7;
    const dy = sobbing && Math.floor(t * 9) % 2 === 1 ? -1 : 0;
    const y0 = top + dy;
    const { rise, eyeHidden } = this.measureLook();
    this.drawMe(0, x, y0);
    const ex = x + eye.x;
    const ey = y0 + eye.y;
    // 눈 감기: 동그란 눈을 지우고 눈꼬리가 처진 감은 눈
    // (선글라스·안대·탈로 눈이 가려져 있으면 그 위에 덧그리지 않고 눈물만)
    if (!eyeHidden) {
      ctx.fillStyle = eye.skin;
      ctx.fillRect(ex, ey, 2, 3);
      ctx.fillStyle = '#3b2418';
      ctx.fillRect(ex - 1, ey + 2, 1, 1);
      ctx.fillRect(ex, ey + 1, 2, 1);
    }
    // 볼을 타고 흐르는 눈물 줄기 (점점 길어진다)
    const len = Math.min(5, 1 + Math.floor(t * 4));
    const wob = Math.floor(t * 6) % 2;
    ctx.fillStyle = CRY_TEAR;
    ctx.fillRect(ex, ey + 3, 2, len);
    ctx.fillRect(ex + (wob ? 1 : 0), ey + 3 + len, 2, 2);
    ctx.fillStyle = CRY_TEAR_HI;
    ctx.fillRect(ex, ey + 3 + ((Math.floor(t * 10) % Math.max(1, len))), 1, 1);
    // 튀는 눈물방울: 0.16초마다 하나, 앞뒤 번갈아 포물선
    const feet = top + 31;
    const gap = 0.16;
    const first = Math.max(0, Math.floor((t - 1.2) / gap));
    for (let k = first; k * gap <= t; k++) {
      const age = t - k * gap;
      const vx = (k % 2 ? 1 : -0.7) * (16 + (k * 7) % 12);
      const vy = -26 - ((k * 5) % 10);
      const px = Math.round(ex + 1 + vx * age);
      const py = Math.round(ey + 2 + vy * age + 70 * age * age);
      if (py > feet) continue;
      ctx.fillStyle = CRY_TEAR;
      ctx.fillRect(px, py, 2, 2);
      ctx.fillRect(px, py + 2, 1, 1);
      ctx.fillStyle = CRY_TEAR_HI;
      ctx.fillRect(px, py, 1, 1);
    }
    // 머리 위 'ㅠㅠ' 말풍선 (들썩임에 맞춰 살짝 흔들린다)
    this.drawCryBubble(x + 14, y0 - 15 - rise + (sobbing ? 0 : -1), t);
    // 발밑 눈물 웅덩이
    const pw = Math.min(16, Math.floor(t * 5));
    if (pw >= 2) {
      const cx = x + 18;
      ctx.fillStyle = 'rgba(111,198,242,0.75)';
      ctx.fillRect(cx - (pw >> 1), feet + 1, pw, 1);
      ctx.fillRect(cx - (pw >> 1) + 1, feet + 2, Math.max(0, pw - 2), 1);
      ctx.fillStyle = CRY_TEAR_HI;
      ctx.fillRect(cx - (pw >> 1) + 2, feet + 1, Math.min(3, pw - 2), 1);
    }
  }

  private drawSky(m: number) {
    const { ctx, W, H } = this;
    const { top, bottom } = skyAt(m);
    const bands = 18;
    for (let i = 0; i < bands; i++) {
      const y0 = Math.floor((i / bands) * H * 0.9);
      const y1 = i === bands - 1 ? H : Math.floor(((i + 1) / bands) * H * 0.9);
      ctx.fillStyle = rgb(mixRGB(top, bottom, i / (bands - 1)));
      ctx.fillRect(0, y0, W, y1 - y0);
      if (i < bands - 1) {
        ctx.fillStyle = rgb(mixRGB(top, bottom, (i + 1) / (bands - 1)));
        for (let x = 0; x < W; x += 2) ctx.fillRect(x + (y1 % 2), y1 - 1, 1, 1);
      }
    }
  }

  /** 560m부터 별이 하나둘 뜨고, 높이 오를수록 많아지며 반짝인다 */
  private drawStars(m: number, sim: Sim) {
    const a = clamp01((m - 560) / 300);
    if (a <= 0) return;
    const { ctx } = this;
    // 우주(880m~)엔 별이 더 많고 또렷하다
    const shown = Math.round(this.stars.length * (0.35 + 0.65 * a));
    for (let i = 0; i < shown; i++) {
      const s = this.stars[i];
      const tw = 0.55 + 0.45 * Math.sin(sim.clock * (1.6 + (i % 5) * 0.4) + s.tw);
      const ox = 0;
      const oy = 0;
      ctx.fillStyle = `rgba(255,250,235,${(a * tw).toFixed(2)})`;
      ctx.fillRect(s.x + ox, s.y + oy, 1, 1);
      if (s.big && tw > 0.8) {
        ctx.fillRect(s.x + ox - 1, s.y + oy, 3, 1);
        ctx.fillRect(s.x + ox, s.y + oy - 1, 1, 3);
      }
    }
  }

  /**
   * 우주 풍경. 650m부터 별똥별이 가끔, 860m부터는 밤하늘과 확실히 다른 우주:
   * 은하수 띠, 고리 행성·파란 행성, 천천히 지나가는 인공위성, 잦은 별똥별.
   * 우주 이벤트 연출: 무중력 = 연 둘레에 떠다니는 방울.
   */
  private drawSpace(m: number, dt: number, sim: Sim, clear: ClearFrame | null) {
    const { ctx, W, H } = this;
    const paused = sim.paused;
    const night = clamp01((m - 650) / 150);
    const deep = Math.max(clamp01((m - 860) / 40), clear ? 1 : 0);
    const L = sceneLayout(W, H);
    const safeRight = L.gauge.x - 30; // 게이지(오른쪽) 앞으로는 아무것도 지나가지 않게
    if (deep > 0) {
      ctx.globalAlpha = deep;
      // 은하수: 비스듬히 흐르는 옅은 별 띠 (높이에 따라 천천히 아래로)
      const drift = ((m - 860) * 0.5) % H;
      for (let i = 0; i < 260; i++) {
        const t = hash(i + 2000);
        const spread = (hash(i + 2100) - 0.5) * (30 + 34 * hash(i + 2200));
        const x = Math.round(-20 + t * (W + 40) + spread * 0.5);
        const y = Math.round((((H * 0.75 - t * H * 0.6 + spread + drift) % H) + H) % H);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(236,224,255,0.45)' : 'rgba(214,196,255,0.2)';
        ctx.fillRect(x, y, i % 7 === 0 ? 2 : 1, 1);
      }
      // 고리 행성 (왼쪽 아래 멀리) — 아주 천천히 내려간다
      const py = this.skyY(m, 900, 0.18) + Math.round(H * 0.28);
      const px = Math.round(W * 0.14);
      if (py > -40 && py < H + 40) {
        for (let dy = -12; dy <= 12; dy++) {
          const hw = Math.round(Math.sqrt(144 - dy * dy));
          ctx.fillStyle = dy > 4 ? V.planetShade : dy < -7 ? '#f8c4d3' : V.planet;
          ctx.fillRect(px - hw, py + dy, hw * 2 + 1, 1);
        }
        ctx.fillStyle = V.ring;
        ctx.fillRect(px - 22, py + 1, 45, 2);
        ctx.fillStyle = '#c99a2e';
        ctx.fillRect(px - 22, py + 3, 8, 1);
        ctx.fillRect(px + 14, py - 1, 8, 1);
      }
      // 작은 파란 행성 (게이지를 피해 가운데 오른쪽)
      const qx = Math.round(W * 0.6);
      const qy = this.skyY(m, 960, 0.12) - Math.round(H * 0.18);
      if (qy > -10 && qy < H + 10) {
        for (let dy = -6; dy <= 6; dy++) {
          const hw = Math.round(Math.sqrt(36 - dy * dy));
          ctx.fillStyle = dy > 2 ? '#6fb8d0' : dy < -3 ? '#c8f0fa' : '#a0e0f0';
          ctx.fillRect(qx - hw, qy + dy, hw * 2 + 1, 1);
        }
      }
      // 인공위성: 화면 왼쪽에서 오른쪽으로 천천히 (태양전지판 + 깜빡이는 불빛)
      const st = ((sim.clock * 9) % (safeRight + 60)) - 30;
      const sy = Math.round(H * 0.12 + Math.sin(sim.clock * 0.3) * 6);
      ctx.fillStyle = '#5d7bb0';
      ctx.fillRect(Math.round(st) - 9, sy - 2, 6, 5);
      ctx.fillRect(Math.round(st) + 4, sy - 2, 6, 5);
      ctx.fillStyle = '#9ec9f0';
      ctx.fillRect(Math.round(st) - 8, sy - 1, 4, 1);
      ctx.fillRect(Math.round(st) + 5, sy - 1, 4, 1);
      ctx.fillStyle = '#d8d4e0';
      ctx.fillRect(Math.round(st) - 3, sy - 1, 7, 3);
      ctx.fillRect(Math.round(st) - 1, sy - 3, 1, 2);
      if (Math.floor(sim.clock * 2) % 2 === 0) {
        ctx.fillStyle = '#ff6b6b';
        ctx.fillRect(Math.round(st) - 1, sy - 4, 1, 1);
      }
      ctx.globalAlpha = 1;
    }

    // ── 우주 이벤트 연출 ──
    const sp = sim.phase === 'step2' && sim.altitude >= SPACE.FROM - 20 ? sim.space : null;
    const ramp = sp ? spaceRamp(sp) : 0;
    // 무중력: 연 둘레에 작은 방울이 천천히 떠오른다
    if (sp?.kind === 'zeroG' && ramp > 0) {
      for (let i = 0; i < 7; i++) {
        const t = (sim.clock * 0.18 + i / 7) % 1;
        const bx = Math.round(this.lastKite.x - 40 + ((i * 37) % 80) + Math.sin(sim.clock + i) * 4);
        const by = Math.round(this.lastKite.y + 50 - t * 110);
        ctx.fillStyle = `rgba(200,230,255,${(0.55 * Math.sin(t * Math.PI) * ramp).toFixed(2)})`;
        ctx.fillRect(bx, by, 3, 3);
        ctx.fillStyle = `rgba(255,255,255,${(0.7 * Math.sin(t * Math.PI) * ramp).toFixed(2)})`;
        ctx.fillRect(bx, by, 1, 1);
      }
    }

    // 별똥별
    if (night <= 0 && deep <= 0) {
      this.meteors = [];
      return;
    }
    const rate = 0.25 + 0.75 * night + deep * 1.6;
    if (!paused && Math.random() < rate * dt) {
      this.meteors.push({ x: W * (0.3 + Math.random() * 0.6), y: Math.random() * H * 0.5, life: 1, speed: 110 + Math.random() * 70 });
    }
    for (const s of this.meteors) {
      if (!paused) {
        s.x -= s.speed * dt;
        s.y += s.speed * 0.5 * dt;
        s.life -= dt * 1.4;
      }
      const a = Math.max(0, s.life) * Math.max(night, deep);
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = `rgba(255,250,230,${(a * (1 - i / 9)).toFixed(2)})`;
        ctx.fillRect(Math.round(s.x + i * 2), Math.round(s.y - i), i === 0 ? 2 : 1, 1);
      }
    }
    this.meteors = this.meteors.filter((s) => s.life > 0);
  }

  /**
   * 달과 달토끼. 780m 즈음 화면 위에서 내려오기 시작해 1000m에 화면 왼쪽 위(연을 가리지 않는 자리)에 닿는다.
   * 연이 달에 가까워지면 달토끼가 떡방아를 멈추고 연을 바라본 뒤 손을 흔들고, 클리어 때 날아온 연을 잡는다.
   * 달·토끼는 1배로 그린 뒤 배율 1로 붙인다 (도트가 흐려지지 않게).
   */
  private drawMoon(m: number, clock: number, clear: ClearFrame | null = null) {
    const { ctx, H } = this;
    if (m < MOON_APPEAR) return;
    const moon = moonAt(m, H);
    const r = MOON.r;
    if (moon.y + r + 40 < 0 || moon.y - r - 40 > H) return;
    const { x: cx, y: cy } = moon;

    // 달빛: 겹겹이 옅어지는 둥근 빛
    const glow = 0.5 + 0.5 * clamp01((m - 800) / 80);
    const breathe = 0.85 + 0.15 * Math.sin(clock * 2.2);
    for (const [extra, alpha] of [[26, 0.045], [17, 0.07], [9, 0.1]] as const) {
      const rr = r + extra;
      ctx.fillStyle = `rgba(255,240,190,${(alpha * (0.6 + glow) * breathe).toFixed(3)})`;
      for (let dy = -rr; dy <= rr; dy += 2) {
        const hw = Math.round(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
        ctx.fillRect(cx - hw, cy + dy, hw * 2, 2);
      }
    }

    const size = moonCanvasSize();
    const mc = this.moonCanvas;
    if (mc.width !== size) {
      mc.width = size;
      mc.height = size;
    }
    const g = mc.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, size, size);
    const c = MOON_ART.r + 1 + MOON_PAD;
    drawMoonDisc(g, c);
    drawRabbitScene(g, c, clear ? clear.pose : rabbitPoseAt(m, clock));
    ctx.drawImage(mc, cx - c, cy - c);
  }

  /** 화면 반짝임 + 클리어 별빛 (문구는 화면 위 UI가 띄운다) */
  private drawClearOverlay(f: ClearFrame, clock: number) {
    const { ctx, W, H } = this;
    if (f.flash > 0) {
      ctx.fillStyle = `rgba(255,248,220,${(f.flash * 0.55).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (f.starburst <= 0) return;
    // 별빛이 가운데에서 퍼진다: 둥근 빛 + 사방으로 뻗는 별 줄기 + 반짝이는 별가루
    const cx = Math.round(f.burstAt.x);
    const cy = Math.round(f.burstAt.y);
    const t = f.starburst;
    const ease = 1 - Math.pow(1 - t, 3);
    const rad = 10 + ease * 120;
    const fade = t < 1 ? 1 : 0.6 + 0.4 * Math.sin(clock * 2);
    // 가운데 따뜻한 빛: 작은 원 몇 겹 (넓은 원판은 회색으로 탁해 보여서 쓰지 않는다)
    for (const [rr, al] of [[16, 0.1], [10, 0.16], [5, 0.3]] as const) {
      const r2 = Math.round(rr * (0.6 + 0.4 * ease));
      ctx.fillStyle = `rgba(255,236,170,${(al * fade).toFixed(3)})`;
      for (let dy = -r2; dy <= r2; dy++) {
        const hw = Math.round(Math.sqrt(Math.max(0, r2 * r2 - dy * dy)));
        ctx.fillRect(cx - hw, cy + dy, hw * 2 + 1, 1);
      }
    }
    // 퍼져 나가는 별 고리
    const ring = Math.round(rad);
    for (let i = 0; i < 48; i++) {
      const ang = (i / 48) * Math.PI * 2;
      if (t >= 1 || i % 2) continue;
      ctx.fillStyle = `rgba(255,248,215,${(0.7 * (1 - t)).toFixed(2)})`;
      ctx.fillRect(Math.round(cx + Math.cos(ang) * ring), Math.round(cy + Math.sin(ang) * ring * 0.8), 1, 1);
    }
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + clock * 0.15;
      const len = rad * (i % 2 ? 0.55 : 0.9);
      for (let d = 6; d < len; d += 3) {
        const a = (1 - d / len) * 0.8 * fade;
        ctx.fillStyle = `rgba(255,250,225,${a.toFixed(2)})`;
        ctx.fillRect(Math.round(cx + Math.cos(ang) * d), Math.round(cy + Math.sin(ang) * d), 1, 1);
      }
    }
    for (let i = 0; i < 46; i++) {
      const ang = hash(i + 700) * Math.PI * 2;
      const d = ease * (40 + hash(i + 720) * 110);
      const tw = 0.5 + 0.5 * Math.sin(clock * 6 + i);
      const x = Math.round(cx + Math.cos(ang) * d);
      const y = Math.round(cy + Math.sin(ang) * d * 0.8);
      ctx.fillStyle = i % 3 === 0 ? `rgba(201,228,255,${tw.toFixed(2)})` : i % 3 === 1 ? `rgba(255,240,170,${tw.toFixed(2)})` : `rgba(231,212,255,${tw.toFixed(2)})`;
      ctx.fillRect(x, y, 1, 1);
      if (i % 5 === 0 && tw > 0.6) {
        ctx.fillRect(x - 1, y, 3, 1);
        ctx.fillRect(x, y - 1, 1, 3);
      }
    }
  }

  /** 하늘에 놓인 것의 화면 y: 카메라가 그 높이에 오면 화면 가운데쯤, 멀수록(par 작을수록) 천천히 지나간다 */
  private skyY(view: number, alt: number, par: number): number {
    return Math.round(this.H * 0.45 + (view - alt) * ((this.H * SCREENS_PER_100M) / 100) * par);
  }

  /** 높이별 구름: 0~150 작은 뭉게 / 150~350 큰 뭉게 / 350~550 층구름·양떼 / 550~ 새털구름 */
  private drawSkyClouds(view: number, clock: number) {
    const { ctx, W, H } = this;
    for (const c of this.skyClouds) {
      const y = this.skyY(view, c.alt, c.par);
      const h = c.img.height;
      if (y + h < -4 || y - h > H + 4) continue;
      const span = W + c.img.width;
      const x = ((((c.fx * span + clock * c.speed) % span) + span) % span) - c.img.width;
      ctx.globalAlpha = c.alpha;
      ctx.drawImage(c.img, Math.round(x), y - h);
    }
    ctx.globalAlpha = 1;
  }

  /** 300~680m: 오른쪽 위 해에서 구름 사이로 비스듬히 내려오는 햇살. 위로 갈수록 노을빛이 되고, 달(740m~)이 뜨기 전에 저문다 */
  private drawSunRays(view: number, clock: number) {
    const { ctx, W, H } = this;
    const smooth = (v: number, a: number, b: number) => {
      const t = clamp01((v - a) / (b - a));
      return t * t * (3 - 2 * t);
    };
    const I = smooth(view, 300, 360) * (1 - smooth(view, 600, 680));
    if (I <= 0) return;
    const warm = mixRGB([255, 244, 206], [255, 204, 218], clamp01((view - 320) / 320));
    const sx = W * 0.92;
    const sy = -26;
    const rays = [
      [113, 1.0, 0.1],
      [121, 1.6, 0.07],
      [130, 1.1, 0.09],
      [139, 1.8, 0.06],
      [149, 1.2, 0.08],
    ] as const;
    rays.forEach(([deg, spread, al], i) => {
      const th = (deg * Math.PI) / 180;
      const cos = Math.cos(th);
      const sin = Math.sin(th);
      const pulse = 0.7 + 0.3 * Math.sin(clock * 0.6 + i * 1.7);
      for (let y = 0; y < H; y += 2) {
        const d = (y - sy) / sin;
        const cx = sx + cos * d;
        const hw = 2 + d * 0.045 * spread;
        if (cx + hw < 0) break;
        const a = I * al * pulse * (1 - (y / H) * 0.8);
        ctx.fillStyle = `rgba(${warm.map(Math.round).join(',')},${a.toFixed(3)})`;
        ctx.fillRect(Math.round(cx - hw), y, Math.round(hw * 2), 2);
        // 가장자리는 도트로 흩어지게
        ctx.fillStyle = `rgba(${warm.map(Math.round).join(',')},${(a * 0.6).toFixed(3)})`;
        if ((y >> 1) % 2 === 0) ctx.fillRect(Math.round(cx - hw - 2), y, 1, 1);
        else ctx.fillRect(Math.round(cx + hw + 1), y + 1, 1, 1);
      }
    });
  }

  /** 300m 아래: 까치가 날갯짓하며 가로질러 난다 */
  private drawMagpies(view: number, clock: number) {
    const { ctx, W, H } = this;
    const I = 1 - clamp01((view - 250) / 50);
    if (I <= 0) return;
    ctx.globalAlpha = I;
    for (const b of this.magpies) {
      const y = this.skyY(view, b.alt, b.par) + Math.round(Math.sin(clock * 3 + b.phase) * 2);
      if (y < -14 || y > H + 2) continue;
      const span = W + 44;
      const x = Math.round(((((b.fx * span + clock * b.speed * b.dir) % span) + span) % span) - 22);
      const f = this.magpieFrames[Math.floor(clock * 7 + b.phase * 3) % 2];
      const k = b.scale;
      ctx.save();
      ctx.translate(b.dir > 0 ? x : x + 20 * k, y - 12 * k);
      ctx.scale(b.dir * k, k);
      ctx.drawImage(f, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** 300~800m: 마을 풍등이 불빛을 깜빡이며 천천히 떠오른다 (멀리 있는 건 작은 풍등) */
  private drawLanterns(view: number, clock: number) {
    const { ctx, W, H } = this;
    const I = clamp01((view - 280) / 50) * (1 - clamp01((view - 780) / 50));
    if (I <= 0) return;
    for (const l of this.lanterns) {
      const img = this.lanternImgs[l.kind];
      if (!ready(img)) continue;
      const a = lanternAlt(l, clock);
      const edge = clamp01((a - LANTERN_BAND.from) / 30) * clamp01((LANTERN_BAND.to - a) / 30);
      if (edge <= 0) continue;
      const y = this.skyY(view, a, l.par);
      if (y < -40 || y > H + 40) continue;
      const x = Math.round(l.fx * W + Math.sin(clock * 0.7 + l.phase) * 4);
      const far = l.kind === 3;
      const flicker = 0.75 + 0.25 * Math.sin(clock * 5 + l.phase * 3);
      const gy = y + Math.round(img.naturalHeight * 0.15);
      const R = far ? 8 : 14;
      for (const [rr, al] of [[R, 0.07], [Math.round(R * 0.65), 0.1]] as const) {
        ctx.fillStyle = `rgba(255,190,110,${(al * flicker * I * edge).toFixed(3)})`;
        for (let dy = -rr; dy <= rr; dy += 2) {
          const hw = Math.round(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
          ctx.fillRect(x - hw, gy + dy, hw * 2, 2);
        }
      }
      ctx.globalAlpha = I * edge * (far ? 0.85 : 1);
      ctx.drawImage(img, x - Math.round(img.naturalWidth / 2), y - Math.round(img.naturalHeight / 2));
      ctx.globalAlpha = 1;
    }
  }

  /** 시작할 때 연날리기 마당 가게 애들(소·강아지·양)이 돌아가며 응원한다. 마을과 함께 아래로 지나간다. */
  private drawCheers(sim: Sim, L: ReturnType<typeof sceneLayout>, frontOff: number) {
    // 카운트다운 숫자와 겹치지 않게, 연을 띄우기 시작할 때부터 응원한다.
    // 연이 하늘로 올라간 뒤(STEP 2)에는 말풍선이 게임 화면을 가리지 않게 응원하지 않는다.
    this.cheer = null;
    const cheering = sim.phase === 'step1' || sim.phase === 'launch' || sim.phase === 'drop' || sim.phase === 'fail';
    if (!cheering) return;
    const { W } = this;
    const c = cheerAt(sim.clock);
    if (c.t > 0.86) return;
    const shop = SHOP_CHEERS[c.shop];
    const sx = shop.x - L.zoneX;
    const tip = L.groundTop + 34 + frontOff;
    // 말하는 가게가 화면 안에 다 보일 때만 (가게가 아래로 지나가면 말풍선만 떠 있지 않게)
    if (tip < 40 || tip > L.groundTop + 60) return;
    // 톡 튀어나오는 느낌: 처음 0.1초 동안 위로 살짝
    const pop = (1 - clamp01((c.t * CHEER_TURN) / 0.12)) * 3;
    // 글자가 또렷하게 보이도록 말풍선은 캔버스가 아니라 화면 위 글자(HTML)로 그린다 → 자리만 알려 준다
    this.cheer = { x: sx / W, y: (tip + pop) / this.H, line: c.line };
  }

  /** 가게 응원 말풍선 자리 (화면 비율, 말꼬리 끝) — 없으면 null */
  cheerBubble(): { x: number; y: number; line: string } | null {
    return this.cheer;
  }

  private drawKite(x: number, y: number, rot: number, scale: number) {
    const { ctx } = this;
    const sp = this.kiteSprite;
    ctx.save();
    ctx.translate(x, y);
    // 회전 각을 16단계로 끊어 도트 느낌을 유지
    const step = Math.PI / 16;
    ctx.rotate(Math.round(rot / step) * step);
    const w = Math.round(sp.width * S * scale);
    const h = Math.round(sp.height * S * scale);
    ctx.drawImage(sp, -Math.round(w / 2), -Math.round(h / 2), w, h);
    ctx.restore();
  }

  private drawRibbons(sim: Sim, x: number, y: number, scale: number, rot = sim.kite.rot) {
    const { ctx } = this;
    const sp = this.kiteSprite;
    const hw = (sp.width * S * scale) / 2;
    const hh = (sp.height * S * scale) / 2;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const len0 = Math.round((9 + sim.windStrength * 4) * scale);
    const flutter = 9 + sim.windStrength * 10;
    const tail = this.kiteTail;
    const corners: Array<[number, number, string]> =
      tail.kind === 'center'
        ? [[0, hh - 1, tail.colors[0]]]
        : [
            [-hw + 2, hh - 2, tail.colors[0]],
            [hw - 2, hh - 2, tail.colors[1] ?? tail.colors[0]],
          ];
    const len = tail.kind === 'center' ? len0 + 5 : len0;
    for (const [lx, ly, color0] of corners) {
      const ox = x + lx * cos - ly * sin;
      const oy = y + lx * sin + ly * cos;
      for (let i = 1; i <= len; i++) {
        // 가오리연 꼬리는 두 색이 세 칸씩 번갈아 (색동 꼬리)
        ctx.fillStyle = tail.kind === 'center' ? tail.colors[Math.floor(i / 3) % tail.colors.length] : color0;
        const wave = Math.sin(sim.clock * flutter + i * 0.9 + lx) * i * (0.3 + sim.windStrength * 0.25);
        ctx.fillRect(Math.round(ox - sim.windStrength * i * 1.6 + wave), Math.round(oy + i * 2 * (1 - sim.windStrength * 0.3)), 2, 2);
      }
    }
  }

  private drawString(sim: Sim, hand: { x: number; y: number }, kx: number, ky: number, scale: number, clear: ClearFrame | null = null) {
    const { ctx, H } = this;
    const ax = kx;
    const ay = ky + Math.round(KITE_ANCHOR_DY * scale);
    if (clear) {
      // 클리어: 토끼가 받기 전엔 연 → 저 아래 내 얼레. 받은 뒤엔 내 연줄을 놓아 줘서 연에 짧은 줄만 달랑 흔들린다.
      ctx.fillStyle = V.string;
      if (clear.released) {
        const len = Math.round(16 * scale);
        for (let i = 0; i <= len; i++) {
          const sway = Math.sin(sim.clock * 3 + i * 0.25) * (i / len) * 3;
          ctx.fillRect(Math.round(ax + sway), ay + i, 1, 1);
        }
        return;
      }
      const fx = ax;
      const fy = ay;
      const ex = fx - 10;
      const ey = H + 8;
      const mx = fx + 4;
      const my = (fy + ey) / 2;
      const n2 = Math.max(2, Math.ceil((ey - fy) * 1.2));
      for (let i = 0; i <= n2; i++) {
        const t = i / n2;
        const u = 1 - t;
        ctx.fillRect(Math.round(u * u * fx + 2 * u * t * mx + t * t * ex), Math.round(u * u * fy + 2 * u * t * my + t * t * ey), 1, 1);
      }
      return;
    }
    // 캐릭터가 화면 아래로 사라지면 연줄은 화면 아래 끝에서 시작
    let hx = hand.x;
    let hy = hand.y;
    const limit = H + 8;
    if (hy > limit) {
      const t = (limit - ay) / (hy - ay);
      hx = ax + (hx - ax) * t;
      hy = limit;
    }
    let sag = 8 + (1 - sim.balance) * 24 - sim.windStrength * 6;
    if (sim.phase === 'crash' || sim.phase === 'result') sag = 20 + Math.min(1, sim.phaseTime) * 48;
    if (sim.phase === 'idle' || sim.phase === 'countdown' || sim.phase === 'drop' || sim.phase === 'fail') sag = 6;
    const mx = (hx + ax) / 2 + sim.windStrength * 12;
    const my = (hy + ay) / 2 + sag;
    const dist = Math.hypot(ax - hx, ay - hy);
    const n = Math.max(2, Math.ceil(dist * 1.2));
    const ripple = sim.windStrength > 0.5 ? (sim.windStrength - 0.5) * 6 : 0;
    ctx.fillStyle = V.string;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      const wob = ripple * Math.sin(t * 18 - sim.clock * 20) * Math.sin(t * Math.PI);
      const x = u * u * hx + 2 * u * t * mx + t * t * ax + wob;
      const y = u * u * hy + 2 * u * t * my + t * t * ay;
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }

  private drawSnow(dt: number, sim: Sim, m: number) {
    const { ctx, W, H } = this;
    // 구름 위로 올라가면 눈이 그친다
    const visible = Math.round(this.flakes.length * clamp01(1 - (m - 250) / 200));
    const vx = 12 + sim.windStrength * 80;
    for (let i = 0; i < visible; i++) {
      const f = this.flakes[i];
      if (!sim.paused) {
        f.phase += dt * 1.5;
        f.y += (f.vy + sim.windStrength * 20) * dt;
        f.x += (vx + Math.sin(f.phase) * 8) * dt;
        if (f.y > H) {
          f.y = -2;
          f.x = Math.random() * W;
        }
        if (f.x > W + 2) f.x = -2;
      }
      ctx.fillStyle = f.size > 1 ? P.snow : 'rgba(245,247,251,0.85)';
      ctx.fillRect(Math.round(f.x), Math.round(f.y), f.size, f.size);
      if (sim.windStrength > 0.6 && f.size > 1) ctx.fillRect(Math.round(f.x - 2), Math.round(f.y), 2, 1);
    }
  }

  /** 바람 세기를 보여주는 짧은 픽셀 줄무늬 (방향은 늘 같다). 바람 이벤트 경고 중엔 미리 늘어난다. */
  private drawWind(dt: number, sim: Sim, m: number) {
    const { ctx, W, H } = this;
    const ev = sim.windEvent;
    let strength = sim.windStrength;
    if (ev.stage === 'warning') strength = Math.max(strength, 0.3 + (1 - ev.timer / 2) * 0.4);
    // 높은 하늘일수록 바람 줄무늬가 드물어지고, 우주에선 사라진다
    const still = 1 - highSky(m).calm;
    if (!sim.paused && Math.random() < (0.8 + strength * 9) * dt * still) {
      this.streaks.push({ x: -16, y: 10 + Math.random() * H * 0.6, len: 6 + Math.round(Math.random() * 10 + strength * 12), life: 1, speed: 100 + strength * 180 });
    }
    for (const s of this.streaks) {
      if (!sim.paused) {
        s.x += s.speed * dt;
        s.life -= dt * 0.7;
      }
      ctx.fillStyle = `rgba(255,255,255,${(0.55 * Math.max(0, s.life)).toFixed(2)})`;
      const x = Math.round(s.x);
      const y = Math.round(s.y + Math.sin(s.x * 0.08) * 3);
      ctx.fillRect(x, y, s.len, 1);
      ctx.fillRect(x + 4, y - 1, Math.max(1, s.len - 6), 1);
    }
    this.streaks = this.streaks.filter((s) => s.life > 0 && s.x < W + 30);
  }

  private drawSparks(dt: number, paused: boolean) {
    const { ctx } = this;
    for (const s of this.sparks) {
      if (!paused) {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 1 - 2.5 * dt;
        s.vy = s.vy * (1 - 2.5 * dt) + 20 * dt;
        s.life -= dt;
      }
      if (s.life <= 0) continue;
      ctx.fillStyle = s.color;
      const x = Math.round(s.x);
      const y = Math.round(s.y);
      if (s.size > 1 && s.life > 0.4) {
        ctx.fillRect(x - 2, y, 5, 2);
        ctx.fillRect(x, y - 2, 2, 5);
      } else {
        ctx.fillRect(x, y, 2, 2);
      }
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
  }

  /** 다른 사람 연: 자리별 색, 조금 옅게. 높이 차가 크면 화면 끝에 화살표로 표시. */
  private drawGhosts(ghosts: readonly Ghost[], myAlt: number) {
    const { ctx, W, H } = this;
    for (const g of ghosts) {
      const pos = ghostScreenPos(g, myAlt);
      const x = Math.round(pos.x * W);
      const y = Math.round(pos.y * H);
      ctx.fillStyle = 'rgba(90,70,90,0.4)';
      for (let yy = y + 8; yy < H; yy += 3) ctx.fillRect(Math.round(x - (yy - y) * 0.15), yy, 1, 1);
      ctx.globalAlpha = g.kite.ph === 'c' ? 0.45 : 0.8;
      ctx.save();
      ctx.translate(x, y);
      const step = Math.PI / 16;
      ctx.rotate(Math.round(g.kite.r / step) * step);
      const sp = this.ghostKites[g.slot % this.ghostKites.length];
      ctx.drawImage(sp, -sp.width, -sp.height, sp.width * S, sp.height * S);
      ctx.restore();
      ctx.globalAlpha = 1;
      if (pos.edge) {
        const dir = pos.edge === 'top' ? -1 : 1;
        const ay = pos.edge === 'top' ? y - 22 : y + 22;
        ctx.fillStyle = GHOST_COLORS[g.slot % GHOST_COLORS.length];
        ctx.fillRect(x - 4, ay, 10, 2);
        ctx.fillRect(x - 2, ay + dir * 2, 6, 2);
        ctx.fillRect(x, ay + dir * 4, 2, 2);
      }
    }
  }

  /**
   * 조작 게이지 (STEP 1 가로 막대와 같은 디자인): 나무 틀 + 남색 칸 + 초록 성공 영역 + 금색 막대(진한 테두리).
   * 내 막대의 색은 바람과 관계없이 늘 같다. 바람·우주 이벤트는 틀 위 아이콘 배지와 작은 효과(떨림·화살표·물결)로 보여 준다.
   * 왼쪽 얇은 막대는 '균형'(연이 버티는 힘): 초록 → 노랑 → 빨강, 다 닳으면 연이 떨어진다. 위에 작은 연 아이콘.
   */
  private drawGauge(sim: Sim, r: { x: number; y: number; w: number; h: number }) {
    const gc = this.gaugeCanvas;
    const pad = 12;
    const padTop = 22;
    const gw = r.w + pad * 2;
    const gh = r.h + pad + padTop;
    if (gc.width !== gw || gc.height !== gh) {
      gc.width = gw;
      gc.height = gh;
    }
    const ctx = gc.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, gw, gh);
    const x = pad;
    const y = padTop;
    const { w, h } = r;
    const toY = (v: number) => y + h - Math.round(v * h);
    const clock = sim.clock;

    // 나무 틀 (밝은 위·왼쪽 결 + 진한 안쪽 테두리) — STEP 1 가로 막대와 같은 틀
    ctx.fillStyle = P.gaugeFrame;
    ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
    ctx.fillStyle = P.gaugeFrameLight;
    ctx.fillRect(x - 3, y - 3, w + 6, 1);
    ctx.fillRect(x - 3, y - 3, 1, h + 6);
    ctx.fillStyle = P.gaugeInner;
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = P.gaugeTrack;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = P.gaugeTrackLine;
    for (let ly = y + 4; ly < y + h; ly += 6) ctx.fillRect(x + 1, ly, w - 2, 1);

    const ev = sim.windEvent;
    const wind = ev.stage === 'active' ? ev.kind : 'normal';
    const sp = sim.space.kind !== 'none' && spaceRamp(sim.space) > 0 && sim.altitude >= SPACE.FROM - 20 ? sim.space.kind : 'none';
    const tremble = (seed: number) => {
      const f = Math.floor(clock * 28 + seed);
      return { dx: f % 2 === 0 ? 1 : -1, dy: f % 3 === 0 ? 1 : 0 };
    };

    // ── 초록 성공 영역 (늘 초록. 돌풍이면 떨리고, 소행성이면 좁아지는 화살표, 중력 이상이면 위아래 화살표) ──
    const z = sim.zone;
    const zc = zoneCenterNow(z);
    const zt = wind === 'gust' ? tremble(0) : { dx: 0, dy: 0 };
    const zTop = toY(zc + z.size / 2) + zt.dy;
    const zBot = toY(zc - z.size / 2) + zt.dy;
    // 40% 이상 겹쳐야 '맞음' 색 (그 아래로는 높이·균형 모두 내려간다)
    const hot = sim.overlap >= STEP2.SUCCESS_OVERLAP;
    ctx.fillStyle = P.zoneEdge;
    ctx.fillRect(x + zt.dx, zTop - 1, w, zBot - zTop + 2);
    ctx.fillStyle = hot ? P.zoneHot : P.zone;
    ctx.fillRect(x + 1 + zt.dx, zTop, w - 2, zBot - zTop);
    ctx.fillStyle = P.zoneStripe;
    for (let ly = zTop + 2; ly < zBot - 1; ly += 3) ctx.fillRect(x + 3 + zt.dx, ly, w - 6, 1);
    if (sp === 'zeroG') {
      // 무중력: 초록 구간 둘레에 하늘색 방울이 몽글몽글 (구간이 떠다닌다는 표시)
      ctx.fillStyle = 'rgba(200,230,255,0.9)';
      for (let i = 0; i < 3; i++) {
        const t = (clock * 0.7 + i / 3) % 1;
        ctx.fillRect(x + 2 + ((i * 6) % (w - 4)), Math.round(zTop - 2 - t * 6), 2, 2);
        ctx.fillRect(x + w - 4 - ((i * 5) % (w - 4)), Math.round(zBot + 1 + t * 6), 2, 2);
      }
    }

    // ── 내 막대: 늘 같은 금색 + 진한 테두리 + 빛 + 빨간 가운데 점 (초록 영역과 확실히 구분) ──
    const b = sim.bar;
    const bt = wind === 'strong' ? tremble(1) : { dx: 0, dy: 0 };
    const bTop = toY(b.pos + b.size) + bt.dy;
    const bBot = toY(b.pos) + bt.dy;
    const bx0 = x + bt.dx;
    const golden = (sim.combo.tier === 'perfect' || sim.combo.tier === 'combo') && Math.floor(clock * 6) % 2 === 0;
    ctx.fillStyle = P.barOutline;
    ctx.fillRect(bx0 + 1, bTop - 1, w - 2, bBot - bTop + 2);
    ctx.fillStyle = golden ? '#ffe27a' : P.barFill;
    ctx.fillRect(bx0 + 2, bTop, w - 4, bBot - bTop);
    ctx.fillStyle = P.barShine;
    ctx.fillRect(bx0 + 2, bTop, w - 4, 1);
    ctx.fillRect(bx0 + 2, bTop, 1, bBot - bTop);
    ctx.fillStyle = P.barShade;
    ctx.fillRect(bx0 + 2, bBot - 1, w - 4, 1);
    const mid = Math.round((bTop + bBot) / 2);
    const cx0 = bx0 + Math.round(w / 2);
    ctx.fillStyle = P.barOutline;
    ctx.fillRect(cx0 - 2, mid - 2, 4, 4);
    ctx.fillStyle = P.red;
    ctx.fillRect(cx0 - 1, mid - 1, 2, 2);

    // 바람 효과 표시 (막대 색 대신): 역풍 = 막대 아래로 밀리는 화살표, 순풍 = 위로 오르는 반짝, 강풍 = 옆 바람결
    if (wind === 'headwind') {
      ctx.fillStyle = '#e0675d';
      const ay = bBot + 2 + (Math.floor(clock * 6) % 3);
      ctx.fillRect(cx0 - 3, ay, 6, 1);
      ctx.fillRect(cx0 - 2, ay + 1, 4, 1);
      ctx.fillRect(cx0 - 1, ay + 2, 2, 1);
    } else if (wind === 'tailwind') {
      ctx.fillStyle = '#c4e8c0';
      const t = (clock * 1.5) % 1;
      ctx.fillRect(x - 1, Math.round(bBot - t * (bBot - bTop + 8)), 1, 2);
      ctx.fillRect(x + w, Math.round(bBot - ((t + 0.5) % 1) * (bBot - bTop + 8)), 1, 2);
    } else if (wind === 'strong') {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 3; i++) {
        const yy = bTop + ((i * 7 + Math.floor(clock * 20)) % Math.max(1, bBot - bTop));
        ctx.fillRect(x - 6 - (i % 2) * 2, yy, 4, 1);
      }
    }
    if (sp === 'zeroG') {
      // 둥실 방울이 칸 안에서 천천히 떠오른다
      ctx.fillStyle = 'rgba(158,201,240,0.7)';
      for (let i = 0; i < 4; i++) {
        const t = (clock * 0.25 + i / 4) % 1;
        ctx.fillRect(x + 2 + ((i * 5) % (w - 4)), Math.round(y + h - t * h), 2, 2);
      }
    }

    // ── 균형 게이지 (왼쪽): 연이 버티는 힘 ──
    const bx = x - 10;
    ctx.fillStyle = P.gaugeFrame;
    ctx.fillRect(bx - 2, y - 3, 8, h + 6);
    ctx.fillStyle = P.gaugeFrameLight;
    ctx.fillRect(bx - 2, y - 3, 8, 1);
    ctx.fillStyle = P.gaugeInner;
    ctx.fillRect(bx - 1, y - 1, 6, h + 2);
    ctx.fillStyle = P.gaugeTrack;
    ctx.fillRect(bx, y, 4, h);
    const bal = sim.balance;
    const blink = bal < 0.25 && Math.floor(clock * 6) % 2 === 0;
    ctx.fillStyle = bal > 0.5 ? P.good : bal > 0.25 ? P.warn : blink ? P.snow : P.bad;
    const bh = Math.round(bal * h);
    ctx.fillRect(bx, y + h - bh, 4, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(bx, y + h - bh, 1, bh);
    // 위에 작은 연 아이콘 (= 연의 균형)
    const kx = bx + 2;
    const ky = y - 9;
    ctx.fillStyle = P.barOutline;
    ctx.fillRect(kx - 3, ky - 1, 6, 6);
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(kx - 2, ky, 4, 4);
    ctx.fillStyle = P.red;
    ctx.fillRect(kx - 2, ky, 4, 1);
    ctx.fillStyle = bal > 0.25 ? '#5d7bb0' : P.red;
    ctx.fillRect(kx - 1, ky + 1, 2, 2);

    // ── 이벤트 아이콘 배지 (틀 위 가운데) ──
    const icon = sp !== 'none' ? sp : wind !== 'normal' ? wind : ev.stage === 'warning' && ev.kind !== 'normal' ? ev.kind : null;
    if (icon) {
      const pending = ev.stage === 'warning' && sp === 'none';
      if (!pending || Math.floor(clock * 4) % 2 === 0) {
        const ix = x + Math.round(w / 2) - 6;
        const iy = y - 19;
        const tone = sp !== 'none' ? '#7d5cc4' : icon === 'tailwind' ? '#3f8a4c' : '#a8322b';
        ctx.fillStyle = tone;
        ctx.fillRect(ix - 2, iy - 2, 16, 16);
        ctx.fillStyle = '#fff8ec';
        ctx.fillRect(ix - 1, iy - 1, 14, 14);
        ctx.drawImage(eventIcon(icon as EventIconKey), ix, iy);
      }
    }

    // 처음 나타날 때 오른쪽에서 미끄러져 들어온다
    const appear = sim.phase === 'step2' ? Math.min(1, sim.phaseTime / 0.35) : 1;
    const slide = Math.round(Math.pow(1 - appear, 3) * 68);
    this.ctx.drawImage(gc, r.x - pad * S + slide, r.y - padTop * S, gw * S, gh * S);
  }
}

// ───────── 연 띄우기 실패: 우는 캐릭터 ─────────

/** 마을 캐릭터(32×32, 오른쪽 보기) 눈 위치(2×3)와 눈 둘레 피부색 */
const CRY_EYES: Record<AnimalId, { x: number; y: number; skin: string }> = {
  chicken: { x: 21, y: 12, skin: '#fff8ec' },
  cow: { x: 22, y: 15, skin: '#fff9f0' },
  dog: { x: 21, y: 16, skin: '#f8d396' },
  dragon: { x: 21, y: 13, skin: '#afd2ee' },
  horse: { x: 20, y: 13, skin: '#e8b078' },
  monkey: { x: 23, y: 16, skin: '#ffe8cf' },
  mouse: { x: 22, y: 15, skin: '#d9d8df' },
  pig: { x: 22, y: 15, skin: '#ffd2d3' },
  rabbit: { x: 22, y: 16, skin: '#f7dfc8' },
  sheep: { x: 23, y: 12, skin: '#ffe9e8' },
  snake: { x: 21, y: 14, skin: '#cde8b2' },
  tiger: { x: 21, y: 15, skin: '#ffc34c' },
};
const CRY_TEAR = '#4fb4ee';
const CRY_TEAR_HI = '#e6f7ff';
/** 연이 떨어지기 시작하고 0.5초 뒤부터 우는 시간(초). 울지 않을 땐 -1 */
const CRY_DELAY = 0.5;
function cryTime(sim: Sim): number {
  if (sim.phase === 'drop') return sim.phaseTime >= CRY_DELAY ? sim.phaseTime - CRY_DELAY : -1;
  if (sim.phase === 'fail') return STEP1.DROP_ANIM - CRY_DELAY + sim.phaseTime;
  return -1;
}
