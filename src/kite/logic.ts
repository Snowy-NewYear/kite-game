// 연날리기 순수 게임 로직. DOM·React에 의존하지 않으므로 단위 테스트가 가능하다.
// 모든 갱신은 dt(초) 기반이라 프레임 속도와 무관하다.
// 배경·카메라 같은 연출은 여기 없다 (render.ts / camera.ts). 고도(altitude)는 여기서 정하지만
// 난이도·기록 계산에는 쓰이지 않는다 → 화면 연출이 물리에 영향을 주지 않는다.

import {
  ALTITUDE,
  COMBO,
  COUNTDOWN_DURATION,
  DIFFICULTY_CURVE,
  ENDLESS_RAMP,
  MAX_FRAME_DT,
  PARTIAL_DRAIN_BONUS_RATIO,
  GAME,
  HIGH_SKY,
  STEP1,
  STORM_KITE,
  WIND,
  STEP2,
  CLEAR_SCENE,
  ALTITUDE_DIFFICULTY,
  SPACE,
  type DifficultyPoint,
  type SpaceKind,
} from './constants';
import { createCombo, updateCombo } from './systems/combo';
import { createTiming, updateTiming } from './systems/timing';
import { createWindState, NO_WIND_EFFECT, updateWind, windEffect, type WindEffect } from './systems/wind';
import type { Bar, FrameInput, Phase, Sim, SimEvent, SpaceState, Zone } from './types';

export type Rng = () => number;

/** 연의 화면 기준 위치 (가로·세로 비율) */
/** 시작 자리: 울타리에 걸치지 않고 그 위, 캐릭터 손 앞에 떠 있게 */
export const KITE_GROUND = { x: 0.37, y: 0.72 };
export const KITE_STEP1_TOP = { x: 0.42, y: 0.44 };
export const KITE_SKY = { x: 0.42, y: 0.3 };
/** 예전 이름 (1000m에서 연 자리). 이제 연은 높이와 관계없이 늘 같은 자리에서 난다. */
export const KITE_AT_MOON = KITE_SKY;

/**
 * 높이에 따른 연의 화면 기준 자리 (비율).
 * 연은 늘 같은 자리에서 난다 — 달·달토끼는 연을 가리지 않도록 왼쪽으로 지나간다 (render.ts).
 */
