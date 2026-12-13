// PERFECT · 콤보. 구간 안에서 연속으로 버틴 시간에 따라 단계가 오른다.
// 균형은 회복시키지 않는다. PERFECT가 이어질수록 연이 더 높이 쑥 오른다 (logic.ts perfectBoost).

import { COMBO } from '../constants';
import type { ComboState, SimEvent } from '../types';

export function createCombo(): ComboState {
  return { streak: 0, combo: 0, tier: 'none', maxCombo: 0, bestStreak: 0, outTime: 0 };
}

/** PERFECT COMBO 횟수: 연속 10초 = 1, 이후 5초마다 +1 */
export function comboCountAt(streak: number): number {
  if (streak < COMBO.COMBO_AT) return 0;
  return 1 + Math.floor((streak - COMBO.COMBO_AT) / COMBO.COMBO_EVERY);
}

export function updateCombo(c: ComboState, overlap: number, dt: number): { events: SimEvent[] } {
  const events: SimEvent[] = [];

  if (overlap < COMBO.MIN_OVERLAP) {
    // 아주 잠깐 벗어난 것은 봐준다: 연속 시간은 멈추지만 끊기지는 않는다
    c.outTime += dt;
    if (c.outTime < COMBO.BREAK_GRACE && c.streak > 0) return { events };
    if (c.streak >= COMBO.GOOD_AT) events.push('comboBreak');
    c.streak = 0;
    c.combo = 0;
    c.tier = 'none';
    return { events };
  }

  c.outTime = 0;
  const prev = c.streak;
  c.streak += dt;
  c.bestStreak = Math.max(c.bestStreak, c.streak);
  const crossed = (at: number) => prev < at && c.streak >= at;

  if (crossed(COMBO.GOOD_AT)) {
    c.tier = 'good';
    events.push('good');
  }
  if (crossed(COMBO.PERFECT_AT)) {
    c.tier = 'perfect';
    events.push('perfect');
  }
  const count = comboCountAt(c.streak);
  if (count > c.combo) {
    c.combo = count;
    c.tier = 'combo';
    c.maxCombo = Math.max(c.maxCombo, count);
    events.push('combo');
  }
  return { events };
}
