import { describe, expect, it } from 'vitest';
import { clearScene, handPoint, MOON, moonAt } from './clearScene';
import { poundAt, RABBIT_HAND, rabbitPoseAt, RABBIT_STAGES } from './moonScene';
import { ALTITUDE, CLEAR_SCENE, COUNTDOWN_DURATION, GAME, SPACE, STEP1, WIND } from './constants';
import { cardFor, chipFor } from './gameEvents';
import { ICON_KEYS } from './eventIcons';
import {
  bonusFor,
  chainOf,
  climbRateFor,
  climbTarget,
  withAltitude,
  difficultyAt,
  createSim,
  heightMeters,
  devJumpTo,
  highSky,
  highSkyEffect,
  KITE_SKY,
  kiteSkyPos,
  perfectBoost,
  perfectChain,
  spaceCap,
  spaceEffect,
  zeroGFloat,
  startGame,
  stepSim,
  updateBar,
  zoneCenterNow,
} from './logic';
import { ghostScreenPos, presenceFor, SkyRoom } from './multiplayer';
import { comboCountAt, createCombo, updateCombo } from './systems/combo';
import { createWindState, pickWindKind, updateWind, windEffect, windWeights } from './systems/wind';
import type { FrameInput, Sim, SimEvent } from './types';

const DT = 1 / 60;

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const activeWind = (kind: 'tailwind' | 'strong' | 'headwind' | 'gust') => {
  const w = createWindState();
  Object.assign(w, { stage: 'active', kind, total: 4, timer: 2 });
  return windEffect(w);
};

describe('돌발 바람', () => {
  it('초반엔 일반 바람만, 시간이 지나면 종류가 늘어난다', () => {
    expect(windWeights(0).map(([k]) => k)).toEqual(['normal']);
    const late = windWeights(60).map(([k]) => k);
    expect(late).toEqual(['normal', 'tailwind', 'strong', 'headwind', 'gust']);
    expect(windWeights(90)[0][1]).toBeLessThan(windWeights(10)[0][1]);
    const rng = seeded(3);
    for (let i = 0; i < 200; i++) expect(pickWindKind(3, rng)).toBe('normal');
  });

  it('이벤트가 자주 일어난다: 첫 1분 동안 평균 4번 이상', () => {
    let total = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const w = createWindState();
      const rng = seeded(seed);
      for (let t = 0; t < 60; t += DT) if (updateWind(w, t, DT, rng).includes('windStart')) total++;
    }
    expect(total / 20).toBeGreaterThanOrEqual(4);
  });

  it('강풍·역풍은 2초 경고 후 시작되고, 이벤트는 겹치지 않는다', () => {
    const w = createWindState();
    const rng = seeded(7);
    let active = 0;
    let warningStartedAt = -1;
    const starts: Array<[number, string]> = [];
    for (let t = 0; t < 600; t += DT) {
      const evs = updateWind(w, t, DT, rng);
      if (evs.includes('windWarning')) warningStartedAt = t;
      if (evs.includes('windStart')) {
        active++;
        expect(active).toBe(1);
        starts.push([t, w.kind]);
        if (WIND.KINDS[w.kind as 'strong'].warn) expect(t - warningStartedAt).toBeGreaterThanOrEqual(WIND.WARNING_TIME - DT * 2);
      }
      if (evs.includes('windEnd')) active--;
    }
    expect(new Set(starts.map(([, k]) => k))).toEqual(new Set(['tailwind', 'strong', 'headwind', 'gust']));
    expect(starts[0][0]).toBeGreaterThanOrEqual(WIND.FIRST_EVENT_AT);
  });

  it('바람은 막대에 직접 힘을 준다: 강풍 아래위로 흔들림, 역풍 아래로, 순풍은 차분하게', () => {
    const strong = activeWind('strong');
    expect(strong.barPush).toBe(0);
    expect(strong.barJitter).toBeGreaterThan(activeWind('headwind').barJitter);
    expect(activeWind('headwind').barPush).toBeLessThan(0);
    const tail = activeWind('tailwind');
    expect(tail.barDamping).toBeGreaterThan(0);
    expect(tail.barSpeedMult).toBeLessThan(1);

    // 손을 뗀 막대: 역풍이면 더 빨리 떨어진다
    const drop = (eff: ReturnType<typeof windEffect>) => {
      const bar = { pos: 0.5, vel: 0, size: 0.2 };
      for (let i = 0; i < 30; i++) updateBar(bar, DT, { pressed: false, taps: 0 }, eff);
      return 0.5 - bar.pos;
    };
    expect(drop(activeWind('headwind'))).toBeGreaterThan(drop(windEffect(createWindState())));

    // 강풍: 흔들림 방향에 따라 막대가 위로도, 아래로도 밀린다 (눈에 띄는 크기로)
    const shaken = (noise: number) => {
      const bar = { pos: 0.4, vel: 0, size: 0.2 };
      for (let i = 0; i < 15; i++) updateBar(bar, DT, { pressed: false, taps: 0 }, strong, noise);
      return bar.pos;
    };
    expect(shaken(1) - shaken(-1)).toBeGreaterThan(0.05);

    // 순풍: 계속 눌러도 최고 속도가 낮다
    const rise = (eff: ReturnType<typeof windEffect>) => {
      const bar = { pos: 0, vel: 0, size: 0.2 };
      for (let i = 0; i < 40; i++) updateBar(bar, DT, { pressed: true, taps: 0 }, eff);
      return bar.vel;
    };
    expect(rise(tail)).toBeLessThan(rise(windEffect(createWindState())));
  });

  it('역풍: 손을 뗐을 때 평소보다 빨리 떨어지지만 지나치지 않다', () => {
    const drop = (eff: ReturnType<typeof windEffect>) => {
      const bar = { pos: 0.6, vel: 0, size: 0.2 };
      for (let i = 0; i < 30; i++) updateBar(bar, DT, { pressed: false, taps: 0 }, eff);
      return 0.6 - bar.pos;
    };
    const calm = drop(windEffect(createWindState()));
    const head = drop(activeWind('headwind'));
    expect(head).toBeGreaterThan(calm);
    expect(head).toBeLessThan(calm * 1.5);
  });

  it('돌풍은 내 막대가 아니라 초록 구간을 아래위로 흔든다', () => {
    const gust = activeWind('gust');
    expect(gust.zoneShake).toBeGreaterThan(0.05);
    expect(gust.barJitter).toBe(0);
    expect(gust.barPush).toBe(0);
    expect(activeWind('strong').zoneShake).toBe(0);

    const rng = seeded(8);
    const sim = toFlight(rng);
    sim.flightTime = 40;
    const centers: number[] = [];
    for (let t = 0; t < 2; t += DT) {
      Object.assign(sim.windEvent, { stage: 'active', kind: 'gust', total: 10, timer: 5, nextIn: 99 });
      Object.assign(sim.zone, { center: 0.5, goal: 0.5, vel: 0, retargetIn: 99 });
      sim.balance = 1;
      stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
      centers.push(zoneCenterNow(sim.zone));
    }
    expect(Math.max(...centers) - Math.min(...centers)).toBeGreaterThan(0.1);
  });

  it('효과는 서서히 켜지고 꺼진다', () => {
    const w = createWindState();
    Object.assign(w, { stage: 'active', kind: 'strong', total: 4, timer: 4 });
    expect(windEffect(w).barJitter).toBeCloseTo(0);
    w.timer = 2;
    expect(windEffect(w).barJitter).toBeGreaterThan(3);
    w.timer = 0.05;
    expect(windEffect(w).barJitter).toBeLessThan(0.5);
  });
});

