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
/** 마당 뒤 나무(y = -52까지)를 담을 여유 */
export const TOP_PAD = 56;
/** 마당 바닥 그림의 맨 위 하늘 띠는 건너뛴다 (나무 줄 뒤로 우리 하늘이 보이게) */
const GROUND_SKIP = 30;
/** 마을에서 연 날리는 사람들이 서 있는 줄 (돌담 위 눈밭) */
export const ZONE_STAND_Y = 172;
/** 돌담 위 울타리 윗선 */
export const ZONE_WALL_Y = 208;
/** 계단 가운데 x (돌기둥 191~273 사이) */
export const ZONE_STAIRS_X = 232;

/**
 * zones.js OBJ에서 마을 빌드(mk_world.py)가 지운 것(위쪽 빽빽한 나무 줄 tp·tm, 소나무 pn, 아래 나무 bt, 바위 rk0·rk1, 덤불 plB)을 빼고,
 * 마을 월드맵이 이 자리에 대신 놓은 나무·눈사람·항아리(ph/o_kt*, o_qsm, o_djr2)를 같은 좌표로 넣었다.
 * 월드 좌표 → 마당 좌표: y에서 96(마당 원점)을 뺀다. [이름, x, y, 깊이(sy)] — 깊이 순서대로 그린다.
 */
const OBJ: ReadonlyArray<readonly [string, number, number, number]> = [
  // 마당 뒤 나무들 (소나무·앙상한 나무·매화가 띄엄띄엄)
  ['kt2', 172, -32, 40], ['kt1', 92, -51, 44], ['kt3', 262, -29, 44], ['kt4', 330, -52, 52], ['kt5', 398, -29, 62],
  ['qsm', 511, -9, 63], ['kt0', -10, -34, 70],
  ['flagL', 22, 108, 176], ['flagR', 250, 112, 180],
  ['rfL0', -2, 184, 224], ['rfL1', 38, 184, 224], ['rfL2', 78, 184, 224], ['rfL3', 118, 184, 224], ['rfL4', 158, 184, 224],
  ['rfR0', 270, 184, 224], ['rfR1', 310, 184, 224], ['rfR2', 350, 184, 224], ['rfR3', 390, 184, 224], ['rfR4', 430, 184, 224],
  ['pilL', 191, 206, 266], ['pilR', 259, 206, 266],
  ['plA', 38, 150, 171], ['rk2', 270, 70, 86], ['djr2', 330, 81, 109], ['kt6', -6, 48, 138],
  ['sh0', 52, 172, 191], ['sh1', 270, 172, 191],
  ['board', 233, 36, 102], ['kstall', 143, 36, 102], ['gstall', 53, 36, 102],
  // 돌담 앞 나무 (마을 연날리기 마당 아래쪽)
  ['kt8', -5, 171, 250], ['kt9', 58, 199, 250], ['kt10', 108, 167, 250], ['kt11', 296, 185, 250], ['kt12', 388, 162, 250],
];

/** 노점 상인: 계산대(y < 82) 위로 고개만 내민다 (zones.js VEN의 강아지·소) */
const VENDORS: ReadonlyArray<readonly [string, number, number]> = [
  ['v_dog', 185, 86],
  ['v_cow', 75, 86],
];
const COUNTER_Y = 82;

/**
 * 마을 연날리기 마당에서 연을 날리는 호랑이·용·토끼 (zones.js VEN의 앞 3명 + KT 연 3개).
 * 마을에서는 x 122·160·198 이지만, 게임에서는 내 캐릭터와 내 연이 그 자리에 있으므로
 * 호랑이는 내 왼쪽, 용은 계단 위, 토끼는 오른쪽 깃발 너머로 비켜 세운다.
 * [그림, 발 x, 발 y, 연 그림, 연 기준 x, 연 기준 y, 위상]
 */
export const FLYERS: ReadonlyArray<readonly [string, number, number, string, number, number, number]> = [
  ['v_tiger', 72, 170, 'o_kA', 60, 2, 0],
  ['v_dragon', 224, 172, 'o_kB', 250, -22, 2.1],
  ['v_rabbit', 312, 170, 'o_kC', 300, 6, 4.0],
];
const FLYER_ART = ['v_tiger', 'v_dragon', 'v_rabbit', 'o_kA', 'o_kB', 'o_kC', 'o_reel'];
const TAIL = ['#ec4a52', '#4878e0', '#ffe28c', '#96d6b0', '#ec96b8'];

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
  flyers: Record<string, HTMLImageElement>;
}

