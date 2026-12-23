// 연날리기 밸런스·물리 상수. 조정은 이 파일에서만 하면 된다.
// 게이지 좌표는 모두 0(바닥)~1(꼭대기) 정규화 값, 시간은 초 단위.

export const COUNTDOWN_DURATION = 2.4;

// STEP 1: 가로 막대 위를 좌우로 오가는 표시가 과녁 칸에 들어올 때 누르기 (타이밍 게임)
export const STEP1 = {
  /** 제한 시간 */
  DURATION: 10,
  /** 연을 띄우는 데 필요한 성공 횟수 */
  TARGET_HITS: 5,
  /** 표시가 막대를 가로지르는 속도 (막대 길이/초) */
  CURSOR_SPEED: 0.7,
  /** 한 번 맞힐 때마다 빨라지는 양 (빗나가면 그만큼 다시 느려진다) */
  CURSOR_SPEED_UP: 0.1,
  /** 과녁 칸 폭 (막대 길이 비율) */
  ZONE_WIDTH: 0.26,
  /** 한 번 맞힐 때마다 좁아지는 양 (빗나가면 그만큼 다시 넓어진다) */
  ZONE_SHRINK: 0.02,
  /** 빗나가면 이만큼 성공 횟수가 줄어든다 (마구 누르기 방지) */
  MISS_PENALTY: 1,
  /** 누른 직후 이 시간 동안은 다시 눌러도 무시 (실수로 두 번 눌림 방지) */
  TAP_COOLDOWN: 0.18,
  /** 성공 시 연이 날아오르는 연출 시간 */
  LAUNCH_ANIM: 1.6,
  /** 실패 시 연이 떨어지는 연출 시간 */
  DROP_ANIM: 1.4,
  /** 화면상의 연 높이가 게이지를 따라가는 속도 (클수록 즉각적) */
  LIFT_SMOOTHING: 6,
} as const;

export const STEP2 = {
  /** 높이가 오르고 균형이 회복되는 겹침 비율 (내 막대의 40% 이상이 초록 구간 안). 미만이면 높이·균형 모두 내려간다 */
  SUCCESS_OVERLAP: 0.4,
  /** 플레이어 조작 바 길이 */
  BAR_SIZE: 0.2,
  /** 누르고 있을 때 상승 가속도 */
  RISE_ACCEL: 2.6,
  /** 손을 뗐을 때 하강 가속도 */
  FALL_ACCEL: 1.8,
  /** 최대 상승 속도 */
  MAX_RISE_SPEED: 0.95,
  /** 최대 하강 속도 */
  MAX_FALL_SPEED: 1.0,
  /** 터치 한 번마다 더해지는 위쪽 속도 (연타용) */
  TAP_IMPULSE: 0.14,
  /** 바닥에 닿을 때 튕기는 비율 */
  BOTTOM_BOUNCE: 0.3,

  /** 시작 균형 */
  BALANCE_START: 0.8,
  /** 완전히 겹쳤을 때 초당 균형 회복량 */
  BALANCE_GAIN: 0.5,
  /** 일부만 겹쳤을 때 겹치지 않은 비율만큼의 초당 감소량 */
  BALANCE_PARTIAL_DRAIN: 0.1,
  /** 전혀 겹치지 않을 때 초당 감소량 (난이도 보너스가 더해짐) */
  BALANCE_DRAIN: 0.22,
  /** 시작 직후 균형이 줄지 않는 유예 시간 */
  GRACE_TIME: 1.5,

  /** 목표 구간이 목표 지점을 따라가는 비례 계수 */
  ZONE_STEER: 2.2,
  /** 새 목표 지점은 현재 위치에서 최소 이만큼 떨어지게 */
  ZONE_MIN_JUMP: 0.15,

  /** 연이 회전하며 떨어지는 연출 시간 */
  CRASH_ANIM: 1.8,
} as const;

