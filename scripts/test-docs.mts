// 영양 문서 Q&A 테스트 — 메모리 Postgres + 고정 응답 (API 키·비용 없음)
// 실행: npx tsx scripts/test-docs.mts
import assert from "node:assert/strict";
import type { BaseMessage } from "@langchain/core/messages";
import { checkCitations, FOOD_ONLY, MAX_ANSWER_ATTEMPTS, NO_DOCS, runAsk } from "../lib/docs/askGraph";
import { loadDoc, searchChunks } from "../lib/docs/db";
import { ALIASES } from "../lib/docs/foodAliases";
import { foodFacts, resolveAlias } from "../lib/docs/foodFacts";
import { normalize } from "../lib/foodDb";
import { localDb } from "../lib/docs/localDb";
import { chunkPage, quoteIn, type SourceDoc } from "../lib/docs/text";
import { setFakeLLM } from "../lib/llm";

const DOC: SourceDoc = {
  id: "t",
  title: "시험 문서",
  url: "https://example.com",
  pages: [
    { page: 1, text: "성인의 나트륨 만성질환 위험감소섭취량은 하루 2,300mg이다." },
    { page: 2, text: "물을 충분히 마시고 가당음료의 섭취는 가능한 줄인다." },
  ],
};
const db = await localDb([DOC]);
let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`✓ ${name}`);
}

type Reply = Record<string, unknown>;
/** 이름별 고정 응답을 순서대로 (마지막 응답은 반복). 부른 이름과 프롬프트를 기록 */
function script(replies: Record<string, Reply[]>) {
  const calls: { name: string; text: string }[] = [];
  setFakeLLM((name: string, messages: BaseMessage[]) => {
    const list = replies[name];
    if (!list) throw new Error(`부르면 안 되는 LLM: ${name}`);
    const i = calls.filter((c) => c.name === name).length;
    calls.push({ name, text: messages.map((m) => String(m.content)).join("\n") });
    return list[Math.min(i, list.length - 1)];
  });
  return calls;
}
const Q = "나트륨은 하루에 얼마까지?";
const quote = "하루 2,300mg이다";
const good = { answerable: true, answer: "하루 2,300mg입니다. [1]", citations: [{ id: 1, quote }] };
const pass = { grounded: true, relevant: true, unsupported: [], reason: "자료와 같음" };
const fail = { grounded: false, relevant: true, unsupported: ["혈압이 낮아진다"], reason: "근거 없는 내용" };
const found = { doc_queries: [{ queries: ["나트륨 위험감소섭취량"], foods: [] }], doc_select: [{ ids: [1] }] };

await test("검색: 띄어쓰기가 달라도 찾고, 무관한 검색어는 결과 없음", async () => {
  const [top] = await searchChunks(db, ["나트륨 만성질환위험감소 섭취량"]);
  assert.equal(top.page, 1);
  assert.ok(top.score > 0.5 && top.score <= 1);
  assert.deepEqual(await searchChunks(db, ["제주공항 항공편"]), []);
  assert.deepEqual(await searchChunks(db, ["?", ""]), []);
});

await test("다시 넣어도 중복되지 않고, 실패하면 기존 내용이 남음", async () => {
  const count = async () => Number((await db.query("SELECT count(*) AS n FROM doc_chunks"))[0].n);
  await loadDoc(db, DOC);
  assert.equal(await count(), 2);
  await assert.rejects(loadDoc(db, { ...DOC, pages: [{ page: 1, text: "새 본문" }, { page: 0, text: "잘못된 쪽" }] }));
  assert.equal(await count(), 2);
});

await test("조각: 600자 이하, 빠지는 글자 없이 끝까지", () => {
  const text = Array.from({ length: 90 }, (_, i) => `항목${i} 영양소 기준을 설명하는 줄`).join("\n");
  const chunks = chunkPage(text);
  assert.ok(chunks.length > 1 && chunks.every((c) => c.length <= 600));
  for (let i = 0; i < 90; i++) assert.ok(chunks.some((c) => c.includes(`항목${i} 영양소 기준을 설명하는 줄`)));
  assert.deepEqual(chunkPage("  "), []);
});

await test("인용: 띄어쓰기 차이는 허용, 숫자가 다르면 거부", () => {
  assert.ok(quoteIn("하루2,300 mg이다", DOC.pages[0].text));
  assert.ok(!quoteIn("하루 2,000mg이다", DOC.pages[0].text));
  assert.ok(!quoteIn("하루", DOC.pages[0].text));
});

