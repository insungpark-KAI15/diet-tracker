import { z } from "zod";
import { readLabel } from "@/lib/label";
import { openGate } from "@/lib/limit";
import { missingKeyResponse } from "@/lib/llm";
import { traced } from "@/lib/trace";

// 생수·음료·포장 식품 라벨 사진 → 제품명·내용량·영양성분 (사진은 저장하지 않음)
export const maxDuration = 60;

const requestSchema = z.object({
  image: z
    .string()
    .max(6_000_000, "사진이 너무 큽니다.")
    .regex(/^data:image\/(jpeg|png|webp|gif);base64,/, "지원하지 않는 이미지 형식입니다."),
});

export async function POST(req: Request) {
  const body = requestSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) {
    return Response.json({ error: body.error.issues[0]?.message ?? "잘못된 요청입니다." }, { status: 400 });
  }
  const missing = missingKeyResponse();
  if (missing) return missing;
  const gate = await openGate(req, "label", body.data);
  if (gate.blocked) return gate.blocked;
  try {
    const { result } = await traced("label", () => readLabel(body.data.image), gate.settle);
    return "error" in result ? Response.json(result, { status: 422 }) : Response.json(result);
  } catch (e) {
    console.error(e);
    return Response.json({ error: "라벨을 읽지 못했습니다. 다시 시도해 주세요." }, { status: 502 });
  }
}
