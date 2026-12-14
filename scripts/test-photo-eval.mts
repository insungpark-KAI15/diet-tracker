// 사진 평가 채점 단위 테스트 (API 호출 없음)
// 실행: npx tsx scripts/test-photo-eval.mts
import assert from "node:assert/strict";
import { isFilled, photoTruths, scorePhoto, skeletonCases, summarizePhotos, type PhotoCase } from "../lib/eval/photo";
import type { FoodItem } from "../lib/schema";

const item = (name: string, calories: number, grams = 100, extra: Partial<FoodItem> = {}): FoodItem => ({
  name,
  original: name,
  quantity: 1,
  unit: "개",
  grams,
  calories,
  carbs_g: 0,
  protein_g: 10,
  fat_g: 0,
  ...extra,
});
// 가짜 DB: 100g당 150kcal, 단백질 5g
const lookup = (food: string, grams: number) =>
  food === "없는음식" ? null : { calories: 1.5 * grams, protein_g: 0.05 * grams };

const meal: PhotoCase = {
  id: "p01",
  image: "p01.jpg",
  source: "self",
  people: 2,
  expect: [
    { token: "쌀밥", aliases: ["공기밥"], grams: 200, food: "쌀밥" }, // 300kcal (DB)
    { token: "김치찌개", grams: 400, calories: 280 }, // 직접 값, 단백질 모름
    { token: "계란말이", grams: 100, food: "달걀말이", calories: 190 }, // 직접 값 우선
  ],
};

// 정답 만들기
const truths = photoTruths(meal, lookup);
assert.deepEqual(
  truths.map((t) => t.calories),
  [300, 280, 190],
);
assert.equal(truths[0].protein_g, 10);
assert.ok(Number.isNaN(truths[1].protein_g));
assert.equal(truths[1].food, "");
assert.throws(() => photoTruths({ ...meal, expect: [{ token: "x", grams: 10, food: "없는음식" }] }, lookup), /DB에/);
assert.throws(() => photoTruths({ ...meal, expect: [{ token: "x", grams: 10 }] }, lookup), /calories나 food/);

// 채점: 별칭 매칭(공기밥), 초과 항목(김)은 한 상 합계에 포함
const items = [
  item("공기밥", 330, 210, { source: { type: "db", code: "D1", name: "쌀밥" } }),
  item("돼지고기 김치찌개", 224, 380, { source: { type: "db", code: "D2", name: "김치찌개_돼지고기" } }),
  item("김", 20, 5),
];
const s = scorePhoto(meal, truths, items, 2);
assert.equal(s.items[0].predKcal, 330); // 별칭으로 짝
assert.equal(s.items[1].predKcal, 224); // "돼지고기 김치찌개" ⊃ "김치찌개"
assert.equal(s.items[2].source, "missing"); // 계란말이 놓침
assert.equal(s.extra, 1); // 김
assert.equal(s.items[0].dbCorrect, true);
assert.equal(s.items[1].dbCorrect, null); // food를 안 적었으면 매칭 정확도에서 제외
assert.equal(s.truthTotal, 770);
assert.equal(s.predTotal, 574);
assert.ok(Math.abs(s.totalApe - 196 / 770) < 1e-9);
assert.deepEqual(s.people, { truth: 2, pred: 2 });

// 요약
const exact = scorePhoto(
  { ...meal, people: undefined },
  truths,
  [item("쌀밥", 300), item("김치찌개", 280), item("계란말이", 190)],
  1,
);
const sum = summarizePhotos([s, exact]);
assert.equal(sum.cases, 2);
assert.equal(sum.totalMape, Math.round((196 / 770 / 2) * 1000) / 10);
assert.equal(sum.totalWithin20, 50);
assert.equal(sum.peopleCases, 1);
assert.equal(sum.peopleAccuracy, 100);
assert.equal(sum.item.missing, 1);
assert.ok(Number.isFinite(sum.item.proteinMae)); // 단백질 모르는 항목(NaN)은 빠짐

// --init 뼈대: 사진만, 이미 있는 건 건너뜀
const sk = skeletonCases(["b.HEIC", "a.jpg", "cases.json", "p01.jpg", "notes.txt"], [meal]);
assert.deepEqual(
  sk.map((c) => c.id),
  ["p01", "a", "b"],
);
assert.equal(isFilled(sk[1]), false);
assert.equal(isFilled(meal), true);

console.log("test-photo-eval: 모두 통과");