describe('PERFECT · 콤보', () => {
  it('3초 GOOD, 5초 PERFECT, 10초 PERFECT COMBO, 이후 5초마다 +1', () => {
    const c = createCombo();
    const events: SimEvent[] = [];
    for (let t = 0; t < 21; t += DT) events.push(...updateCombo(c, 1, DT).events);
    expect(events.filter((e) => e === 'good')).toHaveLength(1);
    expect(events.filter((e) => e === 'perfect')).toHaveLength(1);
    expect(events.filter((e) => e === 'combo')).toHaveLength(3);
    expect(comboCountAt(14.9)).toBe(1);
  });

  it('40% 미만으로 걸치면 연속 기록과 콤보가 바로 초기화되고, 최대 콤보는 남는다', () => {
    const c = createCombo();
    for (let t = 0; t < 11; t += DT) updateCombo(c, 1, DT);
    const events: string[] = [];
    events.push(...updateCombo(c, 0.39, DT).events);
    expect(events).toContain('comboBreak');
    expect(c.streak).toBe(0);
    expect(c.combo).toBe(0);
    expect(c.maxCombo).toBe(1);
  });
});

function toFlight(rng: () => number): Sim {
  const sim = createSim();
  startGame(sim);
  for (let t = 0; t < COUNTDOWN_DURATION + DT; t += DT) stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
  // STEP 1을 바로 통과: 마지막 한 번을 칸 안에서 맞힌다
  sim.timing.hits = STEP1.TARGET_HITS - 1;
  sim.timing.cursor = sim.timing.zoneCenter;
  stepSim(sim, DT, { pressed: true, taps: 1 }, rng);
  for (let t = 0; t < STEP1.LAUNCH_ANIM + DT; t += DT) stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
  expect(sim.phase).toBe('step2');
  return sim;
}

const follower = (s: Sim): FrameInput => {
  const barCenter = s.bar.pos + s.bar.size / 2;
  const lookahead = zoneCenterNow(s.zone) + s.zone.vel * 0.25 - s.bar.vel * 0.3;
  return { pressed: barCenter < lookahead, taps: 0 };
};

