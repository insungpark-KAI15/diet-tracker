import { connection } from "next/server";
import { collectDb, purgeOld } from "@/lib/collectStore";

// 보관 기간이 지난 기록을 매일 지움 (vercel.json). 기간이 지난 것만 지우므로 누가 불러도 문제없음
export async function GET() {
  await connection(); // 빌드 때 미리 만들어 두지 않고 부를 때마다 실행
  const db = collectDb();
  if (!db) return Response.json({ error: "저장소 없음" }, { status: 503 });
  try {
    await purgeOld(db);
    return Response.json({ ok: true });
  } catch {
    console.error("purge failed");
    return Response.json({ error: "실패" }, { status: 502 });
  }
}
