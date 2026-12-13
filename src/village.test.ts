// 눈꽃마을(맵)과 이야기하기(village.ts) 검사
import { describe, expect, it } from 'vitest';
import { askMusic, exitToVillage, isInVillage } from './village';

// 창(window) 흉내: parent가 자기 자신이면 주소로 바로 연 것, 다르면 맵 안(iframe)
function fakeWin(inside: boolean) {
  const sent: unknown[] = [];
  const parent = { postMessage: (m: unknown) => sent.push(m) };
  const win: any = { postMessage: () => {} };
  win.parent = inside ? parent : win;
  return { win, sent };
}

describe('맵으로 돌아가기', () => {
  it('맵 안에서는 맵에 나가기 신호({sv:1,type:"exit"})를 보내고 true', () => {
    const { win, sent } = fakeWin(true);
    expect(isInVillage(win)).toBe(true);
    expect(exitToVillage(win)).toBe(true);
    expect(sent).toEqual([{ sv: 1, type: 'exit' }]);
  });

  it('주소로 바로 열었으면 아무것도 보내지 않고 false', () => {
    const { win, sent } = fakeWin(false);
    expect(isInVillage(win)).toBe(false);
    expect(exitToVillage(win)).toBe(false);
    expect(sent).toEqual([]);
  });
});

describe('마을 음악과 겹치지 않기', () => {
  it('맵에 음악을 맡겠다고 알리고, 맵이 보낸 배경음 설정만 듣는다', () => {
    const { win, sent } = fakeWin(true);
    let hear: (e: unknown) => void = () => {};
    win.addEventListener = (_: string, f: typeof hear) => (hear = f);
    const heard: boolean[] = [];
    askMusic((on) => heard.push(on), win);
    expect(sent).toEqual([{ sv: 1, type: 'bgm' }]);
    hear({ source: {}, data: { sv: 1, type: 'bgm', on: false } });
    hear({ source: win.parent, data: null });
    hear({ source: win.parent, data: { sv: 1, type: 'exit' } });
    expect(heard).toEqual([]);
    hear({ source: win.parent, data: { sv: 1, type: 'bgm', on: false } });
    expect(heard).toEqual([false]);
  });

  it('주소로 바로 열었으면 아무것도 하지 않는다', () => {
    const { win, sent } = fakeWin(false);
    askMusic(() => {}, win);
    expect(sent).toEqual([]);
  });
});