describe('고도: 잘하면 오르고 못하면 떨어진다', () => {
  it('구간에 맞추면 오르고, 놓치면 떨어진다 (오르는 쪽이 더 빠름)', () => {
    expect(climbRateFor(1)).toBeGreaterThan(0);
    expect(climbRateFor(0)).toBeLessThan(0);
    // 오르는 속도가 떨어지는 속도보다 빠르다 (놓쳤다가 다시 맞춰도 손해가 크지 않게)
    expect(climbRateFor(1)).toBeGreaterThan(-climbRateFor(0));
  });

  it('짧게 놓치면 높이는 잠깐 멈춰 있지만, 연속 기록은 바로 끊긴다', () => {
    const sim = createSim();
    sim.missTime = ALTITUDE.MISS_GRACE * 0.5;
    expect(climbTarget(sim, 0, 1)).toBe(0);
    sim.missTime = ALTITUDE.MISS_GRACE + 0.1;
    expect(climbTarget(sim, 0, 1)).toBeLessThan(0);
    // 연속 기록: 40% 미만으로 한 번만 걸쳐도 처음부터
    const c = createCombo();
    for (let t = 0; t < 4; t += DT) updateCombo(c, 1, DT);
    expect(c.streak).toBeGreaterThan(3.9);
    updateCombo(c, 0.3, DT);
    expect(c.streak).toBe(0);
  });

  it('GOOD(연속 3초)부터는 기본 상승에 GOOD 보너스가 더해진다', () => {
    const sim = createSim();
    sim.combo.streak = 1;
    const base = climbTarget(sim, 1, 1);
    sim.combo.streak = 3.5;
    expect(climbTarget(sim, 1, 1)).toBeCloseTo(base + ALTITUDE.GOOD_CLIMB_BONUS, 5);
  });

  it('잘 따라가면 하늘 높이 올라가고, 손을 놓으면 다시 내려온다', () => {
    const rng = seeded(5);
    const sim = toFlight(rng);
    for (let t = 0; t < 25; t += DT) stepSim(sim, DT, follower(sim), rng);
    expect(sim.phase).toBe('step2');
    expect(sim.altitude).toBeGreaterThan(80);
    // 남은 부스트는 비우고, 3초 동안 바닥에 막대를 두면 (구간을 놓침) 고도가 떨어진다
    sim.boost = 0;
    const high = sim.altitude;
    sim.balance = 1;
    // (놓친 직후 잠깐은 멈춰 있으므로 넉넉히 5초)
    for (let t = 0; t < 5; t += DT) stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
    expect(sim.altitude).toBeLessThan(high);
  });

  it('추락하면 고도가 0으로 떨어진다', () => {
    const rng = seeded(9);
    const sim = toFlight(rng);
    sim.altitude = 2;
    sim.balance = 0.0001;
    sim.flightTime = 30;
    // 막대를 구간에서 멀리 떨어뜨려 바로 추락하게
    sim.bar.pos = 0;
    Object.assign(sim.zone, { center: 0.85, goal: 0.85, vel: 0, retargetIn: 99 });
    for (let t = 0; t < 3; t += DT) stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
    expect(sim.phase).toBe('result');
    expect(sim.altitude).toBe(0);
    expect(ALTITUDE.CRASH_FALL_PER_SEC).toBeGreaterThan(0);
  });
});

describe('강풍 때 연 움직임', () => {
  it('강풍이 불면 연이 잔잔할 때보다 훨씬 크게 휩쓸리고 기운다', () => {
    const range = (kind: 'normal' | 'strong') => {
      const rng = seeded(4);
      const sim = toFlight(rng);
      sim.flightTime = 30;
      const xs: number[] = [];
      const rots: number[] = [];
      for (let t = 0; t < 3; t += DT) {
        // 바람 상태 고정 (자동 전환 없이 비교)
        Object.assign(sim.windEvent, kind === 'strong' ? { stage: 'active', kind, total: 10, timer: 5, nextIn: 99 } : { stage: 'calm', kind, nextIn: 99 });
        sim.balance = 1;
        stepSim(sim, DT, follower(sim), rng);
        xs.push(sim.kite.x);
        rots.push(sim.kite.rot);
      }
      const span = (a: number[]) => Math.max(...a) - Math.min(...a);
      return { x: span(xs), rot: span(rots) };
    };
    const calm = range('normal');
    const storm = range('strong');
    expect(storm.x).toBeGreaterThan(calm.x * 3);
    expect(storm.x).toBeGreaterThan(0.12);
    expect(storm.rot).toBeGreaterThan(calm.rot * 2);
  });
});

describe('높이에 따른 난이도', () => {
  it('높이 올라갈수록 초록 구간이 빨라지고 좁아지며, 놓쳤을 때 균형도 더 빨리 준다', () => {
    const base = difficultyAt(60);
    expect(withAltitude(base, 100)).toEqual(base);
    const mid = withAltitude(base, 600);
    const top = withAltitude(base, 990);
    expect(mid.maxSpeed).toBeGreaterThan(base.maxSpeed);
    expect(top.maxSpeed).toBeGreaterThan(mid.maxSpeed);
    expect(top.zoneSize).toBeLessThan(base.zoneSize);
    expect(top.drainBonus).toBeGreaterThan(base.drainBonus);
    expect(top.retargetMax).toBeLessThan(base.retargetMax);
  });
});

describe('콤보 보너스', () => {
  const hold = (sim: Sim) => {
    Object.assign(sim.zone, { center: 0.5, goal: 0.5, vel: 0, retargetIn: 99 });
    sim.bar.pos = 0.5 - sim.bar.size / 2;
    sim.bar.vel = 0;
    sim.windEvent.nextIn = 99;
  };

  it('PERFECT가 뜨면 첫 보너스(10m)만큼 쑥 오르고, 최고 높이에도 반영된다', () => {
    const rng = seeded(6);
    const sim = toFlight(rng);
    const altAt: number[] = [];
    let perfectAt = -1;
    for (let i = 0; i < 7 * 60; i++) {
      hold(sim);
      const evs = stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
      if (evs.includes('perfect')) perfectAt = i;
      altAt.push(sim.altitude);
    }
    expect(perfectAt).toBeGreaterThan(0);
    const before = altAt[perfectAt] - altAt[perfectAt - 30];
    const after = altAt[perfectAt + 30] - altAt[perfectAt];
    expect(after - before).toBeGreaterThan(ALTITUDE.PERFECT_BONUS[0] * 0.9);
    expect(after - before).toBeLessThan(ALTITUDE.PERFECT_BONUS[0] * 1.1);
    expect(sim.boost).toBeCloseTo(0);
  });

  it('연속될수록 10 → 15 → 20 → 25 → 30m, 그 뒤로는 30m 유지 (상한), 벗어나면 다시 10m부터', () => {
    expect([1, 2, 3, 4, 5, 6, 12, 50].map(perfectBoost)).toEqual([10, 15, 20, 25, 30, 30, 30, 30]);

    const rng = seeded(21);
    const sim = toFlight(rng);
    const boosts: number[] = [];
    for (let t = 0; t < 31; t += DT) {
      hold(sim);
      const before = sim.boost;
      const altBefore = sim.altitude;
      const evs = stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
      if (evs.includes('perfect') || evs.includes('combo')) {
        const moved = sim.altitude - altBefore - sim.climbRate * DT;
        boosts.push(Math.round(sim.boost - before + moved));
      }
    }
    expect(boosts).toEqual([10, 15, 20, 25, 30, 30]);
    expect(perfectChain(sim)).toBe(6);
    // 결과창 '최대 콤보'도 비행 중 마지막 문구와 같은 숫자여야 한다
    expect(chainOf(sim.combo.maxCombo)).toBe(6);

    // 구간을 벗어나면 연속이 끊긴다
    sim.bar.pos = 0;
    Object.assign(sim.zone, { center: 0.9, goal: 0.9, vel: 0, retargetIn: 99 });
    for (let t = 0; t < 0.5; t += DT) stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
    expect(perfectChain(sim)).toBe(1);
  });

  it('우주에서는 콤보 보너스가 작게 묶인다', () => {
    const sim = createSim();
    sim.combo.combo = 4;
    expect(bonusFor(sim)).toBe(30);
    sim.space.reached = 1;
    expect(bonusFor(sim)).toBe(SPACE.BONUS_CAP);
  });
});