export interface DifficultyPoint {
  /** STEP 2 경과 시간 */
  t: number;
  zoneSize: number;
  /** 목표 구간 최대 이동 속도 (게이지/초) */
  maxSpeed: number;
  /** 목표 구간 가속도 — 방향 전환의 급격함 */
  accel: number;
  /** 목표 지점을 다시 정하는 간격 범위 */
  retargetMin: number;
  retargetMax: number;
  /** 완전 이탈 시 추가 균형 감소량 */
  drainBonus: number;
}

// 구간 사이는 선형 보간 → 난이도가 갑자기 튀지 않는다.
// 0~15초: 넓고 느림 / 15~30초: 속도 증가 / 30~60초: 좁아지고 방향 전환 잦음 / 60초~: 빠름
// (돌풍 등 돌발 상황은 아래 WIND 이벤트가 담당한다)
// drainBonus: 구간을 놓쳤을 때 균형이 더 빨리 줄어드는 양. 구간이 빨라지는 만큼 함께 커진다.
//   완전히 벗어났을 때 꽉 찬 균형이 바닥나는 시간 ≈ 1 / (BALANCE_DRAIN + drainBonus)
//   0초 3.8초 → 30초 2.6초 → 60초 2.1초 → 90초 1.7초 → 150초 1.4초
export const DIFFICULTY_CURVE: readonly DifficultyPoint[] = [
  // 3분 안에 사람이 1000m에 닿을 수 있도록 (2026-12-04) 전체적으로 낮춤: 구간 더 넓고 느리게, 놓쳤을 때 덜 줄게
  // 2026-12-13: 일반 플레이어도 3분을 버티며 800m 언저리까지 갈 수 있게, 놓쳤을 때 균형이 덜 줄도록 다시 낮춤
  // 2026-12-23: 1000m가 너무 쉽다는 피드백 → 초록 구간 최대 속도·가속도를 모두 15% 올림
  { t: 0, zoneSize: 0.36, maxSpeed: 0.115, accel: 0.345, retargetMin: 2.4, retargetMax: 3.2, drainBonus: 0 },
  { t: 15, zoneSize: 0.35, maxSpeed: 0.172, accel: 0.483, retargetMin: 2.0, retargetMax: 2.8, drainBonus: 0.02 },
  { t: 30, zoneSize: 0.33, maxSpeed: 0.241, accel: 0.69, retargetMin: 1.6, retargetMax: 2.4, drainBonus: 0.04 },
  { t: 60, zoneSize: 0.3, maxSpeed: 0.31, accel: 0.897, retargetMin: 1.3, retargetMax: 2.0, drainBonus: 0.07 },
  { t: 90, zoneSize: 0.28, maxSpeed: 0.368, accel: 1.058, retargetMin: 1.1, retargetMax: 1.7, drainBonus: 0.1 },
  { t: 150, zoneSize: 0.26, maxSpeed: 0.437, accel: 1.242, retargetMin: 0.9, retargetMax: 1.5, drainBonus: 0.14 },
];

/**
 * 높이 올라갈수록 더 어려워지는 정도 (2026-12-13 플레이 피드백). FROM에서 0, 1000m에서 최대.
 * 시간에 따른 난이도(DIFFICULTY_CURVE) 위에 더해진다. 우주(무중력)도 이 위에서 움직인다.
 */
export const ALTITUDE_DIFFICULTY = {
  FROM: 250,
  /** 초록 구간 최대 이동 속도 배율 */
  SPEED_MULT: 1.3,
  /** 방향 전환 가속도 배율 */
  ACCEL_MULT: 1.2,
  /** 목표 지점을 다시 정하는 간격 배율 (작을수록 자주 바뀜) */
  RETARGET_MULT: 0.85,
  /** 구간 폭 변화 */
  SIZE_ADD: -0.025,
  /** 놓쳤을 때 추가 균형 감소 */
  DRAIN_ADD: 0.015,
} as const;

/** 일부만 겹쳤을 때도 drainBonus의 이 비율만큼 더 줄어든다 (어설프게 걸쳐 있는 것도 점점 위험해짐) */
export const PARTIAL_DRAIN_BONUS_RATIO = 0.5;

