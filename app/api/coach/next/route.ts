import { z } from "zod";
import { openGate } from "@/lib/limit";
import { missingKeyResponse } from "@/lib/llm";
import { runNextMeal } from "@/lib/nextMealGraph";
import { dayMealsSchema, formatDayReport, sumNutrition } from "@/lib/schema";
import { traced } from "@/lib/trace";

// AI 코치의 "다음 식사 추천"만 다른 메뉴로 교체 (제안 → 검사 → 재제안)
export const maxDuration = 60;

const requestSchema = z.object({
  date: z.string().max(10),
  goal: z.number().positive().max(10000),
  meals: dayMealsSchema,
  rejected: z.array(z.string().max(500)).min(1).max(20),
  reason: z.string().trim().max(200).optional(),
});

export async function POST(req: Request) {
  const body = requestSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) {
    return Response.json({ error: body.error.issues[0]?.message ?? "잘못된 요청입니다." }, { status: 400 });
  }
  const missing = missingKeyResponse();
  if (missing) return missing;
  const gate = await openGate(req, "next", body.data);
  if (gate.blocked) return gate.blocked;

  const { date, goal, meals, rejected, reason } = body.data;
  const remaining = goal - sumNutrition(meals.flatMap((m) => m.items)).calories;
  try {
    const { result, trace } = await traced("next-meal", () =>
      runNextMeal({ report: formatDayReport(date, goal, meals), remaining, rejected, reason }),
      gate.settle,
    );
    return Response.json({ ...result, trace });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "다른 추천을 만들지 못했습니다. 다시 시도해 주세요." }, { status: 502 });
  }
}