export function loadKiteZone(onLoad: () => void): KiteZoneArt {
  const art: KiteZoneArt = {
    ground: load(url('ground.png')),
    objects: Object.fromEntries(OBJ.map(([n]) => [n, load(url(`o_${n}.png`))])),
    vendors: Object.fromEntries(VENDORS.map(([n]) => [n, load(url(`${n}.png`))])),
    flyers: Object.fromEntries(FLYER_ART.map((n) => [n, load(url(`${n}.png`))])),
  };
  const all = [art.ground, ...Object.values(art.objects), ...Object.values(art.vendors), ...Object.values(art.flyers)];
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

/**
 * 마당 바닥 그림 위쪽에 남은 하늘색 띠(마을에서는 나무 줄이 가리던 자리)를 눈밭 색으로 바꾼다.
 * 마을 월드맵처럼 눈밭이 뒷산 아래까지 이어져 보이게.
 */
const SKY_BAND = [175, 206, 229] as const;
const SNOW_FIELD = [246, 236, 239] as const;
function snowOverSkyBand(g: CanvasRenderingContext2D) {
  const y0 = TOP_PAD + GROUND_SKIP;
  const h = 40;
  try {
    const img = g.getImageData(0, y0, ZONE_W, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === SKY_BAND[0] && d[i + 1] === SKY_BAND[1] && d[i + 2] === SKY_BAND[2]) {
        d[i] = SNOW_FIELD[0];
        d[i + 1] = SNOW_FIELD[1];
        d[i + 2] = SNOW_FIELD[2];
      }
    }
    g.putImageData(img, 0, y0);
  } catch {
    // 그림을 읽을 수 없는 환경이면 그대로 둔다
  }
}

/** 연날리기 마당 한 장 (ZONE_W × (ZONE_H + TOP_PAD)). 마당 좌표 (x, y) → 캔버스 (x, y + TOP_PAD) */
export function composeKiteZone(art: KiteZoneArt): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = ZONE_W;
  c.height = ZONE_H + TOP_PAD;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (ok(art.ground)) {
    g.drawImage(art.ground, 0, GROUND_SKIP, ZONE_W, ZONE_H - GROUND_SKIP, 0, TOP_PAD + GROUND_SKIP, ZONE_W, ZONE_H - GROUND_SKIP);
    snowOverSkyBand(g);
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

/**
 * 연 날리는 호랑이·용·토끼를 매 프레임 그린다 (마을 zones.js와 같은 움직임: 몸 까딱, 연 살랑, 줄은 처진 곡선, 꼬리 리본).
 * (ox, oy) = 마당 좌표 (0, 0)이 놓일 화면 위치, t = 시각(ms)
 */
export function drawKiteFlyers(g: CanvasRenderingContext2D, art: KiteZoneArt, ox: number, oy: number, t: number) {
  const dot = (x: number, y: number) => g.fillRect(Math.round(x), Math.round(y), 1, 1);
  const reel = art.flyers.o_reel;
  // 사람 먼저 (연과 줄이 그 위로)
  const hands: Array<{ x: number; y: number }> = [];
  for (const [n, fx, fy] of FLYERS) {
    const img = art.flyers[n];
    const b = Math.sin(t / 430 + fx) > 0.4 ? -1 : 0;
    const x = ox + fx;
    const y = oy + fy;
    g.fillStyle = 'rgba(120,100,150,.3)';
    g.fillRect(x - 8, y - 1, 16, 2);
    if (ok(img)) g.drawImage(img, x - 16, y - 38 + b);
    if (ok(reel)) g.drawImage(reel, x + 4, y - 15 + b);
    hands.push({ x: x + 8, y: y - 13 + b });
  }
  FLYERS.forEach(([, , , kn, bx, by, ph], n) => {
    const img = art.flyers[kn];
    const h = hands[n];
    const kx = ox + bx + Math.sin(t / 900 + ph) * 9;
    const ky = oy + by + Math.sin(t / 650 + ph * 2) * 4;
    const ax = kx + 13;
    const ay = ky + 16;
    const mx = (h.x + ax) / 2 + Math.sin(t / 1100 + ph) * 3;
    const my = (h.y + ay) / 2 + 14;
    g.globalAlpha = 0.85;
    g.fillStyle = '#7a6070';
    const steps = Math.max(40, Math.hypot(ax - h.x, ay - h.y) / 1.2);
    for (let u = 0; u <= 1; u += 1 / steps) {
      dot((1 - u) * (1 - u) * h.x + 2 * u * (1 - u) * mx + u * u * ax, (1 - u) * (1 - u) * h.y + 2 * u * (1 - u) * my + u * u * ay);
    }
    g.globalAlpha = 1;
    for (let j = 0; j < 7; j++) {
      const tx = Math.round(kx + 13 + Math.sin(t / 260 - j * 0.7 + ph) * (2 + j * 0.7));
      const ty = Math.round(ky + 31 + j * 4);
      g.fillStyle = '#733d2f';
      g.fillRect(tx - 1, ty, 3, 3);
      g.fillStyle = TAIL[(j + n) % 5];
      g.fillRect(tx, ty, 2, 2);
    }
    if (ok(img)) g.drawImage(img, Math.round(kx), Math.round(ky));
  });
}
