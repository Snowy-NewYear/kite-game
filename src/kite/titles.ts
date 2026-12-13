// 최고 높이(m)별 칭호

export interface KiteTitle {
  id: string;
  /** 이 높이(m) 이상이면 획득 */
  minMeters: number;
  name: string;
}

// 높이별 하늘과 맞춘 칭호 (100m 마을 위 → 300m 구름 위 → 500m 별 → 1000m 우주 클리어)
export const TITLES: readonly KiteTitle[] = [
  { id: 'awkward', minMeters: 0, name: '연 초보' },
  { id: 'sprout', minMeters: 30, name: '새싹 연잡이' },
  { id: 'kid', minMeters: 100, name: '골목대장' },
  { id: 'master', minMeters: 200, name: '마을 고수' },
  { id: 'windTamer', minMeters: 300, name: '바람술사' },
  { id: 'skyRuler', minMeters: 500, name: '하늘의 지배자' },
  { id: 'legend', minMeters: 1000, name: '달토끼의 친구' },
];

export function titleFor(meters: number): KiteTitle {
  let found = TITLES[0];
  for (const t of TITLES) if (meters >= t.minMeters) found = t;
  return found;
}

/** 다음 칭호와 남은 높이(m). 마지막 칭호면 null */
export function nextTitle(meters: number): { title: KiteTitle; remaining: number } | null {
  const next = TITLES.find((t) => t.minMeters > meters);
  if (!next) return null;
  return { title: next, remaining: next.minMeters - meters };
}