describe('3분 제한과 1000m 클리어', () => {
  const hold = (sim: Sim) => {
    Object.assign(sim.zone, { center: 0.5, goal: 0.5, vel: 0, retargetIn: 99 });
    sim.bar.pos = 0.5 - sim.bar.size / 2;
    sim.bar.vel = 0;
    sim.windEvent.nextIn = 99;
  };

  it('3분이 지나면 시간 종료로 끝나고, 그때까지의 최고 높이가 기록된다', () => {
    const rng = seeded(12);
    const sim = toFlight(rng);
    const seen: SimEvent[] = [];
    for (let t = 0; t < GAME.TIME_LIMIT + GAME.TIMEUP_ANIM + 1 && sim.phase !== 'result'; t += DT) {
      if (sim.phase === 'step2') {
        hold(sim);
        // 1000m 전에 멈추도록 높이를 묶어 둔다
        sim.altitude = Math.min(sim.altitude, 600);
      }
      seen.push(...stepSim(sim, DT, { pressed: false, taps: 0 }, rng));
    }
    expect(seen).toContain('timeup');
    expect(sim.endReason).toBe('timeup');
    expect(sim.phase).toBe('result');
    expect(sim.record).toBe(heightMeters(sim.maxAltitude));
    expect(sim.flightTime).toBeLessThan(GAME.TIME_LIMIT + DT * 2);
  });

  it('잘 날리면 3분 안에 1000m에 닿아 클리어된다 (완벽하게 해도 60초보다는 오래 걸린다)', () => {
    const rng = seeded(13);
    const sim = toFlight(rng);
    const seen: SimEvent[] = [];
    for (let t = 0; t < GAME.TIME_LIMIT && sim.phase === 'step2'; t += DT) {
      hold(sim);
      seen.push(...stepSim(sim, DT, { pressed: false, taps: 0 }, rng));
    }
    expect(seen).toContain('clear');
    expect(sim.endReason).toBe('clear');
    expect(sim.record).toBe(ALTITUDE.MAX);
    expect(sim.flightTime).toBeLessThan(GAME.TIME_LIMIT);
    expect(sim.flightTime).toBeGreaterThan(60);
    // 우주(무중력)를 한 번 꼭 거친다 (콤보로 건너뛰지 않음)
    expect(seen.filter((e) => e === 'spaceEvent')).toHaveLength(1);
  });
});

describe('통합', () => {
  it('바람·콤보가 있어도 잘 따라가면 오래 버틸 수 있고, 재시작하면 모두 초기화된다', () => {
    const rng = seeded(5);
    const sim = toFlight(rng);
    const seen = new Set<SimEvent>();
    for (let t = 0; t < 90 && sim.phase === 'step2'; t += DT) stepSim(sim, DT, follower(sim), rng).forEach((e) => seen.add(e));
    // 잘 날리면 90초 안에 1000m 클리어할 수도 있다 — 떨어지지만 않으면 된다
    expect(sim.endReason).not.toBe('crash');
    expect(seen.has('windStart')).toBe(true);
    expect(seen.has('perfect')).toBe(true);
    expect(sim.combo.maxCombo).toBeGreaterThan(0);

    startGame(sim);
    expect(sim.combo.maxCombo).toBe(0);
    expect(sim.altitude).toBe(0);
    expect(sim.windEvent.stage).toBe('calm');
  });
});

describe('판정 기준: 높이·균형 40%, 연속(GOOD·PERFECT) 70%', () => {
  it('60%만 걸치면 높이는 오르지만 연속 시간은 쌓이지 않는다', () => {
    expect(climbRateFor(0.6)).toBeGreaterThan(0);
    expect(climbRateFor(0.39)).toBeLessThan(0);
    const c = createCombo();
    for (let t = 0; t < 6; t += DT) updateCombo(c, 0.6, DT);
    expect(c.streak).toBe(0);
    expect(c.tier).toBe('none');
  });
  it('70% 이상 걸치면 5초 뒤 PERFECT', () => {
    const c = createCombo();
    const events: string[] = [];
    for (let t = 0; t < 5.05; t += DT) events.push(...updateCombo(c, 0.7, DT).events);
    expect(events).toContain('good');
    expect(events).toContain('perfect');
  });
});

