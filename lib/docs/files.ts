// data/docs 의 문서 원문(JSON)과 스키마를 읽음 — 스크립트·로컬 개발용
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Db } from "./db";
import type { SourceDoc } from "./text";

export const DOCS_DIR = path.join(process.cwd(), "data", "docs");

export function readDocs(): SourceDoc[] {
  return readdirSync(DOCS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(DOCS_DIR, f), "utf8")) as SourceDoc);
}

export async function createSchema(db: Db) {
  const sql = readFileSync(path.join(process.cwd(), "lib", "docs", "schema.sql"), "utf8");
  for (const s of sql.replace(/^--.*$/gm, "").split(";")) if (s.trim()) await db.query(s);
}
