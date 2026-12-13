import { useState } from 'react';
import { ALTITUDE, STEP1 } from '../constants';
import { eventIconUrl, type EventIconKey } from '../eventIcons';

/** 튜토리얼 한 장: 제목, 그림, 짧은 설명 몇 줄 */
interface Page {
  title: string;
  art: 'step1' | 'step2' | 'balance' | 'combo' | 'events' | 'space';
  lines: string[];
}

const B = ALTITUDE.PERFECT_BONUS;
const PAGES: Page[] = [
  {
    title: 'STEP 1 · 연 띄우기',
    art: 'step1',
    lines: [
      '금색 막대가 좌우로 오가요.',
      '초록 칸에 들어왔을 때 버튼을 눌러요.',
      `${STEP1.TARGET_HITS}번 맞히면 연이 떠요. 빗나가면 한 칸 내려가요.`,
    ],
  },
  {
    title: 'STEP 2 · 높이 날리기',
    art: 'step2',
    lines: ['버튼을 누르고 있으면 금색 막대가 올라가고, 떼면 내려가요.', '움직이는 초록 구간 안에 막대를 맞추면 연이 높이 올라가요.'],
  },
  {
    title: '균형',
    art: 'balance',
    lines: ['게이지 왼쪽 얇은 막대(연 그림)는 연의 균형이에요.', '초록 구간을 오래 놓치면 줄어들고, 다 닳으면 연이 떨어져요.', '다시 맞추면 조금씩 회복돼요.'],
  },
  {
    title: 'GOOD · PERFECT',
    art: 'combo',
    lines: [
      '초록 구간에 연속으로 머물면 3초에 GOOD, 5초에 PERFECT!',
      `PERFECT가 이어질수록 보너스 높이 ${B[0]}m → ${B[1]}m → … 최대 ${B[B.length - 1]}m.`,
      '살짝 삐끗한 건 봐줘요.',
    ],
  },
  {
    title: '바람 이벤트',
    art: 'events',
    lines: ['바람이 불면 가운데에 안내가 뜨고, 잠시 뒤에 시작돼요.', '높이 올라갈수록 초록 구간이 조금씩 빨라져요.'],
  },
  {
    title: '우주와 달토끼',
    art: 'space',
    lines: ['880m부터는 우주! 무중력에서는 초록 구간이 둥실둥실 떠다녀요.', '3분 안에 1000m에 닿으면 달토끼를 만나요.'],
  },
];

const WINDS: Array<{ key: EventIconKey; name: string; text: string }> = [
  { key: 'tailwind', name: '순풍', text: '구간이 넓어지고 잘 올라가요' },
  { key: 'strong', name: '강풍', text: '내 막대가 흔들려요' },
  { key: 'headwind', name: '역풍', text: '내 막대가 아래로 밀려요' },
  { key: 'gust', name: '돌풍', text: '초록 구간이 흔들려요' },
];

function Art({ kind }: { kind: Page['art'] }) {
  if (kind === 'step1') {
    return (
      <div className="tut-art">
        <div className="pixel-gauge pixel-gauge--h tut-gauge-h" aria-hidden>
          <div className="pixel-gauge__track">
            <div className="pixel-gauge__zone" style={{ left: '52%', width: '26%' }} />
            <div className="pixel-gauge__bar tut-sweep" />
          </div>
        </div>
      </div>
    );
  }
  if (kind === 'step2' || kind === 'balance' || kind === 'space') {
    return (
      <div className="tut-art tut-art--v" aria-hidden>
        <div className={`tut-balance${kind === 'balance' ? ' is-focus' : ''}`}>
          <i className="tut-balance__kite" />
          <div className="tut-balance__track">
            <div className={`tut-balance__fill${kind === 'balance' ? ' tut-drain' : ''}`} />
          </div>
        </div>
        <div className={`tut-gauge-v${kind === 'balance' ? ' is-dim' : ''}`}>
          <div className={`tut-gauge-v__zone${kind === 'space' ? ' tut-float' : ' tut-drift'}`} />
          <div className="tut-gauge-v__bar tut-press" />
        </div>
        {kind === 'space' && <img className="tut-icon-big" src={eventIconUrl('zeroG')} alt="" />}
      </div>
    );
  }
  if (kind === 'combo') {
    return (
      <div className="tut-art tut-art--combo" aria-hidden>
        <span className="judge-pop judge-pop--good tut-pop">GOOD</span>
        <span className="judge-pop judge-pop--perfect tut-pop tut-pop--2">PERFECT! +{B[0]}m</span>
      </div>
    );
  }
  return (
    <ul className="tut-winds">
      {WINDS.map((w) => (
        <li key={w.key}>
          <img src={eventIconUrl(w.key)} alt="" />
          <b>{w.name}</b>
          <span>{w.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** 단계별 튜토리얼 (시작 화면의 [튜토리얼] 버튼으로 연다) */
export default function Tutorial({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const page = PAGES[i];
  const last = i === PAGES.length - 1;
  return (
    <div className="overlay tut-overlay" role="dialog" aria-modal="true" aria-label="튜토리얼">
      <div className="v-card tut-card">
        <button type="button" className="tut-close" aria-label="튜토리얼 닫기" onClick={onClose}>
          ✕
        </button>
        <p className="card-eyebrow">
          튜토리얼 {i + 1} / {PAGES.length}
        </p>
        <h2 className="card-title tut-title">{page.title}</h2>
        <Art kind={page.art} />
        <ul className="tut-lines">
          {page.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div className="tut-dots" aria-hidden>
          {PAGES.map((_, k) => (
            <i key={k} className={k === i ? 'is-on' : ''} />
          ))}
        </div>
        <div className="card-actions card-actions--row">
          <button type="button" className="v-btn" onClick={() => (i === 0 ? onClose() : setI(i - 1))}>
            {i === 0 ? '닫기' : '이전'}
          </button>
          <button type="button" className="v-btn v-btn--main" onClick={() => (last ? onClose() : setI(i + 1))}>
            {last ? '알겠어요!' : '다음'}
          </button>
        </div>
      </div>
    </div>
  );
}
