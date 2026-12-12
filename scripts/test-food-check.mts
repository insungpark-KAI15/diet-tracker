// 영양정보 검사 규칙 확인 (API 호출 없음). 실행: npx tsx scripts/test-food-check.mts
import { checkFoodItems } from "../lib/parseGraph";
const f = (name: string, original: string, grams: number, calories: number, c: number, p: number, fat: number) => ({
  name,
  original,
  quantity: 1,
  unit: "개",
  grams,
  calories,
  carbs_g: c,
  protein_g: p,
  fat_g: fat,
});
const db = (portion: number) => ({ type: "db" as const, code: "D1", name: "테스트", portion });
const cases: [string, Parameters<typeof checkFoodItems>][] = [
  ["정상", [[f("밥", "밥1", 210, 313, 69, 5.5, 0.6), f("계란", "특란2", 100, 143, 1, 12.6, 9.5)], "밥1 특란2"]],
  ["버터 누락", [[f("밥", "밥1", 210, 313, 69, 5.5, 0.6)], "밥1 버터1"]],
  ["칼로리 0", [[f("김치찌개", "김치찌개1", 300, 0, 10, 13, 10)], "김치찌개1"]],
  ["탄단지 불일치", [[f("라면", "라면1", 120, 200, 79, 10, 16)], "라면1"]],
  ["1g당 9kcal 초과", [[f("버터", "버터1", 10, 300, 0, 0, 33)], "버터1"]],
  ["물 0kcal 허용", [[f("생수", "물1", 500, 0, 0, 0, 0)], "물1"]],
  ["소주 예외", [[f("소주", "소주1", 360, 400, 0, 0, 0)], "소주1"]],
  // 식약처 1인분 참고량(550g) 대비: 건면 120g은 문제, 600g은 정상, 단위가 '개'(1인분보다 작은 단위)면 비교 안 함
  ["라면 1인분 너무 적음", [[{ ...f("라면", "라면1", 120, 132, 20, 3, 4), unit: "그릇", source: db(550) }], "라면1"]],
  ["라면 1인분 정상", [[{ ...f("라면", "라면1", 600, 660, 100, 15, 21), unit: "그릇", source: db(550) }], "라면1"]],
  [
    "직접 적은 중량은 믿음",
    [[{ ...f("짜장면", "짜장면 200g", 200, 236, 40, 6, 5), unit: "그릇", source: db(600) }], "짜장면 200g"],
  ],
  ["만두 개 단위", [[{ ...f("만두", "만두1", 30, 60, 8, 3, 2), unit: "개", source: db(200) }], "만두1"]],
];
for (const [label, args] of cases)
  console.log(
    label.padEnd(12),
    "→",
    checkFoodItems(...args).map((i) => i.message),
  );
