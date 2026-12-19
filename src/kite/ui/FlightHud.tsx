import type { ChipInfo, EventInfo } from '../gameEvents';
import { eventIconUrl } from '../eventIcons';

export interface Popup {
  id: number;
  text: string;
  tone: 'good' | 'perfect' | 'combo' | 'star' | 'miss';
}

/** 다른 사람 연 옆 이름표 (화면 비율 좌표) */
export interface GhostTag {
  peer: string;
  slot: number;
  name: string;
  /** 지금 높이 (m) */
  meters: number;
  x: number;
  y: number;
  edge: 'top' | 'bottom' | null;
  crashed: boolean;
}

export interface EventCardState {
  id: number;
  info: EventInfo;
  /** 카드 가운데의 세로 위치 (무대 높이 비율) — 연·달을 피해 고른 자리 */
  top: number;
  /** 가로 가운데 (무대 너비 비율) — 게이지를 뺀 영역의 가운데 */
  left: number;
  /** 떠 있는 시간 (ms) — 나타났다 사라지는 애니메이션 길이 */
  ms: number;
}

interface Props {
  card: EventCardState | null;
  chip: ChipInfo | null;
  /** 상태 칩 자리 (무대 비율): 안내 카드가 떴던 가운데 자리 그대로 */
  chipAt: { top: number; left: number };
  popup: Popup | null;
  ghosts: readonly GhostTag[];
  /** 판정 문구 자리 (무대 비율): 내 연 바로 아래 (연을 따라 움직인다) */
  judgeAt: { left: number; top: number };
}

/**
 * STEP 2 화면 위 정보. 서로 겹치지 않게 자리를 나눈다:
 *   - 이벤트 안내 카드: 가운데(연·달을 피한 높이), 1.8초 뒤 작은 상태 칩으로 바뀜
 *   - 이벤트 상태 칩: 안내 카드가 있던 같은 가운데 자리 (이름 + 남은 시간, 한 줄)
 *   - 판정(GOOD·PERFECT·MISS): 내 연 바로 아래
 * 모두 pointer-events: none 이라 조작을 막지 않는다.
 */
export default function FlightHud({ card, chip, chipAt, popup, ghosts, judgeAt }: Props) {
  // 안내 카드가 떠 있는 동안 같은 이벤트의 칩은 숨긴다 (같은 내용이 두 번 보이지 않게)
  const showChip = chip && !(card && card.info.key === chip.key);
  return (
    <>
      {ghosts.map((g) => (
        <div
          key={g.peer}
          className={`ghost-tag ghost-tag--${g.slot}${g.crashed ? ' is-crashed' : ''}`}
          style={{ left: `${g.x * 100}%`, top: `${g.y * 100}%` }}
          aria-hidden
        >
          <span className="ghost-tag__name">{g.name}</span>
          <span className="ghost-tag__time">
            · {g.edge === 'top' ? '▲' : g.edge === 'bottom' ? '▼' : ''}
            {g.meters}m
          </span>
        </div>
      ))}

      {showChip && (
        <div
          className={`event-chip event-chip--${chip.tone}${chip.pending ? ' is-pending' : ''}`}
          style={{ top: `${chipAt.top * 100}%`, left: `${chipAt.left * 100}%` }}
          role="status"
        >
          <img className="event-chip__icon" src={eventIconUrl(chip.icon)} alt="" />
          <b className="event-chip__name">{chip.label}</b>
          <span className="event-chip__time">{chip.remain}</span>
        </div>
      )}

      {card && (
        <div
          key={card.id}
          className={`event-card event-card--${card.info.tone}`}
          // 가운데 기준으로 좌우 여백 8px씩: 화면 왼쪽 끝이나 게이지에 닿지 않게
          style={{ top: `${card.top * 100}%`, left: `${card.left * 100}%`, maxWidth: `calc(${card.left * 200}% - 16px)`, animationDuration: `${card.ms}ms` }}
          role="alert"
        >
          <img className="event-card__icon" src={eventIconUrl(card.info.icon)} alt="" />
          <div className="event-card__text">
            <b className="event-card__name">{card.info.label}</b>
            <span className="event-card__hint">{card.info.hint}</span>
          </div>
        </div>
      )}


      {popup && (
        <div key={popup.id} className={`judge-pop judge-pop--${popup.tone}`} style={{ left: `${judgeAt.left * 100}%`, top: `${judgeAt.top * 100}%` }} aria-live="polite">
          {popup.text}
        </div>
      )}
    </>
  );
}
