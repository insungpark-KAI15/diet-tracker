// 평가 채점 함수 단위 테스트 (API 호출 없음)
// 실행: npx tsx scripts/test-eval-metrics.mts
import assert from "node:assert/strict";
import { align, scoreCase, summarize, type Truth } from "../lib/eval/metrics";
import type { FoodItem } from "../lib/schema";

const item = (name: string, original: string, calories: number, extra: Partial<FoodItem> = {}): FoodItem => ({
  name,
  original,
  quantity: 1,
  unit: "개",
  grams: 100,
  calories,
  carbs_g: 0,
  protein_g: 10,
  fat_g: 0,
  ...extra,
});
const truth = (token: string, food: string, calories: number): Truth => ({
  token,
  food,
  grams: 100,
  calories,
  protein_g: 10,
});

// 짝짓기: "김치1"이 "김치찌개1"에 잘못 붙지 않아야 함
assert.deepEqual(
  align([{ token: "김치찌개" }, { token: "김치1" }], [item("배추김치", "김치1", 0), item("김치찌개", "김치찌개1", 0)]),
  [1, 0],
);
// 누락 항목은 -1
assert.deepEqual(align([{ token: "우유" }], [item("바나나", "바나나1", 0)]), [-1]);

const r = scoreCase(
  [truth("밥", "쌀밥", 300), truth("우유", "우유", 134), truth("사과", "사과_생것", 100)],
  [
    item("쌀밥", "밥1", 330, { source: { type: "db", code: "x", name: "쌀밥" } }), // 10% 오차, 정답 DB
    item("우유", "우유1", 134, { source: { type: "db", code: "y", name: "저지방우유" } }), // 0%, 오답 DB
    item("콜라", "콜라1", 100), // 정답에 없는 항목
  ],
);
assert.equal(r.extra, 1);
assert.equal(r.items[2].source, "missing");
assert.equal(r.items[2].ape, 1);
const s = summarize(r.items, r.extra);
assert.equal(s.missing, 1);
assert.equal(s.mape, 36.7); // (0.1 + 0 + 1) / 3
assert.equal(s.within10, 66.7);
assert.equal(s.dbRate, 100);
assert.equal(s.dbAccuracy, 50);
console.log("test-eval-metrics: 모두 통과", s);
