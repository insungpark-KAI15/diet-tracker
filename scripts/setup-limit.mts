// 하루 사용 한도용 스키마와 앱 계정(diet_app)을 만들고, 앱용 주소를 .env.local의 USAGE_DATABASE_URL에 저장합니다.
// 실행: ADMIN_DATABASE_URL=... npx tsx scripts/setup-limit.mts   (다시 실행하면 비밀번호가 바뀜)
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { neonDb } from "../lib/docs/db";
import { LIMIT_GRANTS, LIMIT_SCHEMA } from "../lib/limitSchema";

const admin = process.env.ADMIN_DATABASE_URL;
if (!admin) throw new Error("ADMIN_DATABASE_URL이 필요합니다.");
const db = neonDb(admin);
const password = randomBytes(32).toString("hex");
const exists = (await db.query("SELECT 1 FROM pg_roles WHERE rolname = 'diet_app'")).length > 0;
await db.transaction(
  [
    ...LIMIT_SCHEMA,
    `${exists ? "ALTER" : "CREATE"} ROLE diet_app LOGIN PASSWORD '${password}'`,
    ...LIMIT_GRANTS,
  ].map((text) => ({ text, params: [] })),
);
const url = new URL(admin);
url.username = "diet_app";
url.password = password;
const old = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
const rest = old.split("\n").filter((l) => l && !l.startsWith("USAGE_DATABASE_URL="));
writeFileSync(".env.local", [...rest, `USAGE_DATABASE_URL=${url}`, ""].join("\n"));
console.log("한도 저장소를 준비했습니다. USAGE_DATABASE_URL을 .env.local에 저장했습니다.");
