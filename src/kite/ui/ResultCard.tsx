import { useMemo } from 'react';
import { chainOf } from '../logic';
import type { GameOutcome } from '../stats';
import { formatMeters, formatSeconds } from '../storage';
import type { RankInfo } from '../villageRank';
import { Medal } from './SettingsPanel';

interface Props {
  outcome: GameOutcome;
  best: number;
  onRetry: () => void;
  /** 처음 화면(게임 방법·연 고르기)으로 */
  onHome: () => void;
  onVillage: () => void;
  /** 마을 랭킹 게시판 기준 내 전체 순위 ('loading' = 받는 중, null = 마을 밖이라 순위 없음) */
  rank: RankInfo | null | 'loading';
}

/** 구분선 아래 한 줄: 1000m 못 닿았으면 남은 높이, 닿았으면 전체 순위 (마을 밖이면 없음) */
function RankNote({ rank, cleared, height }: { rank: RankInfo | null | 'loading'; cleared: boolean; height: number }) {
  if (!cleared) return <p className="rs-note">랭킹 등록까지 <b>{Math.max(1, Math.ceil(GOAL_M - Math.floor(height)))}m</b> 남았어요!</p>;
  if (rank === null) return null;
  if (rank === 'loading') return <p className="rs-note">전체 순위 확인 중…</p>;
  if (rank.loggedIn)
    return (
      <p className="rs-note">
        전체 랭킹 <b>{rank.rank}등</b> / {rank.total}명
      </p>
    );
  return (
    <p className="rs-note">
      이 기록이면 전체 <b>{rank.rank}등</b> · 로그인하면 랭킹에 기록돼요
    </p>
  );
}

/** 랭킹은 1000m(달)에 닿은 판만 */
const GOAL_M = 1000;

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

/** 결과 창 (수정 요청 2026-12-21: 요소를 줄여 한눈에) — 제목 · 신기록 · 큰 기록 · 칭호 · 기록 3줄 · 구분선 · 랭킹 한 줄 · 버튼 */
export default function ResultCard({ outcome, best, rank, onRetry, onHome, onVillage }: Props) {
  const { height, flightTime, isNewBest, title, isNewTitle, maxCombo, reason, cleared } = outcome;
  return (
    <div className="overlay">
      {(isNewBest || cleared) && <Confetti />}
      <div className={`v-card result-card rs-card${isNewBest || cleared ? ' is-best' : ''}`}>
        <h2 className="card-title">{HEADINGS[reason ?? 'crash']}</h2>
        {isNewBest && <p className="rs-new">신기록!</p>}
        <p className="rs-big">{formatMeters(height)}</p>
        <p className="rs-big-label">최고 높이</p>

        <p className="rs-title">
          <Medal />
          <span>
            {isNewTitle ? '새 칭호' : '칭호'} · <b>{title.name}</b>
          </span>
        </p>

        <dl className="rs-list">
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
            <dd>{maxCombo > 0 ? `×${chainOf(maxCombo)}` : '–'}</dd>
          </div>
        </dl>

        <hr className="rs-sep" />
        <RankNote rank={rank} cleared={cleared} height={height} />

        <div className="card-actions">
          <button type="button" className="v-btn v-btn--main" onClick={onRetry}>
            재도전
          </button>
          <div className="card-actions--row card-actions--two">
            <button type="button" className="v-btn" onClick={onHome}>
              처음으로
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
