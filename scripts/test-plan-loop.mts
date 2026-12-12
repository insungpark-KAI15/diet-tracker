// 검증 루프 확인용: 1차 시도를 일부러 불합격시켜 LangGraph가 수정안을 다시 생성하는지 본다
// 실행: npx tsx --env-file=.env.local scripts/test-plan-loop.mts
import { buildPlanGraph, checkPlan, initialState } from "../lib/planGraph";

let failedOnce = false;
const graph = buildPlanGraph((plan, total, goal) => {
  const real = checkPlan(plan, total, goal);
  if (real.length === 0 && !failedOnce) {
    failedOnce = true;
    return ["(테스트) 저녁 메뉴를 생선 요리로 바꾸고, 간식을 빼서 합계를 맞추세요."];
  }
  return real;
});

const report = `날짜: 2026-12-05
목표: 1800 kcal
합계: 700 kcal
기록:
[아침] 식빵 2장(200kcal)
[점심] 라면 1봉지(500kcal)
최근 먹은 음식: 라면, 식빵
내일 목표: 1800 kcal`;

const t0 = Date.now();
for await (const u of await graph.stream(initialState(report, 1800), { streamMode: "updates" })) {
  const s = ((Date.now() - t0) / 1000).toFixed(1);
  if (u.generate)
    console.log(`[${s}s] generate #${u.generate.attempt}:`, u.generate.plan?.meals.map((m) => `${m.meal}=${m.menu}`).join(" | "));
  if (u.validate) console.log(`[${s}s] validate:`, u.validate.total?.calories, "kcal, issues =", u.validate.issues);
}
