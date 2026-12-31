// 같은 사진에 같은 숫자가 나오게 하는 규칙 테스트 (API 키·비용 없음)
// 실행: npx tsx scripts/test-photo-stable.mts
import assert from "node:assert/strict";
import { roundPhotoGrams } from "../lib/amount";
import { foodByName } from "../lib/foodDb";
import { setFakeLLM } from "../lib/llm";
import { buildParseGraph, checkFoodItems, makeGround, runParseGraph } from "../lib/parseGraph";
import { cachedAnswer, photoKey, rememberAnswer } from "../lib/photoCache";

// 1) 비슷하게 본 양은 같은 단계로, 크게 다른 양은 다른 단계로
assert.deepEqual([180, 200, 215].map((g) => roundPhotoGrams(g, 200)), [200, 200, 200]);
assert.deepEqual([380, 500, 600].map((g) => roundPhotoGrams(g, 400)), [400, 400, 400]); // 한 그릇은 DB 1인분으로
assert.equal(roundPhotoGrams(95, 200), 100);
assert.equal(roundPhotoGrams(620, 200), 600);
assert.equal(roundPhotoGrams(10, 200), 10); // 한 입은 1인분 단계로 부풀리지 않음
assert.equal(roundPhotoGrams(112), 120);
assert.equal(roundPhotoGrams(1840), 1800);
assert.equal(roundPhotoGrams(0, 200), 0);

// 2) 사진이면 단계에 맞추고, 글 입력이나 메모에 중량이 있으면 그대로. AI 추정 항목은 영양값도 함께 줄임
const food = foodByName("김치찌개")!;
assert.ok(food.portion);
const item = (name: string, grams: number) => ({
  name, original: name, quantity: 1, unit: "개", grams, calories: 110, carbs_g: 11, protein_g: 11, fat_g: 2.2,
  db_query: [], world_query: [], product_query: [], product_grams: 0,
});
setFakeLLM(() => ({ people: 1, person: false, items: [item("김치찌개", food.portion! * 1.08), item("모르는 음식", 110)] }));
const graph = buildParseGraph(checkFoodItems, makeGround(async () => [food, undefined]));
const image = "data:image/jpeg;base64,AA==";
const photo = await runParseGraph({ image }, graph);
assert.equal(photo.items[0].grams, food.portion);
assert.deepEqual([photo.items[1].grams, photo.items[1].calories], [120, 120]);
const memo = await runParseGraph({ image, text: "김치찌개 216g" }, graph);
assert.ok(Math.abs(memo.items[0].grams - food.portion! * 1.08) < 0.01);
const typed = await runParseGraph({ text: "김치찌개 모르는" }, graph);
assert.equal(typed.items[1].grams, 110);

// 사진에서 1인분보다 적은 반찬은 되묻지 않고, 글 입력은 그대로 되물음
const small = [{ ...typed.items[0], unit: "접시", quantity: 1, grams: food.portion! * 0.25 }];
assert.equal(checkFoodItems(small, undefined, true).length, 0);
assert.equal(checkFoodItems(small).length, 1);

// 3) 같은 사진·같은 메모면 저장한 결과, 메모가 다르면 새로 분석. 30개까지만 남고 사진은 저장하지 않음
const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
const key = await photoKey(image, "");
assert.equal(key, await photoKey(image, " "));
assert.notEqual(key, await photoKey(image, "마라샹궈"));
assert.equal(cachedAnswer(key), undefined);
rememberAnswer(key, { items: photo.items });
assert.deepEqual(cachedAnswer(key)?.items.map((i) => [i.name, i.grams, i.calories]), photo.items.map((i) => [i.name, i.grams, i.calories]));
assert.ok(![...store.values()][0].includes("base64"));
for (let i = 0; i < 40; i++) rememberAnswer(`k${i}`, { items: [] });
assert.equal(cachedAnswer(key), undefined);
assert.ok(cachedAnswer("k39"));
console.log("사진 결과 고정 테스트 통과");
