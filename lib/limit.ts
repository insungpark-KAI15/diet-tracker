// AI 사용 한도: 방문자별 하루 횟수 + 사이트 전체 하루 비용.
// 부르기 전에 예상 비용을 먼저 잡아 두고(reserve), 끝나면 실제 비용으로 고칩니다(settle).
import { createHash } from "node:crypto";
import { neonDb, type Db } from "./docs/db";
import type { Trace } from "./trace";

/** 기능별로 미리 잡아 두는 비용 (USD). 재시도까지 돌았을 때를 기준으로 넉넉하게 */
export const RESERVE_USD = { parse: 0.05, label: 0.03, plan: 0.12, swap: 0.08, coach: 0.03, next: 0.05, ask: 0.1 } as const;
/** 사진을 뺀 입력 글자 수 상한 — 큰 입력으로 비용을 키우지 못하게 */
export const MAX_INPUT_CHARS = 20_000;

const positive = (v: string | undefined, fallback: number) => (Number(v) > 0 ? Number(v) : fallback);
const visitorLimit = () => Math.floor(positive(process.env.DAILY_REQUEST_LIMIT, 30));
const costLimit = () => positive(process.env.DAILY_COST_LIMIT_USD, 1);

let testDb: Db | null = null;
/** 테스트에서만 호출 */
export function setLimitDb(db: Db | null) {
  testDb = db;
}

/** 방문자 구분용 값. IP 원문은 저장하지 않음 (IPv6은 한 집이 통째로 받는 앞 64비트로 묶음) */
export function visitorOf(headers: Headers, secret: string) {
  // Vercel이 직접 채우는 헤더라 방문자가 바꿔 보낼 수 없음
  const ip = (headers.get("x-vercel-forwarded-for") ?? headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  return createHash("sha256").update(`${secret}\0${ipGroup(ip)}`).digest("hex").slice(0, 32);
}

function ipGroup(ip: string) {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.toLowerCase().split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

type Gate = { blocked: Response } | { blocked: null; settle: (trace: Trace) => Promise<void> };
const stop = (error: string, status: number): Gate => ({ blocked: Response.json({ error }, { status }) });

export async function openGate(req: Request, kind: keyof typeof RESERVE_USD, input: object): Promise<Gate> {
  const text = { ...input, image: undefined };
  if (JSON.stringify(text).length > MAX_INPUT_CHARS) return stop("입력이 너무 깁니다. 기록을 줄여 다시 시도해 주세요.", 413);

  const url = process.env.USAGE_DATABASE_URL;
  const db = testDb ?? (url ? neonDb(url) : null);
  if (!db) {
    // 배포 환경에서 한도를 셀 수 없으면 AI를 부르지 않음. 로컬 개발은 한도 없음
    if (process.env.VERCEL) return stop("사용 한도를 확인할 수 없어 잠시 멈췄습니다.", 503);
    return { blocked: null, settle: async () => {} };
  }

  const reserved = RESERVE_USD[kind];
  let row;
  try {
    [row] = await db.query("SELECT status, usage_day FROM diet_usage.reserve($1, $2, $3, $4)", [
      visitorOf(req.headers, url ?? ""),
      reserved,
      visitorLimit(),
      costLimit(),
    ]);
  } catch (e) {
    console.error("limit reserve", e);
    return stop("사용 한도를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.", 503);
  }
  if (row?.status === "visitor") return stop(`하루에 쓸 수 있는 AI 기능 ${visitorLimit()}회를 모두 썼습니다. 내일 다시 이용해 주세요.`, 429);
  if (row?.status !== "ok") return stop("오늘 준비된 AI 사용량을 모두 썼습니다. 내일 다시 이용해 주세요.", 429);

  return {
    blocked: null,
    settle: async (trace) => {
      const delta = actualCost(trace, reserved) - reserved;
      try {
        await db.query("SELECT diet_usage.settle($1, $2)", [row.usage_day, delta.toFixed(6)]);
      } catch (e) {
        console.error("limit settle", e); // 잡아 둔 금액이 그대로 남으므로 한도는 지켜짐
      }
      try {
        await db.query("SELECT diet_usage.track($1, $2, $3)", [trace.name, trace.ok, Math.round(trace.ms)]);
      } catch (e) {
        console.error("usage track", e); // 통계만 빠짐
      }
    },
  };
}

/** 실패했거나 토큰 수를 못 받은 호출이 있으면 잡아 둔 금액보다 낮추지 않음 */
export function actualCost(trace: Trace, reserved: number) {
  const known = trace.ok && trace.spans.every((s) => s.kind !== "llm" || s.usage);
  return known ? trace.costUsd : Math.max(reserved, trace.costUsd);
}
