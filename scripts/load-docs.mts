/**
 * data/docs/*.json 을 Postgres(Neon)에 넣습니다. 다시 실행하면 같은 문서를 새로 바꿉니다. (AI 호출 없음)
 *   npx tsx --env-file=.env.local scripts/load-docs.mts
 */
import { loadDoc, neonDb } from "../lib/docs/db";
import { createSchema, readDocs } from "../lib/docs/files";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL이 없습니다. .env.local에 Neon 연결 주소를 넣어 주세요.");
  process.exit(1);
}
const db = neonDb(process.env.DATABASE_URL);
await createSchema(db);
for (const doc of readDocs()) console.log(`${doc.title}: 조각 ${await loadDoc(db, doc)}개`);
