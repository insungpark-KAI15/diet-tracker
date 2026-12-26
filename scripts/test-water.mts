// 물·음료 기록과 라벨 읽기 테스트 (고정 응답, API 키·비용 없음)
// 실행: npx tsx scripts/test-water.mts
import assert from "node:assert/strict";
import { checkLabel, labelSchema, parseMl, readLabel } from "../lib/label";
import { setFakeLLM } from "../lib/llm";
import type { FoodItem, MealEntry } from "../lib/schema";
import { dayWater, drinkItem, fluidKind, perBottle, waterGoalFor, type SavedDrink } from "../lib/water";

// 1) 목표: 2020 KDRI 액체 수분 충분섭취량 (J Nutr Health 2022;55(4):419 Table 1)
const goals = (sex: "male" | "female") => [19, 29, 30, 49, 50, 64, 65, 74, 75].map((age) => waterGoalFor({ sex, age }));
assert.deepEqual(goals("male"), [1200, 1200, 1200, 1200, 1000, 1000, 1000, 1000, 1100]);
assert.deepEqual(goals("female"), [1000, 1000, 1000, 1000, 1000, 1000, 900, 900, 1000]);
assert.equal(waterGoalFor(null), 1000);

// 2) 식사 기록 속 물·음료: 이름이 비슷한 음식·술은 세지 않음
for (const n of ["물", "생수", "물(생수)", "보리 차", "아메리카노", "아이스 아메리카노", "스타벅스 카페 라떼", "우유", "콜라 제로", "버블티(타피오카펄 밀크티)"])
  assert.ok(fluidKind(n), n);
for (const n of ["물냉면", "나물", "해물", "우유식빵", "커피사탕", "녹차아이스크림", "소주", "맥주", "김치찌개", "미역국", "", "국물", "콜라겐"])
  assert.equal(fluidKind(n), null, n);
assert.equal(fluidKind("생수"), "water");
assert.equal(fluidKind("우유"), "drink");

const food = (name: string, grams: number, extra: Partial<FoodItem> = {}): FoodItem => ({
  name, original: name, quantity: 1, unit: "잔", grams, calories: 0, carbs_g: 0, protein_g: 0, fat_g: 0, ...extra,
});
const entry = (items: FoodItem[]): MealEntry => ({ id: "e", date: "2026-12-26", meal: "점심", input: "", items, createdAt: 0 });
const log = (ml: number, kind: "water" | "drink" = "water") => ({ id: String(ml), date: "2026-12-26", ml, kind, name: "물" });
assert.deepEqual(dayWater([log(200), log(500), log(340, "drink")], [entry([food("물", 200), food("아메리카노", 355), food("김밥", 230)])]), {
  total: 1595, water: 900, drink: 695,
  fromMeals: [{ name: "물", ml: 200 }, { name: "아메리카노", ml: 355 }],
});

// 3) 용량 글자 → mL
for (const [t, ml] of [["500 mL", 500], ["500㎖", 500], ["2L", 2000], ["1.5 ℓ", 1500], ["1,500ml", 1500], ["330 mℓ", 330], ["0,33 л", 330], ["33 cl", 330], ["8 fl. oz", 237], ["100 мл", 100], ["", null], ["500 g", null]] as const)
  assert.equal(parseMl(t), ml, t);

// 4) 라벨 검사
const raw = {
  status: "ok" as const, kind: "drink" as const, name: "이온음료", volume_text: "500 mL", volume_calories: 125, basis_text: "100 mL당",
  calories: 25, carbs_g: 6.2, sugar_g: 6, protein_g: 0, fat_g: 0, sodium_mg: 49, minerals: [],
};
labelSchema.parse(raw);
const ion = checkLabel(raw);
assert.deepEqual([ion.ml, ion.basisMl, ion.notes], [500, 100, []]);
const whole = perBottle(ion.nutrition!, ion.basisMl!, ion.ml!);
assert.deepEqual([whole.calories, whole.carbs_g, whole.sugar_g, whole.sodium_mg], [125, 31, 30, 245]);
assert.equal(checkLabel({ ...raw, basis_text: "총 내용량 500 mL, 100 mL당" }).basisMl, 100);
assert.equal(checkLabel({ ...raw, basis_text: "1병(500 mL)당" }).basisMl, 500);
assert.equal(checkLabel({ ...raw, basis_text: "총 내용량당" }).basisMl, null); // 한 병 전체
assert.equal(checkLabel({ ...raw, basis_text: "1 can" }).basisMl, null);
// 못 읽은 값은 지어내지 않고 비워서 알림
assert.equal(checkLabel({ ...raw, volume_text: "" }).ml, null);
assert.equal(checkLabel({ ...raw, volume_text: "50 L" }).ml, null);
assert.equal(checkLabel({ ...raw, basis_text: "" }).basisMl, 0);
assert.match(checkLabel({ ...raw, calories: null }).notes.join(), /영양성분표를 읽지 못/);
assert.match(checkLabel({ ...raw, calories: 250, volume_calories: null }).notes.join(), /서로 맞지 않/);
// 병 전체 열량과 100mL 표를 섞어 읽으면 두 검사에서 모두 걸림
const mixed = checkLabel({ ...raw, calories: 125, basis_text: "총 내용량 500 mL" }).notes.join();
assert.match(mixed, /서로 맞지 않/);
assert.match(checkLabel({ ...raw, basis_text: "500 mL당" }).notes.join(), /용량 옆에 적힌 125kcal와/);
assert.match(checkLabel({ ...raw, sugar_g: 60 }).notes.join(), /당류가 탄수화물보다/);
assert.deepEqual(checkLabel({ ...raw, calories: 0, volume_calories: 0, carbs_g: 5, sugar_g: 0 }).notes, []); // 제로 음료
const water = checkLabel({ ...raw, kind: "water", name: "샘물", volume_text: "2 L", basis_text: "", calories: null, minerals: ["칼슘 2.5~4.0 mg/L"] });
assert.deepEqual([water.kind, water.ml, water.nutrition, water.notes], ["water", 2000, null, []]);

// 5) 쓸 수 없는 사진은 안내 문구
for (const [r, m] of [[{ status: "not_drink" }, /음료 사진이 아닌/], [{ kind: "alcohol" }, /술은/], [{ status: "no_text" }, /뚜껑/]] as const) {
  setFakeLLM(() => ({ ...raw, ...r }));
  const res = await readLabel("data:image/png;base64,AA");
  assert.ok("error" in res && m.test(res.error));
}
setFakeLLM(null);

// 6) 마신 만큼만 열량으로 기록하고, 마신 양에도 한 번만 들어감
const drink: SavedDrink = { id: "d", name: "포카리", kind: "drink", ml: 500, nutrition: whole, minerals: [], lastMl: 500 };
const half = drinkItem(drink, 250)!;
assert.deepEqual([half.calories, half.carbs_g, half.grams], [63, 15.5, 250]);
assert.equal(dayWater([], [entry([half])]).drink, 250);
assert.equal(dayWater([], [entry([{ ...half, source: undefined }])]).drink, 250); // 값을 고쳐도 계속 셈
assert.equal(drinkItem({ ...drink, nutrition: null }, 250), null);
assert.equal(drinkItem({ ...drink, nutrition: { ...whole, calories: 0, carbs_g: 0 } }, 250), null);

console.log("물·음료 테스트 통과");
