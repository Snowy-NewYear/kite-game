// 눈꽃마을(맵)과 이야기하기
// 연날리기는 맵의 포탈을 통해 맵 안의 창(iframe)으로 열린다.
// '마을로 돌아가기'를 누르면 맵과 정한 약속대로 { sv: 1, type: 'exit' } 신호를 보내고, 맵이 게임 창을 닫는다.

// 맵 안(iframe)에서 열렸는지. 주소로 바로 열었으면 부모 창이 자기 자신이다
export function isInVillage(win: Window = window): boolean {
  try {
    return Boolean(win.parent) && win.parent !== win;
  } catch {
    return true; // 부모 창을 살펴볼 수 없다면 다른 창 안에 들어 있다는 뜻
  }
}

// 맵에 나가기 신호를 보낸다. 맵 안이 아니면 아무것도 하지 않고 false
export function exitToVillage(win: Window = window): boolean {
  if (!isInVillage(win)) return false;
  win.parent.postMessage({ sv: 1, type: 'exit' }, '*');
  return true;
}

// 연날리기 음악이 나오니 마을 음악은 쉬어 달라고 맵에 알린다 (맵이 게임 창을 닫으면 다시 나온다).
// 맵은 { sv: 1, type: 'bgm', on }으로 배경음을 켜 두었는지 답한다. 맵 안이 아니면 아무것도 하지 않는다
export function askMusic(onAnswer: (on: boolean) => void, win: Window = window): void {
  if (!isInVillage(win)) return;
  win.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== win.parent) return;
    if (e.data?.sv === 1 && e.data.type === 'bgm') onAnswer(e.data.on !== false);
  });
  win.parent.postMessage({ sv: 1, type: 'bgm' }, '*');
}
