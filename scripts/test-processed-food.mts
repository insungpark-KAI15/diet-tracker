// 가공식품 DB 테스트: 자료 정리, 제품 검색, 종류별 중앙값, 포장 중량, 출처 표기 (API 키·비용 없음)
// 실행: npx tsx scripts/test-processed-food.mts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { KFCDB } from "../lib/foodOrigins";
import { candidateLine, initialCandidates } from "../lib/grounding";
import { setFakeLLM } from "../lib/llm";
import { buildParseGraph, checkFoodItems, makeGround, runParseGraph } from "../lib/parseGraph";
import { doses, kindMedian, packGrams, productByName, searchProducts } from "../lib/processedFoodDb";

// 1) 자료: 칸 수, 있을 수 있는 값, 원본과 같은 값 (엑셀에서 직접 확인한 값)
const lines = gunzipSync(readFileSync("data/foods-processed.tsv.gz")).toString("utf8").split("\n");
assert.ok(lines.length > 300_000);
assert.ok(
  lines.every((l) => {
    const r = l.split("\t");
    return r.length === 15 && r[5] !== "" && Number(r[5]) >= 0 && Number(r[5]) <= 910;
  }),
);
assert.equal(productByName("새우깡", "농심")?.kcal, 517);
assert.equal(productByName("신라면", "농심")?.kcal, 417);
// 한 병(500ml) 값 215kcal를 100ml당 칸에 적은 자료는 빠짐
assert.equal(productByName("칠성사이다", "롯데")?.kcal, 43);

// 2) 제품 검색: 이름이 같은 기본 제품이 맨 위, 업체명을 함께 적어도 됨, 제로는 말했을 때만
const top = (q: string) => searchProducts([q])[0];
assert.equal(top("새우깡").name, "새우깡");
assert.deepEqual([top("농심 새우깡").name, top("새우깡 농심").brand], ["새우깡", "농심"]);
assert.match(top("오리온 초코파이").brand, /오리온/);
assert.equal(top("코카콜라").kcal, 44);
assert.match(top("바나나맛우유").brand, /빙그레/); // 업체를 모르는 같은 이름 자료보다 먼저
assert.equal(top("코카콜라 제로").kcal, 0);
// 업체명 표기가 다르거나(CJ) 틀려도(오예스는 해태) 제품을 찾음
assert.equal(top("CJ 햇반").name, "햇반");
assert.equal(top("오리온 오예스").name, "오예스");
assert.equal(top("코카콜라 코카콜라").name, "코카콜라");
assert.deepEqual(searchProducts(["zzzz"]), []);
assert.deepEqual(searchProducts([""]), []);

// 3) 종류만 말하면 중앙값. 낱말로 끝나는 다른 종류(쇼콜라 빵)는 섞지 않음
for (const [q, group, low, high] of [
  ["두유", "두유", 40, 65],
  ["사이다", "탄산음료", 35, 48],
  ["콜라", "탄산음료", 35, 48],
] as const) {
  const k = kindMedian(q)!;
  assert.equal(k.group, group);
  assert.ok(k.kcal! >= low && k.kcal! <= high, `${q} ${k.kcal}`);
  assert.ok(k.products! >= 5 && k.unit === "ml");
}
assert.equal(kindMedian("없는음식이름"), undefined);
assert.match(candidateLine(kindMedian("두유")!), /\[제품 \d+개 중간값\] 두유 .*100ml당/);

// 4) 포장 중량: 가까운 포장에 맞추고, 끓인 무게는 포장 중량으로, 낱개는 건드리지 않음
const packs = (...p: number[]) => ({ ...top("새우깡"), packs: p });
assert.equal(packGrams(packs(90, 180), 80), 90);
assert.equal(packGrams(packs(120), 550), 120);
assert.equal(packGrams(packs(468), 39), 39);
assert.equal(packGrams(packs(1500), 200), 200);

// 5) 포장 제품이 아니면 후보에 제품을 붙이지 않음
const pick = (name: string, productQueries: string[] = []) => ({ name, original: name, grams: 100, queries: [], productQueries });
const [kimchi, soy] = initialCandidates([pick("김치찌개"), pick("두유", ["두유"])]);
assert.ok(kimchi.every((f) => f.kind !== "가공식품"));
assert.ok(soy.some((f) => f.products));
// 분석 단계가 제품 이름으로 바꿔 적어도(칠성사이다) 입력한 말(사이다)로 종류 중앙값을 붙임
const [cider] = initialCandidates([{ ...pick("사이다", ["칠성사이다"]), original: "사이다 355ml" }]);
assert.equal(cider.find((f) => f.products)?.name, "사이다");

