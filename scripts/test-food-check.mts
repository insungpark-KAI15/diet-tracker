// 영양정보 검사 규칙 확인 (API 호출 없음). 실행: npx tsx scripts/test-food-check.mts
import { checkFoodItems } from "../lib/parseGraph";
const f = (name: string, original: string, grams: number, calories: number, c: number, p: number, fat: number) =>
  ({ name, original, quantity: 1, unit: "개", grams, calories, carbs_g: c, protein_g: p, fat_g: fat });
const cases: [string, Parameters<typeof checkFoodItems>][] = [
  ["정상", [[f("밥", "밥1", 210, 313, 69, 5.5, 0.6), f("계란", "특란2", 100, 143, 1, 12.6, 9.5)], "밥1 특란2"]],
  ["버터 누락", [[f("밥", "밥1", 210, 313, 69, 5.5, 0.6)], "밥1 버터1"]],
  ["칼로리 0", [[f("김치찌개", "김치찌개1", 300, 0, 10, 13, 10)], "김치찌개1"]],
  ["탄단지 불일치", [[f("라면", "라면1", 120, 200, 79, 10, 16)], "라면1"]],
  ["1g당 9kcal 초과", [[f("버터", "버터1", 10, 300, 0, 0, 33)], "버터1"]],
  ["물 0kcal 허용", [[f("생수", "물1", 500, 0, 0, 0, 0)], "물1"]],
  ["소주 예외", [[f("소주", "소주1", 360, 400, 0, 0, 0)], "소주1"]],
];
for (const [label, args] of cases) console.log(label.padEnd(12), "→", checkFoodItems(...args).map((i) => i.message));
