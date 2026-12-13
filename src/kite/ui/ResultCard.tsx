import { useMemo } from 'react';
import type { GameOutcome } from '../stats';
import { formatMeters, formatSeconds } from '../storage';

interface Props {
  outcome: GameOutcome;
  best: number;
  onRetry: () => void;
  /** 처음 화면(게임 방법·연 고르기)으로 */
  onHome: () => void;
  onVillage: () => void;
  onRanking: () => void;
}

const CONFETTI_COLORS = ['#c8574f', '#f2d27a', '#5d7bb0', '#9fd0a3', '#f6f1e7'];

/** 최고 기록 갱신 축하: 도트 색종이 */
function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        left: `${(i * 37) % 100}%`,
        delay: `${((i * 53) % 900) / 1000}s`,
        duration: `${1.6 + ((i * 29) % 10) / 10}s`,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        size: i % 3 === 0 ? 8 : 6,
      })),
    [],
  );
  return (
    <div className="confetti" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{ left: p.left, animationDelay: p.delay, animationDuration: p.duration, background: p.color, width: p.size, height: p.size }}
        />
      ))}
    </div>
  );
}

const HEADINGS = {
  clear: '1000m 달성!',
  timeup: '시간 종료!',
  crash: '연이 떨어졌어요!',
} as const;

export default function ResultCard({ outcome, best, onRetry, onHome, onVillage, onRanking }: Props) {
  const { height, flightTime, isNewBest, title, isNewTitle, next, maxCombo, reason, cleared } = outcome;
  return (
    <div className="overlay">
      {(isNewBest || cleared) && <Confetti />}
      <div className={`v-card result-card${isNewBest || cleared ? ' is-best' : ''}`}>
        <h2 className="card-title">{HEADINGS[reason ?? 'crash']}</h2>
        {isNewBest && <p className="new-best">신기록!</p>}

        <div className="title-badge">
          <span className="title-badge__label">{isNewTitle ? '새 칭호!' : '칭호'}</span>
          <b>{title.name}</b>
        </div>

        <dl className="result-list">
          <div>
            <dt>최고 높이</dt>
            <dd className="result-big">{formatMeters(height)}</dd>
          </div>
          <div>
            <dt>개인 최고</dt>
            <dd>{formatMeters(best)}</dd>
          </div>
          <div>
            <dt>비행 시간</dt>
            <dd>{formatSeconds(flightTime)}</dd>
          </div>
          <div>
            <dt>최대 콤보</dt>
            <dd>{maxCombo > 0 ? `×${maxCombo}` : '-'}</dd>
          </div>
        </dl>

        <p className="next-title">
          {next ? (
            <>
              <b>{next.title.name}</b>까지 {next.remaining}m!
            </>
          ) : (
            '최고 칭호 달성!'
          )}
        </p>

        <div className="card-actions">
          <button type="button" className="v-btn v-btn--main" onClick={onRetry}>
            재도전
          </button>
          <div className="card-actions--row card-actions--three">
            <button type="button" className="v-btn" onClick={onHome}>
              처음으로
            </button>
            <button type="button" className="v-btn" onClick={onRanking}>
              랭킹
            </button>
            <button type="button" className="v-btn" onClick={onVillage}>
              마을로
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