// ───────── 돌발 바람 이벤트 ─────────

export type WindKind = 'normal' | 'tailwind' | 'strong' | 'headwind' | 'gust';

export interface WindKindConfig {
  label: string;
  /** 이 시간(STEP 2 경과) 이후부터 등장 */
  unlockAt: number;
  /** 뽑기 가중치 */
  weight: number;
  /** 지속 시간 범위 */
  duration: readonly [number, number];
  /** 시작 전 경고 표시 여부 */
  warn: boolean;
  /** 짧은 안내 (경고·진행 칩에 표시) */
  hint: string;
  // 바람은 노란 막대에 직접 힘을 준다 → 손에 바로 느껴진다
  /** 막대를 계속 미는 가속도 (+위 / -아래, 게이지/초²) */
  barPush: number;
  /** 막대를 떨게 하는 흔들림 가속도 세기 */
  barJitter: number;
  /** 막대 움직임을 잦아들게 하는 공기 저항 (초당) — 클수록 차분 */
  barDamping: number;
  /** 막대 가속도·최고 속도 배율 (1보다 작으면 부드럽고 느긋해짐) */
  barAccelMult: number;
  barSpeedMult: number;
  /** 초록 목표 구간이 아래위로 흔들리는 폭 (게이지 비율) */
  zoneShake: number;
  /** 목표 구간 폭 가산 */
  zoneSizeAdd: number;
  /** 균형 감소 배율 */
  drainMult: number;
  /** 연출용 바람 세기 0~1 (눈발·연줄·흔들림) */
  visualStrength: number;
  /** 기본 상승량 배율 (순풍만 1보다 큼) */
  climbMult: number;
}

export const WIND = {
  /** 첫 이벤트까지 잔잔한 시간 */
  FIRST_EVENT_AT: 6,
  /** 이벤트가 끝난 뒤 다음 이벤트까지의 간격 (겹치지 않음) */
  GAP_MIN: 3.5,
  GAP_MAX: 7,
  /** 예고 시간: 안내가 뜬 뒤 이 시간이 지나야 실제 효과가 시작된다 (모든 바람 공통) */
  WARNING_TIME: 1.6,
  /** '일반 바람'(이벤트 없음)이 뽑힐 가중치: 초반엔 높고 점점 낮아짐 */
  NORMAL_WEIGHT_START: 3,
  NORMAL_WEIGHT_END: 0.5,
  NORMAL_WEIGHT_FADE_TIME: 60,
  /** 시간이 지날수록 이벤트 효과가 세짐: 효과에 곱하는 값의 초당 증가량과 상한 */
  INTENSITY_PER_SEC: 0.004,
  INTENSITY_MAX: 1.35,
  KINDS: {
    // 순풍: 막대가 차분하고 느긋해지며 구간이 조금 넓어짐
    tailwind: {
      label: '순풍', unlockAt: 5, weight: 3, duration: [5, 7], warn: true, hint: '초록 구간이 넓어져요!',
      barPush: 0, barJitter: 0, barDamping: 2.2, barAccelMult: 0.75, barSpeedMult: 0.7, zoneShake: 0,
      zoneSizeAdd: 0.04, drainMult: 0.75, visualStrength: 0.3, climbMult: 1.3,
    },
    // 강풍: 내 노란 막대가 아래위로 마구 흔들림 → 흔들림을 버티며 구간에 붙어 있어야 함. 연도 크게 휘청인다.
    strong: {
      label: '강풍', unlockAt: 12, weight: 3, duration: [3.5, 5], warn: true, hint: '내 막대가 흔들려요!',
      barPush: 0, barJitter: 3.4, barDamping: 0, barAccelMult: 1, barSpeedMult: 1, zoneShake: 0,
      zoneSizeAdd: 0, drainMult: 1, visualStrength: 1, climbMult: 1,
    },
    // 역풍: 막대가 무거워짐 (무게추) → 조금 더 오래 눌러야 함
    headwind: {
      label: '역풍', unlockAt: 22, weight: 2, duration: [3.5, 5], warn: true, hint: '내 막대가 아래로 밀려요!',
      barPush: -0.7, barJitter: 0, barDamping: 0, barAccelMult: 1, barSpeedMult: 1, zoneShake: 0,
      zoneSizeAdd: 0, drainMult: 1, visualStrength: 0.6, climbMult: 1,
    },
    // 돌풍: 초록 기준 구간이 아래위로 흔들림 → 흔들리는 구간을 따라가야 함 (내 막대는 그대로)
    gust: {
      label: '돌풍', unlockAt: 30, weight: 2, duration: [3, 4.5], warn: true, hint: '초록 구간이 흔들려요!',
      barPush: 0, barJitter: 0, barDamping: 0, barAccelMult: 1, barSpeedMult: 1, zoneShake: 0.08,
      zoneSizeAdd: 0, drainMult: 1, visualStrength: 0.8, climbMult: 1,
    },
  } satisfies Record<Exclude<WindKind, 'normal'>, WindKindConfig>,
} as const;

