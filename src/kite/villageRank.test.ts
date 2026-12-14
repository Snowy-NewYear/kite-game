import { describe, expect, it } from 'vitest';
import { compareKite, submitKiteRank } from './villageRank';
import { cleanKitePx, ownsVillageItem } from './village';

/** 테스트용 창: 저장소(sv_inv)와 부모 창(마을)의 SV_RANK를 흉내 */
function fakeWin(opts: { inv?: unknown; rank?: unknown; inVillage?: boolean } = {}) {
  const store = new Map<string, string>();
  if (opts.inv !== undefined) store.set('sv_inv', JSON.stringify(opts.inv));
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const calls: unknown[] = [];
  const parent = {
    SV_RANK: opts.rank === undefined ? undefined : { submit: async (game: string, row: unknown) => (calls.push([game, row]), opts.rank) },
  };
  const win = { localStorage } as unknown as Window & { calls: unknown[] };
  (win as unknown as { parent: unknown }).parent = opts.inVillage === false ? win : parent;
  win.calls = calls;
  return win;
}

describe('마을 연 가게에서 산 연', () => {
  it('가방(sv_inv)에 1개 이상 있으면 산 것', () => {
    const w = fakeWin({ inv: { kite: 1, gaori: 0, spool: 2 } });
    expect(ownsVillageItem('kite', w)).toBe(true);
    expect(ownsVillageItem('gaori', w)).toBe(false);
    expect(ownsVillageItem('taegeuk', w)).toBe(false);
  });
  it('가방이 없거나 망가졌으면 아무것도 안 산 것', () => {
    expect(ownsVillageItem('kite', fakeWin())).toBe(false);
    expect(ownsVillageItem('kite', fakeWin({ inv: 'x' }))).toBe(false);
  });
  it('공방 연 그림 형식이 틀리면 걸러낸다', () => {
    expect(cleanKitePx([1, 2, 3])).toBeNull();
    expect(cleanKitePx(new Array(320).fill(-1))).toBeNull();
  });
});

describe('마을 랭킹 게시판 연동', () => {
  it('1000m 도달자가 먼저(빠른 순), 나머지는 높이 순', () => {
    const rows = [
      { score: 800, clear_ms: null },
      { score: 1000, clear_ms: 95000 },
      { score: 950, clear_ms: null },
      { score: 1000, clear_ms: 88000 },
    ];
    rows.sort(compareKite);
    expect(rows.map((r) => r.clear_ms ?? r.score)).toEqual([88000, 95000, 950, 800]);
  });

  it('마을 안이면 기록을 보내고 전체 순위를 받는다', async () => {
    const w = fakeWin({ rank: { rank: 3, total: 41, saved: true, loggedIn: true } });
    const r = await submitKiteRank(1000.7, 92.345, w);
    expect(r).toEqual({ rank: 3, total: 41, saved: true, loggedIn: true });
    expect(w.calls).toEqual([['kite', { score: 1000, clear_ms: 92345 }]]);
  });

  it('1000m에 못 닿았으면 도달 시간 없이 높이만 보낸다', async () => {
    const w = fakeWin({ rank: { rank: 12, total: 12, saved: false, loggedIn: false } });
    await submitKiteRank(512.4, null, w);
    expect(w.calls).toEqual([['kite', { score: 512, clear_ms: null }]]);
  });

  it('마을 밖이거나 서버 답이 이상하면 순위 없음', async () => {
    expect(await submitKiteRank(300, null, fakeWin({ inVillage: false }))).toBeNull();
    expect(await submitKiteRank(300, null, fakeWin({ rank: null }))).toBeNull();
    expect(await submitKiteRank(300, null, fakeWin({ rank: { rank: 0, total: 5 } }))).toBeNull();
  });
});