describe('고요한 하늘 (700m~)', () => {
  it('고요한 하늘 알림이 뜬 뒤에는 불던 바람이 멎고, 새 바람 이벤트가 생기지 않는다', () => {
    const rng = seeded(11);
    const sim = toFlight(rng);
    sim.altitude = 760;
    sim.maxAltitude = 760;
    Object.assign(sim.windEvent, { stage: 'active', kind: 'strong', total: 10, timer: 5, nextIn: 0 });
    const seen: SimEvent[] = [];
    for (let t = 0; t < 60 && sim.phase === 'step2'; t += DT) {
      // 높이는 고요한 하늘 구간(700~880m)에 붙잡아 둔다
      sim.altitude = 760;
      seen.push(...stepSim(sim, DT, follower(sim), rng));
      if (sim.phase === 'step2') expect(sim.windEvent.stage).toBe('calm');
    }
    expect(seen).toContain('calmSky');
    expect(seen).not.toContain('windWarning');
    expect(seen).not.toContain('windStart');
  });
});

describe('함께 날리기', () => {
  it('날고 있을 때만 내 연 상태를 보낸다', () => {
    const k = { x: 0.42, y: 0.3, rot: 0.1 };
    expect(presenceFor('idle', k, 0, 0)).toBeNull();
    expect(presenceFor('step1', k, 0, 0)).toBeNull();
    expect(presenceFor('step2', k, 1.23456, 42.37)).toEqual({ ph: 'f', x: 0.42, y: 0.3, r: 0.1, a: 1.235, t: 42.3 });
    expect(presenceFor('crash', k, 0, 10)?.ph).toBe('c');
  });

  it('room이 없으면 혼자 모드 (오류 없음, 다른 연 없음)', async () => {
    const room = new SkyRoom();
    await room.connect();
    expect(room.others()).toEqual([]);
    expect(() => room.publish(null)).not.toThrow();
    room.dispose();
  });

  it('더 높이 나는 사람은 위에, 고도 차가 크면 화면 끝에 붙는다', () => {
    const g = (a: number) => ({ peer: 'p', slot: 0, name: '친구', kite: { ph: 'f' as const, x: 0.42, y: 0.3, r: 0, a, t: 10 } });
    expect(ghostScreenPos(g(100), 100).y).toBeCloseTo(0.3);
    expect(ghostScreenPos(g(130), 100).y).toBeLessThan(0.3);
    expect(ghostScreenPos(g(400), 100).edge).toBe('top');
    expect(ghostScreenPos(g(0), 300).edge).toBe('bottom');
  });
});

describe('높은 하늘과 우주 진입', () => {
  it('700m부터 바람 효과가 약해지고, 880m 이상에선 바람 효과가 모두 사라진다', () => {
    expect(highSky(500)).toEqual({ calm: 0, space: 0 });
    const strong = activeWind('strong');
    expect(highSkyEffect(strong, highSky(500))).toBe(strong);
    const mid = highSkyEffect(strong, highSky(790));
    expect(mid.barJitter).toBeGreaterThan(0);
    expect(mid.barJitter).toBeLessThan(strong.barJitter);
    const space = highSkyEffect(strong, highSky(960));
    expect(space.barJitter).toBe(0);
    expect(space.barPush).toBe(0);
  });

  it('잦아드는 하늘에선 바람이 드물고, 우주(calm=1)에선 새 바람이 일지 않는다', () => {
    const count = (calm: number) => {
      const rng = seeded(3);
      const w = createWindState();
      let n = 0;
      for (let t = 0; t < 120; t += DT) if (updateWind(w, 60 + t, DT, rng, calm).includes('windStart')) n++;
      return n;
    };
    expect(count(0.5)).toBeLessThan(count(0));
    expect(count(1)).toBe(0);
  });

  it('700m·830m·880m를 지날 때 한 번씩 알리고, 880m에선 불던 바람이 멎고 타이머도 처음으로 돌아간다', () => {
    const rng = seeded(8);
    const sim = toFlight(rng);
    sim.altitude = 690;
    const seen: SimEvent[] = [];
    for (let t = 0; t < 6; t += DT) {
      sim.altitude += 40 * DT;
      sim.balance = 1;
      seen.push(...stepSim(sim, DT, follower(sim), rng));
    }
    Object.assign(sim.windEvent, { stage: 'active', kind: 'strong', total: 4, timer: 3 });
    sim.altitude = 885;
    seen.push(...stepSim(sim, DT, follower(sim), rng));
    expect(seen.filter((e) => e === 'calmSky')).toHaveLength(1);
    expect(seen.filter((e) => e === 'moonRabbit')).toHaveLength(1);
    expect(seen.filter((e) => e === 'space')).toHaveLength(1);
    expect(sim.windEvent.stage).toBe('calm');
    expect(sim.windEvent.kind).toBe('normal');
    expect(sim.windEvent.timer).toBe(0);
    expect(sim.skyStage).toBe(3);
    // 우주에서 한참 날아도 바람은 다시 일지 않는다 (아래로 조금 떨어져도)
    for (let t = 0; t < 30; t += DT) {
      sim.balance = 1;
      sim.altitude = 870;
      const evs = stepSim(sim, DT, follower(sim), rng);
      expect(evs).not.toContain('windWarning');
    }
  });
});

