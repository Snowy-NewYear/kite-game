import { useState } from 'react';
import { ALTITUDE, STEP1 } from '../constants';
import { eventIconUrl, type EventIconKey } from '../eventIcons';

/** 게임 방법 한 장: 제목, 움직이는 그림, 짧은 문구 */
interface Page {
  title: string;
  art: 'step1' | 'step2' | 'balance' | 'combo' | 'events' | 'space';
  /** 그림 바로 아래 굵은 한 줄 */
  lead?: string;
  /** 짧은 항목들 */
  items?: string[];
  /** 맨 아래 한 줄 */
  foot?: string;
}

const B = ALTITUDE.PERFECT_BONUS;
const PAGES: Page[] = [
  {
    title: '① 연 띄우기',
    art: 'step1',
    lead: '금색 막대가 초록 구간에 들어오면\n화면 아래 얼레를 터치!',
    items: ['성공: 한 칸 상승', '실패: 한 칸 하락', `${STEP1.TARGET_HITS}칸을 채우면 연이 떠요!`],
  },
  {
    title: '② 높이 날리기',
    art: 'step2',
    lead: '화면 아래 얼레로 내 막대를 움직여요.',
    items: ['얼레를 꾹 누르면 ↑', '얼레에서 손을 떼면 ↓'],
    foot: '금색 막대를 초록 구간 안에 유지하세요!',
  },
  {
    title: '③ 균형 유지',
    art: 'balance',
    items: ['40% 이상 겹치면 높이 ↑ · 균형 회복', '덜 걸치면 높이도 균형도 줄어요.', '균형이 0이 되면 추락!'],
  },
  {
    title: '④ 연속 성공',
    art: 'combo',
    lead: '내 막대를 70% 이상 초록 구간 안에!',
    items: ['3초 유지 → GOOD', '5초 유지 → PERFECT!', `PERFECT 연속 성공 → 보너스 최대 +${B[B.length - 1]}m`],
  },
  {
    title: '⑤ 바람 이벤트',
    art: 'events',
    foot: '높이 올라갈수록 초록 구간이 빨라져요!',
  },
  {
    title: '⑥ 달까지 날리기',
    art: 'space',
    items: ['880m: 무중력 구간 진입', '1000m: 달토끼 만나기!'],
    foot: '제한 시간은 3분!',
  },
];

const WINDS: Array<{ key: EventIconKey; name: string; text: string }> = [
  { key: 'tailwind', name: '순풍', text: '초록 구간 확대' },
  { key: 'strong', name: '강풍', text: '내 막대 흔들림' },
  { key: 'headwind', name: '역풍', text: '내 막대 하강' },
  { key: 'gust', name: '돌풍', text: '초록 구간 흔들림' },
];

/** 세로 게이지 (균형 막대 + 초록 구간 + 금색 막대) */
function VGauge({ balance, zone, dim }: { balance: 'full' | 'drain'; zone: 'drift' | 'float' | 'fixed'; dim?: boolean }) {
  return (
    <>
      <div className={`tut-balance${balance === 'drain' ? ' is-focus' : ''}`}>
        <i className="tut-balance__kite" />
        <div className="tut-balance__track">
          <div className={`tut-balance__fill${balance === 'drain' ? ' tut-drain' : ''}`} />
        </div>
        {balance === 'drain' && <span className="tut-cap">균형</span>}
      </div>
      <div className={`tut-gauge-v${dim ? ' is-dim' : ''}`}>
        <div className={`tut-gauge-v__zone ${zone === 'float' ? 'tut-float' : zone === 'fixed' ? 'tut-fixed' : 'tut-drift'}`} />
        <div className={`tut-gauge-v__bar ${balance === 'drain' ? 'tut-stray' : 'tut-press'}`} />
      </div>
    </>
  );
}

