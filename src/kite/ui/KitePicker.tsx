import { useEffect, useMemo, useState } from 'react';
import { workshopLook, type KiteLook } from '../kiteChoices';
import { workshopKites, type WorkshopKite } from '../village';

interface Props {
  /** 기본 연 (전통 연 4가지) */
  kites: KiteLook[];
  /** 지금 고른 연 (기본 연 또는 공방 연) */
  selected: KiteLook;
  onPick: (kite: KiteLook) => void;
}

/**
 * 시작 화면의 연 고르기. 위: 기본 연 4가지, 아래: '공방 연' 칸 — 누르면 연 디자인 공방에서 만든 연을 모두 보고 고른다.
 * 연 그림은 도트 그대로 키워서 보여 준다.
 */
export default function KitePicker({ kites, selected, onPick }: Props) {
  const thumbs = useMemo(() => kites.map((k) => toThumb(k.sprite)), [kites]);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const wsPicked = !kites.some((k) => k.id === selected.id);
  const selThumb = useMemo(() => (wsPicked ? toThumb(selected.sprite) : ''), [wsPicked, selected]);
  return (
    <>
      <div className="kite-picker" role="radiogroup" aria-label="날릴 연 고르기">
        {kites.map((k, i) => (
          <button
            key={k.id}
            type="button"
            role="radio"
            aria-checked={k.id === selected.id}
            className={`kite-pick${k.id === selected.id ? ' kite-pick--on' : ''}`}
            onClick={() => onPick(k)}
          >
            <img src={thumbs[i]} alt="" draggable={false} />
            <span>{k.name}</span>
          </button>
        ))}
      </div>
      <button type="button" className={`kite-ws-open${wsPicked ? ' is-on' : ''}`} onClick={() => setGalleryOpen(true)}>
        {wsPicked ? <img src={selThumb} alt="" draggable={false} /> : <span className="kite-ws-open__icon" aria-hidden>🪁</span>}
        <span className="kite-ws-open__text">
          <b>공방 연</b>
          <small>{wsPicked ? `${selected.name} · 바꾸기` : '연 디자인 공방에서 만든 연 고르기'}</small>
        </span>
      </button>
      {galleryOpen && (
        <WorkshopGallery
          selected={selected.id}
          onClose={() => setGalleryOpen(false)}
          onPick={(k) => {
            onPick(workshopLook(k));
            setGalleryOpen(false);
          }}
        />
      )}
    </>
  );
}

/** 연 디자인 공방의 '만들어진 연 보기'처럼: 큰 미리보기 + 작은 연 목록 */
function WorkshopGallery({ selected, onPick, onClose }: { selected: string; onPick: (k: WorkshopKite) => void; onClose: () => void }) {
  const [list, setList] = useState<WorkshopKite[] | null>(null);
  const [cur, setCur] = useState(0);
  useEffect(() => {
    let alive = true;
    void workshopKites().then((l) => {
      if (!alive) return;
      setList(l);
      const i = l.findIndex((k) => k.key === selected);
      setCur(i >= 0 ? i : 0);
    });
    return () => {
      alive = false;
    };
  }, [selected]);
  const thumbs = useMemo(() => (list ?? []).map((k) => toThumb(workshopLook(k).sprite)), [list]);
  const pick = list?.[cur];
  const users = list?.filter((k) => k.by === 'user').length ?? 0;
  const hasMine = list?.some((k) => k.by === 'me') ?? false;
  return (
    <div className="overlay ws-overlay" role="dialog" aria-modal="true" aria-label="공방 연 고르기">
      <div className="v-card ws-card">
        <h2 className="card-title">공방 연</h2>
        {!list ? (
          <p className="card-text">연을 불러오는 중이에요…</p>
        ) : (
          <>
            <div className="ws-top">
              {pick && <img className="ws-big" src={thumbs[cur]} alt="" draggable={false} />}
              <div className="ws-info">
                <b>{pick?.name}</b>
                <small>{pick?.by === 'me' ? '내가 공방에서 만든 연' : pick?.by === 'user' ? '마을 사람이 만든 연' : '마을 주민의 연'}</small>
              </div>
            </div>
            <div className="ws-grid" role="radiogroup" aria-label="공방에서 만든 연">
              {list.map((k, i) => (
                <button
                  key={k.key}
                  type="button"
                  role="radio"
                  aria-checked={i === cur}
                  className={`ws-item${i === cur ? ' is-on' : ''}${k.by === 'me' ? ' is-me' : ''}`}
                  onClick={() => setCur(i)}
                >
                  <img src={thumbs[i]} alt="" draggable={false} />
                  <span>{k.name}</span>
                </button>
              ))}
            </div>
            <p className="ws-note">
              {hasMine ? '' : '마을 연 공방에서 연을 만들면 여기에 내 연도 나와요. '}
              {users > 0 ? `마을 사람 연 ${users}개를 함께 보여 줘요.` : ''}
            </p>
          </>
        )}
        <div className="card-actions card-actions--row">
          <button type="button" className="v-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="v-btn v-btn--main" disabled={!pick} onClick={() => pick && onPick(pick)}>
            이 연으로 날리기
          </button>
        </div>
      </div>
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
