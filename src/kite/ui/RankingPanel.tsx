import { useState } from 'react';
import type { VillageRow } from '../multiplayer';
import { formatClearTime, type RankingStatus, type RankRow } from '../ranking';
import { formatMeters } from '../storage';

interface Props {
  globalRows: readonly RankRow[];
  globalStatus: RankingStatus;
  villageRows: readonly VillageRow[];
  /** 내 기기에 남은 최고 기록 (전체 랭킹을 못 쓸 때 보여 준다) */
  myBest: number;
  onClose: () => void;
}

/** 랭킹: 1000m에 닿은 사람은 도달 시간이 빠른 순, 나머지는 최고 높이 순. 전체 기록 / 지금 마을에 접속한 사람 */
export default function RankingPanel({ globalRows, globalStatus, villageRows, onClose }: Props) {
  const [tab, setTab] = useState<'all' | 'here'>('all');
  const rows =
    tab === 'all'
      ? globalRows.map((r) => ({ key: r.id, name: r.name, height: r.height, me: r.me, cleared: r.cleared, clearTime: r.clearTime }))
      : villageRows.map((r) => ({ key: r.peer, name: r.name, height: r.best, me: r.me, cleared: r.best >= 1000, clearTime: r.clearTime }));

  let note = '';
  if (tab === 'all') {
    if (globalStatus === 'off') note = '공유 링크에서 전체 랭킹을 볼 수 있어요.';
    else if (globalStatus === 'loading') note = '불러오는 중…';
    else if (globalStatus === 'stale') note = '불러오기 실패. 다시 시도해 주세요.';
    else if (!rows.length) note = '첫 기록에 도전하세요!';
  } else if (!rows.length) {
    note = '접속 중인 친구가 없어요.';
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="랭킹">
      <div className="v-card ranking">
        <h2 className="card-title">랭킹</h2>
        <p className="ranking__rule">완주자는 시간순, 나머지는 높이순</p>
        <div className="ranking__tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'is-on' : ''} onClick={() => setTab('all')}>
            전체
          </button>
          <button type="button" role="tab" aria-selected={tab === 'here'} className={tab === 'here' ? 'is-on' : ''} onClick={() => setTab('here')}>
            현재 마을
          </button>
        </div>
        {rows.length > 0 && (
          <ol className="ranking__list">
            {rows.map((r, i) => (
              <li key={r.key} className={r.me ? 'is-me' : ''}>
                <span className="ranking__no">{i + 1}</span>
                <span className="ranking__name">
                  {r.name}
                  {r.me && <small> (나)</small>}
                </span>
                <span className={`ranking__h${r.cleared ? ' is-clear' : ''}`}>
                  {r.cleared ? (
                    <>
                      <i title="1000m 도달">🌕</i>
                      1000m{r.clearTime > 0 ? ` · ${formatClearTime(r.clearTime)}` : ''}
                    </>
                  ) : (
                    formatMeters(r.height)
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}
        {note && <p className="card-text">{note}</p>}
        <button type="button" className="v-btn v-btn--main" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}
