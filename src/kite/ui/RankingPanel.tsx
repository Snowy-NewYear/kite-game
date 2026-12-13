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
export default function RankingPanel({ globalRows, globalStatus, villageRows, myBest, onClose }: Props) {
  const [tab, setTab] = useState<'all' | 'here'>('all');
  const rows =
    tab === 'all'
      ? globalRows.map((r) => ({ key: r.id, name: r.name, height: r.height, me: r.me, cleared: r.cleared, clearTime: r.clearTime }))
      : villageRows.map((r) => ({ key: r.peer, name: r.name, height: r.best, me: r.me, cleared: r.best >= 1000, clearTime: r.clearTime }));

  let note = '';
  if (tab === 'all') {
    if (globalStatus === 'off') note = `전체 랭킹은 공유된 게임 링크에서 보여요. 내 최고 기록: ${formatMeters(myBest)}`;
    else if (globalStatus === 'loading') note = '기록을 불러오는 중이에요…';
    else if (globalStatus === 'stale') note = '기록을 아직 못 불러왔어요. 잠시 뒤 다시 열어 보세요.';
    else if (!rows.length) note = '아직 기록이 없어요. 첫 기록의 주인공이 되어 보세요!';
  } else if (!rows.length) {
    note = '지금 마을에 접속한 사람이 없어요.';
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="랭킹">
      <div className="v-card ranking">
        <h2 className="card-title">랭킹</h2>
        <p className="ranking__rule">1000m에 닿은 사람은 빠른 순서, 나머지는 높이 순서예요</p>
        <div className="ranking__tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'is-on' : ''} onClick={() => setTab('all')}>
            전체 기록
          </button>
          <button type="button" role="tab" aria-selected={tab === 'here'} className={tab === 'here' ? 'is-on' : ''} onClick={() => setTab('here')}>
            지금 마을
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
                      {r.clearTime > 0 ? formatClearTime(r.clearTime) : '1000m'}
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