/** 강풍 때 연이 하늘에서 크게 휘청이는 정도 (화면 비율·라디안) */
export const STORM_KITE = {
  /** 좌우로 크게 휩쓸리는 폭 */
  SWAY_X: 0.11,
  /** 위아래로 출렁이는 폭 */
  BOB_Y: 0.06,
  /** 기울어짐 (라디안) */
  TILT: 0.6,
} as const;

// ───────── PERFECT · 콤보 ─────────
// 콤보는 균형을 회복시키지 않는다. 대신 PERFECT가 이어질수록 정해진 보너스 높이가 더해진다 (ALTITUDE.PERFECT_BONUS).

export const COMBO = {
  /**
   * 연속 시간(GOOD·PERFECT·콤보)이 쌓이는 겹침 비율: 내 막대가 70% 이상 초록 구간 안에 있어야 한다.
   * 높이·균형은 이보다 느슨한 STEP2.SUCCESS_OVERLAP(40%)로 판정한다.
   */
  MIN_OVERLAP: 0.7,
  GOOD_AT: 3,
  PERFECT_AT: 5,
  /** 연속 10초 = PERFECT COMBO ×1, 이후 5초마다 +1 */
  COMBO_AT: 10,
  COMBO_EVERY: 5,
} as const;


// ───────── 연의 고도 (잘하면 오르고, 못하면 떨어짐) ─────────
// 고도 단위 = m. 상승은 두 갈래로 따로 관리한다.
//   1) 기본 상승: 구간 안에 있으면 꾸준히 (GOOD 단계부터는 조금 더) → GOOD만 이어가도 꾸준히 오른다
//   2) 콤보 보너스: PERFECT(연속 5초)와 PERFECT COMBO(이후 5초마다)마다 정해진 높이를 한 번에 더한다
// 수치는 자동 플레이 봇(숙련·일반·초보)으로 맞췄다 (2026-12-13).

export const ALTITUDE = {
  /** 구간에 잘 맞출 때 초당 기본 상승량 (m) */
  CLIMB_PER_SEC: 9.4,
  /** GOOD(연속 3초) 이상일 때 초당 더해지는 상승량 (m) */
  GOOD_CLIMB_BONUS: 1.0,
  /** 구간을 완전히 놓쳤을 때 초당 하강량 (m) — 오르는 속도보다 느리게 */
  FALL_PER_SEC: 2.4,
  /** 구간을 벗어난 뒤 이 시간 동안은 떨어지지 않고 멈춰 있다 (한두 번 MISS로 크게 손해 보지 않게) */
  MISS_GRACE: 0.7,
  /** 추락 연출 중 초당 하강량 (m) — 하늘에서 마을까지 곤두박질 */
  CRASH_FALL_PER_SEC: 450,
  /** 콤보 보너스 (m): n번째 연속 PERFECT. 마지막 값 이후로는 그대로 */
  PERFECT_BONUS: [10, 15, 20, 25, 30] as readonly number[],
  /** 보너스 높이를 대략 몇 초에 걸쳐 올려 줄지 (짧을수록 '쑥') */
  PERFECT_BOOST_TIME: 0.4,
  /** 이 높이에 닿으면 클리어 */
  MAX: 1000,
} as const;

