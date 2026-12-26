// 사용 통계와 동의한 기록 저장소를 준비합니다. 앱 계정(diet_app)의 비밀번호는 바꾸지 않음. 다시 실행해도 됨
// 실행: ADMIN_DATABASE_URL=... npx tsx scripts/setup-collect.mts   (먼저 setup-limit.mts로 diet_app이 있어야 함)
import { COLLECT_GRANTS, COLLECT_SCHEMA } from "../lib/collectSchema";
import { neonDb } from "../lib/docs/db";
import { LIMIT_GRANTS, LIMIT_SCHEMA } from "../lib/limitSchema";

const admin = process.env.ADMIN_DATABASE_URL;
if (!admin) throw new Error("ADMIN_DATABASE_URL이 필요합니다.");
await neonDb(admin).transaction(
  [...LIMIT_SCHEMA, ...LIMIT_GRANTS, ...COLLECT_SCHEMA, ...COLLECT_GRANTS].map((text) => ({ text, params: [] })),
);
console.log("저장소를 준비했습니다.");
