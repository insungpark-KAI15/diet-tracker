// 동의한 기록 모으기 테스트 — 메모리 Postgres (API 키·비용 없음)
// 실행: npx tsx scripts/test-collect.mts
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { POST as INQUIRE } from "../app/api/inquiry/route";
import { POST } from "../app/api/collect/route";
import { choose, collectSchema, contribute, forgetMe, loadConsent, type Parsed } from "../lib/collect";
import { COLLECT_GRANTS, COLLECT_SCHEMA, DAILY_PER_PERSON, INQUIRY_PER_VISITOR, KEEP_DAYS } from "../lib/collectSchema";
import { purgeOld, setCollectDb } from "../lib/collectStore";
import type { Db } from "../lib/docs/db";
import { toDraft, withNutrient } from "../lib/draft";
import { openGate, setLimitDb } from "../lib/limit";
import { LIMIT_GRANTS, LIMIT_SCHEMA } from "../lib/limitSchema";
import type { FoodItem } from "../lib/schema";
import type { Trace } from "../lib/trace";

const pg = new PGlite();
await pg.exec("CREATE ROLE diet_app");
for (const s of [...LIMIT_SCHEMA, ...COLLECT_SCHEMA, ...LIMIT_SCHEMA, ...COLLECT_SCHEMA, ...LIMIT_GRANTS, ...COLLECT_GRANTS]) await pg.exec(s);
const db: Db = {
  query: async (text, params = []) => (await pg.query(text, params)).rows as Record<string, unknown>[],
  transaction: async () => {},
};
setCollectDb(db);
const count = async (t: string) => Number((await pg.query<{ n: number }>(`SELECT count(*) n FROM diet_data.${t}`)).rows[0].n);

// 브라우저 흉내: 저장소와 fetch(→ 실제 API 함수)
const mem = new Map<string, string>();
globalThis.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } as unknown as Storage;
let sent = 0;
globalThis.fetch = (async (_url: string, init: RequestInit) => {
  sent++;
  return POST(new Request("http://x/api/collect", init));
}) as typeof fetch;

const rice: FoodItem = { name: "쌀밥", original: "밥1", quantity: 1, unit: "공기", grams: 210, calories: 300, carbs_g: 66, protein_g: 5, fat_g: 1, source: { type: "ai" } };
const parsed: Parsed = { input: "밥1", photo: null, people: 1, person: false, items: [rice] };
const edited = [withNutrient(toDraft(rice), "calories", 250)];

// 1) 고르기 전이나 거절하면 아무것도 보내지 않음
await contribute(parsed, "점심", edited);
choose("none");
assert.equal(loadConsent()?.id, undefined);
await contribute(parsed, "점심", edited);
assert.equal(sent, 0);

// 2) 기록만 동의: AI 값과 고친 값이 함께 저장되고, 사진은 있어도 보내지 않음
const id = choose("records").id!;
await contribute({ ...parsed, photo: "data:image/jpeg;base64,/9j/AAAA" }, "점심", edited);
const [row] = await db.query("SELECT * FROM diet_data.records");
assert.equal((row.ai as FoodItem[])[0].calories, 300);
assert.equal((row.saved as FoodItem[])[0].calories, 250);
assert.equal(row.person, id);
assert.equal(await count("photos"), 0);

// 3) 사진: JPEG만. 얼굴이 보인다고 한 사진은 기록만
const save = { action: "save", person: id, version: 1, meal: "점심", input: "", people: 1, ai: [rice], saved: [rice] };
const post = async (body: object) => POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }));
assert.equal((await post({ ...save, photo: "data:image/jpeg;base64,/9j/AAAA" })).status, 200);
assert.equal(await count("photos"), 1);
for (const photo of ["data:image/png;base64,iVBOR", "data:image/jpeg;base64,PHN2Zz4=", "https://x/a.jpg"]) assert.equal((await post({ ...save, photo })).status, 400);
choose("all");
await contribute({ ...parsed, photo: "data:image/jpeg;base64,/9j/AAAA", person: true }, "저녁", edited);
assert.equal(await count("photos"), 1);
assert.equal(await count("records"), 3);
// 정해진 항목 말고는 저장하지 않음 (신체 정보 등)
assert.ok(!("weightKg" in collectSchema.parse({ ...save, weightKg: 70 })));

