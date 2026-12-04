// 개발용 높이 이동 버튼 (npm run dev 에서만 보인다. 배포/아티팩트 빌드에는 들어가지 않는다)
import { useState } from 'react';

const STOPS = [0, 100, 300, 500, 800, 950, 1000] as const;

export default function DevAltitude({ onJump, onHold }: { onJump: (m: number) => void; onHold: (on: boolean) => void }) {
  const [hold, setHold] = useState(true);
  const [open, setOpen] = useState(true);
  return (
    <div className="dev-alt" onPointerDown={(e) => e.stopPropagation()}>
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
