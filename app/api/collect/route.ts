import { collectSchema } from "@/lib/collect";
import { collectDb, forgetPerson, saveRecord } from "@/lib/collectStore";

// 동의한 사용자의 음식 기록·사진 저장, 본인 데이터 삭제
export async function POST(req: Request) {
  const body = collectSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });
  const db = collectDb();
  if (!db) return Response.json({ error: "저장소가 준비되지 않았습니다." }, { status: 503 });
  try {
    if (body.data.action === "forget") return Response.json({ deleted: await forgetPerson(db, body.data.person) });
    return Response.json({ status: await saveRecord(db, body.data) });
  } catch (e) {
    // 오류 객체에는 보낸 값이 섞일 수 있어 종류만 남김
    console.error("collect", body.data.action, (e as { code?: string })?.code ?? "error");
    return Response.json({ error: "처리하지 못했습니다. 잠시 후 다시 시도해 주세요." }, { status: 502 });
  }
}
