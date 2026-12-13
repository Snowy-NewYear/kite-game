// 랭킹 (전체 기록).
// Claude Artifact의 `db`(공유 저장소)를 쓴다: 사람마다 문서 하나(ranking/<내 id>)에 최고 높이와
// 1000m 가장 빠른 도달 시간(clearTime, 초)을 적는다.
// 순위: 1000m 도달한 사람이 먼저, 그 안에서는 도달 시간이 빠른 순 → 그 밖은 높이 순 (rankRows).
// 높이 순 상위와 도달 시간 순 상위를 따로 받아 합친다 (도달한 사람이 많아도 빠른 사람이 빠지지 않게). db가 없는 곳(개발 서버, 나중에 눈꽃마을)에서는 조용히 꺼진다.
// 눈꽃마을의 서버(Supabase 등)를 붙일 때는 같은 모양(connect/submit/rows)으로 저장소만 바꾸면 된다.

export interface RankRow {
  id: string;
  name: string;
  height: number;
  /** 1000m 클리어 여부 */
  cleared: boolean;
  /** 1000m 가장 빠른 도달 시간 (초, 클리어 못 했으면 0) */
  clearTime: number;
  me: boolean;
}

/**
 * 랭킹 순서: 1000m 도달자 먼저(도달 시간 빠른 순, 같으면 이름), 그다음 높이 순.
 * 도달했는데 시간이 없는 예전 기록은 도달자 맨 뒤.
 */
export function rankRows<T extends { height: number; cleared: boolean; clearTime: number; name?: string }>(rows: readonly T[]): T[] {
  const time = (r: T) => (r.cleared && r.clearTime > 0 ? r.clearTime : Infinity);
  return [...rows].sort((a, b) => {
    if (a.cleared !== b.cleared) return a.cleared ? -1 : 1;
    if (a.cleared) {
      const d = time(a) - time(b);
      if (d !== 0) return d;
    }
    if (b.height !== a.height) return b.height - a.height;
    return (a.name ?? '').localeCompare(b.name ?? '');
  });
}

/** 1000m 도달 시간 표시: 92.4 → '1분 32.4초', 58 → '58.0초' */
export function formatClearTime(sec: number): string {
  const t = Math.max(0, Math.floor(sec * 10) / 10);
  const m = Math.floor(t / 60);
  const s = (t - m * 60).toFixed(1);
  return m > 0 ? `${m}분 ${s}초` : `${s}초`;
}

export type RankingStatus = 'off' | 'loading' | 'ok' | 'stale';

// ── db / user 기능의 쓰는 부분만 최소로 적은 타입 ──
interface Snap {
  id: string;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}
interface DocRef {
  get(): Promise<Snap>;
  set(data: Record<string, unknown>): Promise<void>;
}
interface Query {
  orderBy(field: string, dir?: 'asc' | 'desc'): Query;
  limit(n: number): Query;
  onSnapshot(next: (s: { docs: Snap[]; metadata?: { fromCache?: boolean } }) => void, error?: (e: unknown) => void): () => void;
}
interface Collection extends Query {
  doc(id: string): DocRef;
}
interface DbNs {
  collection(path: string): Collection;
}
interface UserNs {
  id(): Promise<string | null>;
  profiles(ids: readonly string[]): Promise<Record<string, { name: string }>>;
}
type ClaudeGlobal = { use?: (name: string) => Promise<unknown> };

const COLLECTION = 'ranking';
const TOP_N = 30;
const LOAD_TIMEOUT_MS = 10_000;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

export class GlobalRanking {
  rows: RankRow[] = [];
  status: RankingStatus = 'off';
  private db: DbNs | null = null;
  private user: UserNs | null = null;
  private myId: string | null = null;
  private unsub: (() => void) | null = null;
  private unsubFast: (() => void) | null = null;
  private byHeight: Snap[] = [];
  private byTime: Snap[] = [];
  private timer: number | null = null;
  private disposed = false;
  private writing = false;

  constructor(private onChange: () => void) {}

