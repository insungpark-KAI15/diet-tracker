// 편집 표 계산 단위 테스트 (API 호출 없음)
// 실행: npx tsx scripts/test-draft.mts
import assert from "node:assert/strict";
import {
  amountOf,
  draftsFromParse,
  emptyDraft,
  keepDraft,
  reshare,
  toDraft,
  toItem,
  unitOptions,
  withAmount,
  withGrams,
  withNutrient,
  withQuantity,
  withUnit,
} from "../lib/draft";

const bibimbap = toDraft({
  name: "비빔밥",
  original: "비빔밥 3그릇",
  quantity: 3,
  unit: "그릇",
  grams: 1350,
  calories: 2034,
  carbs_g: 300,
  protein_g: 60,
  fat_g: 60,
});

// 3명 상차림 → 1인분: 1그릇·678kcal
const one = reshare([bibimbap], 1, 3)[0];
assert.equal(one.quantity, 1);
assert.equal(Math.round(one.calories), 678);

// 인원을 3 → 2로 바꾸면 1.5그릇, 다시 1(혼자 다 먹음)이면 원래 전체 양
assert.equal(reshare([one], 3, 2)[0].quantity, 1.5);
assert.equal(Math.round(reshare([one], 3, 1)[0].calories), 2034);

// 직접 고친 값도 인원 변경 시 비율대로 유지
const edited = withNutrient(one, "calories", 600);
assert.equal(Math.round(reshare([edited], 3, 1)[0].calories), 1800);

// 같은 인원이면 그대로
assert.equal(reshare([one], 2, 2)[0], one);
// 직접 입력·자주 먹은 음식 줄(keep)은 인원 나누기에서 제외, 저장할 때 keep 표시는 빠짐
const kept = keepDraft({ ...toItem(bibimbap), quantity: 1, grams: 450, calories: 678 });
assert.equal(reshare([kept], 1, 3)[0].quantity, 1);
assert.equal("keep" in toItem(kept), false);

// ── 적게·보통·많이
const [rice] = draftsFromParse([
  { name: "김치찌개", original: "사진", quantity: 1, unit: "그릇", grams: 400, calories: 300, carbs_g: 20, protein_g: 20, fat_g: 10 },
]);
assert.equal(amountOf(rice), 1);
const less = withAmount(rice, 0.5);
assert.deepEqual([less.quantity, less.grams, less.calories, less.protein_g], [0.5, 200, 150, 10]);
// 여러 번 눌러도 곱해지지 않고 항상 분석한 양 기준
assert.equal(withAmount(withAmount(less, 0.5), 1.5).calories, 450);
assert.deepEqual(withAmount(less, 1).calories, 300);
// 수량을 직접 적으면 눌린 버튼이 없고, 버튼 값과 같으면 눌림
assert.equal(amountOf(withQuantity(rice, 1.2)), undefined);
assert.equal(amountOf(withQuantity(rice, 1.5)), 1.5);
// 0으로 지웠어도 버튼으로 되돌아옴
assert.equal(withAmount(withQuantity(rice, 0), 1).calories, 300);

// 단위를 바꿔도 고른 버튼과 기준이 그대로 (반올림이 있어도)
for (const it of [{ ...rice }, withAmount(rice, 0.5), withAmount(rice, 1.5)]) {
  for (const u of ["100g", "g"]) {
    const next = withUnit(it, unitOptions(it).find((o) => o.unit === u)!);
    assert.equal(amountOf(next), amountOf(it));
    assert.equal(Math.round(withAmount(next, 1).calories), 300);
  }
}
// 인원을 나눠도 마찬가지: 3명 → 1인분에서 보통은 1인분
const third = reshare([withAmount(rice, 0.5)], 1, 3)[0];
assert.equal(amountOf(third), 0.5);
assert.ok(Math.abs(withAmount(third, 1).calories - 100) < 3);

// 중량을 직접 고치면 영양값도 같은 비율로, 출처는 유지
const src = { ...rice, source: { type: "ai" as const } };
const g250 = withGrams(src, 250);
assert.deepEqual([g250.grams, g250.calories, g250.source?.type], [250, 187.5, "ai"]);
assert.equal(withGrams(withGrams(src, 0), 400).calories, 300);
// 중량을 모르는 줄은 그대로
const blank = emptyDraft();
assert.equal(withGrams(blank, 100), blank);

// 저장할 때 기준 양은 빠지고, 저장된 기록을 편집할 때는 버튼이 없음
assert.equal("base" in toItem(less), false);
assert.equal(amountOf(toDraft(toItem(less))), undefined);
console.log("test-draft: 모두 통과");
