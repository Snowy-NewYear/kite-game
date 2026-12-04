// 연출 전용 카메라. 연의 높이(sim.altitude, m)를 부드럽게 따라간다.
// 잘 날리면 하늘로 오르고, 못하면 다시 마을 쪽으로 내려온다.
//
// 높이별 풍경 (constants.ts SKY_STAGES):
//   0~100m 한옥마을 / 100~300m 산과 구름 / 300~500m 구름 위
//   500~1000m 별이 뜨는 하늘 (800m 달토끼) / 1000m~ 우주 (클리어)

import type { Sim } from './types';

/** 레이어별 패럴랙스 배율: 1이면 100m 오를 때 화면 한 장만큼 아래로 지나간다 */
export const PARALLAX = {
  /** 먼 산봉우리 — 천천히 내려가 300m 언저리까지 보인다 */
  peaks: 0.16,
  /** 눈꽃마을 뒷산 (해 뜨는 산줄기) */
  ridge: 0.3,
  /** 눈꽃당·나무 */
  hall: 0.6,
  /** 초가집·대문·담장 */
  houses: 0.85,
  /** 마당·내 캐릭터 */
  front: 1,
  /** 떠다니는 구름 */
  driftClouds: 0.9,
  /** 구름 바닥: 산과 마을이 천천히 잠기는 구름 (아주 멀어서 느리게, 400m 언저리까지 보인다) */
  cloudFloor: 0.05,
  /** 달토끼 */
  moon: 0.5,
} as const;

/** 100m 오를 때 화면 몇 장만큼 지나가는지의 기준 (= 1화면/100m) */
export const SCREENS_PER_100M = 1;

/** 카메라가 연의 높이를 따라가는 속도 (클수록 빠름) */
const FOLLOW_RATE = 2;

export class Camera {
  /** 지금 화면이 보고 있는 높이 (m) */
  alt = 0;

  update(sim: Sim, dt: number) {
    const flying =
      sim.phase === 'step2' || sim.phase === 'crash' || sim.phase === 'result' || sim.phase === 'timeup' || sim.phase === 'clear';
    if (!flying) {
      // 새 판이 시작되면 땅으로 바로 돌아온다
      this.alt = 0;
      return;
    }
    this.alt += (sim.altitude - this.alt) * (1 - Math.exp(-FOLLOW_RATE * dt));
  }
}
