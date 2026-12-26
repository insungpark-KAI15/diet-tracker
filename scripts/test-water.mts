// 물·음료 기록과 라벨 읽기 테스트 (고정 응답, API 키·비용 없음)
// 실행: npx tsx scripts/test-water.mts
import assert from "node:assert/strict";
import { checkLabel, labelSchema, parseSize, readLabel } from "../lib/label";
import { dailyPct, estimateText, fillMacros, lacksMacros, mergeLabels, productItem, scaleNutrition, type Product } from "../lib/product";
import { setFakeLLM } from "../lib/llm";
import type { FoodItem, MealEntry } from "../lib/schema";
import { dayWater, fluidKind, waterGoalFor } from "../lib/water";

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
for (const [t, ml] of [["500 mL", 500], ["500㎖", 500], ["2L", 2000], ["1.5 ℓ", 1500], ["1,500ml", 1500], ["330 mℓ", 330], ["0,33 л", 330], ["33 cl", 330], ["8 fl. oz", 237], ["100 мл", 100], ["", null], ["12 oz", null]] as const)
  assert.equal(parseSize(t)?.n ?? null, ml, t);

// 4) 라벨 검사
const raw = {
  status: "ok" as const, kind: "drink" as const, name: "이온음료", dish: "", others: [], size_text: "500 mL", size_calories: 125, basis_text: "100 mL당",
  calories: 25, carbs_g: 6.2, sugar_g: 6, protein_g: 0, fat_g: 0, sodium_mg: 49, minerals: [], allergens: [],
};
const noTable = { calories: null, carbs_g: null, sugar_g: null, protein_g: null, fat_g: null, sodium_mg: null };
labelSchema.parse(raw);
const ion = checkLabel(raw);
assert.deepEqual([ion.size, ion.basis, ion.notes], [500, 100, []]);
const whole = scaleNutrition(ion.nutrition!, ion.basis!, ion.size!);
assert.deepEqual([whole.calories, whole.carbs_g, whole.sugar_g, whole.sodium_mg], [125, 31, 30, 245]);
assert.equal(checkLabel({ ...raw, basis_text: "총 내용량 500 mL, 100 mL당" }).basis, 100);
assert.equal(checkLabel({ ...raw, basis_text: "1병(500 mL)당" }).basis, 500);
assert.equal(checkLabel({ ...raw, basis_text: "총 내용량당" }).basis, null); // 한 병 전체
assert.equal(checkLabel({ ...raw, basis_text: "1 can" }).basis, null);
// 못 읽은 값은 지어내지 않고 비워서 알림
assert.equal(checkLabel({ ...raw, size_text: "" }).size, null);
assert.equal(checkLabel({ ...raw, size_text: "50 L" }).size, null);
assert.equal(checkLabel({ ...raw, basis_text: "" }).basis, 0);
assert.match(checkLabel({ ...raw, ...noTable, size_calories: null }).notes.map((n) => n.text).join(), /영양성분표를 읽지 못/);
assert.match(checkLabel({ ...raw, calories: 250, size_calories: null }).notes.map((n) => n.text).join(), /서로 맞지 않/);
// 병 전체 열량과 100mL 표를 섞어 읽으면 두 검사에서 모두 걸림
const mixed = checkLabel({ ...raw, calories: 125, basis_text: "총 내용량 500 mL" }).notes.map((n) => n.text).join();
assert.match(mixed, /서로 맞지 않/);
assert.match(checkLabel({ ...raw, basis_text: "500 mL당" }).notes.map((n) => n.text).join(), /따로 적힌 125kcal와/);
assert.match(checkLabel({ ...raw, sugar_g: 60 }).notes.map((n) => n.text).join(), /당류가 탄수화물보다/);
assert.deepEqual(checkLabel({ ...raw, calories: 0, size_calories: 0, carbs_g: 5, sugar_g: 0 }).notes, []); // 제로 음료
const water = checkLabel({ ...raw, kind: "water", name: "샘물", size_text: "2 L", basis_text: "", ...noTable, size_calories: null, minerals: ["칼슘 2.5~4.0 mg/L"] });
assert.deepEqual([water.kind, water.size, water.nutrition, water.notes], ["water", 2000, null, []]);

