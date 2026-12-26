import { z } from "zod";
import { openGate } from "@/lib/limit";
import { missingKeyResponse } from "@/lib/llm";
import { runParseGraph } from "@/lib/parseGraph";
import { sumNutrition } from "@/lib/schema";
import { traced } from "@/lib/trace";

// 분석 → 영양정보 검사 → (부족하면) 재분석
export const maxDuration = 60;

const requestSchema = z
  .object({
    text: z.string().trim().max(500, "입력은 500자 이하로 해 주세요.").optional(),
    image: z
      .string()
      .max(6_000_000, "사진이 너무 큽니다.")
      .regex(/^data:image\/(jpeg|png|webp|gif);base64,/, "지원하지 않는 이미지 형식입니다.")
      .optional(),
  })
  .refine((b) => b.text || b.image, "입력이 비어 있습니다.");

export async function POST(req: Request) {
  const body = requestSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) {
    return Response.json({ error: body.error.issues[0]?.message ?? "잘못된 요청입니다." }, { status: 400 });
  }
  const missing = missingKeyResponse();
  if (missing) return missing;
  const gate = await openGate(req, "parse", body.data);
  if (gate.blocked) return gate.blocked;

  const { text, image } = body.data;
  try {
    const { result, trace } = await traced(image ? "parse:photo" : "parse:text", () => runParseGraph({ text, image }), gate.settle);
    const { items, people, person, issues, attempts, log } = result;
    if (items.length === 0) {
      const hint = image ? "사진에서 음식을 찾지 못했습니다." : "음식을 인식하지 못했습니다. 예: 간장1 특란5 버터1 밥1";
      return Response.json({ error: hint }, { status: 422 });
    }
    // 합계는 LLM 값을 믿지 않고 서버에서 계산
    // people > 1: 여러 명 상차림으로 추정. 양은 전체 그대로 주고 화면에서 1인분으로 나눔
    return Response.json({ items, people, person, total: sumNutrition(items), check: { attempts, issues, log, trace } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "분석 중 오류가 발생했습니다. 다시 시도해 주세요." }, { status: 502 });
  }
}
