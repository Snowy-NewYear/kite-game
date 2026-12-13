// 배경음악(bgm.ts) 검사: 음악이 실제로 나올 때만 맵에 알리고, 마을 배경음 설정을 따른다
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { KiteBgm } from './bgm';

let players: { paused: boolean }[];
beforeEach(() => {
  players = [];
  vi.stubGlobal(
    'Audio',
    class {
      paused = true;
      constructor() {
        players.push(this);
      }
      play() {
        this.paused = false;
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

it('처음 음악이 나올 때 한 번만 알린다', () => {
  const bgm = new KiteBgm();
  bgm.onFirstPlay = vi.fn();
  bgm.setEnabled(true);
  expect(bgm.onFirstPlay).not.toHaveBeenCalled(); // 시작을 누르기 전에는 마을 음악이 이어진다
  bgm.start();
  bgm.start();
  expect(bgm.onFirstPlay).toHaveBeenCalledTimes(1);
  expect(players[0].paused).toBe(false);
});

it('소리를 꺼 두었으면 알리지 않고, 켜는 순간 알린다', () => {
  const bgm = new KiteBgm();
  bgm.onFirstPlay = vi.fn();
  bgm.setEnabled(false);
  bgm.start();
  expect(bgm.onFirstPlay).not.toHaveBeenCalled();
  bgm.setEnabled(true);
  expect(bgm.onFirstPlay).toHaveBeenCalledTimes(1);
});

it('마을에서 배경음을 꺼 두었으면 나오지 않는다', () => {
  const bgm = new KiteBgm();
  bgm.start();
  bgm.setVillageOn(false);
  bgm.start();
  expect(players[0].paused).toBe(true);
});
