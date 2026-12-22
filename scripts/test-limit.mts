// 하루 사용 한도 테스트 — 메모리 Postgres (API 키·비용 없음)
// 실행: npx tsx scripts/test-limit.mts
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import type { Db } from "../lib/docs/db";
import { actualCost, openGate, RESERVE_USD, setLimitDb, visitorOf } from "../lib/limit";
import { LIMIT_GRANTS, LIMIT_SCHEMA } from "../lib/limitSchema";
import type { Trace } from "../lib/trace";

const pg = new PGlite();
await pg.exec("CREATE ROLE diet_app");
for (const s of [...LIMIT_SCHEMA, ...LIMIT_SCHEMA, ...LIMIT_GRANTS]) await pg.exec(s); // 두 번 실행해도 됨
const db: Db = {
  query: async (text, params = []) => (await pg.query(text, params)).rows as Record<string, unknown>[],
  transaction: async () => {},
};
const req = (ip: string) => new Request("http://x", { headers: { "x-forwarded-for": ip } });
const trace = (costUsd: number, ok = true, usage = true) =>
  ({ ok, costUsd, spans: [{ kind: "llm", name: "a", at: 0, ms: 1, ...(usage ? { usage: {} } : {}) }] }) as unknown as Trace;
const spent = async () => Number((await pg.query<{ c: string }>("SELECT sum(cost_usd) c FROM diet_usage.days")).rows[0].c);
const reset = () => pg.exec("DELETE FROM diet_usage.days; DELETE FROM diet_usage.visitors");
let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`✓ ${name}`);
}
setLimitDb(db);

await test("예상 비용을 잡았다가 실제 비용으로 정산", async () => {
  const g = await openGate(req("1.1.1.1"), "plan", {});
  assert.equal(g.blocked, null);
  assert.equal(await spent(), RESERVE_USD.plan);
  if (!g.blocked) await g.settle(trace(0.02));
  assert.equal(await spent(), 0.02);
});
await test("실패하거나 토큰 수를 모르면 잡아 둔 금액 유지", () => {
  assert.equal(actualCost(trace(0.01, false), 0.05), 0.05);
  assert.equal(actualCost(trace(0.01, true, false), 0.05), 0.05);
  assert.equal(actualCost(trace(0.09, false), 0.05), 0.09);
});
await test("방문자별 횟수 한도, 다른 방문자는 계속 사용", async () => {
  await reset();
  process.env.DAILY_REQUEST_LIMIT = "2";
  for (let i = 0; i < 2; i++) assert.equal((await openGate(req("1.1.1.1"), "coach", {})).blocked, null);
  assert.equal((await openGate(req("1.1.1.1"), "coach", {})).blocked?.status, 429);
  assert.equal((await openGate(req("2.2.2.2"), "coach", {})).blocked, null);
  delete process.env.DAILY_REQUEST_LIMIT;
});
await test("동시에 불러도 하루 비용 한도를 넘지 않음", async () => {
  await reset();
  const all = await Promise.all(Array.from({ length: 30 }, (_, i) => openGate(req(`3.3.3.${i}`), "plan", {})));
  assert.equal(all.filter((g) => !g.blocked).length, 8); // $1 / $0.12
  assert.ok((await spent()) <= 1);
  assert.equal(all.find((g) => g.blocked)?.blocked?.status, 429);
});
await test("앱 계정은 표를 못 읽고 함수만 사용", async () => {
  await reset();
  await pg.exec("SET ROLE diet_app");
  await assert.rejects(pg.query("SELECT * FROM diet_usage.visitors"), /permission denied/);
  await assert.rejects(pg.query("UPDATE diet_usage.days SET cost_usd = 0"), /permission denied/);
  assert.equal((await openGate(req("4.4.4.4"), "coach", {})).blocked, null);
  await pg.exec("RESET ROLE");
});
await test("긴 입력은 거절, 사진 크기는 따로 계산", async () => {
  assert.equal((await openGate(req("5.5.5.5"), "swap", { a: "가".repeat(20_001) })).blocked?.status, 413);
  assert.equal((await openGate(req("5.5.5.5"), "parse", { image: "a".repeat(100_000) })).blocked, null);
});
await test("한도를 셀 수 없으면 배포 환경은 멈춤", async () => {
  const log = console.error;
  console.error = () => {};
  setLimitDb({ query: async () => { throw new Error("down"); }, transaction: async () => {} });
  assert.equal((await openGate(req("1.1.1.1"), "coach", {})).blocked?.status, 503);
  console.error = log;
  setLimitDb(null);
  delete process.env.USAGE_DATABASE_URL;
  process.env.VERCEL = "1";
  assert.equal((await openGate(req("1.1.1.1"), "coach", {})).blocked?.status, 503);
  delete process.env.VERCEL;
  assert.equal((await openGate(req("1.1.1.1"), "coach", {})).blocked, null);
});
await test("IP 원문을 남기지 않고, 같은 IPv6 대역은 한 방문자", () => {
  const v = (ip: string) => visitorOf(req(ip).headers, "s");
  assert.ok(!v("1.1.1.1").includes("1.1.1.1"));
  assert.equal(v("2001:db8:1:2::1"), v("2001:0db8:1:2:aaaa:b:c:d"));
  assert.notEqual(v("2001:db8:1:2::1"), v("2001:db8:1:3::1"));
});
await test("PUBLIC_ACCESS=on일 때만 비밀번호 없이 열림", () => {
  process.env.SITE_PASSWORD = "pw";
  const go = () => proxy(new NextRequest("http://x/")).status;
  delete process.env.PUBLIC_ACCESS;
  assert.equal(go(), 401);
  process.env.PUBLIC_ACCESS = "on";
  assert.equal(go(), 200);
});
console.log(`통과 ${passed}`);
