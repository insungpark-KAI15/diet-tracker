// 메뉴 교체 검사 규칙 확인 (API 호출 없음). 실행: npx tsx scripts/test-swap-check.mts
import { checkPlanKeyed, planTotal } from "../lib/planGraph";
import type { PlanMeal, PlanResult } from "../lib/schema";
import { checkSwap, type SwapInput } from "../lib/swapGraph";

const m = (meal: PlanMeal["meal"], menu: string, kcal: number, na = 500, fiber = 9): PlanMeal => {
  const c = (kcal * 0.5) / 4, p = (kcal * 0.2) / 4, f = (kcal * 0.3) / 9;
  return { meal, menu, items: [], calories: kcal, carbs_g: c, protein_g: p, fat_g: f, fiber_g: fiber, sodium_mg: na, sugar_g: 10, tip: "" };
};
const plan: PlanResult = { focus: "", meals: [m("아침", "오트밀 볼", 500), m("점심", "고등어구이 정식", 700), m("저녁", "닭가슴살 샐러드", 600), m("간식", "요거트", 200)] };
const input: SwapInput = { plan, meal: "점심", goal: 2000, rejected: ["고등어구이 정식", "제육볶음"], recentFoods: [] };
const baseline = checkPlanKeyed(plan, planTotal(plan), 2000);
console.log("교체 전 하루 문제:", baseline.map((b) => b.key));

const cases: [string, PlanMeal][] = [
  ["정상 교체", m("점심", "콩국수", 690)],
  ["거절한 메뉴 반복", m("점심", "제육볶음 정식", 700)],
  ["다른 끼니와 겹침", m("점심", "닭가슴살 샐러드", 700)],
  ["칼로리 벗어남", m("점심", "짜장면", 950)],
  ["나트륨 새로 초과", m("점심", "부대찌개", 700, 2000)],
];
for (const [label, cand] of cases) console.log(label.padEnd(10), "→", checkSwap(input, baseline, cand));
