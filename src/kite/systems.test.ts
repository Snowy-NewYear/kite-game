import { describe, expect, it } from 'vitest';
import { clearScene, KITE_ANCHOR_DY, MOON, moonAt } from './clearScene';
import { poundAt } from './moonRabbit';
import { ALTITUDE, CLEAR_SCENE, COUNTDOWN_DURATION, GAME, STEP1, WIND } from './constants';
import { climbRateFor, createSim, heightMeters, devJumpTo, highSky, highSkyEffect, KITE_AT_MOON, KITE_SKY, kiteSkyPos, perfectBoost, perfectChain, startGame, stepSim, updateBar, zoneCenterNow } from './logic';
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

  it('구간을 벗어나면 연속 기록과 콤보가 초기화되고, 최대 콤보는 남는다', () => {
    const c = createCombo();
    for (let t = 0; t < 11; t += DT) updateCombo(c, 1, DT);
    const r = updateCombo(c, 0, DT);
    expect(r.events).toContain('comboBreak');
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
    for (let t = 0; t < 3; t += DT) stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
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

describe('PERFECT 부스트', () => {
  it('PERFECT가 뜨면 연이 약 5m 위로 쑥 오르고, 최고 높이에도 반영된다', () => {
    const rng = seeded(6);
    const sim = toFlight(rng);
    // 구간 한가운데 고정 → 오르는 속도는 일정, 5초째 PERFECT
    const hold = () => {
      Object.assign(sim.zone, { center: 0.5, goal: 0.5, vel: 0, retargetIn: 99 });
      sim.bar.pos = 0.5 - sim.bar.size / 2;
      sim.bar.vel = 0;
      sim.windEvent.nextIn = 99;
    };
    const altAt: number[] = [];
    let perfectAt = -1;
    for (let i = 0; i < 7 * 60; i++) {
      hold();
      const evs = stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
      if (evs.includes('perfect')) perfectAt = i;
      altAt.push(sim.altitude);
    }
    expect(perfectAt).toBeGreaterThan(0);
    // PERFECT 전 0.5초와 후 0.5초의 상승량 차이 ≈ 부스트
    const before = altAt[perfectAt] - altAt[perfectAt - 30];
    const after = altAt[perfectAt + 30] - altAt[perfectAt];
    expect(after - before).toBeGreaterThan(ALTITUDE.PERFECT_BOOST_STEP * 0.9);
    expect(after - before).toBeLessThan(ALTITUDE.PERFECT_BOOST_STEP * 1.1);
    expect(sim.boost).toBeCloseTo(0);
  });
});

describe('연속 PERFECT 부스트', () => {
  it('연속될수록 20m → 40m → 60m, 구간을 벗어나면 다시 20m부터', () => {
    // 연속될수록 20m씩 계속 커진다
    expect([1, 2, 3, 4, 9].map(perfectBoost)).toEqual([20, 40, 60, 80, 180]);
    expect(perfectBoost(50)).toBe(ALTITUDE.PERFECT_BOOST_MAX);

    const rng = seeded(21);
    const sim = toFlight(rng);
    const hold = () => {
      Object.assign(sim.zone, { center: 0.5, goal: 0.5, vel: 0, retargetIn: 99 });
      sim.bar.pos = 0.5 - sim.bar.size / 2;
      sim.bar.vel = 0;
      sim.windEvent.nextIn = 99;
    };
    // PERFECT·PERFECT COMBO가 뜬 순간 더해진 부스트 (= 남은 부스트가 늘어난 양 + 같은 프레임에 옮겨진 양)
    const boosts: number[] = [];
    for (let t = 0; t < 16; t += DT) {
      hold();
      const before = sim.boost;
      const altBefore = sim.altitude;
      const evs = stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
      if (evs.includes('perfect') || evs.includes('combo')) {
        const moved = sim.altitude - altBefore - sim.climbRate * DT;
        boosts.push(Math.round(sim.boost - before + moved));
      }
    }
    expect(boosts).toEqual([20, 40, 60]);
    expect(sim.combo.combo).toBe(2);
    expect(perfectChain(sim)).toBe(3);

    // 구간을 벗어나면 연속이 끊긴다
    sim.bar.pos = 0;
    Object.assign(sim.zone, { center: 0.9, goal: 0.9, vel: 0, retargetIn: 99 });
    stepSim(sim, DT, { pressed: false, taps: 0 }, rng);
    expect(perfectChain(sim)).toBe(1);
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

  it('잘 날리면 3분 안에 1000m에 닿아 클리어된다', () => {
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

describe('높은 하늘: 바람이 잦아들고 우주는 고요하다', () => {
  it('700m부터 바람 효과가 약해지고, 880m 이상에선 바람이 사라지고 무중력 관성이 생긴다', () => {
    expect(highSky(500)).toEqual({ calm: 0, space: 0 });
    const strong = activeWind('strong');
    expect(highSkyEffect(strong, highSky(500))).toBe(strong);
    const mid = highSkyEffect(strong, highSky(790));
    expect(mid.barJitter).toBeGreaterThan(0);
    expect(mid.barJitter).toBeLessThan(strong.barJitter);
    const space = highSkyEffect(strong, highSky(960));
    expect(space.barJitter).toBe(0);
    expect(space.barPush).toBe(0);
    expect(space.barDamping).toBeGreaterThan(0);
    expect(space.barAccelMult).toBeLessThan(1);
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

  it('700m·800m·880m를 지날 때 한 번씩 알리고, 880m에선 불던 바람도 멎는다', () => {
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
    sim.altitude = 900;
    seen.push(...stepSim(sim, DT, follower(sim), rng));
    expect(seen.filter((e) => e === 'calmSky')).toHaveLength(1);
    expect(seen.filter((e) => e === 'moonRabbit')).toHaveLength(1);
    expect(seen.filter((e) => e === 'space')).toHaveLength(1);
    expect(sim.windEvent.stage).toBe('calm');
    expect(sim.skyStage).toBe(3);
  });
});

describe('달토끼', () => {
  it('떡방아: 공이를 천천히 들어올렸다가 빠르게 내려치고, 내려친 직후 떡이 튄다', () => {
    const up = poundAt(0.25);
    const top = poundAt(0.56);
    const down = poundAt(0.8);
    expect(up.lift).toBeGreaterThan(0);
    expect(up.lift).toBeLessThan(1);
    expect(top.lift).toBe(1);
    expect(down.lift).toBe(0);
    expect(down.impact).toBeGreaterThan(0);
    // 내려치는 데 걸리는 시간이 들어올리는 시간보다 훨씬 짧다
    expect(poundAt(0.67).lift).toBeLessThan(0.8);
    expect(poundAt(1.25).lift).toBeCloseTo(up.lift, 5);
  });

  it('달은 800m 언저리에 화면 위쪽으로 들어와 1000m에 제자리, 다가오며 조금 커진다', () => {
    const H = 560;
    const at800 = moonAt(800, H);
    const at1000 = moonAt(1000, H);
    expect(at800.y + MOON.r).toBeGreaterThan(0);
    expect(at800.y).toBeLessThan(at1000.y);
    expect(at1000.zoom).toBeGreaterThan(at800.zoom);
  });

  it('800m부터 연이 달 옆으로 옮겨 가, 1000m엔 달보다 아래로 처지지 않는다', () => {
    const H = 560;
    const moon = moonAt(1000, H);
    const k = kiteSkyPos(1000);
    expect(kiteSkyPos(500)).toEqual(KITE_SKY);
    // 연 중심이 달 중심보다 위, 달 오른쪽
    expect(k.y * H).toBeLessThan(moon.y);
    expect(k.x * 320).toBeGreaterThan(moon.x);
  });
});

describe('1000m 클리어 연출', () => {
  const H = 560;
  const kite0 = { x: KITE_AT_MOON.x * 320, y: KITE_AT_MOON.y * H };
  const at = (t: number) => clearScene(t, H, kite0, 3.3);

  it('떡방아 멈춤 → 알아챔(!) → 팔 뻗기 → 연줄을 쥠 → 당김 → 품에 안음 → 우주 → 배너 순서', () => {
    expect(at(0.2).pose.hold).toBe(true);
    expect(at(CLEAR_SCENE.SETTLE - 0.01).pose.lift).toBeLessThan(0.05);

    const notice = at((CLEAR_SCENE.SETTLE + CLEAR_SCENE.NOTICE) / 2);
    expect(notice.pose.look).toBe(true);
    expect(notice.pose.exclaim).toBeGreaterThan(0.9);
    expect(notice.arm).toBeNull();

    const reach = at(CLEAR_SCENE.NOTICE + 0.15);
    expect(reach.arm?.holding).toBe(false);
    expect(reach.pose.armOut).toBe(true);

    // 쥐는 순간: 손끝이 연 아래로 비스듬히 내려온 연줄 위 (연은 토끼 머리를 가리지 않게 조금 오른쪽), 팔 길이는 몸에 맞게 짧다
    const grab = at(CLEAR_SCENE.GRAB + 0.01);
    expect(grab.arm?.holding).toBe(true);
    expect(grab.grip).not.toBeNull();
    const side = grab.kite.x - grab.grip!.x;
    expect(side).toBeGreaterThanOrEqual(6);
    expect(side).toBeLessThanOrEqual(18);
    expect(grab.grip!.y - grab.kite.y).toBeGreaterThan(KITE_ANCHOR_DY);
    const armLen = Math.hypot(grab.arm!.to.x - grab.arm!.from.x, grab.arm!.to.y - grab.arm!.from.y);
    expect(armLen).toBeGreaterThan(8);
    expect(armLen).toBeLessThan(20);

    // 당기면 연이 달 쪽(토끼 품)으로 와서 작아진다
    const moon = moonAt(1000, H);
    const dist = (f: ReturnType<typeof at>) => Math.hypot(f.kite.x - moon.x, f.kite.y - moon.y);
    const mid = at((CLEAR_SCENE.GRAB + CLEAR_SCENE.PULL_END) / 2);
    const held = at(CLEAR_SCENE.PULL_END + 0.1);
    expect(dist(held)).toBeLessThan(dist(grab));
    expect(held.kite.scale).toBeLessThan(mid.kite.scale + 0.01);
    expect(held.grip).not.toBeNull();

    // 마지막에 우주 풍경과 배너
    const end = at(CLEAR_SCENE.END);
    expect(end.space).toBe(1);
    expect(end.rise).toBeGreaterThan(0);
    expect(end.banner).toBe(1);
    expect(CLEAR_SCENE.END).toBe(GAME.CLEAR_ANIM);
  });

  it('클리어 직전 비행 자리에서 연출 첫 장면이 그대로 이어진다 (툭 튀지 않게)', () => {
    const f = at(0);
    expect(Math.abs(f.kite.x - kite0.x)).toBeLessThan(2);
    expect(Math.abs(f.kite.y - kite0.y)).toBeLessThan(2);
  });

  it('1000m에 닿으면 더 오르지 않고, 연출 이벤트를 거쳐 결과로 끝난다', () => {
    const rng = seeded(4);
    const sim = toFlight(rng);
    sim.altitude = ALTITUDE.MAX - 1;
    sim.balance = 1;
    sim.boost = 200;
    const seen: SimEvent[] = [];
    for (let t = 0; t < GAME.CLEAR_ANIM + 1 && sim.phase !== 'result'; t += DT) {
      seen.push(...stepSim(sim, DT, follower(sim), rng));
      expect(sim.altitude).toBeLessThanOrEqual(ALTITUDE.MAX);
    }
    expect(seen).toEqual(expect.arrayContaining(['clear', 'rabbitGrab', 'moonArrive', 'result']));
    expect(seen.indexOf('rabbitGrab')).toBeLessThan(seen.indexOf('moonArrive'));
    expect(sim.phase).toBe('result');
    expect(sim.record).toBe(ALTITUDE.MAX);
  });

  it('개발용 높이 이동: 비행 상태로 바로 옮기고, 1000m면 클리어가 시작된다', () => {
    const sim = createSim();
    devJumpTo(sim, 800);
    expect(sim.phase).toBe('step2');
    expect(sim.altitude).toBe(800);
    sim.flightTime = 100; // 한참 날던 중이어도 (구간을 놓쳐 떨어지는 중이어도) 클리어로 이어진다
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