// 5) 쓸 수 없는 사진은 안내 문구
for (const [r, m] of [[{ status: "not_label" }, /포장 라벨이 아닌/], [{ kind: "alcohol" }, /술은/], [{ status: "no_text" }, /뚜껑/]] as const) {
  setFakeLLM(() => ({ ...raw, ...r }));
  const res = await readLabel("data:image/png;base64,AA");
  assert.ok("error" in res && m.test(res.error));
}
setFakeLLM(null);

// 6) 마신 만큼만 열량으로 기록하고, 마신 양에도 한 번만 들어감
const drink: Product = { id: "d", name: "포카리", kind: "drink", unit: "mL", size: 500, nutrition: whole, minerals: [], allergens: [], last: 500 };
const half = productItem(drink, 250)!;
assert.deepEqual([half.calories, half.carbs_g, half.grams], [63, 15.5, 250]);
assert.equal(dayWater([], [entry([half])]).drink, 250);
assert.equal(dayWater([], [entry([{ ...half, source: undefined }])]).drink, 250); // 값을 고쳐도 계속 셈
assert.equal(productItem({ ...drink, nutrition: null }, 250), null);
assert.equal(productItem({ ...drink, nutrition: { ...whole, calories: 0, carbs_g: 0 } }, 250), null);

// 7) 편의점 식품 라벨
const kimbap = {
  ...raw, kind: "food" as const, name: "참치마요 삼각김밥", size_text: "110 g", size_calories: 215, basis_text: "총 내용량당",
  calories: 215, carbs_g: 35, sugar_g: 2, protein_g: 5, fat_g: 6, sodium_mg: 430, allergens: ["대두", "밀", "밀"],
};
const kb = checkLabel(kimbap);
assert.deepEqual([kb.kind, kb.unit, kb.size, kb.basis, kb.allergens, kb.notes], ["food", "g", 110, null, ["대두", "밀"], []]);
// 여러 개들이: 봉지 전체와 1개 기준을 구분
const packs = (size_text: string, basis_text: string, size_calories: number | null = null) => {
  const l = checkLabel({ ...kimbap, size_text, basis_text, size_calories });
  return [l.size, l.basis, l.notes.length];
};
assert.deepEqual(packs("240 g(80 g × 3개)", "1개(80 g)당", 645), [240, 80, 0]);
assert.deepEqual(packs("80 g x 3", "1개당"), [240, 80, 0]);
assert.deepEqual(packs("1.2 kg", "100 g당"), [1200, 100, 0]);
assert.deepEqual(packs("240 g", "1개(80 g)당", 215), [240, 80, 1]); // 전체 열량과 다르면 알림
assert.deepEqual(packs("110 g", "1회 제공량당"), [110, 0, 1]); // 기준량을 모르면 묻기
assert.deepEqual(packs("80 g", "110 g당"), [80, 110, 1]);
assert.equal(checkLabel({ ...kimbap, size_text: "150 mL", basis_text: "총 내용량당" }).unit, "mL"); // 아이스크림
// 표 없이 앞면 열량만 보일 때 / 아무것도 없을 때
const front = checkLabel({ ...kimbap, ...noTable, basis_text: "", size_calories: 820 });
assert.deepEqual([front.nutrition?.calories, front.nutrition?.sodium_mg, front.basis], [820, null, null]);
assert.match(front.notes.map((n) => n.text).join(), /전체 열량만/);
assert.equal(checkLabel({ ...kimbap, ...noTable, size_calories: null }).nutrition, null);
assert.equal(dailyPct("sodium_mg", 1300), 65);

const p: Product = { id: "k", name: "두유맛 우유", kind: "food", unit: "g", size: 110, nutrition: kb.nutrition, minerals: [], allergens: [], last: 110 };
const eaten = productItem(p, 55)!;
assert.deepEqual([eaten.calories, eaten.carbs_g, eaten.grams, eaten.unit], [108, 17.5, 55, "g"]);
assert.equal(dayWater([], [entry([eaten])]).total, 0); // 식품은 이름이 음료 같아도 마신 양에 안 들어감