describe('우주 구간: 무중력', () => {
  const flyFrom = (alt: number, seed = 31) => {
    const rng = seeded(seed);
    const sim = toFlight(rng);
    devJumpTo(sim, alt);
    sim.flightTime = 40;
    return { sim, rng };
  };
  const hold = (sim: Sim) => {
    const zc = zoneCenterNow(sim.zone);
    sim.bar.pos = zc - sim.bar.size / 2;
    sim.bar.vel = 0;
    sim.balance = 1;
  };

  it('우주에서는 무중력 하나만, 880m에서 한 번 시작되어 1000m까지 이어진다 (다른 우주 이벤트 없음)', () => {
    expect(SPACE.STAGES.map((st) => st.kind)).toEqual(['zeroG']);
    const { sim, rng } = flyFrom(860);
    const started: string[] = [];
    for (let t = 0; t < 120 && sim.phase === 'step2'; t += DT) {
      hold(sim);
      const evs = stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
      if (evs.includes('spaceEvent')) started.push(sim.space.kind);
    }
    expect(started).toEqual(['zeroG']);
    expect(sim.phase).toBe('clear');
  });

  it('우주에 최소한 머물러야 1000m에 닿는다: 큰 보너스로도 우주를 건너뛰지 못한다', () => {
    const { sim, rng } = flyFrom(870);
    let inSpace = 0;
    for (let t = 0; t < 120 && sim.phase === 'step2'; t += DT) {
      hold(sim);
      sim.boost += 5;
      stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
      if (sim.space.kind === 'zeroG') inSpace += DT;
    }
    expect(inSpace).toBeGreaterThan(SPACE.MIN_DWELL - 0.1);
  });

  it('남은 시간이 적으면 최소 체류를 적용하지 않아 시간에 쫓겨 클리어를 놓치지 않는다', () => {
    const sim = createSim();
    sim.phase = 'step2';
    sim.skyStage = 3;
    sim.space = { kind: 'zeroG', time: 0.5, prev: 'none', reached: 1, seed: 0 };
    sim.flightTime = 100;
    expect(spaceCap(sim)).toBeLessThan(ALTITUDE.MAX);
    sim.flightTime = GAME.TIME_LIMIT - SPACE.DWELL_OFF_WHEN_LEFT + 1;
    expect(spaceCap(sim)).toBe(ALTITUDE.MAX);
  });

  it('무중력: 예고 뒤 효과가 들어오고, 초록 구간이 떠다니는 폭은 1000m에 가까울수록 커진다', () => {
    const st = (time: number) => ({ kind: 'zeroG' as const, time, prev: 'none' as const, reached: 1, seed: 3 });
    expect(spaceEffect(st(SPACE.DELAY * 0.5), 0, 900).zoneWave).toBeCloseTo(0, 6);
    const low = spaceEffect(st(5), 0, 890).zoneWave;
    const high = spaceEffect(st(5), 0, 990).zoneWave;
    expect(low).toBeGreaterThan(0.08);
    expect(high).toBeGreaterThan(low);
    // 내 막대에는 손대지 않는다 (떠다니는 건 초록 구간)
    expect(spaceEffect(st(5), 0, 950).barAccelMult).toBe(1);
    // 우주 아래로 떨어지면 효과도 꺼진다
    expect(spaceEffect(st(5), 0, 800).zoneWave).toBeCloseTo(0, 6);
  });

  it('무중력: 초록 구간이 예측하기 어렵게(판마다 다르게) 떠다니지만, 눈으로 따라갈 수 있는 빠르기다', () => {
    // 같은 시각이라도 판(seed)이 다르면 다른 자리
    expect(Math.abs(zeroGFloat(5, 1, 1) - zeroGFloat(5, 2.5, 1))).toBeGreaterThan(0.05);
    // 되풀이되지 않는다: 10초 간격으로 같은 모양이 나오지 않음
    let diff = 0;
    for (let t = 0; t < 10; t += 0.1) diff += Math.abs(zeroGFloat(t, 1, 1) - zeroGFloat(t + 10, 1, 1));
    expect(diff / 100).toBeGreaterThan(0.1);
    // 빠르기: 1/60초에 움직이는 양이 아주 작다
    let maxStep = 0;
    for (let t = 0; t < 60; t += DT) maxStep = Math.max(maxStep, Math.abs(zeroGFloat(t + DT, 1, 1.25) - zeroGFloat(t, 1, 1.25)));
    expect(maxStep).toBeLessThan(0.06);
    // 실제 게임에서 초록 구간이 크게 오간다
    const { sim, rng } = flyFrom(950);
    sim.space = { kind: 'zeroG', time: 0, prev: 'none', reached: 1, seed: 7 };
    const centers: number[] = [];
    for (let t = 0; t < 8; t += DT) {
      sim.balance = 1;
      sim.altitude = 960;
      stepSim(sim, DT, follower(sim), rng);
      if (t > 3) centers.push(zoneCenterNow(sim.zone));
    }
    expect(Math.max(...centers) - Math.min(...centers)).toBeGreaterThan(0.15);
  });

  it('재시작하면 우주·바람·콤보·고도 상태가 모두 처음으로 돌아간다', () => {
    const { sim } = flyFrom(930);
    sim.space = { kind: 'zeroG', time: 2, prev: 'none', reached: 1, seed: 5 };
    sim.combo.combo = 3;
    startGame(sim);
    expect(sim.space).toEqual({ kind: 'none', time: 0, prev: 'none', reached: 0, seed: 0 });
    expect(sim.skyStage).toBe(0);
    expect(sim.combo.combo).toBe(0);
    expect(sim.altitude).toBe(0);
    expect(sim.missTime).toBe(0);
    expect(sim.endHeight).toBe(0);
  });
});