/** 하위 호환: 예전 이름 (첫 PERFECT 보너스) */
export const PERFECT_FIRST_BONUS = ALTITUDE.PERFECT_BONUS[0];

// ───────── 판 규칙 ─────────

export const GAME = {
  /** 한 판 비행 시간 제한 (초) */
  TIME_LIMIT: 180,
  /** 시간 종료·클리어 연출 시간 */
  TIMEUP_ANIM: 1.6,
  /** 1000m 클리어 연출 전체 길이 (CLEAR_SCENE 마지막 시각과 같다) */
  CLEAR_ANIM: 6.8,
} as const;

// ───────── 1000m 클리어 연출 (초) ─────────
// 1000m 돌파 → 입력 종료 · 바로 옆 달의 토끼가 '!' 하고 앞발을 내밂 → 연이 토끼 앞발까지 둥실 올라감
// → 토끼가 연줄을 받아 쥐고(내 연줄은 놓아 줌 = 선물) → 연을 품에 꼭 안고 깡충, 하트
// → 잠깐 고요 → 별빛이 퍼지며 '달토끼에게 연을 선물했어요!' → 결과
export const CLEAR_SCENE = {
  /** 1000m 반짝, 토끼가 알아챔 */
  SETTLE: 0.4,
  /** 토끼가 앞발을 내밀기 시작 */
  ARM_IN: 0.6,
  /** 연이 토끼 앞발에 다 올라온 순간 */
  KITE_UP: 1.5,
  /** 토끼가 연줄을 받아 쥐는 순간 (내 연줄을 놓는다) */
  GRAB: 1.6,
  /** 연을 품에 다 안은 순간 */
  PULL_END: 2.4,
  /** 잠깐 고요한 뒤 별빛이 퍼지기 시작 */
  STARBURST: 3.2,
  /** 문구 */
  BANNER: 3.6,
  END: 6.8,
} as const;

// ───────── 높은 하늘: 바람이 잦아들고, 880m부터는 우주 ─────────
export const HIGH_SKY = {
  /** 바람이 잦아드는 높이: '고요한 하늘' 알림, 이때부터 바람 이벤트가 더는 일어나지 않는다 */
  CALM_FROM: 700,
  /** 달과 달토끼가 보이기 시작하는 높이 (알림) */
  MOON_RABBIT: 830,
  /** 우주가 시작되는 높이 (무중력) */
  CALM_FULL: 880,
} as const;

// ───────── 우주 구간 전용 이벤트 (880~1000m, 최종 도전) ─────────
// 우주에 들어서면 '무중력' 하나만: 초록 구간이 예측할 수 없이 둥실둥실 떠다닌다.
// 여러 주기의 물결을 판마다 다른 위상으로 섞어 패턴을 외울 수 없게 하고, 1000m에 가까울수록 크게·빠르게 떠다닌다.
// 안내가 뜬 뒤 DELAY초 예고 후 효과가 RAMP초에 걸쳐 들어온다.
export type SpaceKind = 'none' | 'zeroG';
export const SPACE = {
  FROM: 880,
  STAGES: [
    { kind: 'zeroG', from: 880, to: 1000, label: '무중력', hint: '초록 구간이 둥둥!' },
  ] as ReadonlyArray<{ kind: Exclude<SpaceKind, 'none'>; from: number; to: number; label: string; hint: string }>,
  /** 예고 시간 (초) */
  DELAY: 1.3,
  RAMP: 1.2,
  FADE: 0.5,
  /** 우주에서의 기본 상승량 배율과 콤보 보너스 상한 (m) */
  CLIMB_MULT: 0.95,
  BONUS_CAP: 10,
  /** 우주에 최소 이만큼 머물러야 1000m에 닿는다 (콤보로 우주를 건너뛰지 않게) */
  MIN_DWELL: 12,
  /** 남은 시간이 이보다 적으면 최소 체류를 적용하지 않는다 (시간에 쫓겨 클리어를 못 하는 일이 없게) */
  DWELL_OFF_WHEN_LEFT: 20,
  // 무중력: 초록 구간이 떠다니는 폭(게이지 비율)과 빠르기 배율 — 880m에서 1000m로 갈수록 커진다
  ZERO_G: { floatFrom: 0.1, floatTo: 0.17, speedFrom: 0.8, speedTo: 1.25, zoneSizeAdd: 0.01 },
} as const;