await test("인용: 번호 짝이 안 맞으면 거부", async () => {
  const chunks = await searchChunks(db, ["나트륨 만성질환 위험감소섭취량"]);
  assert.deepEqual(checkCitations(good, chunks), []);
  assert.ok(checkCitations({ ...good, answer: "하루 2,300mg입니다." }, chunks).length);
  assert.ok(checkCitations({ ...good, answer: "2,300mg입니다. [1][2]" }, chunks).length);
  assert.ok(checkCitations({ ...good, citations: [{ id: 9, quote }] }, chunks).length);
});

await test("자료가 검색되지 않으면 답변·평가 LLM을 부르지 않음", async () => {
  const calls = script({ doc_queries: [{ queries: ["제주공항 항공편"], foods: [] }] });
  const r = await runAsk(db, "제주공항 막차?");
  assert.equal(r.status, "no_docs");
  assert.equal(r.message, NO_DOCS);
  assert.deepEqual(calls.map((c) => c.name), ["doc_queries"]);
});

await test("검색됐어도 관련 조각이 없으면 답변·평가 LLM을 부르지 않음", async () => {
  const calls = script({ ...found, doc_select: [{ ids: [] }] });
  const r = await runAsk(db, Q);
  assert.equal(r.status, "no_docs");
  assert.deepEqual(calls.map((c) => c.name), ["doc_queries", "doc_select"]);
  assert.ok(r.candidates.length && r.candidates.every((c) => !c.used));
});

await test("답변 모델이 답할 수 없다고 하면 자료 없음", async () => {
  script({ ...found, doc_answer: [{ answerable: false, answer: "", citations: [] }] });
  assert.equal((await runAsk(db, Q)).status, "no_docs");
});

await test("평가 통과 → 답변과 출처", async () => {
  script({ ...found, doc_answer: [good], doc_eval: [pass] });
  const r = await runAsk(db, Q);
  assert.equal(r.status, "answered");
  assert.equal(r.message, good.answer);
  assert.deepEqual(r.citations, [{ id: 1, title: "시험 문서", page: 1, url: "https://example.com", quote }]);
});

await test("평가 미달 → 이유를 알려 주고 다시 써서 통과", async () => {
  const calls = script({ ...found, doc_answer: [good], doc_eval: [fail, pass] });
  const r = await runAsk(db, Q);
  assert.equal(r.status, "answered");
  assert.equal(r.attempts, 2);
  assert.ok(calls.filter((c) => c.name === "doc_answer")[1].text.includes("혈압이 낮아진다"));
});

await test("계속 미달이면 답변 내용을 내보내지 않고 보류", async () => {
  script({ ...found, doc_answer: [good], doc_eval: [fail] });
  const r = await runAsk(db, Q);
  assert.equal(r.status, "held");
  assert.equal(r.attempts, MAX_ANSWER_ATTEMPTS);
  assert.ok(!r.message.includes("2,300"));
  assert.deepEqual(r.citations, []);
});

await test("지어낸 인용은 평가 LLM까지 가지 않고 보류", async () => {
  const calls = script({ ...found, doc_answer: [{ ...good, citations: [{ id: 1, quote: "하루 5,000mg이다" }] }] });
  assert.equal((await runAsk(db, Q)).status, "held");
  assert.ok(!calls.some((c) => c.name === "doc_eval"));
});

await test("평가 호출이 실패하면 답변을 내보내지 않고 오류", async () => {
  script({ ...found, doc_answer: [good] }); // doc_eval 응답 없음 → 예외
  await assert.rejects(runAsk(db, Q));
});

await test("음식 이름: 김치는 종류별로, DB 값 그대로", () => {
  const facts = foodFacts(["김치"]);
  assert.deepEqual(facts.map((f) => f.name), ["배추김치", "깍두기", "총각김치", "파김치", "백김치"]);
  assert.equal(facts[0].kcal, 38);
  assert.equal(facts[0].sodium, 551);
});

await test("음식 이름: 이름만 비슷한 음식은 보여 주지 않음", () => {
  assert.deepEqual(foodFacts(["콜라겐", "나트륨", "constructor", "", "?"]), []);
  assert.deepEqual(foodFacts(["비빔밥", "아메리카노", "비빔밥"]).map((f) => f.name), ["비빔밥", "커피 아메리카노"]);
  assert.deepEqual(foodFacts(["김치", "비빔밥"]).map((f) => f.name).slice(0, 2), ["배추김치", "비빔밥"]);
  assert.ok(foodFacts(["사과"])[0].name.startsWith("사과"));
  assert.deepEqual(foodFacts(["닭가슴살"]).map((f) => f.kcal), [164]); // 조리법을 안 말하면 구운것
  assert.deepEqual(foodFacts(["삶은 닭가슴살"]).map((f) => f.kcal), [127]);
  for (const n of ["커피", "계란", "달걀", "삶은 계란", "닭가슴살", "삼겹살", "치킨"]) assert.ok(foodFacts([n]).length, n);
});

