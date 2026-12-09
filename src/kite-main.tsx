// 연날리기만 단독으로 여는 진입점 (Artifact 배포용). 메뉴가 있는 전체 앱은 main.tsx.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { KiteGame } from './kite';
import { exitToVillage } from './village';
import './app.css';

function KiteOnly() {
  const [toast, setToast] = useState<string | null>(null);
  // 맵 안이면 맵으로 돌아가고, 주소로 바로 열었으면 안내만 띄운다
  const handleReturnToVillage = () => {
    if (exitToVillage()) return;
    setToast('마을은 눈꽃마을 화면에서 열어 주세요');
    window.setTimeout(() => setToast(null), 1800);
  };
  return (
    <>
      <KiteGame onReturnToVillage={handleReturnToVillage} />
      {toast && (
        <div className="app-toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <KiteOnly />
  </StrictMode>,
);
