// 영양 문서 저장소 (Neon Postgres). 개발 환경에서 DATABASE_URL이 없으면 메모리 Postgres(PGlite)를 씁니다.
import { neon } from "@neondatabase/serverless";
import { chunkPage, gramsOf, type SourceDoc } from "./text";

export type Row = Record<string, unknown>;
export type Statement = { text: string; params: unknown[] };
export type Db = {
  query(text: string, params?: unknown[]): Promise<Row[]>;
  /** 전부 성공하거나 전부 취소 */
  transaction(statements: Statement[]): Promise<void>;
};

export type Chunk = { doc: string; page: number; chunk: number; title: string; url: string; body: string; score: number };

export function neonDb(url: string): Db {
  const sql = neon(url);
  return {
    query: async (text, params = []) => (await sql.query(text, params)) as Row[],
    transaction: async (list) => {
      await sql.transaction(list.map((s) => sql.query(s.text, s.params)));
    },
  };
}

let testDb: Db | null = null;
/** 테스트에서만 호출 */
export function setDocDb(db: Db | null) {
  testDb = db;
}

let devDb: Promise<Db> | null = null;

/** 문서 DB. 배포 환경에서 DATABASE_URL이 없으면 null */
export async function docDb(): Promise<Db | null> {
  if (testDb) return testDb;
  if (process.env.DATABASE_URL) return neonDb(process.env.DATABASE_URL);
  if (process.env.NODE_ENV === "development") {
    devDb ??= import("./localDb").then((m) => m.localDb());
    return devDb;
  }
  return null;
}

/** 문서 하나를 통째로 바꿔 넣음 (다시 실행해도 중복되지 않음). 넣은 조각 수를 돌려줌 */
export async function loadDoc(db: Db, doc: SourceDoc): Promise<number> {
  const rows = doc.pages.flatMap(({ page, text }) =>
    chunkPage(text).map((body, i) => ({ page, chunk: i + 1, body, grams: gramsOf(body) })),
  );
  if (!rows.length) throw new Error(`${doc.id}: 넣을 본문이 없습니다.`);
  await db.transaction([
    { text: "DELETE FROM doc_chunks WHERE doc = $1", params: [doc.id] },
    ...rows.map((r) => ({
      text: `INSERT INTO doc_chunks (doc, page, chunk, title, url, body, grams)
             VALUES ($1, $2, $3, $4, $5, $6, ARRAY(SELECT jsonb_array_elements_text($7::jsonb)))`,
      params: [doc.id, r.page, r.chunk, doc.title, doc.url, r.body, JSON.stringify(r.grams)],
    })),
  ]);
  return rows.length;
}

/*
 * 검색어마다 "2글자 조각이 얼마나 겹치는지"를 드문 조각일수록 크게(IDF) 쳐서 0~1로 점수를 매기고,
 * 조각별로 가장 잘 맞은 검색어의 점수를 씁니다.
 */
const SEARCH_SQL = `
WITH q AS (
  SELECT DISTINCT (e->>0)::int AS qi, e->>1 AS gram FROM jsonb_array_elements($1::jsonb) e
), n AS (
  SELECT count(*)::float AS total FROM doc_chunks
), w AS (
  SELECT g.gram, ln(1 + n.total / (1 + (SELECT count(*) FROM doc_chunks c WHERE c.grams @> ARRAY[g.gram]))) AS weight
  FROM (SELECT DISTINCT gram FROM q) g, n
), t AS (
  SELECT q.qi, sum(w.weight) AS full_weight FROM q JOIN w USING (gram) GROUP BY q.qi
), s AS (
  SELECT c.doc, c.page, c.chunk, q.qi, sum(w.weight) / max(t.full_weight) AS score
  FROM q JOIN w USING (gram) JOIN t USING (qi) JOIN doc_chunks c ON c.grams @> ARRAY[q.gram]
  GROUP BY c.doc, c.page, c.chunk, q.qi
)
SELECT c.doc, c.page, c.chunk, c.title, c.url, c.body, max(s.score)::float AS score
FROM s JOIN doc_chunks c USING (doc, page, chunk)
GROUP BY c.doc, c.page, c.chunk
HAVING max(s.score) >= $2
ORDER BY score DESC, c.doc, c.page, c.chunk
LIMIT $3`;

export const MIN_SCORE = 0.25;
export const TOP_K = 8;

export async function searchChunks(db: Db, queries: string[], limit = TOP_K, minScore = MIN_SCORE): Promise<Chunk[]> {
  const pairs = queries.flatMap((q, i) => gramsOf(q).map((g) => [i, g]));
  if (!pairs.length) return [];
  const rows = await db.query(SEARCH_SQL, [JSON.stringify(pairs), minScore, limit]);
  return rows.map((r) => ({ ...r, score: Math.round(Number(r.score) * 100) / 100 }) as Chunk);
}
