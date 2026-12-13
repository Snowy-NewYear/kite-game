import { describe, expect, it } from 'vitest';
import { cleanKitePx, kitePxKey, otherUserKites, residentKites, workshopKites } from './village';

const W = 16;
const H = 20;
const blank = () => new Array(W * H).fill(-1);
const painted = (color: number, n = 40) => {
  const a = blank();
  for (let i = 0; i < n; i++) a[W + 1 + i] = color;
  return a;
};

/** 테스트용 창: 저장소(sv_kite)와 부모 창의 SV_KITE_API를 흉내 */
function fakeWin(opts: { mine?: number[]; api?: unknown } = {}) {
  const store = new Map<string, string>();
  if (opts.mine) store.set('sv_kite', JSON.stringify(opts.mine));
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const parent = { SV_KITE_API: opts.api } as unknown as Window;
  const win = { localStorage, parent } as unknown as Window;
  // readPlayerKite는 전역 window를 읽으므로 잠시 바꿔 둔다
  (globalThis as unknown as { window: Window }).window = win;
  return win;
}

describe('연 디자인 공방 연', () => {
  it('마을 주민 연 8개는 언제나 있고, 모두 16×20 공방 형식이다', () => {
    const r = residentKites();
    expect(r).toHaveLength(8);
    expect(r[0].name).toBe('양 사장님');
    for (const k of r) {
      expect(cleanKitePx(k.px)).not.toBeNull();
      expect(k.by).toBe('resident');
    }
  });

  it('형식이 틀린 그림은 걸러내고, 같은 그림은 같은 이름표를 받는다', () => {
    expect(cleanKitePx([1, 2, 3])).toBeNull();
    expect(cleanKitePx(blank())).toBeNull();
    const px = painted(3);
    px[5] = 99; // 없는 색 → 빈칸
    expect(cleanKitePx(px)![5]).toBe(-1);
    expect(kitePxKey(painted(3))).toBe(kitePxKey(painted(3)));
    expect(kitePxKey(painted(3))).not.toBe(kitePxKey(painted(4)));
  });

  it('공방 연 목록 = 내 연 → 다른 유저 연(마을 API가 있을 때) → 주민 연, 내 연·같은 그림은 한 번만', async () => {
    const mine = painted(2);
    const api = {
      list: async () => [
        { name: '눈송이', px: painted(5) },
        { name: '복사본', px: painted(5) },
        { name: '내 것', px: mine },
        { name: '망가짐', px: [1, 2] },
      ],
    };
    const win = fakeWin({ mine, api });
    const list = await workshopKites(win);
    expect(list.map((k) => k.by)).toEqual(['me', 'user', ...new Array(8).fill('resident')]);
    expect(list[1].name).toBe('눈송이');
  });

  it('마을 API가 없거나 실패하면 내 연·주민 연만', async () => {
    expect(await otherUserKites(fakeWin())).toEqual([]);
    const broken = fakeWin({ api: { list: async () => Promise.reject(new Error('offline')) } });
    expect(await otherUserKites(broken)).toEqual([]);
    const list = await workshopKites(fakeWin());
    expect(list.every((k) => k.by === 'resident')).toBe(true);
  });
});
