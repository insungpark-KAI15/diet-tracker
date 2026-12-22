import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { z } from "zod";
import { DEFAULT_PROTEIN_MIN, targetsSchema, targetsText } from "@/lib/goal";
import { openGate } from "@/lib/limit";
import { missingKeyResponse, structuredModel } from "@/lib/llm";
import { coachResultSchema, dayMealsSchema, formatDayReport } from "@/lib/schema";
import { traced } from "@/lib/trace";

export const maxDuration = 60;

const PROMPT = `당신은 친근한 한국인 영양 코치입니다. 사용자의 하루 식단 기록과 목표 칼로리를 보고 짧게 피드백합니다.
- 칼로리 목표 대비 섭취량, 탄수화물·단백질·지방 균형, 식사 시간대 분포를 봅니다.
- 탄단지는 입력의 "탄단지 목표" 범위(한국인 영양소 섭취기준)와 "단백질 최소"를 기준으로 평가합니다.
- 목표가 감량이면 포만감·단백질 유지를, 증량이면 끼니를 거르지 않는 것을 중심으로 조언합니다.
- 하루가 아직 끝나지 않았을 수 있으니(저녁 기록이 없으면) 남은 식사로 채울 방법을 제안합니다.
- 비난하지 말고 격려하는 말투로, 구체적인 한국 음식 예시를 들어 주세요. 각 문장은 짧게.`;

const requestSchema = z.object({
  date: z.string().max(10),
  goal: z.number().positive().max(10000),
  meals: dayMealsSchema,
  targets: targetsSchema.optional(),
});

export async function POST(req: Request) {
  const body = requestSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) {
    return Response.json({ error: body.error.issues[0]?.message ?? "잘못된 요청입니다." }, { status: 400 });
  }
  const missing = missingKeyResponse();
  if (missing) return missing;
  const gate = await openGate(req, "coach", body.data);
  if (gate.blocked) return gate.blocked;

  const { date, goal, meals, targets } = body.data;
  try {
    const model = structuredModel(coachResultSchema, "coach_feedback");
    const { result, trace } = await traced("coach", () => model.invoke([new SystemMessage(PROMPT), new HumanMessage(
        `${formatDayReport(date, goal, meals)}\n${targetsText(goal, targets ?? { proteinMinG: DEFAULT_PROTEIN_MIN })}`,
      )]), gate.settle);
    return Response.json({ ...result, trace });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "코멘트를 만들지 못했습니다. 다시 시도해 주세요." }, { status: 502 });
  }
}
