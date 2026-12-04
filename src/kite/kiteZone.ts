// 눈꽃마을 3×3 맵의 왼쪽 위 칸 = 연날리기 마당을 그대로 옮겨 그린다.
// 배치는 마을 저장소 world/merge/zones.js 의 ZM['kite'] (OBJ 배열, 노점 상인 VEN)와 같은 좌표다.
// 마당 원래 크기는 460×290. 위쪽 나무 줄이 y<0 까지 올라가므로 TOP_PAD 만큼 여유를 두고 합성한다.

const urls = import.meta.glob('./assets/village/kitezone/*.png', { eager: true, query: '?url', import: 'default' }) as Record<
  string,
  string
>;
const url = (file: string) => urls[`./assets/village/kitezone/${file}`] ?? '';

export const ZONE_W = 460;
export const ZONE_H = 290;
/** 위쪽 나무 줄(y = -46까지)을 담을 여유 */
export const TOP_PAD = 50;
/** 마당 바닥 그림의 맨 위 하늘 띠는 건너뛴다 (나무 줄 뒤로 우리 하늘이 보이게) */
const GROUND_SKIP = 30;
/** 마을에서 연 날리는 사람들이 서 있는 줄 (돌담 위 눈밭) */
export const ZONE_STAND_Y = 172;
/** 돌담 위 울타리 윗선 */
export const ZONE_WALL_Y = 208;
/** 계단 가운데 x (돌기둥 191~273 사이) */
export const ZONE_STAIRS_X = 232;

/** zones.js OBJ: [이름, x, y, 깊이(sy)] — 깊이 순서대로 그린다 */
const OBJ: ReadonlyArray<readonly [string, number, number, number]> = [
  // 현판(plaque)은 지금 마을 연날리기 마당에서 빠졌다
  ['flagL', 22, 108, 176], ['flagR', 250, 112, 180],
  ['rfL0', -2, 184, 224], ['rfL1', 38, 184, 224], ['rfL2', 78, 184, 224], ['rfL3', 118, 184, 224], ['rfL4', 158, 184, 224],
  ['rfR0', 270, 184, 224], ['rfR1', 310, 184, 224], ['rfR2', 350, 184, 224], ['rfR3', 390, 184, 224], ['rfR4', 430, 184, 224],
  ['pilL', 191, 206, 266], ['pilR', 259, 206, 266],
  ['tp0', -26, -40, 50], ['tm1', 50, -30, 50], ['tp2', 92, -44, 50], ['tp3', 156, -38, 50], ['tm4', 232, -30, 50],
  ['tp5', 270, -44, 50], ['tp6', 344, -38, 50], ['tm7', 408, -30, 50], ['tp8', 392, -46, 50],
  ['pn0', 300, 62, 153], ['pn1', 354, 84, 179], ['pn2', 404, 66, 157], ['pn3', 376, 120, 206], ['pn4', 318, 132, 213],
  ['pn5', 420, 140, 221], ['pn6', -34, 60, 141], ['pn7', -30, 150, 227],
  ['plA', 38, 150, 171], ['plB', 404, 172, 230],
  ['rk0', 176, 128, 144], ['rk1', 330, 176, 192], ['rk2', 270, 70, 86],
  ['sh0', 52, 172, 191], ['sh1', 270, 172, 191],
  ['board', 233, 36, 102], ['kstall', 143, 36, 102], ['gstall', 53, 36, 102],
  ['bt0', -8, 214, 292], ['bt1', 44, 228, 287], ['bt2', 86, 214, 289], ['bt3', 296, 214, 292], ['bt4', 352, 230, 289], ['bt5', 392, 212, 292],
];

/** 노점 상인: 계산대(y < 82) 위로 고개만 내민다 (zones.js VEN의 강아지·소) */
const VENDORS: ReadonlyArray<readonly [string, number, number]> = [
  ['v_dog', 185, 86],
  ['v_cow', 75, 86],
];
const COUNTER_Y = 82;

function load(src: string): HTMLImageElement {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  return img;
}

export interface KiteZoneArt {
  ground: HTMLImageElement;
  objects: Record<string, HTMLImageElement>;
  vendors: Record<string, HTMLImageElement>;
}

export function loadKiteZone(onLoad: () => void): KiteZoneArt {
  const art: KiteZoneArt = {
    ground: load(url('ground.png')),
    objects: Object.fromEntries(OBJ.map(([n]) => [n, load(url(`o_${n}.png`))])),
    vendors: Object.fromEntries(VENDORS.map(([n]) => [n, load(url(`${n}.png`))])),
  };
  const all = [art.ground, ...Object.values(art.objects), ...Object.values(art.vendors)];
  let left = all.length;
  const done = () => {
    left -= 1;
    if (left === 0) onLoad();
  };
  for (const img of all) {
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  }
  return art;
}

const ok = (img: HTMLImageElement | undefined): img is HTMLImageElement => !!img && img.complete && img.naturalWidth > 0;

/** 연날리기 마당 한 장 (ZONE_W × (ZONE_H + TOP_PAD)). 마당 좌표 (x, y) → 캔버스 (x, y + TOP_PAD) */
export function composeKiteZone(art: KiteZoneArt): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = ZONE_W;
  c.height = ZONE_H + TOP_PAD;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (ok(art.ground)) {
    g.drawImage(art.ground, 0, GROUND_SKIP, ZONE_W, ZONE_H - GROUND_SKIP, 0, TOP_PAD + GROUND_SKIP, ZONE_W, ZONE_H - GROUND_SKIP);
  }
  type Item = { sy: number; draw: () => void };
  const items: Item[] = OBJ.map(([n, x, y, sy]) => ({
    sy,
    draw: () => {
      const img = art.objects[n];
      if (ok(img)) g.drawImage(img, x, y + TOP_PAD);
    },
  }));
  for (const [n, x, y] of VENDORS) {
    items.push({
      // 마을과 같이 노점(깊이 102) 바로 뒤에 그려 계산대 안쪽에 선 것처럼
      sy: 103,
      draw: () => {
        const img = art.vendors[n];
        if (!ok(img)) return;
        g.save();
        g.beginPath();
        g.rect(0, TOP_PAD - 60, ZONE_W, COUNTER_Y + 60);
        g.clip();
        g.drawImage(img, x - Math.round(img.width / 2), y - img.height + 6 + TOP_PAD);
        g.restore();
      },
    });
  }
  items.sort((a, b) => a.sy - b.sy).forEach((it) => it.draw());
  return c;
}