// 8) 실물 사진에서 나온 경우: 열량 칸만 잘린 표, 75g 제품의 100g당 표, 앞면+뒷면 합치기
const cut = checkLabel({ ...raw, name: "", size_text: "", size_calories: null, calories: null, basis_text: "", carbs_g: 4, sugar_g: 0, protein_g: 6, fat_g: 2.6, sodium_mg: 65 });
assert.deepEqual([cut.nutrition?.calories, cut.table, cut.basis], [63, 3, 0]);
assert.deepEqual(packs("75 g", "100 g당"), [75, 100, 0]);
const face = checkLabel({ ...kimbap, name: "가나 아이스바", size_text: "75 ml", size_calories: 212, calories: null, basis_text: "", carbs_g: null, protein_g: null, fat_g: null, allergens: [] });
const back = checkLabel({ ...kimbap, name: "", size_text: "75 ml", size_calories: 212, calories: 212, basis_text: "총 내용량당", carbs_g: 23, sugar_g: 23, protein_g: 3, fat_g: 12, sodium_mg: 65, allergens: ["밀"] });
assert.equal(face.table, 1);
for (const m of [mergeLabels(face, back), mergeLabels(back, face)])
  assert.deepEqual([m.name, m.size, m.nutrition?.carbs_g, m.table, m.allergens, m.notes], ["가나 아이스바", 75, 23, 3, ["밀"], []]);
assert.match(mergeLabels(face, { ...back, size: 90 }).notes.map((n) => n.text).join(), /두 사진의 내용량이 다릅니다/);

// 9) 탄단지가 없는 라벨(열량·나트륨·당류만): 0을 실제 값처럼 두지 않고 추정으로 채움
const three = { ...kimbap, name: "제육한상", dish: "삼각김밥", size_text: "122 g", size_calories: 207, calories: 207, basis_text: "총 내용량 122 g당", carbs_g: null, protein_g: null, fat_g: null, sugar_g: 2, sodium_mg: 555 };
const jy = checkLabel(three);
assert.equal(jy.table, 2);
assert.deepEqual(jy.notes, []);
assert.ok(lacksMacros(jy.nutrition!) && !lacksMacros(kb.nutrition!));
assert.equal(estimateText("제육에 진심 제육한상", "삼각김밥", 122, "g"), "제육에진심제육한상(삼각김밥)122g");
assert.equal(estimateText("참치마요 삼각김밥", "삼각김밥", 112, "g"), "참치마요삼각김밥112g");
const filled = fillMacros(jy.nutrition!, { carbs_g: 60, protein_g: 10, fat_g: 10 })!;
assert.deepEqual([filled.calories, filled.sugar_g, filled.sodium_mg], [207, 2, 555]); // 라벨 값은 그대로
assert.ok(Math.abs(filled.carbs_g * 4 + filled.protein_g * 4 + filled.fat_g * 9 - 207) < 2);
assert.equal(fillMacros(jy.nutrition!, { carbs_g: 0, protein_g: 0, fat_g: 0 }), null);
assert.deepEqual(productItem({ ...p, nutrition: filled, estimated: true }, 122)!.source, { type: "label", food: true, estimated: true });
// 열량이 내용량 옆에서만 읽혀도, 전체 기준의 나트륨·당류는 버리지 않음
const beside = checkLabel({ ...three, calories: null });
assert.deepEqual([beside.nutrition?.calories, beside.nutrition?.sodium_mg, beside.table, beside.notes], [207, 555, 2, []]);
assert.equal(checkLabel({ ...three, calories: null, basis_text: "100 g당" }).nutrition?.sodium_mg, null);
// 도시락 앞면(열량만)과 옆면(나트륨·당류)은 어느 쪽을 먼저 찍어도 옆면 표를 씀
const lunchFront = checkLabel({ ...three, name: "도시락", calories: null, sugar_g: null, sodium_mg: null, basis_text: "" });
const lunchSide = checkLabel({ ...three, name: "" });
for (const m of [mergeLabels(lunchFront, lunchSide), mergeLabels(lunchSide, lunchFront)])
  assert.deepEqual([m.name, m.table, m.nutrition?.sodium_mg, m.notes.length], ["도시락", 2, 555, 0]);
// 추정한 뒤 탄단지가 있는 면을 찍으면 라벨 값이 우선
assert.equal(mergeLabels({ ...jy, nutrition: filled, estimated: true }, kb).estimated, undefined);
// 비슷한 크기로 다른 제품이 함께 찍히면 알림
assert.match(checkLabel({ ...kimbap, others: ["백산수"] }).notes.map((n) => n.text).join(), /백산수.*함께 찍혔/);

console.log("물·음료·라벨 테스트 통과");
