// 이벤트 픽셀아트 아이콘 (12×12). 게이지 위 배지(캔버스)와 이벤트 안내 카드·상태 칩(DOM <img>)이 같은 그림을 쓴다.
// 한 글자 = 한 픽셀, '.' = 투명. 색은 마을 팔레트에서 골랐다.
//   좋은 이벤트(순풍) = 초록 / 위험 이벤트(강풍·역풍·돌풍) = 빨강·주황 / 특수(높은 하늘·우주) = 보라·남색

export type EventIconKey =
  | 'tailwind'
  | 'strong'
  | 'headwind'
  | 'gust'
  | 'zeroG'
  | 'asteroid'
  | 'gravity'
  | 'calm'
  | 'moon'
  | 'space';

const C: Record<string, string> = {
  o: '#3b2d6b', // 진한 남보라 테두리
  w: '#ffffff',
  c: '#fff8ec',
  g: '#7fc27f',
  G: '#3f8a4c',
  r: '#e0675d',
  R: '#a8322b',
  y: '#ffd76a',
  Y: '#e0a83c',
  b: '#9ec9f0',
  B: '#5d7bb0',
  p: '#c9a8f0',
  P: '#7d5cc4',
  s: '#c7b49a',
  S: '#8a6a52',
  k: '#5a4e48',
};

const MAPS: Record<EventIconKey, string[]> = {
  // 순풍: 위로 오르는 화살표 + 바람결
  tailwind: [
    '.....oo.....',
    '....oGGo....',
    '...oGggGo...',
    '..oGgggggo..',
    '.oooGggoooo.',
    '....oggo....',
    '.ww.oggo.ww.',
    'w..woggow..w',
    '....oggo....',
    '.ww.oGGo.ww.',
    'w..w.oo.w..w',
    '............',
  ],
  // 강풍: 지그재그 세찬 바람
  strong: [
    '............',
    'oooooooo....',
    'orrrrrrRo...',
    'oooooooRRo..',
    '......oRo...',
    '.ooooooooo..',
    '.orrrrrrrRo.',
    '.ooooooooRRo',
    '........oRo.',
    '..oooooooo..',
    '..orrrrrRo..',
    '..oooooooo..',
  ],
  // 역풍: 무거운 추 + 아래 화살표
  headwind: [
    '....oooo....',
    '...ok..ko...',
    '..oooooooo..',
    '.okkkkkkkko.',
    '.okSkkkkkko.',
    '.okkkkkkkko.',
    '..oooooooo..',
    '....orro....',
    '..oorrrroo..',
    '...orrrro...',
    '....orro....',
    '.....oo.....',
  ],
  // 돌풍: 소용돌이
  gust: [
    '...oooooo...',
    '..oYYYYYYo..',
    '.oYoooooYYo.',
    'oYo.oooo.oYo',
    'oYooYYYYo.Yo',
    'oYoYooooYoYo',
    'oYoYoYo.YoYo',
    'oYoYooo.YoYo',
    '.oYoYYYYoYo.',
    '..oYoooooYo.',
    '...oYYYYYo..',
    '....ooooo...',
  ],
  // 무중력: 둥실 떠오르는 방울 + 반짝
  zeroG: [
    '.........w..',
    '...oooo.www.',
    '..obbbbo.w..',
    '.obwwbbbo...',
    '.obwbbbbo...',
    '.obbbbbbo...',
    '.obbbbbBo...',
    '..obbbBo....',
    '...oooo..p..',
    '.w......ppp.',
    'www......p..',
    '.w..........',
  ],
  // 소행성: 꼬리 달린 돌덩이
  asteroid: [
    '............',
    '......ooooo.',
    '.....osssSso',
    '....ossSsssS',
    '.y..osssssSo',
    'yYy.oSsssSSo',
    '.y.yosSssSo.',
    '..yYyoSSSo..',
    '.yYy..ooo...',
    'yYy.........',
    '.y..........',
    '............',
  ],
  // 중력 이상: 물결 고리 + 위아래 화살표
  gravity: [
    '.....oo.....',
    '....oPPo....',
    '...oPPPPo...',
    '..o.oppo.o..',
    '.oP.oppo.Po.',
    'oP.oppppo.Po',
    'oP.oppppo.Po',
    '.oP.oppo.Po.',
    '..o.oppo.o..',
    '...oPPPPo...',
    '....oPPo....',
    '.....oo.....',
  ],
  // 고요한 하늘: 초승달 + 별
  calm: [
    '...oooo.....',
    '..oyyyo...w.',
    '.oyyyo...www',
    '.oyyo.....w.',
    'oyyyo.......',
    'oyyyo.......',
    'oyyyo....w..',
    'oyyyyo.....w',
    '.oyyyyooo...',
    '.oYyyyyyyo..',
    '..ooYYYYo...',
    '....oooo....',
  ],
  // 달토끼: 보름달 + 토끼 귀
  moon: [
    '...o..o.....',
    '..ocooco....',
    '..ocooco....',
    '..oooooo....',
    '.ocyyyyyco..',
    'ocyyyyyyyco.',
    'oyyyYyyyyyo.',
    'oyyyyyyYyyo.',
    'oyYyyyyyyyo.',
    '.oyyyyyyyo..',
    '..oyyyyyo...',
    '...ooooo....',
  ],
  // 우주: 고리 행성
  space: [
    '............',
    '....oooo....',
    '...opppPo...',
    '..oppppPPo..',
    'ooyyyyyyyyoo',
    'oyooooooooyo',
    'oo.oppPPo.oo',
    '...oppPPo...',
    '....oooo....',
    '..w.......w.',
    '.www.....www',
    '..w.......w.',
  ],
};

const cache = new Map<EventIconKey, HTMLCanvasElement>();
const urls = new Map<EventIconKey, string>();

/** 1배 크기 아이콘 캔버스 (12×12) */
export function eventIcon(key: EventIconKey): HTMLCanvasElement {
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 12;
  c.height = 12;
  const g = c.getContext('2d')!;
  MAPS[key].forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = C[row[x]];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  });
  cache.set(key, c);
  return c;
}

/** DOM <img>용 데이터 URL (CSS image-rendering: pixelated 로 키운다) */
export function eventIconUrl(key: EventIconKey): string {
  let u = urls.get(key);
  if (u) return u;
  u = eventIcon(key).toDataURL();
  urls.set(key, u);
  return u;
}

export const ICON_KEYS = Object.keys(MAPS) as EventIconKey[];
