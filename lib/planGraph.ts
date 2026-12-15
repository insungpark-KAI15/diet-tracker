import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { AMDR, DEFAULT_PROTEIN_MIN, type Targets } from "./goal";
import { structuredModel } from "./llm";
import { tracedNode } from "./trace";
import { MEALS, planResultSchema, planTotal, type CheckLog, type PlanResult, type PlanTotal } from "./schema";

export { planTotal };

/*
 * 내일 식단 추천 그래프
 *
 *   START → generate → validate ─┬─ 통과 또는 최대 시도 → END
 *              ▲                 │
 *              └──── 기준 미달 ──┘  (문제점을 피드백으로 넘겨 수정안 생성)
 */

export const MAX_ATTEMPTS = 3;

const SYSTEM = `당신은 한국인 영양사입니다. 사용자의 오늘 식단 기록을 보고 내일 하루 식단을 짜 줍니다.
규칙:
- 하루 합계 칼로리가 목표의 ±5% 안에 들게 합니다. 끼니별로 대략 아침 25%, 점심 35%, 저녁 30%, 간식 10%를 기준으로 합니다.
- 오늘 부족하거나 넘친 영양소를 내일 보완합니다. 탄수화물·단백질·지방은 입력의 "탄단지 목표" 범위(에너지 비율 탄 50~65%, 단 10~20%, 지 15~30%) 안에 들게 하고, 단백질은 "단백질 최소" 이상으로 합니다.
- 목표가 감량이면 포만감 있는 단백질·채소 위주로, 증량이면 끼니를 거르지 않고 간식으로 보충하게 짭니다.
- "최근 먹은 음식" 목록과 겹치지 않게 다양한 메뉴를 고릅니다.
- 한국 가정식·편의점·외식 중 현실적으로 구하기 쉬운 메뉴를 고르고, 양은 공기/개/g처럼 구체적으로 씁니다.
- 식이섬유는 하루 25g 이상, 나트륨은 하루 2,300mg 이하, 당류는 목표 칼로리의 20% 이하가 되게 합니다. 국물·젓갈·가공식품은 나트륨을, 채소·통곡물·콩·과일은 식이섬유를 고려하세요.
- 각 끼니의 영양값(식이섬유·나트륨·당류 포함)은 한국 식품 영양 DB 기준의 현실적인 총량이고, 칼로리는 탄수화물×4 + 단백질×4 + 지방×9와 맞아야 합니다.`;