await test("음식 이름: 별칭이 가리키는 항목이 모두 DB에 있음", () => {
  for (const [key, targets] of Object.entries(ALIASES)) {
    assert.equal(normalize(key), key, key);
    for (const t of targets) assert.ok(resolveAlias(t), `${key} → ${JSON.stringify(t)}`);
  }
});

await test("음식 이름: 콜라는 해외 DB 값과 출처 표시", () => {
  const [cola, zero] = foodFacts(["콜라"]);
  assert.deepEqual([cola.name, cola.origin, cola.original, cola.kcal], ["콜라", "US", "Soft drink, cola", 42]);
  assert.deepEqual([zero.name, zero.kcal], ["제로콜라", 2]);
  assert.deepEqual([cola.sugar, zero.sugar], [9.9, 0]);
  assert.deepEqual(["콜라", "맥주", "에너지드링크", "두부", "떡볶이"].map((n) => foodFacts([n])[0].canMl), [355, 355, 250, undefined, undefined]);
  // 자료에 당류가 없으면 0이 아니라 null (화면에 "자료 없음")
  assert.deepEqual(foodFacts(["사이다"]).map((f) => f.sugar), [null, 9]);
  assert.equal(foodFacts(["비빔밥"])[0].origin, undefined);
});

// 자주 먹는 음식 이름. 소주·막걸리는 맞는 공공 자료가 없어 비슷한 술로 대신하지 않음
const COMMON =
  "콜라 코카콜라 제로콜라 펩시 사이다 탄산음료 환타 주스 오렌지주스 아메리카노 라떼 녹차 맥주 와인 우유 두유 치킨 피자 햄버거 라면 떡볶이 김밥 초콜릿 아이스크림 과자 빵 케이크 도넛 요거트 치즈 삼겹살 소고기 돼지고기 닭고기 연어 고등어 참치 새우 두부 감자 고구마 옥수수 토마토 양파 사과 바나나 딸기 수박 밥 쌀밥 현미밥 냉면 짜장면 짬뽕 돈까스 초밥 파스타 샐러드 샌드위치 만두 순대 어묵 핫도그 감자튀김 꿀 설탕 소금 간장 고추장 된장 아몬드 땅콩 호두 이온음료 에너지드링크 식혜 스무디 카페라떼 시리얼 오트밀 떡 족발 보쌈 곱창 김 미역 시금치 브로콜리 오이 당근 마늘 아보카도 블루베리 포도 귤 오렌지 단백질쉐이크 프로틴바 " +
  "오징어 갈치 낙지 굴 배 감 무 자몽 파프리카 호박 버섯 고추 불고기 갈비 카레 계란말이 계란찜 콩 쌀 물 탄산수 핫초코 땅콩버터";
const NOT_IN_DB = ["소주", "막걸리", "고추장"];
await test("음식 이름: 자주 먹는 음식은 모두 찾고, 말린 것·가루가 대표로 나오지 않음", () => {
  for (const n of COMMON.split(" ").filter((n) => !NOT_IN_DB.includes(n))) {
    const facts = foodFacts([n]);
    assert.ok(facts.length, `${n}: 못 찾음`);
    for (const f of facts) assert.ok(f.kcal !== null && !/말린것|가루|간 생것/.test(f.name.replace(/(아몬드|땅콩|호두).*/, "")), `${n} → ${f.name}`);
  }
  for (const n of NOT_IN_DB) assert.deepEqual(foodFacts([n]), [], n);
});

await test("문서에 없는 음식 질문 → 답변 LLM 없이 음식 정보만", async () => {
  const calls = script({ doc_queries: [{ queries: ["김치"], foods: ["김치"] }] });
  const r = await runAsk(db, "김치");
  assert.equal(r.status, "food");
  assert.equal(r.message, FOOD_ONLY);
  assert.equal(r.foods.length, 5);
  assert.deepEqual(calls.map((c) => c.name), ["doc_queries"]);
});

await test("문서 답변이 있으면 음식 정보를 함께, 보류여도 음식 정보는 남음", async () => {
  const doc_queries = [{ queries: ["나트륨 위험감소섭취량"], foods: ["라면"] }];
  script({ ...found, doc_queries, doc_answer: [good], doc_eval: [pass] });
  const ok = await runAsk(db, "라면 나트륨은 하루 기준에 얼마나 돼?");
  assert.deepEqual([ok.status, ok.foods[0].name], ["answered", "라면"]);
  script({ ...found, doc_queries, doc_answer: [good], doc_eval: [fail] });
  const held = await runAsk(db, "라면 나트륨은 하루 기준에 얼마나 돼?");
  assert.deepEqual([held.status, held.foods.length], ["held", 1]);
});

setFakeLLM(null);
console.log(`\n통과 ${passed}/${passed}`);
