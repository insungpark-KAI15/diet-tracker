// 편집 표 계산 단위 테스트 (API 호출 없음)
// 실행: npx tsx scripts/test-draft.mts
import assert from "node:assert/strict";
import { keepDraft, reshare, toDraft, toItem, withNutrient } from "../lib/draft";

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
console.log("test-draft: 모두 통과");