function Art({ kind }: { kind: Page['art'] }) {
  if (kind === 'step1') {
    return (
      <div className="tut-art tut-art--step1" aria-hidden>
        <div className="pixel-gauge pixel-gauge--h tut-gauge-h">
          <div className="pixel-gauge__track">
            <div className="pixel-gauge__zone tut-zone-h" />
            <div className="pixel-gauge__bar tut-sweep" />
          </div>
        </div>
        <div className="tut-step1-row">
          <span className="tut-pips">
            {Array.from({ length: STEP1.TARGET_HITS }, (_, i) => (
              <i key={i} className={`tut-pip tut-pip--${i}`} />
            ))}
          </span>
          <span className="tut-tap">얼레 터치!</span>
        </div>
      </div>
    );
  }
  if (kind === 'step2') {
    return (
      <div className="tut-art tut-art--v" aria-hidden>
        <VGauge balance="full" zone="drift" />
        <div className="tut-btn">
          <span className="tut-btn__up">얼레 꾹 ↑</span>
          <span className="tut-btn__down">떼면 ↓</span>
        </div>
      </div>
    );
  }
  if (kind === 'balance') {
    return (
      <div className="tut-art tut-art--v" aria-hidden>
        <VGauge balance="drain" zone="fixed" />
      </div>
    );
  }
  if (kind === 'combo') {
    return (
      <div className="tut-art tut-art--combo" aria-hidden>
        <div className="tut-timeline">
          <div className="tut-timeline__fill" />
          <span className="tut-mark tut-mark--good">
            <b>GOOD</b>
            <small>3초</small>
          </span>
          <span className="tut-mark tut-mark--perfect">
            <b>PERFECT!</b>
            <small>5초</small>
          </span>
        </div>
        <div className="tut-bonus">
          {B.map((b) => (
            <span key={b}>+{b}m</span>
          ))}
        </div>
      </div>
    );
  }
  if (kind === 'events') {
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
  // 달까지: 높이 자를 따라 연이 올라간다
  return (
    <div className="tut-art tut-art--space" aria-hidden>
      <div className="tut-ruler">
        <i className="tut-ruler__kite" />
        <span className="tut-ruler__mark tut-ruler__mark--moon">
          <i className="tut-moon" />
          1000m
        </span>
        <span className="tut-ruler__mark tut-ruler__mark--zero">
          <img src={eventIconUrl('zeroG')} alt="" />
          880m
        </span>
        <span className="tut-ruler__mark tut-ruler__mark--ground">0m</span>
      </div>
      <span className="tut-timer">3:00</span>
    </div>
  );
}

/** 게임 방법 (시작 화면의 [게임 방법] 버튼으로 연다). 마지막 장의 [시작]은 바로 게임을 시작한다. */
export default function Tutorial({ onClose, onStart }: { onClose: () => void; onStart?: () => void }) {
  const [i, setI] = useState(0);
  const page = PAGES[i];
  const last = i === PAGES.length - 1;
  return (
    <div className="overlay tut-overlay" role="dialog" aria-modal="true" aria-label="게임 방법">
      <div className="v-card tut-card">
        <div className="tut-body">
          <button type="button" className="tut-close" aria-label="게임 방법 닫기" onClick={onClose}>
            ✕
          </button>
          {/* 페이지 수(1/6)·아래 동그라미는 뺐다 (수정 요청 2026-12-21). 단계 제목(① …)으로 어디쯤인지 보인다 */}
          <p className="card-eyebrow">게임 방법</p>
          <h2 className="card-title tut-title">{page.title}</h2>
          <Art key={i} kind={page.art} />
          {page.lead && <p className="tut-lead">{page.lead}</p>}
          {page.items && (
            <ul className="tut-lines">
              {page.items.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
          {page.foot && <p className="tut-lead">{page.foot}</p>}
        </div>
        <div className="card-actions card-actions--row tut-actions">
          <button type="button" className="v-btn" onClick={() => (i === 0 ? onClose() : setI(i - 1))}>
            {i === 0 ? '닫기' : '이전'}
          </button>
          <button type="button" className="v-btn v-btn--main" onClick={() => (last ? (onStart ?? onClose)() : setI(i + 1))}>
            {last ? '시작' : '다음'}
          </button>
        </div>
      </div>
    </div>
  );
}
