// 배경음악: 눈꽃마을 저장소의 연날리기 곡(assets/music/game_kite.mp3).
// 브라우저 정책상 첫 터치(시작 버튼) 이후에만 재생된다. 소리를 끄거나 탭을 숨기면 멈춘다.

import { KITE_MUSIC_URL } from './village';

const VOLUME = 0.32;

class KiteBgm {
  private el: HTMLAudioElement | null = null;
  private enabled = true;
  private hidden = false;
  private wanted = false;

  private audio(): HTMLAudioElement {
    if (!this.el) {
      this.el = new Audio(KITE_MUSIC_URL);
      this.el.loop = true;
      this.el.volume = VOLUME;
      this.el.preload = 'auto';
    }
    return this.el;
  }

  /** 사용자 동작 안에서 불러야 재생된다 */
  start() {
    this.wanted = true;
    this.sync();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.sync();
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.sync();
  }

  private sync() {
    const play = this.wanted && this.enabled && !this.hidden;
    if (play) this.audio().play().catch(() => {});
    else this.el?.pause();
  }

  dispose() {
    this.wanted = false;
    this.el?.pause();
  }
}

export const kiteBgm = new KiteBgm();
