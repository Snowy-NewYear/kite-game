// 마을 랭킹 게시판 연동.
// 연날리기는 마을(snowy-newyear.github.io/snow-village) 안의 iframe에서 같은 주소로 열린다.
// 기록 저장·순위 계산은 마을의 window.SV_RANK가 맡는다 (마을의 Supabase 로그인을 그대로 쓴다):
//   SV_RANK.submit('kite', { score: 1000, clear_ms: 1000m 도달 시간(ms) })  — 1000m에 도달한 판만 보낸다
//     → { rank: 내 전체 순위, total: 기록이 있는 사람 수, saved: 서버에 저장됐는지, loggedIn }
// 마을 밖에서 열었거나 마을이 아직 서버에 연결되지 않았으면 순위를 보여 주지 않는다.

export interface RankInfo {
  rank: number;
  total: number;
  /** 이번 기록(또는 더 좋은 예전 기록)이 서버 랭킹에 올라가 있는지 */
  saved: boolean;
  /** 로그인한 사람인지 (손님은 서버에 저장되지 않고 '이 기록이면 몇 등'만 보여 준다) */
  loggedIn: boolean;
}

export interface KiteRankRow {
  score: number;
  clear_ms: number | null;
}

interface VillageRankApi {
  submit(game: string, row: KiteRankRow): Promise<unknown>;
}

function villageApi(win: Window = window): VillageRankApi | null {
  const pick = (w: Window | null | undefined): VillageRankApi | null => {
    try {
      const api = (w as unknown as { SV_RANK?: VillageRankApi } | null)?.SV_RANK;
      return api && typeof api.submit === 'function' ? api : null;
    } catch {
      return null; // 다른 주소의 창이면 읽을 수 없다
    }
  };
  return (win.parent !== win ? pick(win.parent) : null) ?? pick(win);
}

const isRank = (v: unknown): v is RankInfo => {
  const r = v as Partial<RankInfo> | null;
  return !!r && Number.isInteger(r.rank) && (r.rank ?? 0) > 0 && Number.isInteger(r.total) && (r.total ?? 0) >= (r.rank ?? 1);
};

/** 1000m에 도달한 판의 기록을 마을 랭킹에 보내고 내 전체 순위를 받는다. 못 닿은 판은 기록하지 않는다(null) */
export async function submitKiteRank(height: number, clearSec: number | null, win: Window = window): Promise<RankInfo | null> {
  if (clearSec == null || !(clearSec > 0)) return null;
  const api = villageApi(win);
  if (!api) return null;
  try {
    const row: KiteRankRow = { score: Math.max(0, Math.floor(height)), clear_ms: clearSec != null && clearSec > 0 ? Math.round(clearSec * 1000) : null };
    const r = await Promise.race([api.submit('kite', row), new Promise((res) => setTimeout(() => res(null), 8000))]);
    if (!isRank(r)) return null;
    return { rank: r.rank, total: r.total, saved: !!r.saved, loggedIn: !!r.loggedIn };
  } catch {
    return null;
  }
}

/** 연날리기 순위 규칙: 1000m 도달 기록만, 빠른 순 (높이 비교는 혹시 섞여 들어온 예전 줄을 뒤로 보내는 용도). a가 b보다 앞이면 음수 */
export function compareKite(a: KiteRankRow, b: KiteRankRow): number {
  const ac = a.clear_ms != null && a.clear_ms > 0;
  const bc = b.clear_ms != null && b.clear_ms > 0;
  if (ac && bc) return (a.clear_ms as number) - (b.clear_ms as number);
  if (ac !== bc) return ac ? -1 : 1;
  return b.score - a.score;
}