// ───────── 높이별 하늘 (m) ─────────
// 0~100 한옥마을 / 100~300 산과 구름 / 300~500 구름 위 / 500~1000 별이 뜨는 하늘 / 800 달토끼 / 1000~ 우주
export const SKY_STAGES = [
  { from: 0, name: '한옥마을' },
  { from: 100, name: '산과 구름' },
  { from: 300, name: '구름 위' },
  { from: 500, name: '별이 뜨는 하늘' },
  { from: 1000, name: '우주' },
] as const;
/** 달토끼가 가장 잘 보이는 높이 */
export const MOON_RABBIT_AT = 800;
/** 1000m 즈음 달의 화면 위치 (비율). 클리어 때 연이 이쪽으로 날아간다. */
export const MOON_POS = { x: 0.56, y: 0.2 } as const;
/** 달 반지름 (논리 px) */
export const MOON_R = 48;

// ───────── 함께 날리기 (다른 사람 연 보기) ─────────

export const MULTI = {
  /** 화면에 보여 줄 다른 사람 연 최대 수 */
  MAX_OTHERS: 4,
  /** 내 상태를 다른 사람에게 보내는 간격 (ms) */
  SEND_INTERVAL_MS: 100,
  /** 같은 방 이름 (다른 미니게임과 섞이지 않도록) */
  ROOM_NAME: 'kite-sky',
  /** 높이 차 1m당 화면에서 위아래로 벌어지는 정도 (화면 비율) */
  ALT_TO_SCREEN: 0.004,
  /** 다른 사람 연이 날 자리 (가로 비율). 내 연(0.42)과 조작 게이지(오른쪽)를 피한다. */
  LANES: [0.17, 0.64, 0.27, 0.55],
} as const;

/** 마지막 구간 이후에도 끝없이 조금씩 빨라지고, 균형도 더 빨리 줄어든다 (초당 증가량과 상한) */
export const ENDLESS_RAMP = {
  SPEED_PER_SEC: 0.001,
  MAX_SPEED: 0.7,
  SIZE_PER_SEC: 0.0002,
  MIN_SIZE: 0.17,
  DRAIN_PER_SEC: 0.001,
  MAX_DRAIN_BONUS: 0.6,
} as const;

/** 한 프레임 최대 dt. 탭 전환·멈칫 후 물리가 튀지 않도록 자른다. */
export const MAX_FRAME_DT = 0.05;

/** 휴대폰 진동 패턴 (ms). 진동 API가 없는 기기(iPhone 등)에서는 무시된다. */
export const VIBRATION = {
  /** 연이 떠오를 때: 짧게-짧게-길게 */
  LAUNCH: [60, 50, 60, 50, 180],
  /** 강풍·돌풍이 불기 시작할 때 */
  STRONG_WIND: [40, 60, 40],
  PERFECT: [30],
  /** 연이 떨어질 때 */
  CRASH: [250],
  NEW_BEST: [80, 60, 80, 60, 200],
} as const;

/** 예전 버전에서 쓰던 최고 기록 키 (새 통계로 옮겨 온다) */
/** 기록 기준이 '비행 시간'이던 예전 통계 (최고 기록·칭호는 기준이 달라 가져오지 않고 플레이 횟수 등만 옮긴다) */
export const OLD_STATS_KEY_V1 = 'hanok.kite.stats.v1';
/** 기록 기준 = 최고 높이(m) */
export const STATS_KEY = 'hanok.kite.stats.v2';
export const SETTINGS_KEY = 'hanok.kite.settings.v1';
