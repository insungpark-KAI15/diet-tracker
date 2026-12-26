import { collectDb, saveInquiry } from "@/lib/collectStore";
import { inquirySchema } from "@/lib/inquiry";
import { visitorOf } from "@/lib/limit";

// 사용자가 확인하고 보낸 문의 저장 (화면 사진, 최근 오류, 브라우저 정보)
export async function POST(req: Request) {
  const body = inquirySchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return Response.json({ error: body.error.issues[0]?.message ?? "잘못된 요청입니다." }, { status: 400 });
  const db = collectDb();
  if (!db) return Response.json({ error: "지금은 문의를 받을 수 없습니다." }, { status: 503 });
  try {
    const id = await saveInquiry(db, body.data, visitorOf(req.headers, process.env.USAGE_DATABASE_URL ?? ""));
    if (id === null) return Response.json({ error: "오늘 받을 수 있는 문의가 가득 찼습니다. 내일 다시 보내 주세요." }, { status: 429 });
    return Response.json({ id });
  } catch (e) {
    // 오류 객체에는 보낸 값이 섞일 수 있어 종류만 남김
    console.error("inquiry", (e as { code?: string })?.code ?? "error");
    return Response.json({ error: "보내지 못했습니다. 잠시 후 다시 시도해 주세요." }, { status: 502 });
  }
}
