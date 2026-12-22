import { z } from "zod";
import { targetsSchema } from "@/lib/goal";
import { openGate } from "@/lib/limit";
import { missingKeyResponse } from "@/lib/llm";
import { MEALS, planMealSchema } from "@/lib/schema";
import { runSwap } from "@/lib/swapGraph";
import { traced } from "@/lib/trace";

// 제안 → 검사 → (미달이면) 재제안, 최대 2번
export const maxDuration = 90;

// 예전에 받은 추천에는 식이섬유·나트륨·당류가 없을 수 있음
const mealInput = planMealSchema.extend({
  fiber_g: z.number().nonnegative().default(0),
  sodium_mg: z.number().nonnegative().default(0),
  sugar_g: z.number().nonnegative().default(0),
});

const requestSchema = z
  .object({
    goal: z.number().positive().max(10000),
    meal: z.enum(MEALS),
    plan: z.object({ focus: z.string().max(1000), meals: z.array(mealInput).min(1).max(6) }),
    rejected: z.array(z.string().max(100)).max(20).default([]),
    reason: z.string().trim().max(200).optional(),
    recentFoods: z.array(z.string().max(60)).max(50).default([]),
    targets: targetsSchema.optional(),
  })
  .refine((b) => b.plan.meals.some((m) => m.meal === b.meal), "바꿀 끼니가 식단에 없습니다.");

export async function POST(req: Request) {
  const body = requestSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) {
    return Response.json({ error: body.error.issues[0]?.message ?? "잘못된 요청입니다." }, { status: 400 });
  }
  const missing = missingKeyResponse();
  if (missing) return missing;
  const gate = await openGate(req, "swap", body.data);
  if (gate.blocked) return gate.blocked;

  const { plan, meal, goal, rejected, reason, recentFoods, targets } = body.data;
  const current = plan.meals.find((m) => m.meal === meal)!;
  try {
    const { result, trace } = await traced("swap", () => runSwap({
      plan,
      meal,
      goal,
      rejected: [...new Set([current.menu, ...rejected])],
      reason,
      recentFoods,
      targets,
    }), gate.settle);
    return Response.json({ ...result, trace });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "다른 메뉴를 찾지 못했습니다. 다시 시도해 주세요." }, { status: 502 });
  }
}
