// 분량 단위 환산·자주 먹은 음식 단위 테스트 (API 호출 없음)
// 실행: npx tsx scripts/test-portion-recent.mts
import assert from "node:assert/strict";
import { toDraft, unitOptions, withUnit } from "../lib/draft";
import { frequentFoods } from "../lib/recent";
import type { FoodItem, MealEntry } from "../lib/schema";

const ramen = toDraft({
  name: "라면",
  original: "라면1",
  quantity: 1,
  unit: "그릇",
  grams: 600,
  calories: 660,
  carbs_g: 100,
  protein_g: 14,
  fat_g: 21,
  source: { type: "db", code: "D103", name: "라면", portion: 550 },
});

const opts = unitOptions(ramen);
assert.deepEqual(
  opts.map((o) => o.label),
  ["그릇 (600g)", "1인분 (550g)", "100g", "g"],
);
// 그릇 → 100g: 6 × 100g, 총량 그대로
const per100 = withUnit(ramen, opts[2]);
assert.equal(per100.quantity, 6);
assert.equal(per100.unit, "100g");
assert.equal(Math.round(per100.calories), 660);
// → g: 600g
const g = withUnit(
  per100,
  unitOptions(per100).find((o) => o.unit === "g")!,
);
assert.equal(g.quantity, 600);
assert.equal(Math.round(g.calories), 660);
// → 1인분(550g): 1.09인분, 이후 수량 2로 바꾸면 1100g
const serv = withUnit(ramen, opts[1]);
assert.equal(serv.quantity, 1.09);
assert.equal(Math.round(serv.per.grams), 550);
// 중량을 모르는 줄(직접 입력)은 선택지 없음
assert.deepEqual(unitOptions(toDraft({ ...ramen, grams: 0, source: undefined })), []);

// 자주 먹은 음식: 횟수 많은 순, 같으면 최근 순, 가장 최근 기록의 양을 씀
const item = (name: string, calories: number): FoodItem => ({
  name,
  original: name,
  quantity: 1,
  unit: "개",
  grams: 100,
  calories,
  carbs_g: 0,
  protein_g: 0,
  fat_g: 0,
});
const entry = (date: string, at: number, items: FoodItem[]): MealEntry => ({
  id: String(at),
  date,
  meal: "아침",
  input: "",
  items,
  createdAt: at,
});
const top = frequentFoods(
  [
    entry("2026-11-01", 1, [item("피자", 700)]), // 기간 밖
    entry("2026-12-01", 2, [item("바나나", 90), item("우유", 130)]),
    entry("2026-12-02", 3, [item("바나나", 95)]),
    entry("2026-12-03", 4, [item("커피", 5)]),
  ],
  { from: "2026-11-15" },
);
assert.deepEqual(
  top.map((f) => `${f.name}${f.count}`),
  ["바나나2", "커피1", "우유1"],
);
assert.equal(top[0].item.calories, 95);
console.log("test-portion-recent: 모두 통과");
