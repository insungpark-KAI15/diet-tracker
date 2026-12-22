// 영양 문서 Q&A 테스트 — 메모리 Postgres + 고정 응답 (API 키·비용 없음)
// 실행: npx tsx scripts/test-docs.mts
import assert from "node:assert/strict";
import type { BaseMessage } from "@langchain/core/messages";
import { checkCitations, MAX_ANSWER_ATTEMPTS, NO_DOCS, runAsk } from "../lib/docs/askGraph";
import { loadDoc, searchChunks } from "../lib/docs/db";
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
const found = { doc_queries: [{ queries: ["나트륨 위험감소섭취량"] }], doc_select: [{ ids: [1] }] };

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
  const calls = script({ doc_queries: [{ queries: ["제주공항 항공편"] }] });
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

setFakeLLM(null);
console.log(`\n통과 ${passed}/${passed}`);
