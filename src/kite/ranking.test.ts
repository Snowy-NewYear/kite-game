import { describe, expect, it } from 'vitest';
import { formatClearTime, GlobalRanking, rankRows } from './ranking';

describe('랭킹 순서', () => {
  const row = (name: string, height: number, clearTime = 0) => ({ name, height, cleared: height >= 1000, clearTime });

  it('1000m에 닿은 사람이 먼저, 그 안에서는 빠른 순, 나머지는 높이 순', () => {
    const sorted = rankRows([row('가', 870), row('나', 1000, 112.4), row('다', 990), row('라', 1000, 95.1), row('마', 1000, 0)]);
    expect(sorted.map((r) => r.name)).toEqual(['라', '나', '마', '다', '가']);
  });

  it('도달 시간 표시: 1분이 넘으면 분·초, 아니면 초 (소수 첫째 자리)', () => {
    expect(formatClearTime(92.47)).toBe('1분 32.4초');
    expect(formatClearTime(58)).toBe('58.0초');
    expect(formatClearTime(120)).toBe('2분 0.0초');
  });
});

describe('랭킹 저장', () => {
  /** db 흉내: 문서 하나를 메모리에 */
  const fakeDb = () => {
    const docs = new Map<string, Record<string, unknown>>();
    const ref = (id: string) => ({
      get: async () => ({ id, exists: docs.has(id), data: () => docs.get(id) }),
      set: async (d: Record<string, unknown>) => void docs.set(id, d),
    });
    return { docs, db: { collection: () => ({ doc: ref }) } };
  };
  const make = () => {
    const { docs, db } = fakeDb();
    const r = new GlobalRanking(() => {});
    Object.assign(r as unknown as Record<string, unknown>, { db, myId: 'me' });
    return { r, docs };
  };

  it('더 높이 가거나, 1000m에 더 빨리 닿았을 때만 고쳐 쓴다 (느린 클리어로 기록이 나빠지지 않음)', async () => {
    const { r, docs } = make();
    await r.submit(700, false);
    expect(docs.get('me')).toMatchObject({ height: 700, cleared: false });
    await r.submit(1000, true, 110.37);
    expect(docs.get('me')).toMatchObject({ height: 1000, cleared: true, clearTime: 110.3 });
    await r.submit(1000, true, 130);
    expect(docs.get('me')!.clearTime).toBe(110.3);
    await r.submit(1000, true, 98.2);
    expect(docs.get('me')!.clearTime).toBe(98.2);
    // 클리어 못 한 판은 시간을 지우지 않는다
    await r.submit(640, false);
    expect(docs.get('me')).toMatchObject({ height: 1000, cleared: true, clearTime: 98.2 });
  });
});
