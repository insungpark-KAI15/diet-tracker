import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { Targets } from "./goal";
import { structuredModel } from "./llm";
import { tracedNode } from "./trace";
import { checkPlanKeyed, planTotal, type PlanIssue } from "./planGraph";
import { planMealSchema, type Meal, type PlanMeal, type PlanResult } from "./schema";

/*
 * 끼니 메뉴 교체 그래프
 *
 *   START → propose → check ─┬─ 통과 또는 최대 시도 → END
 *              ▲             │
 *              └── 미달 ─────┘  (거절한 메뉴 반복, 칼로리 벗어남, 교체로 새로 생긴 영양 문제)
 */

export const MAX_SWAP_ATTEMPTS = 2;

const SYSTEM = `당신은 한국인 영양사입니다. 사용자가 짜 둔 내일 식단 중 한 끼의 메뉴가 마음에 들지 않아 바꾸려고 합니다.
규칙:
- 지정된 끼니 하나만 다른 메뉴로 바꿉니다. 칼로리는 원래 끼니의 ±10% 안에서, 탄단지 구성도 비슷하게 맞춥니다.
- 사용자가 거절한 메뉴, 다른 끼니에 이미 있는 메뉴, 최근 먹은 음식과 겹치지 않게 확실히 다른 메뉴를 고릅니다.
- 사용자가 조건을 적었으면 반드시 따릅니다.
- 하루 전체로 식이섬유 25g 이상, 나트륨 2,300mg 이하가 유지되도록 합니다.
- 한국에서 현실적으로 구하기 쉬운 메뉴로, 양은 구체적으로 씁니다. 칼로리는 탄수화물×4 + 단백질×4 + 지방×9와 맞아야 합니다.`;

export type SwapInput = {
  plan: PlanResult;
  meal: Meal;
  goal: number;
  rejected: string[]; // 이 끼니에서 이미 거절한 메뉴들 (현재 메뉴 포함)
  reason?: string;
  recentFoods: string[];
  targets?: Targets;
};

const SwapState = Annotation.Root({
  input: Annotation<SwapInput>,
  baseline: Annotation<PlanIssue[]>, // 교체 전 하루 식단의 문제 (교체로 "새로 생긴" 문제만 고치게)
  candidate: Annotation<PlanMeal | null>,
  attempt: Annotation<number>,
  issues: Annotation<string[]>,
});
type State = typeof SwapState.State;

const norm = (s: string) => s.replace(/[\s()·,]/g, "");

function replaced(plan: PlanResult, meal: Meal, next: PlanMeal): PlanResult {
  return { ...plan, meals: plan.meals.map((m) => (m.meal === meal ? next : m)) };
}

// ── 노드 1: 새 메뉴 제안
async function propose(state: State): Promise<Partial<State>> {
  const { plan, meal, goal, rejected, reason, recentFoods } = state.input;
  const current = plan.meals.find((m) => m.meal === meal)!;
  const others = plan.meals.filter((m) => m.meal !== meal).map((m) => `${m.meal}: ${m.menu} (${Math.round(m.calories)}kcal)`);
  let prompt = `하루 목표: ${goal} kcal
바꿀 끼니: ${meal}
현재 메뉴: ${current.menu} — ${Math.round(current.calories)}kcal, 탄 ${Math.round(current.carbs_g)}g · 단 ${Math.round(current.protein_g)}g · 지 ${Math.round(current.fat_g)}g · 섬유 ${Math.round(current.fiber_g)}g · 나트륨 ${Math.round(current.sodium_mg)}mg
다른 끼니: ${others.join(" / ") || "없음"}
거절한 메뉴: ${rejected.join(", ")}
최근 먹은 음식: ${recentFoods.join(", ") || "없음"}
사용자 조건: ${reason?.trim() || "없음"}`;
  if (state.candidate && state.issues.length) {
    prompt += `

방금 제안한 "${state.candidate.menu}"는 다음 문제가 있었습니다:
${state.issues.map((i) => `- ${i}`).join("\n")}
문제를 고친 다른 메뉴를 주세요.`;
  }
  const out = await structuredModel(planMealSchema, "replacement_meal").invoke([
    new SystemMessage(SYSTEM),
    new HumanMessage(prompt),
  ]);
  return { candidate: { ...out, meal }, attempt: state.attempt + 1 };
}

// ── 노드 2: 검사 (코드)
export function checkSwap(input: SwapInput, baseline: PlanIssue[], cand: PlanMeal): string[] {
  const issues: string[] = [];
  const current = input.plan.meals.find((m) => m.meal === input.meal)!;

  const n = norm(cand.menu);
  const dup = [...input.rejected, ...input.plan.meals.filter((m) => m.meal !== input.meal).map((m) => m.menu)].find(
    (r) => norm(r) && (n.includes(norm(r)) || norm(r).includes(n)),
  );
  if (dup) issues.push(`"${cand.menu}"는 이미 거절했거나 다른 끼니에 있는 "${dup}"와 겹칩니다. 확실히 다른 메뉴로 바꾸세요.`);

  const lo = Math.round(current.calories * 0.9);
  const hi = Math.round(current.calories * 1.1);
  if (cand.calories < lo || cand.calories > hi) {
    issues.push(`칼로리 ${Math.round(cand.calories)}kcal가 원래 끼니(${Math.round(current.calories)}kcal)의 ±10%(${lo}~${hi}kcal)를 벗어납니다.`);
  }

  // 교체 후 하루 전체 검사에서 "새로 생긴" 문제만 (원래부터 있던 문제는 한 끼로 못 고칠 수 있음)
  const next = replaced(input.plan, input.meal, cand);
  const had = new Set(baseline.map((b) => b.key));
  for (const i of checkPlanKeyed(next, planTotal(next), input.goal, input.targets)) if (!had.has(i.key)) issues.push(i.message);
  return issues;
}

function check(state: State): Partial<State> {
  return { issues: checkSwap(state.input, state.baseline, state.candidate!) };
}

function route(state: State) {
  return state.issues.length === 0 || state.attempt >= MAX_SWAP_ATTEMPTS ? END : "propose";
}

export const swapGraph = new StateGraph(SwapState)
  .addNode("propose", tracedNode("propose", propose))
  .addNode("check", tracedNode("check", check))
  .addEdge(START, "propose")
  .addEdge("propose", "check")
  .addConditionalEdges("check", route, ["propose", END])
  .compile();

export async function runSwap(input: SwapInput) {
  const baseline = checkPlanKeyed(input.plan, planTotal(input.plan), input.goal, input.targets);
  const final = await swapGraph.invoke({ input, baseline, candidate: null, attempt: 0, issues: [] });
  const meal = final.candidate!;
  const plan = replaced(input.plan, input.meal, meal);
  const total = planTotal(plan);
  return {
    meal,
    total,
    attempts: final.attempt,
    issues: final.issues, // 최대 시도 후에도 남은 교체 문제
    dayIssues: checkPlanKeyed(plan, total, input.goal, input.targets).map((i) => i.message), // 교체 후 하루 전체 상태
  };
}
