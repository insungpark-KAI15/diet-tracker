// 모은 데이터를 저장소 밖 폴더로 내보냄: 기능별 통계, 음식 기록(AI 값과 저장한 값), 사진, 문의(화면 사진)
// 실행: ADMIN_DATABASE_URL=... npx tsx scripts/export-collected.mts <폴더>
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { neonDb, type Row } from "../lib/docs/db";

const admin = process.env.ADMIN_DATABASE_URL;
const out = process.argv[2] && path.resolve(process.argv[2]);
if (!admin || !out) throw new Error("ADMIN_DATABASE_URL과 내보낼 폴더가 필요합니다.");
// 공개 저장소에 섞이지 않게
if (!path.relative(process.cwd(), out).startsWith("..")) throw new Error("저장소 밖의 폴더를 지정하세요.");
mkdirSync(path.join(out, "photos"), { recursive: true, mode: 0o700 });
const db = neonDb(admin);
// 엑셀에서 수식으로 실행되지 않게 앞에 '를 붙임
const cell = (v: unknown) => `"${String(v ?? "").replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;
const csv = (name: string, rows: Row[]) => {
  const keys = Object.keys(rows[0] ?? {});
  writeFileSync(path.join(out, name), "\ufeff" + [keys, ...rows.map((r) => keys.map((k) => r[k]))].map((r) => r.map(cell).join(",")).join("\n"));
};
csv("days.csv", await db.query("SELECT day::text, visitors, requests, cost_usd FROM diet_usage.days ORDER BY day"));
csv("features.csv", await db.query("SELECT day::text, name, ok, failed, round(ms_total::numeric / greatest(1, ok + failed)) AS avg_ms FROM diet_usage.features ORDER BY day, name"));
type Item = Record<string, unknown> & { name: string; original: string };
const records = await db.query(
  "SELECT r.id, r.created_at::text, r.meal, r.input, r.people, r.ai, r.saved, p.record_id IS NOT NULL AS photo FROM diet_data.records r LEFT JOIN diet_data.photos p ON p.record_id = r.id ORDER BY r.id",
);
csv(
  "items.csv",
  records.flatMap((r) =>
    (["ai", "saved"] as const).flatMap((kind) =>
      (r[kind] as Item[]).map((i) => ({
        record: r.id, at: r.created_at, meal: r.meal, input: r.input, people: r.people, photo: r.photo,
        kind: kind === "ai" ? "AI 분석" : i.added ? "직접 추가" : "사용자 저장",
        name: i.name, quantity: i.quantity, unit: i.unit, grams: i.grams, calories: i.calories,
        carbs_g: i.carbs_g, protein_g: i.protein_g, fat_g: i.fat_g,
      })),
    ),
  ),
);
for (const r of records.filter((x) => x.photo)) {
  const [p] = await db.query("SELECT encode(jpeg, 'base64') AS b FROM diet_data.photos WHERE record_id = $1", [r.id]);
  if (p) writeFileSync(path.join(out, "photos", `${r.id}.jpg`), Buffer.from(String(p.b), "base64"));
}
const inquiries = await db.query("SELECT id, created_at::text, message, contact, context, encode(shot, 'base64') AS shot FROM diet_data.inquiries ORDER BY id");
type Ctx = { page: string; screen: string; browser: string; errors: { at: string; where: string; message: string }[] };
csv(
  "inquiries.csv",
  inquiries.map((q) => {
    const c = q.context as Ctx;
    return { id: q.id, at: q.created_at, message: q.message, contact: q.contact, errors: c.errors.map((e) => `${e.where}: ${e.message}`).join("\n"), page: c.page, screen: c.screen, browser: c.browser, shot: q.shot ? `inquiry-${q.id}.jpg` : "" };
  }),
);
for (const q of inquiries) if (q.shot) writeFileSync(path.join(out, `inquiry-${q.id}.jpg`), Buffer.from(String(q.shot), "base64"));
console.log(`문의 ${inquiries.length}건, 기록 ${records.length}건, 사진 ${records.filter((x) => x.photo).length}장 → ${out}`);
