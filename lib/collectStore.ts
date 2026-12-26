// 동의한 음식 기록 저장·삭제 (서버). 한도 저장소와 같은 DB 계정을 씀
import type { z } from "zod";
import type { collectSchema } from "./collect";
import { neonDb, type Db } from "./docs/db";
import type { Inquiry } from "./inquiry";

let testDb: Db | null = null;
/** 테스트에서만 호출 */
export function setCollectDb(db: Db | null) {
  testDb = db;
}

/** 저장소가 없으면(로컬 개발) null */
export const collectDb = (): Db | null => testDb ?? (process.env.USAGE_DATABASE_URL ? neonDb(process.env.USAGE_DATABASE_URL) : null);

type Save = Extract<z.infer<typeof collectSchema>, { action: "save" }>;

export async function saveRecord(db: Db, r: Save): Promise<string> {
  const [row] = await db.query("SELECT diet_data.save($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8) AS status", [
    r.person,
    r.version,
    r.meal,
    r.input,
    r.people,
    JSON.stringify(r.ai),
    JSON.stringify(r.saved),
    r.photo?.split(",")[1] ?? null,
  ]);
  return String(row.status);
}
/** 접수번호. 하루 한도를 넘으면 null */
export async function saveInquiry(db: Db, q: Inquiry, visitor: string): Promise<number | null> {
  const [row] = await db.query("SELECT diet_data.inquire($1, $2, $3, $4::jsonb, $5) AS id", [
    visitor,
    q.message,
    q.contact,
    JSON.stringify(q.context),
    q.shot?.split(",")[1] ?? null,
  ]);
  return row.id === null ? null : Number(row.id);
}
export const forgetPerson = async (db: Db, person: string) =>
  Number((await db.query("SELECT diet_data.forget($1) AS n", [person]))[0].n);
export const purgeOld = async (db: Db) => Number((await db.query("SELECT diet_data.purge() AS n"))[0].n);
