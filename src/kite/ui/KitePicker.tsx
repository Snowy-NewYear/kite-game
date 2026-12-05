import { useMemo } from 'react';
import type { KiteChoiceId, KiteLook } from '../kiteChoices';

interface Props {
  kites: KiteLook[];
  selected: KiteChoiceId;
  onPick: (kite: KiteLook) => void;
}

/** 시작 화면의 연 고르기. 연 그림은 도트 그대로 키워서 보여 준다. */
export default function KitePicker({ kites, selected, onPick }: Props) {
  const thumbs = useMemo(() => kites.map((k) => toThumb(k.sprite)), [kites]);
  return (
    <div className="kite-picker" role="radiogroup" aria-label="날릴 연 고르기">
      {kites.map((k, i) => (
        <button
          key={k.id}
          type="button"
          role="radio"
          aria-checked={k.id === selected}
          className={`kite-pick${k.id === selected ? ' kite-pick--on' : ''}`}
          onClick={() => onPick(k)}
        >
          <img src={thumbs[i]} alt="" draggable={false} />
          <span>{k.name}</span>
        </button>
      ))}
    </div>
  );
}

/** 16×20 칸 안에 가운데 맞춰 3배로 키운 그림 (연마다 크기가 달라도 칸 크기는 같게) */
function toThumb(sprite: HTMLCanvasElement): string {
  const Z = 3;
  const c = document.createElement('canvas');
  c.width = 16 * Z;
  c.height = 20 * Z;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const w = sprite.width * Z;
  const h = sprite.height * Z;
  g.drawImage(sprite, Math.round((c.width - w) / 2), Math.round((c.height - h) / 2), w, h);
  return c.toDataURL();
}