// 6) 그래프: 끓인 무게(550g)로 적은 신라면도 포장 120g × 417kcal로 계산하고, 두유는 몇 개의 중앙값인지 남김
const item = (name: string, original: string, unit: string, grams: number, product_query: string[], product_grams: number) => ({
  name, original, quantity: 1, unit, grams, calories: 1, carbs_g: 1, protein_g: 1, fat_g: 1,
  db_query: [], world_query: [], product_query, product_grams,
});
setFakeLLM(() => ({
  people: 1,
  items: [
    item("신라면", "신라면1", "봉지", 550, ["농심 신라면"], 120),
    item("새우깡", "새우깡 30g", "봉지", 30, ["농심 새우깡"], 90),
    item("두유", "두유1", "팩", 190, ["두유"], 190),
  ],
}));
const graph = buildParseGraph(
  checkFoodItems,
  makeGround(async () => [productByName("신라면", "농심"), productByName("새우깡", "농심"), kindMedian("두유")]),
);
const { items } = await runParseGraph({ text: "신라면1 새우깡 30g 두유1" }, graph);
assert.deepEqual([items[0].grams, items[0].calories], [120, 500]);
assert.deepEqual([items[1].grams, items[1].calories], [30, 155]); // 중량을 적었으면 그대로
const src = items[2].source;
assert.ok(src?.type === "db" && src.product && src.products! > 100);
assert.ok(!("product_query" in items[0]) || items[0].product_query === undefined);

// 6-2) 건강기능식품: 100g으로 적힌 자료도 1회분 값, 1회분이 2정이면 1정은 절반, 함량 표시
const centrum = productByName("센트룸포맨(50정)")!;
assert.deepEqual([centrum.kind, centrum.dose, centrum.kcal], ["건강기능식품", "1정", 5]);
assert.match(centrum.nutrients!, /비타민 C 150mg/);
assert.equal(productByName("인사탄")?.base, 1.5); // 원자료: 100000mg, 1정 1500mg, 5kcal
assert.equal(doses({ ...centrum, dose: "2정" }, 1, "정"), 0.5);
assert.equal(doses({ ...centrum, dose: "2정" }, 1, "회"), 1);
for (const [q, group] of [["비타민C", "비타민 C"], ["오메가3", "EPA 및 DHA 함유 유지"], ["유산균", "프로바이오틱스"], ["프로틴", "단백질"]] as const) {
  const k = kindMedian(q)!;
  assert.deepEqual([k.kind, k.group, k.dose], ["건강기능식품", group, "1회분"], q);
}
assert.equal(kindMedian("두유")!.kind, "가공식품");
setFakeLLM(() => ({
  people: 1,
  items: [item("센트룸 포맨", "센트룸포맨2정", "정", 0, ["센트룸 포맨"], 0), item("프로틴", "프로틴1", "스쿱", 30, ["프로틴"], 30)].map((x, i) =>
    i ? x : { ...x, quantity: 2 },
  ),
}));
const pills = await runParseGraph({ text: "센트룸포맨2정 프로틴1" }, buildParseGraph(checkFoodItems, makeGround(async () => [centrum, kindMedian("프로틴")])));
assert.equal(pills.items[0].calories, 10);
assert.ok(pills.items[1].calories > 80 && pills.items[1].calories < 200, String(pills.items[1].calories));
const pill = pills.items[0].source;
assert.ok(pill?.type === "db" && pill.dose === "1정" && pill.nutrients);
assert.equal(pills.issues.length, 0);

// 7) 식약처가 요구한 출처 표기가 이용 조건 문서와 README에 그대로 있음
for (const f of ["data/DATA_LICENSES.md", "README.md"]) {
  const text = readFileSync(f, "utf8");
  assert.ok(text.includes("식품영양성분 데이터베이스") && text.includes("Korean Food Composition Database system(K-FCDB)"), f);
}
assert.deepEqual([KFCDB.notice, KFCDB.noticeEn], ["식품영양성분 데이터베이스", "Korean Food Composition Database system(K-FCDB)"]);
console.log("가공식품 DB 테스트 통과");