// 4) 앱 계정은 표를 읽거나 고칠 수 없고 함수만 사용
await pg.exec("SET ROLE diet_app");
for (const q of ["SELECT * FROM diet_data.records", "SELECT * FROM diet_data.photos", "DELETE FROM diet_data.records", "SELECT * FROM diet_usage.features"])
  await assert.rejects(pg.query(q), /permission denied/);
assert.equal((await post(save)).status, 200);
await pg.exec("RESET ROLE");

// 5) 삭제는 본인 번호의 것만, 사진도 함께. 이후에는 모으지 않음
const other = "11111111-1111-4111-8111-111111111111";
await post({ ...save, person: other });
choose("none"); // 그만 모으기를 먼저 눌러도 지울 수 있음
assert.equal(await forgetMe(), 4);
assert.deepEqual([await count("records"), await count("photos"), loadConsent()?.choice, loadConsent()?.id], [1, 0, "none", undefined]);

// 6) 보관 기간이 지나면 지움
await pg.exec(`UPDATE diet_data.records SET created_at = now() - interval '${KEEP_DAYS + 1} days'`);
await post(save);
assert.equal(await count("records"), 1);
assert.equal(await purgeOld(db), 0);

// 7) 하루 저장 한도
for (let i = 1; i < DAILY_PER_PERSON; i++) await post(save);
assert.deepEqual(await (await post(save)).json(), { status: "limit" });

// 8) 기능별 통계와 하루 이용자 수
setLimitDb(db);
for (const [ip, ok] of [["1.1.1.1", true], ["1.1.1.1", false], ["2.2.2.2", true]] as const) {
  const g = await openGate(new Request("http://x", { headers: { "x-forwarded-for": ip } }), "parse", {});
  if (!g.blocked) await g.settle({ name: "parse:text", ok, ms: 100.4, costUsd: 0.01, spans: [] } as unknown as Trace);
}
const [f] = await db.query("SELECT name, ok, failed, ms_total::int ms FROM diet_usage.features");
assert.deepEqual(f, { name: "parse:text", ok: 2, failed: 1, ms: 300 });
assert.equal((await db.query("SELECT visitors FROM diet_usage.days"))[0].visitors, 2);

// 9) 문의: 저장, 빈 문의·JPEG 아닌 사진 거절, 방문자별 한도, 앱 계정은 못 읽음, 보관 기간
const inquiry = { message: "분석이 안 돼요", contact: "", context: { page: "/", screen: "390x800", browser: "t", errors: [] as object[] } };
const ask = (b: object, ip = "9.9.9.9") => INQUIRE(new Request("http://x", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(b) }));
await pg.exec("SET ROLE diet_app");
assert.equal((await (await ask({ ...inquiry, shot: "data:image/jpeg;base64,/9j/AAAA" })).json()).id, 1);
await assert.rejects(pg.query("SELECT * FROM diet_data.inquiries"), /permission denied/);
await pg.exec("RESET ROLE");
assert.equal((await ask({ ...inquiry, message: " " })).status, 400);
assert.equal((await ask({ ...inquiry, message: "", context: { ...inquiry.context, errors: [{ at: "", where: "/api/parse 502", message: "오류" }] } })).status, 200);
assert.equal((await ask({ ...inquiry, shot: "data:image/svg+xml;base64,AAAA" })).status, 400);
const [q] = await db.query("SELECT visitor, shot IS NOT NULL AS shot FROM diet_data.inquiries WHERE id = 1");
assert.ok(q.shot && !String(q.visitor).includes("9.9.9.9"));
for (let i = 2; i < INQUIRY_PER_VISITOR; i++) await ask(inquiry);
assert.deepEqual([(await ask(inquiry)).status, (await ask(inquiry, "8.8.8.8")).status], [429, 200]);
await pg.exec("UPDATE diet_data.inquiries SET created_at = now() - interval '8 days'");
await purgeOld(db);
assert.equal((await db.query("SELECT count(visitor)::int n FROM diet_data.inquiries"))[0].n, 0);
await pg.exec(`UPDATE diet_data.inquiries SET created_at = now() - interval '${KEEP_DAYS + 1} days'`);
await purgeOld(db);
assert.equal(await count("inquiries"), 0);

console.log("데이터 모으기 테스트 통과");
