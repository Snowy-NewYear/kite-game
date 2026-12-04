// 최고 높이 랭킹 (전체 기록).
// Claude Artifact의 `db`(공유 저장소)를 쓴다: 사람마다 문서 하나(ranking/<내 id>)에 최고 높이를 적고,
// 높이 순으로 상위 기록을 실시간으로 받는다. db가 없는 곳(개발 서버, 나중에 눈꽃마을)에서는 조용히 꺼진다.
// 눈꽃마을의 서버(Supabase 등)를 붙일 때는 같은 모양(connect/submit/rows)으로 저장소만 바꾸면 된다.

export interface RankRow {
  id: string;
  name: string;
  height: number;
  /** 1000m 클리어 여부 */
  cleared: boolean;
  me: boolean;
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
      // 한 번만 구독한다
      this.unsub = db
        .collection(COLLECTION)
        .orderBy('height', 'desc')
        .limit(TOP_N)
        .onSnapshot(
          (snap) => void this.receive(snap.docs, !snap.metadata?.fromCache),
          () => {
            this.status = 'stale';
            this.onChange();
          },
        );
    } catch {
      this.status = 'off';
    }
  }

  private async receive(docs: Snap[], fresh: boolean) {
    const raw = docs
      .filter((d) => d.exists)
      .map((d) => {
        const v = d.data() ?? {};
        return { id: d.id, height: Math.floor(num(v.height)), cleared: v.cleared === true };
      })
      .filter((r) => r.height > 0);
    let names: Record<string, { name: string }> = {};
    try {
      if (this.user && raw.length) names = await this.user.profiles(raw.map((r) => r.id));
    } catch {
      /* 이름 없이 표시 */
    }
    this.rows = raw.map((r) => ({ ...r, name: names[r.id]?.name || '마을 친구', me: r.id === this.myId }));
    if (fresh || this.status === 'loading') {
      this.status = 'ok';
      if (this.timer != null) window.clearTimeout(this.timer);
    }
    this.onChange();
  }

  /** 판이 끝났을 때: 내 최고 기록보다 높으면 저장 (한 번에 하나만 쓴다) */
  async submit(height: number, cleared: boolean) {
    if (!this.db || !this.myId || this.writing || height <= 0) return;
    this.writing = true;
    try {
      const ref = this.db.collection(COLLECTION).doc(this.myId);
      const cur = await ref.get();
      const prev = cur.exists ? num(cur.data()?.height) : 0;
      const prevCleared = cur.exists && cur.data()?.cleared === true;
      if (height > prev || (cleared && !prevCleared)) {
        await ref.set({ height: Math.max(prev, Math.floor(height)), cleared: cleared || prevCleared, at: Date.now() });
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
    if (this.timer != null) window.clearTimeout(this.timer);
  }
}
