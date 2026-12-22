import { z } from "zod";
import { runAsk } from "@/lib/docs/askGraph";
import { docDb } from "@/lib/docs/db";
import { openGate } from "@/lib/limit";
import { missingKeyResponse } from "@/lib/llm";
import { traced } from "@/lib/trace";

// 영양 문서 Q&A (검색 → 고르기 → 답변 → 평가). 관련 자료가 없으면 답변을 만들지 않음
export const maxDuration = 60;

const requestSchema = z.object({
  question: z.string().trim().min(2, "질문을 입력해 주세요.").max(300, "질문은 300자까지 쓸 수 있습니다."),
});

export async function POST(req: Request) {
  const body = requestSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) {
    return Response.json({ error: body.error.issues[0]?.message ?? "잘못된 요청입니다." }, { status: 400 });
  }
  const missing = missingKeyResponse();
  if (missing) return missing;

  try {
    const db = await docDb();
    if (!db) return Response.json({ error: "문서 DB가 아직 연결되지 않았습니다. (DATABASE_URL)" }, { status: 503 });
    const gate = await openGate(req, "ask", body.data);
    if (gate.blocked) return gate.blocked;
    const { result, trace } = await traced("ask", () => runAsk(db, body.data.question), gate.settle);
    return Response.json({ ...result, trace });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "답변을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요." }, { status: 502 });
  }
}