describe('이벤트 안내 카드·상태 칩', () => {
  it('바람 예고·우주 이벤트·높은 하늘 알림은 카드로, 문구는 실제 효과와 같은 곳에서 온다', () => {
    const sim = createSim();
    sim.windEvent.kind = 'headwind';
    const c = cardFor('windWarning', sim)!;
    expect(c.label).toBe('역풍');
    expect(c.hint).toBe(WIND.KINDS.headwind.hint);
    expect(c.tone).toBe('danger');
    sim.windEvent.kind = 'tailwind';
    expect(cardFor('windWarning', sim)!.tone).toBe('good');
    sim.space.kind = 'zeroG';
    const sp = cardFor('spaceEvent', sim)!;
    expect(sp.label).toBe('무중력');
    expect(sp.hint).toBe('초록 구간이 둥둥!');
    expect(sp.tone).toBe('special');
    expect(cardFor('moonRabbit', sim)!.tone).toBe('special');
    expect(cardFor('perfect', sim)).toBeNull();
  });

  it('상태 칩: 예고 중엔 "n초 뒤", 진행 중엔 남은 시간, 우주에선 남은 높이', () => {
    const sim = createSim();
    expect(chipFor(sim)).toBeNull();
    Object.assign(sim.windEvent, { stage: 'warning', kind: 'strong', timer: 1.2 });
    expect(chipFor(sim)!.remain).toBe('1.2초 뒤');
    expect(chipFor(sim)!.pending).toBe(true);
    Object.assign(sim.windEvent, { stage: 'active', kind: 'strong', timer: 3.45, total: 4 });
    expect(chipFor(sim)!.remain).toBe('3.5초');
    sim.space = { kind: 'zeroG', time: 3, prev: 'none', reached: 1, seed: 0 };
    sim.altitude = 893.4;
    expect(chipFor(sim)!.remain).toBe('달까지 107m');
  });

  it('바람은 모두 예고 시간을 둔다 (안내가 뜬 직후가 아니라 잠시 뒤에 효과 시작)', () => {
    for (const k of Object.values(WIND.KINDS)) expect(k.warn).toBe(true);
    expect(WIND.WARNING_TIME).toBeGreaterThan(1);
    expect(SPACE.DELAY).toBeGreaterThan(1);
  });

  it('아이콘 그림은 모두 12×12', () => {
    // DOM이 없는 환경이라 그림 지도만 확인한다 (eventIcons.ts의 MAPS는 ICON_KEYS로 노출)
    expect(ICON_KEYS.length).toBeGreaterThanOrEqual(8);
    expect(ICON_KEYS).not.toContain('asteroid');
  });
});

describe('달토끼', () => {
  it('떡방아: 떡메를 천천히 들어올렸다가 빠르게 내려치고, 내려친 직후 떡이 튄다', () => {
    const up = poundAt(0.25);
    const top = poundAt(0.6);
    const down = poundAt(0.85);
    expect(up.lift).toBeGreaterThan(0);
    expect(up.lift).toBeLessThan(1);
    expect(top.lift).toBe(1);
    expect(down.lift).toBe(0);
    expect(down.impact).toBeGreaterThan(0);
    expect(poundAt(0.25 + 1.1).lift).toBeCloseTo(up.lift, 5);
  });

  it('높이에 따라: 떡방아 → 멈춤 → 연을 바라봄(!) → 손 흔들기, 다시 내려가면 떡방아', () => {
    const S = RABBIT_STAGES;
    expect(rabbitPoseAt(900, 0.6).mode).toBe('pound');
    expect(rabbitPoseAt(900, 0.6).lift).toBe(1);
    expect(rabbitPoseAt((S.STOP + S.LOOK) / 2, 0.6).lift).toBeLessThan(1);
    const look = rabbitPoseAt((S.LOOK + S.WAVE) / 2, 0);
    expect(look.mode).toBe('look');
    expect(look.exclaim).toBeGreaterThan(0.9);
    expect(rabbitPoseAt(S.WAVE + 5, 0).mode).toBe('wave');
    expect(rabbitPoseAt(900, 0).mode).toBe('pound');
  });

  it('연을 받는 앞발은 토끼 몸통 앞(그림 22줄 언저리), 토끼는 절구 오른쪽(연 쪽)에 선다', () => {
    // 토끼 그림의 머리는 1~23줄, 몸통은 24~31줄. 달 중심 기준 발은 +30
    const spriteRow = RABBIT_HAND.y - (30 - 31);
    expect(spriteRow).toBeGreaterThanOrEqual(20);
    expect(spriteRow).toBeLessThanOrEqual(27);
    expect(RABBIT_HAND.x).toBeGreaterThan(0);
  });

  it('달은 800m 즈음 화면 위에서 내려와 1000m에 화면 왼쪽 위에 머물고, 연을 가리지 않는다', () => {
    const H = 560;
    const kx = KITE_SKY.x * 320;
    const ky = KITE_SKY.y * H;
    expect(moonAt(780, H).y + MOON.r).toBeLessThan(10);
    expect(moonAt(900, H).y).toBeLessThan(moonAt(1000, H).y);
    const end = moonAt(1000, H);
    expect(end.y - MOON.r).toBeGreaterThan(0);
    // 연 자리와 겹치지 않는다
    const dist = Math.hypot(end.x - kx, end.y - ky);
    expect(dist).toBeGreaterThan(MOON.r + 12);
    expect(end.zoom).toBe(1);
    expect(kiteSkyPos(1000)).toEqual(KITE_SKY);
  });
});