const PlanState = Annotation.Root({
  report: Annotation<string>, // 오늘 기록 요약 (입력)
  goal: Annotation<number>,
  targets: Annotation<Targets | undefined>, // 개인 단백질 최소량 (없으면 기본값)
  plan: Annotation<PlanResult | null>,
  total: Annotation<PlanTotal | null>,
  attempt: Annotation<number>,
  issues: Annotation<string[]>, // 마지막 검증에서 나온 문제점
  log: Annotation<CheckLog[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
});
type State = typeof PlanState.State;

// ── 노드 1: 식단 생성 (첫 시도) 또는 수정 (검증 피드백 반영)
async function generate(state: State): Promise<Partial<State>> {
  const model = structuredModel(planResultSchema, "tomorrow_plan");
  const messages = [new SystemMessage(SYSTEM), new HumanMessage(state.report)];
  if (state.plan && state.issues.length) {
    messages.push(
      new HumanMessage(
        `방금 짠 식단이 검증에서 다음 문제가 발견됐습니다:
${state.issues.map((i) => `- ${i}`).join("\n")}

이전 식단:
${JSON.stringify(state.plan)}

문제를 고친 식단을 다시 주세요. 잘 된 끼니는 유지하고, 양이나 메뉴를 조정해서 기준을 맞추세요.`,
      ),
    );
  }
  const plan = await model.invoke(messages);
  return { plan, attempt: state.attempt + 1 };
}

// ── 노드 2: 규칙 기반 검증 (LLM 없이 코드로 계산)

// key: 문제 종류 (메뉴 교체 때 "새로 생긴 문제"만 골라내는 데 사용)
export type PlanIssue = { key: string; message: string };

const pctRange = ([lo, hi]: readonly [number, number]) => `${lo}~${hi}%`;

export function checkPlanKeyed(plan: PlanResult, total: PlanTotal, goal: number, targets?: Targets): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const add = (key: string, message: string) => issues.push({ key, message });
  const lo = Math.round(goal * 0.95);
  const hi = Math.round(goal * 1.05);
  if (total.calories < lo || total.calories > hi) {
    const d = total.calories - goal;
    add(
      "kcal",
      `하루 합계 ${total.calories}kcal가 목표 ${goal}kcal보다 ${Math.abs(d)}kcal ${d > 0 ? "많습니다" : "적습니다"}. ${lo}~${hi}kcal로 맞추세요.`,
    );
  }
  const proteinMin = targets?.proteinMinG ?? DEFAULT_PROTEIN_MIN;
  if (total.protein_g < proteinMin) {
    add("protein", `단백질이 ${total.protein_g}g입니다. ${proteinMin}g 이상으로 늘리세요.`);
  }

  const kcal = total.carbs_g * 4 + total.protein_g * 4 + total.fat_g * 9 || 1;
  const pct = (g: number, k: number) => Math.round(((g * k) / kcal) * 100);
  const [c, p, f] = [pct(total.carbs_g, 4), pct(total.protein_g, 4), pct(total.fat_g, 9)];
  // 한국인 영양소 섭취기준(2025) 에너지적정비율
  const out = (x: number, [lo, hi]: readonly [number, number]) => x < lo || x > hi;
  if (out(c, AMDR.carbs)) add("carbs_ratio", `탄수화물 비율이 ${c}%입니다. ${pctRange(AMDR.carbs)}로 맞추세요.`);
  if (out(p, AMDR.protein)) add("protein_ratio", `단백질 비율이 ${p}%입니다. ${pctRange(AMDR.protein)}로 맞추세요.`);
  if (out(f, AMDR.fat)) add("fat_ratio", `지방 비율이 ${f}%입니다. ${pctRange(AMDR.fat)}로 맞추세요.`);

  // 영양정보 부족: 식이섬유·나트륨·당류
  const sugarMax = Math.round((goal * 0.2) / 4);
  if ((total.fiber_g ?? 0) < 25) {
    add("fiber", `식이섬유가 ${total.fiber_g}g으로 부족합니다. 채소·통곡물·콩·과일로 25g 이상 채우세요.`);
  }
  if ((total.sodium_mg ?? 0) > 2300) {
    add("sodium", `나트륨이 ${total.sodium_mg}mg으로 많습니다. 국물·젓갈·가공식품을 줄여 2,300mg 이하로 맞추세요.`);
  }
  if ((total.sugar_g ?? 0) > sugarMax) {
    add("sugar", `당류가 ${total.sugar_g}g으로 많습니다. 단 음료·디저트를 줄여 ${sugarMax}g 이하로 맞추세요.`);
  }
  if (plan.meals.some((m) => m.sodium_mg === 0 && m.calories > 200)) {
    add("sodium_zero", `나트륨이 0mg인 끼니가 있습니다. 끼니마다 실제 나트륨 값을 넣으세요.`);
  }

  const missing = MEALS.slice(0, 3).filter((m) => !plan.meals.some((x) => x.meal === m));
  if (missing.length) add("missing_meal", `${missing.join(", ")} 끼니가 빠졌습니다.`);

  // 끼니별 칼로리가 탄단지와 크게 어긋나면 계산 오류
  for (const m of plan.meals) {
    const fromMacros = Math.round(m.carbs_g * 4 + m.protein_g * 4 + m.fat_g * 9);
    if (Math.abs(fromMacros - m.calories) > Math.max(40, m.calories * 0.15)) {
      add(
        `meal_kcal:${m.meal}`,
        `${m.meal}(${m.menu})의 칼로리 ${Math.round(m.calories)}kcal가 탄단지로 계산한 ${fromMacros}kcal와 맞지 않습니다.`,
      );
    }
  }
  return issues;
}

export function checkPlan(plan: PlanResult, total: PlanTotal, goal: number, targets?: Targets): string[] {
  return checkPlanKeyed(plan, total, goal, targets).map((i) => i.message);
}

type Checker = typeof checkPlan;
const makeValidate =
  (check: Checker) =>
  (state: State): Partial<State> => {
    const plan = state.plan!;
    const total = planTotal(plan);
    const issues = check(plan, total, state.goal, state.targets);
    return { total, issues, log: [{ attempt: state.attempt, total, issues }] };
  };

// ── 조건부 엣지: 통과했거나 시도를 다 쓰면 종료, 아니면 다시 생성
function route(state: State) {
  return state.issues.length === 0 || state.attempt >= MAX_ATTEMPTS ? END : "generate";
}

// check는 테스트에서 검증 규칙을 바꿔 끼울 수 있게 인자로 받음
export function buildPlanGraph(check: Checker = checkPlan) {
  return new StateGraph(PlanState)
    .addNode("generate", tracedNode("generate", generate))
    .addNode("validate", tracedNode("validate", makeValidate(check)))
    .addEdge(START, "generate")
    .addEdge("generate", "validate")
    .addConditionalEdges("validate", route, ["generate", END])
    .compile();
}

export const planGraph = buildPlanGraph();

export function initialState(report: string, goal: number, targets?: Targets) {
  return { report, goal, targets, plan: null, total: null, attempt: 0, issues: [] as string[] };
}
