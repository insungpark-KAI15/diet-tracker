import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { structuredModel } from "./llm";
import { tracedNode } from "./trace";
import { nextMealSchema, type NextMealAlt } from "./schema";

/*
 * AI 코치 "다음 식사 추천" 교체 그래프
 *
 *   START → propose → check ─┬─ 통과 또는 최대 시도 → END
 *              ▲             │
 *              └── 미달 ─────┘  (거절한 추천 반복, 남은 칼로리에 안 맞음)
 */

export const MAX_NEXT_ATTEMPTS = 2;

const SYSTEM = `당신은 친근한 한국인 영양 코치입니다. 사용자의 오늘 기록을 보고 "다음 식사"로 먹을 메뉴를 하나 추천합니다.
사용자가 이전 추천이 마음에 들지 않아 다른 추천을 원합니다.
- 이전에 거절한 추천과 확실히 다른 메뉴를 고릅니다. 사용자가 조건을 적었으면 반드시 따릅니다.
- 오늘 남은 칼로리와 부족한 영양소(특히 단백질·채소)를 채우는 방향으로, 남은 칼로리를 넘지 않게 합니다. 이미 목표를 넘었으면 가볍게 추천합니다.
- 한국에서 현실적으로 구하기 쉬운 메뉴로, 양을 구체적으로 쓰고 격려하는 말투로 씁니다.`;

export type NextMealInput = { report: string; remaining: number; rejected: string[]; reason?: string };

const State = Annotation.Root({
  input: Annotation<NextMealInput>,
  candidate: Annotation<NextMealAlt | null>,
  attempt: Annotation<number>,
  issues: Annotation<string[]>,
});
type S = typeof State.State;

const norm = (s: string) => s.replace(/[\s()·,.]/g, "");

// 허용 칼로리 상한: 남은 칼로리의 115% (남은 게 적거나 이미 넘었으면 가벼운 간식 수준 250kcal)
export const maxKcalFor = (remaining: number) => Math.max(Math.round(remaining * 1.15), 250);

export function checkNextMeal(input: NextMealInput, cand: NextMealAlt): string[] {
  const issues: string[] = [];
  const n = norm(cand.menu);
  const dup = input.rejected.find((r) => n && norm(r).includes(n));
  if (dup) issues.push(`"${cand.menu}"는 이미 거절한 추천에 있던 메뉴입니다. 확실히 다른 메뉴를 고르세요.`);
  const max = maxKcalFor(input.remaining);
  if (cand.kcal > max) {
    issues.push(
      `추천 메뉴가 ${Math.round(cand.kcal)}kcal로, 오늘 남은 ${Math.max(input.remaining, 0)}kcal에 비해 많습니다. ${max}kcal 이하로 맞추세요.`,
    );
  }
  return issues;
}

async function propose(state: S): Promise<Partial<S>> {
  const { report, remaining, rejected, reason } = state.input;
  let prompt = `${report}
오늘 남은 칼로리: ${remaining}kcal
거절한 이전 추천:
${rejected.map((r) => `- ${r}`).join("\n")}
사용자 조건: ${reason?.trim() || "없음"}`;
  if (state.candidate && state.issues.length) {
    prompt += `

방금 추천한 "${state.candidate.menu}"는 다음 문제가 있었습니다:
${state.issues.map((i) => `- ${i}`).join("\n")}
문제를 고친 다른 추천을 주세요.`;
  }
  const candidate = await structuredModel(nextMealSchema, "next_meal").invoke([
    new SystemMessage(SYSTEM),
    new HumanMessage(prompt),
  ]);
  return { candidate, attempt: state.attempt + 1 };
}

function check(state: S): Partial<S> {
  return { issues: checkNextMeal(state.input, state.candidate!) };
}

function route(state: S) {
  return state.issues.length === 0 || state.attempt >= MAX_NEXT_ATTEMPTS ? END : "propose";
}

export const nextMealGraph = new StateGraph(State)
  .addNode("propose", tracedNode("propose", propose))
  .addNode("check", tracedNode("check", check))
  .addEdge(START, "propose")
  .addEdge("propose", "check")
  .addConditionalEdges("check", route, ["propose", END])
  .compile();

export async function runNextMeal(input: NextMealInput) {
  const final = await nextMealGraph.invoke({ input, candidate: null, attempt: 0, issues: [] });
  return { ...final.candidate!, attempts: final.attempt, issues: final.issues };
}