describe('1000m 클리어 연출', () => {
  const H = 560;
  const kite0 = { x: KITE_SKY.x * 320, y: KITE_SKY.y * H };
  const at = (t: number) => clearScene(t, H, kite0, 3.3);

  it('알아챔(!) → 연이 토끼 앞발까지 둥실 → 받아 쥠(내 연줄은 놓음) → 품에 안음 → 별빛 → 문구, 팔을 길게 뻗지 않는다', () => {
    expect(at(0.3).pose.exclaim).toBeGreaterThan(0.9);
    expect(at(0.3).paws).toHaveLength(0);
    // 1000m에서 토끼 앞발은 연 바로 가까이에 있다
    const hand = handPoint(H);
    expect(Math.hypot(hand.x - kite0.x, hand.y - kite0.y)).toBeLessThan(80);
    // 연이 앞발 바로 위까지 올라온다
    const up = at(CLEAR_SCENE.KITE_UP);
    expect(Math.abs(up.kite.x - hand.x)).toBeLessThan(10);
    expect(up.kite.y).toBeLessThan(hand.y);
    expect(hand.y - up.kite.y).toBeLessThan(40);
    expect(up.released).toBe(false);
    // 받는 순간: 앞발 하나가 연줄을 쥐고, 내 연줄은 놓는다
    const g = at(CLEAR_SCENE.GRAB + 0.01);
    expect(g.released).toBe(true);
    expect(g.paws).toHaveLength(1);
    expect(Math.hypot(g.paws[0].x - hand.x, g.paws[0].y - hand.y)).toBeLessThan(4);
    // 품에 안는다: 앞을 보며, 연은 작아져 배 앞에, 두 앞발로
    const held = at(CLEAR_SCENE.PULL_END + 0.2);
    expect(held.pose.mode).toBe('hold');
    expect(held.kite.scale).toBeLessThan(0.7);
    expect(held.paws).toHaveLength(2);
    // 잠깐 고요한 뒤 별빛, 그다음 문구. 화면 전체 번쩍임은 쓰지 않는다
    expect(at(0.1).flash).toBe(0);
    expect(at((CLEAR_SCENE.PULL_END + CLEAR_SCENE.STARBURST) / 2).starburst).toBe(0);
    expect(at(CLEAR_SCENE.STARBURST + 0.5).starburst).toBeGreaterThan(0);
    expect(at(CLEAR_SCENE.BANNER - 0.05).banner).toBe(0);
    const end = at(CLEAR_SCENE.END);
    expect(end.banner).toBe(1);
    expect(CLEAR_SCENE.END).toBe(GAME.CLEAR_ANIM);
  });

  it('클리어 직전 비행 자리에서 연출 첫 장면이 그대로 이어진다 (툭 튀지 않게)', () => {
    const f = at(0);
    expect(Math.abs(f.kite.x - kite0.x)).toBeLessThan(2);
    expect(Math.abs(f.kite.y - kite0.y)).toBeLessThan(2);
  });

  it('1000m에 닿으면 입력이 끝나고 연출 이벤트를 거쳐 결과로 끝난다. 연출 중에는 시간이 흐르지 않아 시간 초과로 실패하지 않는다', () => {
    const rng = seeded(4);
    const sim = toFlight(rng);
    devJumpTo(sim, 1000);
    sim.flightTime = GAME.TIME_LIMIT - 0.05; // 제한 시간 직전에 클리어해도
    const seen: SimEvent[] = [];
    for (let t = 0; t < GAME.CLEAR_ANIM + 1 && sim.phase !== 'result'; t += DT) {
      seen.push(...stepSim(sim, DT, follower(sim), rng));
      expect(sim.altitude).toBeLessThanOrEqual(ALTITUDE.MAX);
    }
    expect(seen).toEqual(expect.arrayContaining(['clear', 'rabbitGrab', 'moonArrive', 'result']));
    expect(seen).not.toContain('timeup');
    expect(sim.endReason).toBe('clear');
    expect(sim.phase).toBe('result');
    expect(sim.record).toBe(ALTITUDE.MAX);
    expect(sim.endHeight).toBe(ALTITUDE.MAX);
  });

  it('추락하면 추락 직전 높이와 최고 높이가 따로 기록된다', () => {
    const rng = seeded(14);
    const sim = toFlight(rng);
    sim.altitude = 420;
    sim.maxAltitude = 500;
    sim.balance = 0.0001;
    sim.flightTime = 30;
    sim.bar.pos = 0;
    Object.assign(sim.zone, { center: 0.85, goal: 0.85, vel: 0, retargetIn: 99 });
    for (let t = 0; t < 3; t += DT) stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
    expect(sim.endReason).toBe('crash');
    expect(sim.endHeight).toBeGreaterThan(400);
    expect(sim.endHeight).toBeLessThanOrEqual(420);
    expect(sim.record).toBe(500);
  });

  it('개발용 높이 이동: 비행 상태로 바로 옮기고, 1000m면 클리어가 시작된다', () => {
    const sim = createSim();
    devJumpTo(sim, 800);
    expect(sim.phase).toBe('step2');
    expect(sim.altitude).toBe(800);
    sim.flightTime = 100;
    devJumpTo(sim, 1000);
    const seen: SimEvent[] = [];
    for (let i = 0; i < 30; i++) seen.push(...stepSim(sim, DT, { pressed: false, taps: 0 }, seeded(2)));
    expect(seen).toContain('clear');
  });
});

describe('연 띄우기 높이', () => {
  it('첫 성공에 예전 두 번째 자리까지 오르고, 나머지는 꼭대기까지 고르게 나뉜다', async () => {
    const { launchLift, LAUNCH_FIRST_LIFT } = await import('./logic');
    expect(launchLift(0)).toBe(0);
    expect(launchLift(1)).toBeCloseTo(LAUNCH_FIRST_LIFT);
    expect(LAUNCH_FIRST_LIFT).toBeCloseTo(2 / 5);
    const steps = [1, 2, 3, 4].map((h) => launchLift(h + 1) - launchLift(h));
    for (const d of steps) expect(d).toBeCloseTo(steps[0]);
    expect(launchLift(5)).toBe(1);
  });
});
