// 화면에 알리는 이벤트 정보 (안내 카드·상태 칩). 순수 함수라 테스트할 수 있다.
// 안내 문구는 실제 효과(constants.ts WIND.KINDS·SPACE)와 같은 곳에서 가져온다.

import { HIGH_SKY, SPACE, WIND, type SpaceKind, type WindKind } from './constants';
import type { EventIconKey } from './eventIcons';
import { spaceRamp } from './logic';
import type { Sim, SimEvent } from './types';

/** 좋은 이벤트 / 위험 이벤트 / 특수 이벤트 (색·아이콘으로 구분) */
export type EventTone = 'good' | 'danger' | 'special';

export interface EventInfo {
  key: string;
  icon: EventIconKey;
  label: string;
  hint: string;
  tone: EventTone;
}

const WIND_TONE: Record<Exclude<WindKind, 'normal'>, EventTone> = {
  tailwind: 'good',
  strong: 'danger',
  headwind: 'danger',
  gust: 'danger',
};

export function windInfo(kind: WindKind): EventInfo | null {
  if (kind === 'normal') return null;
  const cfg = WIND.KINDS[kind];
  return { key: kind, icon: kind, label: cfg.label, hint: cfg.hint, tone: WIND_TONE[kind] };
}

export function spaceInfo(kind: SpaceKind): EventInfo | null {
  const st = SPACE.STAGES.find((s) => s.kind === kind);
  if (!st) return null;
  return { key: st.kind, icon: st.kind, label: st.label, hint: st.hint, tone: 'special' };
}

/** 높은 하늘 알림 (한 판에 한 번씩) */
const SKY_INFO: Partial<Record<SimEvent, EventInfo>> = {
  calmSky: { key: 'calmSky', icon: 'calm', label: '고요한 하늘', hint: '바람이 점점 잦아들어요', tone: 'special' },
  moonRabbit: { key: 'moonRabbit', icon: 'moon', label: '달토끼', hint: '달에서 달토끼가 떡방아를 찧어요', tone: 'special' },
};

/**
 * 시뮬레이션 이벤트 → 새로 띄울 안내 카드. 카드가 필요 없는 이벤트면 null.
 *   windWarning: 바람 예고 (효과는 WIND.WARNING_TIME 뒤에 시작)
 *   spaceEvent:  우주 이벤트 예고 (효과는 SPACE.DELAY 뒤에 시작)
 *   space:       우주 진입 자체는 바로 뒤따르는 '무중력' 카드가 알리므로 따로 띄우지 않는다
 */
export function cardFor(ev: SimEvent, sim: Sim): EventInfo | null {
  if (ev === 'windWarning') return windInfo(sim.windEvent.kind);
  if (ev === 'spaceEvent') return spaceInfo(sim.space.kind);
  return SKY_INFO[ev] ?? null;
}

export interface ChipInfo extends EventInfo {
  /** '3.2초' 같은 남은 양 */
  remain: string;
  /** 예고 중(아직 효과 전)인가 */
  pending: boolean;
}

/** 지금 진행 중인 이벤트의 상태 칩 (없으면 null). 우주 이벤트는 남은 높이로 보여 준다. */
export function chipFor(sim: Sim): ChipInfo | null {
  const sp = sim.space;
  if (sp.kind !== 'none' && sim.altitude >= HIGH_SKY.CALM_FULL - 20) {
    const info = spaceInfo(sp.kind)!;
    const st = SPACE.STAGES.find((s) => s.kind === sp.kind)!;
    const left = Math.max(0, Math.ceil(st.to - sim.altitude));
    return { ...info, remain: `${left}m 남음`, pending: spaceRamp(sp) <= 0 };
  }
  const w = sim.windEvent;
  if (w.kind === 'normal' || w.stage === 'calm') return null;
  const info = windInfo(w.kind)!;
  if (w.stage === 'warning') return { ...info, remain: `${Math.max(0, w.timer).toFixed(1)}초 뒤`, pending: true };
  return { ...info, remain: `${Math.max(0, w.timer).toFixed(1)}초`, pending: false };
}