  async connect() {
    try {
      const claude = (window as unknown as { claude?: ClaudeGlobal }).claude;
      if (!claude?.use) return;
      const db = (await claude.use('db')) as DbNs | null;
      if (!db || this.disposed) return;
      this.db = db;
      this.user = (await claude.use('user')) as UserNs | null;
      this.myId = (await this.user?.id()) ?? null;
      this.status = 'loading';
      this.onChange();
      this.timer = window.setTimeout(() => {
        if (this.status === 'loading') {
          this.status = 'stale';
          this.onChange();
        }
      }, LOAD_TIMEOUT_MS);
      const fail = () => {
        this.status = 'stale';
        this.onChange();
      };
      // 한 번만 구독한다: 높이 순 상위 + 1000m 도달 시간 빠른 순 상위
      this.unsub = db
        .collection(COLLECTION)
        .orderBy('height', 'desc')
        .limit(TOP_N)
        .onSnapshot((snap) => {
          this.byHeight = snap.docs;
          void this.receive(!snap.metadata?.fromCache);
        }, fail);
      try {
        this.unsubFast = db
          .collection(COLLECTION)
          .orderBy('clearTime', 'asc')
          .limit(TOP_N)
          .onSnapshot((snap) => {
            this.byTime = snap.docs;
            void this.receive(!snap.metadata?.fromCache);
          }, () => {});
      } catch {
        /* 시간 순 정렬을 못 쓰는 저장소면 높이 순 결과만으로 정렬한다 */
      }
    } catch {
      this.status = 'off';
    }
  }

  private async receive(fresh: boolean) {
    const merged = new Map<string, { id: string; height: number; cleared: boolean; clearTime: number }>();
    for (const d of [...this.byHeight, ...this.byTime]) {
      if (!d.exists || merged.has(d.id)) continue;
      const v = d.data() ?? {};
      const cleared = v.cleared === true;
      merged.set(d.id, { id: d.id, height: Math.floor(num(v.height)), cleared, clearTime: cleared ? num(v.clearTime) : 0 });
    }
    const raw = [...merged.values()].filter((r) => r.height > 0);
    let names: Record<string, { name: string }> = {};
    try {
      if (this.user && raw.length) names = await this.user.profiles(raw.map((r) => r.id));
    } catch {
      /* 이름 없이 표시 */
    }
    this.rows = rankRows(raw.map((r) => ({ ...r, name: names[r.id]?.name || '마을 친구', me: r.id === this.myId }))).slice(0, TOP_N);
    if (fresh || this.status === 'loading') {
      this.status = 'ok';
      if (this.timer != null) window.clearTimeout(this.timer);
    }
    this.onChange();
  }

  /** 판이 끝났을 때: 더 높이 갔거나, 1000m에 더 빨리 닿았으면 저장 (한 번에 하나만 쓴다) */
  async submit(height: number, cleared: boolean, clearTime = 0) {
    if (!this.db || !this.myId || this.writing || height <= 0) return;
    this.writing = true;
    try {
      const ref = this.db.collection(COLLECTION).doc(this.myId);
      const cur = await ref.get();
      const prev = cur.exists ? num(cur.data()?.height) : 0;
      const prevCleared = cur.exists && cur.data()?.cleared === true;
      const prevTime = cur.exists ? num(cur.data()?.clearTime) : 0;
      const time = cleared ? Math.floor(clearTime * 10) / 10 : 0;
      const faster = cleared && time > 0 && (prevTime <= 0 || time < prevTime);
      if (height > prev || (cleared && !prevCleared) || faster) {
        const data: Record<string, unknown> = { height: Math.max(prev, Math.floor(height)), cleared: cleared || prevCleared, at: Date.now() };
        const best = faster ? time : prevTime;
        if (best > 0) data.clearTime = best;
        await ref.set(data);
      }
    } catch {
      /* 보기 전용 권한 등으로 저장이 안 되면 내 기기 기록만 남는다 */
    } finally {
      this.writing = false;
    }
  }

  get available() {
    return this.status !== 'off';
  }

  dispose() {
    this.disposed = true;
    this.unsub?.();
    this.unsubFast?.();
    if (this.timer != null) window.clearTimeout(this.timer);
  }
}
