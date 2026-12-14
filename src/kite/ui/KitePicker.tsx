import { useMemo, useState } from 'react';
import type { KiteLook, KiteOption } from '../kiteChoices';

/** 시작 화면 맨 위 [연 선택하기] 버튼: 지금 고른 연 그림 + 이름 */
export function KiteSelectButton({ kite, onOpen }: { kite: KiteLook; onOpen: () => void }) {
  const thumb = useMemo(() => toThumb(kite.sprite), [kite]);
  return (
    <button type="button" className="v-btn kite-select" onClick={onOpen}>
      <img src={thumb} alt="" draggable={false} />
      <span className="kite-select__text">
        <b>연 선택하기</b>
        <small>{kite.name}</small>
      </span>
    </button>
  );
}

interface Props {
  options: KiteOption[];
  selected: KiteLook;
  onPick: (kite: KiteLook) => void;
  onClose: () => void;
}

const LOCK_NOTE = {
  shop: '마을 연 가게에서 사면 날릴 수 있어요.',
  workshop: '마을 연 디자인 공방에서 연을 만들면 날릴 수 있어요.',
} as const;

/**
 * 연 고르기 창. 아직 못 쓰는 연은 회색 그림에 자물쇠, 누르면 어디서 얻는지 알려 준다.
 * 연 그림은 도트 그대로 키워서 보여 준다.
 */
export default function KitePicker({ options, selected, onPick, onClose }: Props) {
  const thumbs = useMemo(() => options.map((o) => toThumb(o.look.sprite, !!o.locked)), [options]);
  const [cur, setCur] = useState(() => Math.max(0, options.findIndex((o) => o.look.id === selected.id)));
  const pick = options[cur];
  return (
    <div className="overlay kp-overlay" role="dialog" aria-modal="true" aria-label="연 선택하기">
      <div className="v-card kp-card">
        <h2 className="card-title">연 선택하기</h2>
        <div className="kp-grid" role="radiogroup" aria-label="날릴 연">
          {options.map((o, i) => (
            <button
              key={o.look.id}
              type="button"
              role="radio"
              aria-checked={i === cur}
              aria-disabled={!!o.locked}
              className={`kp-item${i === cur ? ' is-on' : ''}${o.locked ? ' is-locked' : ''}`}
              onClick={() => setCur(i)}
            >
              <span className="kp-thumb">
                <img src={thumbs[i]} alt="" draggable={false} />
                {o.locked && <i className="kp-lock" aria-label="잠김" />}
              </span>
              <span className="kp-name">{o.look.name}</span>
            </button>
          ))}
        </div>
        <p className={`kp-note${pick?.locked ? ' is-locked' : ''}`}>{pick?.locked ? LOCK_NOTE[pick.locked] : `${pick?.look.name}으로 날려요.`}</p>
        <div className="card-actions card-actions--row kp-actions">
          <button type="button" className="v-btn" onClick={onClose}>
            닫기
          </button>
          <button
            type="button"
            className="v-btn v-btn--main"
            disabled={!pick || !!pick.locked}
            onClick={() => {
              if (pick && !pick.locked) {
                onPick(pick.look);
                onClose();
              }
            }}
          >
            선택
          </button>
        </div>
      </div>
    </div>
  );
}

/** 16×20 칸 안에 가운데 맞춰 3배로 키운 그림 (연마다 크기가 달라도 칸 크기는 같게). 잠긴 연은 회색 */
function toThumb(sprite: HTMLCanvasElement, gray = false): string {
  const Z = 3;
  const c = document.createElement('canvas');
  c.width = 16 * Z;
  c.height = 20 * Z;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const w = sprite.width * Z;
  const h = sprite.height * Z;
  g.drawImage(sprite, Math.round((c.width - w) / 2), Math.round((c.height - h) / 2), w, h);
  if (gray) {
    try {
      const img = g.getImageData(0, 0, c.width, c.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const l = Math.round(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11);
        const v = Math.round(110 + l * 0.45);
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v + 6;
      }
      g.putImageData(img, 0, 0);
    } catch {
      g.globalAlpha = 0.4;
    }
  }
  return c.toDataURL();
}
