// 메모리에서 도는 Postgres (PGlite). 개발 서버와 테스트에서만 쓰고, 배포 환경은 Neon을 씁니다.
import { PGlite } from "@electric-sql/pglite";
import { loadDoc, type Db } from "./db";
import { createSchema, readDocs } from "./files";
import type { SourceDoc } from "./text";

export async function localDb(docs: SourceDoc[] = readDocs()): Promise<Db> {
  const pg = new PGlite();
  const db: Db = {
    query: async (text, params = []) => (await pg.query(text, params)).rows as Record<string, unknown>[],
    transaction: async (list) => {
      await pg.transaction(async (tx) => {
        for (const s of list) await tx.query(s.text, s.params);
      });
    },
  };
  await createSchema(db);
  for (const d of docs) await loadDoc(db, d);
  return db;
}
