// 개발용 높이 이동 버튼 (npm run dev 에서만 보인다. 배포/아티팩트 빌드에는 들어가지 않는다)
import { useState } from 'react';

// 우주 구간(880 무중력 · 910 소행성 · 950 중력 이상)도 바로 확인할 수 있게
const STOPS = [0, 300, 500, 780, 860, 880, 910, 950, 990, 1000] as const;

export default function DevAltitude({ onJump, onHold }: { onJump: (m: number) => void; onHold: (on: boolean) => void }) {
  const [hold, setHold] = useState(true);
  // 처음엔 접어 둔다 (휴대폰 화면에서 시작 버튼을 가리지 않게)
  const [open, setOpen] = useState(false);
  return (
    <div className={`dev-alt${open ? ' is-open' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" onClick={() => setOpen((v) => !v)}>
        DEV
      </button>
      {open && (
        <>
          {STOPS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                onHold(hold);
                onJump(m);
              }}
            >
              {m === 1000 ? '1000 클리어' : `${m}m`}
            </button>
          ))}
          <label>
            <input
              type="checkbox"
              checked={hold}
              onChange={(e) => {
                setHold(e.target.checked);
                onHold(e.target.checked);
              }}
            />
            안 떨어짐
          </label>
        </>
      )}
    </div>
  );
}