export function kiteSkyPos(_altitude: number): { x: number; y: number } {
  return KITE_SKY;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const randRange = (rng: Rng, lo: number, hi: number) => lo + (hi - lo) * rng();

export function createSim(): Sim {
  return {
    phase: 'idle',
    paused: false,
    phaseTime: 0,
    clock: 0,
    taps: 0,
    timing: createTiming(),
    gauge: 0,
    lift: 0,
    flightTime: 0,
    bar: { pos: 0, vel: 0, size: STEP2.BAR_SIZE },
    zone: { center: 0.5, vel: 0, size: DIFFICULTY_CURVE[0].zoneSize, goal: 0.5, retargetIn: 2, shake: 0 },
    balance: STEP2.BALANCE_START,
    overlap: 0,
    windStrength: 0.15,
    windEvent: createWindState(),
    combo: createCombo(),
    altitude: 0,
    climbRate: 0,
    maxAltitude: 0,
    boost: 0,
    kite: { x: KITE_GROUND.x, y: KITE_GROUND.y, rot: -0.15, vy: 0, spin: 0 },
    record: 0,
    endReason: null,
    skyStage: 0,
    space: createSpace(),
    missTime: 0,
    endHeight: 0,
  };
}

export function createSpace(): SpaceState {
  return { kind: 'none', time: 0, prev: 'none', reached: 0, seed: 0 };
}

/** 처음 시작·재도전 모두 이 함수로 판 단위 상태를 완전히 초기화한다. */
export function startGame(sim: Sim): void {
  const clock = sim.clock;
  Object.assign(sim, createSim(), { clock });
  setPhase(sim, 'countdown');
}

export function resetToIdle(sim: Sim): void {
  const clock = sim.clock;
  Object.assign(sim, createSim(), { clock });
}

function setPhase(sim: Sim, phase: Phase) {
  sim.phase = phase;
  sim.phaseTime = 0;
}

/** STEP 2 경과 시간에 따른 기본 난이도 (구간 사이 선형 보간, 마지막 구간 이후 완만히 계속 상승) */
export function difficultyAt(t: number): DifficultyPoint {
  const curve = DIFFICULTY_CURVE;
  if (t <= curve[0].t) return { ...curve[0] };
  const last = curve[curve.length - 1];
  if (t >= last.t) {
    const extra = t - last.t;
    return {
      ...last,
      t,
      maxSpeed: Math.min(ENDLESS_RAMP.MAX_SPEED, last.maxSpeed + extra * ENDLESS_RAMP.SPEED_PER_SEC),
      zoneSize: Math.max(ENDLESS_RAMP.MIN_SIZE, last.zoneSize - extra * ENDLESS_RAMP.SIZE_PER_SEC),
      drainBonus: Math.min(ENDLESS_RAMP.MAX_DRAIN_BONUS, last.drainBonus + extra * ENDLESS_RAMP.DRAIN_PER_SEC),
    };
  }
  let i = 0;
  while (curve[i + 1].t < t) i++;
  const a = curve[i];
  const b = curve[i + 1];
  const k = (t - a.t) / (b.t - a.t);
  return {
    t,
    zoneSize: lerp(a.zoneSize, b.zoneSize, k),
    maxSpeed: lerp(a.maxSpeed, b.maxSpeed, k),
    accel: lerp(a.accel, b.accel, k),
    retargetMin: lerp(a.retargetMin, b.retargetMin, k),
    retargetMax: lerp(a.retargetMax, b.retargetMax, k),
    drainBonus: lerp(a.drainBonus, b.drainBonus, k),
  };
}

/**
 * 높이에 따른 난이도 더하기: ALTITUDE_DIFFICULTY.FROM부터 1000m까지 점점
 * 초록 구간이 빨라지고(속도·방향 전환), 좁아지고, 놓쳤을 때 균형이 더 빨리 준다.
 */
export function withAltitude(d: DifficultyPoint, altitude: number): DifficultyPoint {
  const A = ALTITUDE_DIFFICULTY;
  const k = clamp((altitude - A.FROM) / (ALTITUDE.MAX - A.FROM), 0, 1);
  if (k <= 0) return d;
  const e = k * k * (3 - 2 * k) * 0.5 + k * 0.5; // 처음엔 완만하게, 위로 갈수록 확실히
  return {
    ...d,
    maxSpeed: d.maxSpeed * (1 + (A.SPEED_MULT - 1) * e),
    accel: d.accel * (1 + (A.ACCEL_MULT - 1) * e),
    retargetMin: d.retargetMin * (1 - (1 - A.RETARGET_MULT) * e),
    retargetMax: d.retargetMax * (1 - (1 - A.RETARGET_MULT) * e),
    zoneSize: Math.max(ENDLESS_RAMP.MIN_SIZE, d.zoneSize + A.SIZE_ADD * e),
    drainBonus: d.drainBonus + A.DRAIN_ADD * e,
  };
}

/** 조작 바와 목표 구간의 겹침 비율. 짧은 쪽 길이를 기준으로 0~1. */
export function computeOverlap(bar: Bar, zone: { center: number; size: number }): number {
  const zoneLo = zone.center - zone.size / 2;
  const zoneHi = zone.center + zone.size / 2;
  const overlap = Math.min(bar.pos + bar.size, zoneHi) - Math.max(bar.pos, zoneLo);
  if (overlap <= 0) return 0;
  return clamp(overlap / Math.min(bar.size, zone.size), 0, 1);
}

/**
 * 겹침 정도에 따른 초당 균형 변화량.
 * 내 막대가 40%(STEP2.SUCCESS_OVERLAP) 이상 겹쳐야 균형이 회복된다. 그보다 적게 걸치면 높이와 함께 균형도 줄어든다
 * (조금 걸칠수록 덜, 하나도 안 겹치면 가장 빨리).
 */
export function balanceRate(overlap: number, drainBonus: number): number {
  const fullDrain = STEP2.BALANCE_DRAIN + drainBonus;
  if (overlap <= 0) return -fullDrain;
  const partialDrain = STEP2.BALANCE_PARTIAL_DRAIN + drainBonus * PARTIAL_DRAIN_BONUS_RATIO;
  if (overlap < STEP2.SUCCESS_OVERLAP) {
    const t = overlap / STEP2.SUCCESS_OVERLAP;
    return -(fullDrain + (partialDrain - fullDrain) * t);
  }
  return STEP2.BALANCE_GAIN * overlap - partialDrain * (1 - overlap);
}

/**
 * 조작 바 물리: 누르면 상승 가속, 떼면 하강 가속, 속도 제한, 경계 처리.
 * 바람은 막대에 직접 힘을 준다: 강풍은 아래위로 흔들고, 역풍은 살짝 누르고, 순풍은 차분하게.
 * noise는 -1~1의 흔들림 값 (호출하는 쪽에서 시간에 따라 만든다).
 */
export function updateBar(bar: Bar, dt: number, input: FrameInput, eff: WindEffect = NO_WIND_EFFECT, noise = 0): void {
  const accel = eff.barAccelMult;
  bar.vel += input.taps * STEP2.TAP_IMPULSE * accel;
  bar.vel += ((input.pressed ? STEP2.RISE_ACCEL : -STEP2.FALL_ACCEL) * accel + eff.barPush + eff.barJitter * noise) * dt;
  if (eff.barDamping > 0) bar.vel *= Math.exp(-eff.barDamping * dt);
  bar.vel = clamp(bar.vel, -STEP2.MAX_FALL_SPEED * eff.barSpeedMult, STEP2.MAX_RISE_SPEED * eff.barSpeedMult);
  bar.pos += bar.vel * dt;
  const top = 1 - bar.size;
  if (bar.pos < 0) {
    bar.pos = 0;
    bar.vel = bar.vel < -0.2 ? -bar.vel * STEP2.BOTTOM_BOUNCE : 0;
  } else if (bar.pos > top) {
    bar.pos = top;
    if (bar.vel > 0) bar.vel = 0;
  }
}

/** 지금 실제로 판정하고 그리는 구간 중심 (돌풍 흔들림 포함, 게이지 밖으로 나가지 않게) */
export function zoneCenterNow(zone: Zone): number {
  const half = zone.size / 2;
  return clamp(zone.center + zone.shake, half, 1 - half);
}

/**
 * 목표 구간: 정해진 목표 지점을 가속도 제한을 두고 부드럽게 따라간다.
 * 돌풍이면 그 위에 아래위 흔들림(shake)이 더해진다. shakeNoise는 -1~1.
 */
export function updateZone(
  sim: Sim,
  dt: number,
  diff: DifficultyPoint,
  rng: Rng,
  eff: WindEffect = NO_WIND_EFFECT,
  shakeNoise = 0,
): void {
  const zone = sim.zone;
  // 폭이 바뀌어도 순간이동하지 않도록 부드럽게
  const targetSize = diff.zoneSize + eff.zoneSizeAdd;
  zone.size += (targetSize - zone.size) * (1 - Math.exp(-4 * dt));
  const half = zone.size / 2;

  zone.retargetIn -= dt;
  // 무중력: 떠다니는 폭만큼 가장자리를 비워 둔다 (게이지 끝에서 뭉개지지 않게)
  const wave = eff.zoneWave ?? 0;
  if (wave > 0) zone.goal = clamp(zone.goal, half + wave, 1 - half - wave);
  if (zone.retargetIn <= 0 || Math.abs(zone.goal - zone.center) < 0.02) {
    zone.goal = clamp(pickGoal(zone.center, half, rng), half + wave, 1 - half - wave);
    zone.retargetIn = randRange(rng, diff.retargetMin, diff.retargetMax);
  }

  const desired = clamp((zone.goal - zone.center) * STEP2.ZONE_STEER, -diff.maxSpeed, diff.maxSpeed);
  const maxDv = diff.accel * dt;
  zone.vel += clamp(desired - zone.vel, -maxDv, maxDv);
  zone.center += zone.vel * dt;
  if (zone.center < half) {
    zone.center = half;
    zone.vel = Math.max(0, zone.vel);
  } else if (zone.center > 1 - half) {
    zone.center = 1 - half;
    zone.vel = Math.min(0, zone.vel);
  }
  zone.shake = eff.zoneShake * shakeNoise + wave * zeroGFloat(sim.clock, sim.space.seed, zeroGLevel(sim.altitude).speed);
}

function pickGoal(center: number, half: number, rng: Rng): number {
  const lo = half;
  const hi = 1 - half;
  for (let i = 0; i < 6; i++) {
    const g = randRange(rng, lo, hi);
    if (Math.abs(g - center) >= STEP2.ZONE_MIN_JUMP) return g;
  }
  return center > 0.5 ? lo : hi;
}

/** 지금 이어지고 있는 PERFECT 횟수: PERFECT(연속 5초) = 1, 이후 PERFECT COMBO마다 +1 */
export function perfectChain(sim: Sim): number {
  return chainOf(sim.combo.combo);
}

/** PERFECT COMBO 횟수 → 화면에 보여 주는 ×숫자 (첫 PERFECT까지 센다). 비행 중 문구와 결과창이 같이 쓴다 */
export function chainOf(combo: number): number {
  return combo + 1;
}

/** n번째 연속 PERFECT의 콤보 보너스 높이 (m): 10, 15, 20, 25, 30, 30 … */
export function perfectBoost(chain: number): number {
  const list = ALTITUDE.PERFECT_BONUS;
  return list[Math.min(list.length, Math.max(1, Math.floor(chain))) - 1];
}

/** 지금 받을 콤보 보너스 (우주에서는 상한이 낮다) */
export function bonusFor(sim: Sim): number {
  const b = perfectBoost(perfectChain(sim));
  return sim.space.reached > 0 ? Math.min(SPACE.BONUS_CAP, b) : b;
}

/** 고도 → 기록 높이 (m, 정수) */
export function heightMeters(altitude: number): number {
  return Math.max(0, Math.floor(altitude));
}

/** 기본 고도 변화량: 구간에 맞추면 오르고, 놓치면 오를 때보다 느리게 떨어진다 (GOOD 보너스·유예 제외) */
export function climbRateFor(overlap: number): number {
  if (overlap >= STEP2.SUCCESS_OVERLAP) return ALTITUDE.CLIMB_PER_SEC * overlap;
  return -ALTITUDE.FALL_PER_SEC * (1 - overlap / STEP2.SUCCESS_OVERLAP);
}

/**
 * 이번 프레임의 목표 상승 속도 (m/s).
 *   구간 안: 기본 상승 × 겹침 + GOOD(연속 3초) 이상이면 GOOD 보너스, 순풍·우주 배율
 *   구간 밖: MISS_GRACE 동안은 멈춤(0), 그 뒤로 천천히 하강
 */
export function climbTarget(sim: Sim, overlap: number, climbMult: number): number {
  if (overlap >= STEP2.SUCCESS_OVERLAP) {
    const good = sim.combo.streak >= COMBO.GOOD_AT ? ALTITUDE.GOOD_CLIMB_BONUS : 0;
    const spaceMult = sim.space.reached > 0 ? SPACE.CLIMB_MULT : 1;
    return (ALTITUDE.CLIMB_PER_SEC * overlap + good) * climbMult * spaceMult;
  }
  if (sim.missTime < ALTITUDE.MISS_GRACE) return 0;
  return climbRateFor(overlap);
}

function beginStep2(sim: Sim) {
  setPhase(sim, 'step2');
  sim.flightTime = 0;
  sim.balance = STEP2.BALANCE_START;
  const diff = difficultyAt(0);
  sim.zone = { center: 0.45, vel: 0, size: diff.zoneSize, goal: 0.45, retargetIn: 1.2, shake: 0 };
  sim.bar = { pos: 0.45 - STEP2.BAR_SIZE / 2, vel: 0, size: STEP2.BAR_SIZE };
  sim.windEvent = createWindState();
  sim.combo = createCombo();
  sim.altitude = 0;
  sim.climbRate = 0;
  sim.maxAltitude = 0;
  sim.boost = 0;
  sim.missTime = 0;
  sim.space = createSpace();
  sim.skyStage = 0;
}

/**
 * 개발용: 비행 중인 상태로 특정 높이로 바로 옮긴다 (배경·달토끼 확인용, 배포 화면에는 버튼이 없다).
 * 1000m로 옮기면 다음 프레임에 클리어 연출이 시작된다.
 */
export function devJumpTo(sim: Sim, meters: number): void {
  if (sim.phase !== 'step2') {
    const clock = sim.clock;
    Object.assign(sim, createSim(), { clock });
    beginStep2(sim);
  }
  // 1000m는 바로 아래에 두고 부스트로 넘겨, 실제 게임과 같은 길(clear 이벤트 → 기록 저장)로 클리어된다
  const top = meters >= ALTITUDE.MAX;
  sim.altitude = top ? ALTITUDE.MAX - 2 : Math.max(0, meters);
  sim.maxAltitude = Math.max(sim.maxAltitude, sim.altitude);
  sim.boost = top ? 30 : 0;
  sim.climbRate = 0;
  sim.balance = 1;
  sim.paused = false;
  // 건너뛴 높은 하늘 알림·우주 구간은 이미 지난 것으로 (점프한 구간의 이벤트만 새로 시작)
  sim.skyStage = sim.altitude >= HIGH_SKY.CALM_FULL ? 3 : sim.altitude >= HIGH_SKY.MOON_RABBIT ? 2 : sim.altitude >= HIGH_SKY.CALM_FROM ? 1 : 0;
  const below = SPACE.STAGES.filter((st) => sim.altitude >= st.to).length;
  sim.space = { ...createSpace(), reached: Math.min(below, SPACE.STAGES.length - 1) };
  if (top) sim.space = { kind: 'zeroG', time: SPACE.MIN_DWELL, prev: 'none', reached: SPACE.STAGES.length, seed: 0 };
  const home = kiteSkyPos(sim.altitude);
  sim.kite.x = home.x;
  sim.kite.y = home.y;
}

/** 한 프레임 진행. 일어난 이벤트를 돌려준다. */
export function stepSim(sim: Sim, rawDt: number, input: FrameInput, rng: Rng = Math.random): SimEvent[] {
  const events: SimEvent[] = [];
  if (sim.paused || rawDt <= 0) return events;
  const dt = Math.min(rawDt, MAX_FRAME_DT);
  sim.clock += dt;
  sim.phaseTime += dt;
  const k = sim.kite;

  switch (sim.phase) {
    case 'idle':
      k.x = KITE_GROUND.x;
      k.y = KITE_GROUND.y;
      k.rot = -0.15 + Math.sin(sim.clock * 2) * 0.03;
      sim.windStrength = 0.15;
      break;

    case 'countdown':
      if (sim.phaseTime >= COUNTDOWN_DURATION) setPhase(sim, 'step1');
      break;

    case 'step1': {
      // 타이밍 막대: 과녁 칸에 맞춰 누를 때마다 연이 한 칸씩 오른다
      sim.taps += input.taps;
      events.push(...updateTiming(sim.timing, dt, input.taps, rng));
      sim.gauge = clamp(sim.timing.hits / STEP1.TARGET_HITS, 0, 1);
      sim.lift += (launchLift(sim.timing.hits) - sim.lift) * (1 - Math.exp(-STEP1.LIFT_SMOOTHING * dt));
      placeStep1Kite(sim);
      if (sim.timing.hits >= STEP1.TARGET_HITS) {
        setPhase(sim, 'launch');
        events.push('step1Success');
      } else if (sim.phaseTime >= STEP1.DURATION) {
        setPhase(sim, 'drop');
        k.vy = 0;
        events.push('step1Fail');
      }
      break;
    }

    case 'launch': {
      const t = clamp(sim.phaseTime / STEP1.LAUNCH_ANIM, 0, 1);
      const e = easeOutCubic(t);
      const startX = lerp(KITE_GROUND.x, KITE_STEP1_TOP.x, sim.lift);
      const startY = lerp(KITE_GROUND.y, KITE_STEP1_TOP.y, sim.lift);
      // 위로 크게 솟았다가 비행 위치에 자리잡는다
      k.x = lerp(startX, KITE_SKY.x, e) + Math.sin(t * Math.PI) * 0.06;
      k.y = lerp(startY, KITE_SKY.y, e) - Math.sin(t * Math.PI) * 0.1;
      k.rot = Math.sin(t * Math.PI * 3) * 0.25 * (1 - t);
      sim.windStrength = 0.6;
      if (sim.phaseTime >= STEP1.LAUNCH_ANIM) {
        beginStep2(sim);
        events.push('step2Start');
      }
      break;
    }

    case 'drop': {
      k.vy += 0.9 * dt;
      k.y = Math.min(KITE_GROUND.y + 0.04, k.y + k.vy * dt);
      k.x += Math.sin(sim.phaseTime * 7) * 0.06 * dt;
      k.rot = Math.sin(sim.phaseTime * 9) * 0.4;
      if (sim.phaseTime >= STEP1.DROP_ANIM) {
        setPhase(sim, 'fail');
        events.push('fail');
      }
      break;
    }

    case 'step2':
      stepFlight(sim, dt, input, rng, events);
      break;

    case 'crash': {
      k.vy += 0.8 * dt;
      k.y += k.vy * dt;
      k.x += (sim.windStrength * 0.08 + Math.sin(sim.phaseTime * 5) * 0.05) * dt;
      k.rot += k.spin * dt;
      // 하늘에서 마을로 곤두박질 (배경이 따라 내려온다)
      sim.climbRate = -ALTITUDE.CRASH_FALL_PER_SEC;
      sim.altitude = Math.max(0, sim.altitude + sim.climbRate * dt);
      if (sim.phaseTime >= STEP2.CRASH_ANIM) {
        setPhase(sim, 'result');
        events.push('result');
      }
      break;
    }

    case 'timeup': {
      // 3분 끝: 연은 그 자리에서 잔잔히 떠 있다가 결과로
      k.x = KITE_SKY.x + Math.sin(sim.clock * 1.3) * 0.01;
      k.y = KITE_SKY.y + Math.cos(sim.clock * 1.1) * 0.008;
      k.rot = Math.sin(sim.clock * 2) * 0.05;
      if (sim.phaseTime >= GAME.TIMEUP_ANIM) {
        setPhase(sim, 'result');
        events.push('result');
      }
      break;
    }

    case 'clear': {
      // 1000m 클리어: 달토끼가 연줄을 잡아채 달로 끌고 간다 (clearScene.ts 시간표)
      // 높이는 1000m에 멈춘다 — 이 위로는 더 오르지 않는다
      sim.altitude = ALTITUDE.MAX;
      sim.climbRate = 0;
      sim.boost = 0;
      sim.windStrength *= Math.exp(-2 * dt);
      const t = sim.phaseTime;
      const prevT = t - dt;
      // 연·달토끼 팔의 실제 움직임은 render.ts가 clearScene.ts 시간표로 그린다. 여기선 연을 제자리에 잔잔히 둔다.
      const a = 1 - Math.exp(-5 * dt);
      k.rot *= 1 - a;
      if (prevT < CLEAR_SCENE.GRAB && t >= CLEAR_SCENE.GRAB) events.push('rabbitGrab');
      if (prevT < CLEAR_SCENE.PULL_END && t >= CLEAR_SCENE.PULL_END) events.push('moonArrive');
      if (sim.phaseTime >= GAME.CLEAR_ANIM) {
        setPhase(sim, 'result');
        events.push('result');
      }
      break;
    }

    case 'fail':
    case 'result':
      break;
  }
  return events;
}

function stepFlight(sim: Sim, dt: number, input: FrameInput, rng: Rng, events: SimEvent[]) {
  const k = sim.kite;
  sim.flightTime += dt;
  // 난이도 = 비행 시간에 따른 기본 난이도 + 높이 올라갈수록 조금씩 더 어려워짐
  const diff = withAltitude(difficultyAt(sim.flightTime), sim.altitude);

  // 높은 하늘: 700m부터 바람 이벤트가 끝나고 다시는 일지 않으며(고요한 하늘), 880m부터 우주
  const high = highSky(sim.altitude);
  if (sim.skyStage < 1 && sim.altitude >= HIGH_SKY.CALM_FROM) {
    sim.skyStage = 1;
    events.push('calmSky');
  }
  if (sim.skyStage < 2 && sim.altitude >= HIGH_SKY.MOON_RABBIT) {
    sim.skyStage = 2;
    events.push('moonRabbit');
  }
  if (sim.skyStage < 3 && sim.altitude >= HIGH_SKY.CALM_FULL) {
    sim.skyStage = 3;
    events.push('space');
  }
  // '고요한 하늘 · 바람이 잦아들어요!'가 뜬 뒤(700m~)에는 바람 이벤트가 새로 생기지 않는다
  const windless = sim.skyStage >= 1;

  // 바람 이벤트 → 막대(강풍·역풍·순풍) 또는 초록 구간(돌풍)에 주는 힘
  events.push(...updateWind(sim.windEvent, sim.flightTime, dt, rng, windless ? 1 : high.calm));
  if (windless && (sim.windEvent.stage !== 'calm' || sim.windEvent.kind !== 'normal')) {
    // 고요한 하늘에 들어서면 불던 바람(경고 중인 것 포함)도 바로 멎는다 (효과·타이머 모두 처음 상태로)
    sim.windEvent = { ...createWindState(), count: sim.windEvent.count, nextIn: WIND.GAP_MAX };
    events.push('windEnd');
  }

  // 우주 구간 이벤트: 고도에 따라 순서대로 한 번씩
  updateSpace(sim, dt, events, rng);

  const eff = combineEffects(highSkyEffect(windEffect(sim.windEvent), high), spaceEffect(sim.space, sim.clock, sim.altitude));
  // 흔들림: 서로 다른 주기의 사인을 섞어 불규칙하지만 결정적인 값.
  // 주기가 너무 빠르면 떨림이 상쇄돼 안 보이므로, 눈에 띄게 오르내리는 속도로 둔다.
  const noise = Math.sin(sim.clock * 4.7) * 0.6 + Math.sin(sim.clock * 9.3 + 1.3) * 0.4;
  const zoneNoise = Math.sin(sim.clock * 5.3) * 0.65 + Math.sin(sim.clock * 11.1 + 0.7) * 0.35;

  updateZone(sim, dt, diff, rng, eff, zoneNoise);
  updateBar(sim.bar, dt, input, eff, noise);
  sim.overlap = computeOverlap(sim.bar, { center: zoneCenterNow(sim.zone), size: sim.zone.size });
  sim.missTime = sim.overlap >= STEP2.SUCCESS_OVERLAP ? 0 : sim.missTime + dt;

  let rate = balanceRate(sim.overlap, diff.drainBonus);
  if (rate < 0) rate *= eff.drainMult;
  if (sim.flightTime < STEP2.GRACE_TIME) rate = Math.max(0, rate);
  sim.balance = clamp(sim.balance + rate * dt, 0, 1);

  const combo = updateCombo(sim.combo, sim.overlap, dt);
  events.push(...combo.events);
  // PERFECT·PERFECT COMBO: 콤보 보너스 높이를 더한다 (아래에서 몇 프레임에 걸쳐 쑥)
  if (combo.events.includes('perfect') || combo.events.includes('combo')) sim.boost += bonusFor(sim);

  // 고도: 기본 상승(잘하면 오르고, 못하면 잠깐 멈췄다가 천천히 떨어진다) + 콤보 보너스
  const target = climbTarget(sim, sim.overlap, eff.climbMult);
  const targetRate = sim.flightTime < STEP2.GRACE_TIME ? Math.max(0, target) : target;
  sim.climbRate += (targetRate - sim.climbRate) * (1 - Math.exp(-3 * dt));
  const boostRate = Math.max(ALTITUDE.PERFECT_BONUS[0], sim.boost) / ALTITUDE.PERFECT_BOOST_TIME;
  const boostStep = Math.min(sim.boost, boostRate * dt);
  sim.boost -= boostStep;
  let next = clamp(sim.altitude + sim.climbRate * dt + boostStep, 0, ALTITUDE.MAX);
  // 우주 구간을 건너뛰지 않게: 지금 구간에 충분히 머물기 전에는 다음 구간 문턱을 넘지 못한다 (넘친 보너스는 버린다)
  const cap = spaceCap(sim);
  if (next > cap && next > sim.altitude) {
    next = Math.max(sim.altitude, cap);
    sim.boost = 0;
  }
  sim.altitude = next;
  sim.maxAltitude = Math.max(sim.maxAltitude, sim.altitude);

  sim.windStrength = clamp((0.15 + Math.abs(sim.zone.vel) * 0.6) * (1 - high.calm * 0.85) + eff.visualStrength, 0, 1);
  placeFlyingKite(sim, eff);

  if (sim.balance <= 0) {
    sim.record = heightMeters(sim.maxAltitude);
    sim.endHeight = heightMeters(sim.altitude);
    sim.endReason = 'crash';
    setPhase(sim, 'crash');
    k.vy = -0.05;
    k.spin = 9;
    events.push('crash');
  } else if (sim.altitude >= ALTITUDE.MAX) {
    // 1000m 도달 = 클리어 (입력은 여기서 끝나고 연출로 넘어간다. 연출 중엔 비행 시간이 흐르지 않는다)
    sim.maxAltitude = ALTITUDE.MAX;
    sim.record = heightMeters(ALTITUDE.MAX);
    sim.endHeight = sim.record;
    sim.endReason = 'clear';
    sim.boost = 0;
    setPhase(sim, 'clear');
    events.push('clear');
  } else if (sim.flightTime >= GAME.TIME_LIMIT) {
    sim.record = heightMeters(sim.maxAltitude);
    sim.endHeight = heightMeters(sim.altitude);
    sim.endReason = 'timeup';
    setPhase(sim, 'timeup');
    events.push('timeup');
  }
}

// ───────── 우주 구간 ─────────

/** 지금 높이가 들어선 우주 구간 번호 (0 = 아직 우주 아님, 1~3) */
export function spaceStageAt(altitude: number): number {
  let n = 0;
  for (const st of SPACE.STAGES) if (altitude >= st.from) n++;
  return n;
}

/** 우주 이벤트 진행: 새 구간에 처음 들어서면 그 이벤트를 시작한다 (한 판에 구간마다 한 번, 한 프레임에 하나씩) */
export function updateSpace(sim: Sim, dt: number, events: SimEvent[], rng: Rng = Math.random): void {
  const st = sim.space;
  st.time += dt;
  if (sim.skyStage < 3) return;
  if (spaceStageAt(sim.altitude) > st.reached && st.reached < SPACE.STAGES.length) {
    const stage = SPACE.STAGES[st.reached];
    st.prev = st.kind;
    st.kind = stage.kind;
    st.time = 0;
    st.reached += 1;
    st.seed = rng() * 1000;
    events.push('spaceEvent');
  }
}

/** 이번 프레임에 오를 수 있는 최고 높이 (우주 구간 최소 체류) */
export function spaceCap(sim: Sim): number {
  if (timeLeft(sim) < SPACE.DWELL_OFF_WHEN_LEFT) return ALTITUDE.MAX;
  const st = sim.space;
  if (st.reached === 0) {
    // 아직 우주 밖: 첫 구간 문턱(880m)에서 한 번 멈춰 무중력이 시작되게
    return sim.skyStage >= 3 ? SPACE.STAGES[0].from + 0.5 : SPACE.STAGES[0].from + 0.5;
  }
  if (st.time >= SPACE.MIN_DWELL) {
    // 충분히 머물렀다: 다음 구간 문턱까지만 (그다음 구간도 꼭 시작되게)
    const nextStage = SPACE.STAGES[st.reached];
    return nextStage ? nextStage.from + 0.5 : ALTITUDE.MAX;
  }
  const cur = SPACE.STAGES[st.reached - 1];
  return cur.to - 0.5;
}

/** 무중력의 세기: 880m에서 1000m로 갈수록 초록 구간이 크게·빠르게 떠다닌다 */
export function zeroGLevel(altitude: number): { amp: number; speed: number } {
  const z = SPACE.ZERO_G;
  const k = clamp((altitude - SPACE.FROM) / (ALTITUDE.MAX - SPACE.FROM), 0, 1);
  return { amp: lerp(z.floatFrom, z.floatTo, k), speed: lerp(z.speedFrom, z.speedTo, k) };
}

/**
 * 무중력에서 초록 구간이 떠다니는 길 (-1~1).
 * 서로 나누어떨어지지 않는 주기의 물결 넷을 판마다 다른 위상(seed)으로 섞어, 되풀이되지 않고 예측하기 어렵다.
 * 다만 가장 빠른 물결도 눈으로 따라갈 수 있는 빠르기다.
 */
export function zeroGFloat(clock: number, seed: number, speed: number): number {
  const t = clock * speed;
  return (
    0.42 * Math.sin(t * 0.61 + seed) +
    0.28 * Math.sin(t * 1.13 + seed * 1.7) +
    0.18 * Math.sin(t * 1.97 + seed * 2.3) +
    0.12 * Math.sin(t * 2.89 + seed * 3.1)
  );
}

/** 우주 이벤트 한 가지의 최대 효과 */
function spaceKindEffect(kind: SpaceKind, _clock: number, altitude: number = SPACE.FROM): WindEffect {
  if (kind !== 'zeroG') return NO_WIND_EFFECT;
  return { ...NO_WIND_EFFECT, zoneWave: zeroGLevel(altitude).amp, zoneSizeAdd: SPACE.ZERO_G.zoneSizeAdd };
}

/** 효과를 w(0~1)만큼만 적용 */
function scaleEffect(e: WindEffect, w: number): WindEffect {
  const t1 = (m: number) => 1 + (m - 1) * w;
  return {
    barPush: e.barPush * w,
    barJitter: e.barJitter * w,
    barDamping: e.barDamping * w,
    barAccelMult: t1(e.barAccelMult),
    barSpeedMult: t1(e.barSpeedMult),
    zoneShake: e.zoneShake * w,
    zoneSizeAdd: e.zoneSizeAdd * w,
    drainMult: t1(e.drainMult),
    visualStrength: e.visualStrength * w,
    climbMult: t1(e.climbMult),
    zoneWave: e.zoneWave * w,
  };
}

/** 두 효과를 겹친다 (배율은 곱하고, 힘·폭은 더한다) */
export function combineEffects(a: WindEffect, b: WindEffect): WindEffect {
  if (b === NO_WIND_EFFECT) return a;
  return {
    barPush: a.barPush + b.barPush,
    barJitter: a.barJitter + b.barJitter,
    barDamping: a.barDamping + b.barDamping,
    barAccelMult: a.barAccelMult * b.barAccelMult,
    barSpeedMult: a.barSpeedMult * b.barSpeedMult,
    zoneShake: a.zoneShake + b.zoneShake,
    zoneSizeAdd: a.zoneSizeAdd + b.zoneSizeAdd,
    drainMult: a.drainMult * b.drainMult,
    visualStrength: a.visualStrength + b.visualStrength,
    climbMult: a.climbMult * b.climbMult,
    zoneWave: a.zoneWave + b.zoneWave,
  };
}

/** 지금 이벤트의 효과 세기 0~1 (예고 시간 뒤 서서히) */
export function spaceRamp(st: SpaceState): number {
  return clamp((st.time - SPACE.DELAY) / SPACE.RAMP, 0, 1);
}

/**
 * 우주 이벤트 효과: 예고(DELAY) 뒤 RAMP초에 걸쳐 들어온다. 우주 아래로 떨어지면(860m 밑) 효과도 꺼진다.
 */
export function spaceEffect(st: SpaceState, clock: number, altitude: number): WindEffect {
  if (st.kind === 'none') return NO_WIND_EFFECT;
  const inside = clamp((altitude - (SPACE.FROM - 20)) / 20, 0, 1);
  if (inside <= 0) return NO_WIND_EFFECT;
  const cur = scaleEffect(spaceKindEffect(st.kind, clock, altitude), spaceRamp(st) * inside);
  const fade = st.prev !== 'none' ? clamp(1 - st.time / SPACE.FADE, 0, 1) : 0;
  if (fade <= 0) return cur;
  return combineEffects(scaleEffect(spaceKindEffect(st.prev, clock, altitude), fade * inside), cur);
}

/**
 * 높은 하늘의 정도.
 *   calm  0~1: 700m부터 바람 이벤트가 약해지고 드물어져 880m에서 완전히 멎는다
 *   space 0~1: 우주(880m~)에 들어선 정도 (연출용)
 */
export function highSky(altitude: number): { calm: number; space: number } {
  const calm = clamp((altitude - HIGH_SKY.CALM_FROM) / (HIGH_SKY.CALM_FULL - HIGH_SKY.CALM_FROM), 0, 1);
  const space = clamp((altitude - HIGH_SKY.CALM_FULL) / 30, 0, 1);
  return { calm, space };
}

/** 바람 효과를 높이에 맞게 약화한다 (우주 효과는 spaceEffect가 따로 맡는다) */
export function highSkyEffect(eff: WindEffect, high: { calm: number; space: number }): WindEffect {
  if (high.calm <= 0) return eff;
  const w = 1 - high.calm;
  return scaleEffect(eff, w);
}

/** 연 띄우기에서 첫 성공 때 연이 오르는 높이 (땅 0 ~ 띄우기 꼭대기 1). 예전 두 번째 성공 자리 */
export const LAUNCH_FIRST_LIFT = 0.4;

/**
 * 성공 횟수 → 연의 높이 (0~1). 한 번만 맞혀도 연이 확 떠오르고,
 * 나머지 성공은 그 위에서 꼭대기까지 고르게 나눠 오른다 (5번: 0, 0.4, 0.55, 0.7, 0.85, 1).
 */
export function launchLift(hits: number): number {
  if (hits <= 0) return 0;
  const n = STEP1.TARGET_HITS;
  return clamp(LAUNCH_FIRST_LIFT + ((1 - LAUNCH_FIRST_LIFT) * (hits - 1)) / Math.max(1, n - 1), 0, 1);
}

/** 남은 비행 시간 (초) */
export function timeLeft(sim: Sim): number {
  return Math.max(0, GAME.TIME_LIMIT - sim.flightTime);
}

function placeStep1Kite(sim: Sim) {
  const k = sim.kite;
  const l = sim.lift;
  const wobble = Math.sin(sim.clock * 6) * 0.012 * l;
  k.x = lerp(KITE_GROUND.x, KITE_STEP1_TOP.x, l) + wobble;
  k.y = lerp(KITE_GROUND.y, KITE_STEP1_TOP.y, l) + Math.cos(sim.clock * 5) * 0.008 * l;
  k.rot = -0.15 * (1 - l) + Math.sin(sim.clock * 4) * 0.12 * l;
  sim.windStrength = 0.15 + l * 0.3;
}

/**
 * 균형이 좋으면 잔잔하게, 나쁘면 크게 흔들린다. 바와 구간의 어긋남 방향으로 기운다.
 * 고도가 떨어지는 중이거나 균형이 나쁘면 화면에서도 연이 아래로 처진다.
 */
function placeFlyingKite(sim: Sim, eff: WindEffect) {
  const k = sim.kite;
  const c = sim.clock;
  const instability = Math.pow(1 - sim.balance, 1.4);
  const calm = sim.windEvent.kind === 'tailwind' && sim.windEvent.stage === 'active' ? 0.5 : 1;
  const amp = (0.008 + instability * 0.09) * calm;
  // 무중력: 연도 천천히 크게 둥실둥실 (우주 효과가 들어온 만큼)
  const zeroG = sim.space.kind === 'zeroG' ? spaceRamp(sim.space) : sim.space.prev === 'zeroG' ? clamp(1 - sim.space.time / SPACE.FADE, 0, 1) : 0;
  const floatX = zeroG * 0.03 * Math.sin(c * 0.9);
  const floatY = zeroG * 0.035 * Math.sin(c * 1.4 + 0.6);
  const floatRot = zeroG * 0.35 * Math.sin(c * 0.7);
  const shake = eff.barJitter * 0.005;
  const error = sim.bar.pos + sim.bar.size / 2 - zoneCenterNow(sim.zone);
  // 균형이 나쁘면 처진다. 고도가 오르내리는 움직임은 render.ts가 카메라와의 높이 차로 보여 준다
  const sag = (1 - sim.balance) * 0.08;
  // 강풍: 연이 하늘에서 크게 휩쓸리고 출렁이며 기운다 (막대 흔들림과 같은 박자로 위아래 출렁)
  const storm = sim.windEvent.kind === 'strong' ? eff.barJitter / WIND.KINDS.strong.barJitter : 0;
  const swayX = storm * STORM_KITE.SWAY_X * (Math.sin(c * 2.3) * 0.7 + Math.sin(c * 5.9 + 0.8) * 0.3);
  const bobY = storm * STORM_KITE.BOB_Y * (Math.sin(c * 4.7) * 0.6 + Math.sin(c * 9.3 + 1.3) * 0.4);
  const tilt = storm * STORM_KITE.TILT * (Math.sin(c * 2.3 + 0.5) * 0.7 + Math.sin(c * 7.1) * 0.3);
  const home = kiteSkyPos(sim.altitude);
  k.x =
    home.x +
    (Math.sin(c * 1.3) * 0.6 + Math.sin(c * 3.7) * 0.4) * amp -
    error * 0.12 +
    swayX +
    floatX +
    Math.sin(c * 23) * shake;
  k.y =
    home.y +
    (Math.cos(c * 1.1) * 0.6 + Math.sin(c * 4.3) * 0.4) * amp * 0.8 +
    error * 0.08 +
    sag -
    bobY +
    floatY +
    Math.cos(c * 19) * shake;
  k.rot = clamp(-error * 1.4, -0.6, 0.6) + tilt + floatRot + Math.sin(c * 5.3) * (0.03 + instability * 0.5 + eff.visualStrength * 0.08);
}

export function isActivePhase(phase: Phase): boolean {
  return (
    phase === 'countdown' ||
    phase === 'step1' ||
    phase === 'launch' ||
    phase === 'step2' ||
    phase === 'crash' ||
    phase === 'drop' ||
    phase === 'timeup' ||
    phase === 'clear'
  );
}
