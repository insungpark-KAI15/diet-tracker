// 트레이싱 테스트 — 고정 응답으로 그래프를 돌려 노드·LLM 기록, 토큰·비용 계산, 요청 간 분리를 확인
// 실행: npx tsx scripts/test-trace.mts
import assert from "node:assert/strict";
import { MODELS, setFakeLLM, structuredModel } from "../lib/llm";
import { runParseGraph } from "../lib/parseGraph";
import { parseResultSchema } from "../lib/schema";
import { costOf, PRICE, TracedError, withTrace, type Span } from "../lib/trace";
import { traceText } from "../lib/traceFormat";
import { costStats, percentile, tracedCase } from "../lib/eval/cost";

const item = (name: string, grams: number, kcal: number) => ({
  name,
  original: name,
  quantity: 1,
  unit: "개",
  grams,
  calories: kcal,
  carbs_g: (kcal * 0.6) / 4,
  protein_g: (kcal * 0.15) / 4,
  fat_g: (kcal * 0.25) / 9,
  db_query: [],
  world_query: [],
  product_query: [],
  product_grams: 0,
});
const usage = { input: 1000, output: 100, cacheRead: 200, cacheWrite: 0 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const names = (spans: Span[]) => spans.map((s) => `${s.kind}:${s.name}`);

// 1) 비용 계산: 캐시 아닌 입력 800×$2 + 캐시 읽기 200×$0.1 + 출력 100×$10 (100만 토큰당)
assert.equal(costOf(usage), (800 * PRICE.input + 200 * PRICE.cacheRead + 100 * PRICE.output) / 1e6);
assert.equal(costOf({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), 0);
assert.equal(costOf({ input: 1000, output: 0, cacheRead: 0, cacheWrite: 1000 }), (1000 * PRICE.cacheWrite) / 1e6);

// 2) 음식 분석 그래프 한 번: 노드 순서, LLM 호출이 노드 안에 기록, 토큰 합계
setFakeLLM((name) => {
  if (name === "record_nutrition") return { items: [item("사과", 200, 104)], people: 1, __usage: usage };
  if (name === "nutrition_agent")
    return {
      tool_calls: [{ name: "submit_picks", args: { picks: [] } }],
      __usage: { ...usage, input: 500, cacheRead: 0 },
    };
  throw new Error(`고정 응답 없음: ${name}`);
});
const { result, trace } = await withTrace("parse:text", () => runParseGraph({ text: "사과 200g" }));
assert.equal(result.items.length, 1);
assert.ok(trace.ok);
// 검사에서 문제가 나면 재분석까지 그대로 기록됨 (시도마다 같은 순서 반복)
const once = ["node:analyze", "llm:record_nutrition", "node:ground", "llm:nutrition_agent", "node:check"];
assert.ok(result.attempts >= 1);
assert.deepEqual(names(trace.spans), Array.from({ length: result.attempts }, () => once).flat());
const [analyze, llm] = trace.spans;
assert.ok(
  llm.at >= analyze.at && llm.at + llm.ms <= analyze.at + analyze.ms + 1,
  "LLM 호출이 analyze 노드 안에 있어야 함",
);
const k = result.attempts;
assert.equal(trace.llmCalls, 2 * k);
assert.equal(trace.inputTokens, 1500 * k);
assert.equal(trace.outputTokens, 200 * k);
assert.equal(
  trace.costUsd,
  Math.round(k * (costOf(usage) + costOf({ ...usage, input: 500, cacheRead: 0 }, MODELS.haiku)) * 1e6) / 1e6,
);
assert.ok(trace.spans.every((s) => s.ms >= 0 && !s.error));

// 3) 동시에 도는 요청 두 개의 기록이 섞이지 않음
setFakeLLM(async (name, messages) => {
  await sleep(String(messages.at(-1)?.content).includes("느림") ? 30 : 5);
  return { items: [item("밥", 210, 300)], people: 1, __usage: usage };
});
const model = structuredModel(parseResultSchema, "record_nutrition");
const [a, b] = await Promise.all([
  withTrace("a", async () => {
    await model.invoke([{ role: "user", content: "느림" } as never]);
    await model.invoke([{ role: "user", content: "느림" } as never]);
  }),
  withTrace("b", () => model.invoke([{ role: "user", content: "빠름" } as never])),
]);
assert.equal(a.trace.llmCalls, 2);
assert.equal(b.trace.llmCalls, 1);
assert.ok(a.trace.ms > b.trace.ms);

// 4) 트레이스 밖에서는 기록 없이 그냥 동작
assert.equal((await model.invoke([{ role: "user", content: "빠름" } as never])).items[0].name, "밥");

// 5) 실패해도 트레이스가 남음 (실패한 호출에 error 표시)
setFakeLLM(() => ({ items: "깨진 응답" }));
const err = await withTrace("broken", () => runParseGraph({ text: "사과" })).catch((e) => e);
assert.ok(err instanceof TracedError);
assert.equal(err.trace.ok, false);
assert.ok(err.trace.spans.some((s: Span) => s.kind === "llm" && s.error));
assert.ok(err.trace.spans.some((s: Span) => s.name === "analyze" && s.error));

// 6) 화면 문구
assert.equal(
  traceText({ ms: 4200, llmCalls: 2, inputTokens: 3100, outputTokens: 310, costUsd: 0.0093 }),
  "⏱ 4.2초 · LLM 2회 · 토큰 3,410 (입력 3,100 / 출력 310) · 약 $0.0093",
);
assert.equal(traceText({ ms: 50, llmCalls: 1, inputTokens: 0, outputTokens: 0, costUsd: 0 }), "⏱ 0.1초 · LLM 1회");

// 7) 평가 통계: 백분위(nearest-rank), 실패한 케이스도 트레이스 포함
assert.equal(percentile([5, 1, 3, 2, 4], 50), 3);
assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 100], 95), 19);
assert.equal(percentile([], 95), 0);
const st = costStats([
  { ms: 1000, llmCalls: 2, inputTokens: 100, outputTokens: 10, costUsd: 0.001 },
  undefined,
  { ms: 3000, llmCalls: 4, inputTokens: 300, outputTokens: 30, costUsd: 0.003 },
]);
assert.deepEqual(
  { runs: st.runs, avgMs: st.avgMs, avgLlmCalls: st.avgLlmCalls, avgInputTokens: st.avgInputTokens },
  { runs: 2, avgMs: 2000, avgLlmCalls: 3, avgInputTokens: 200 },
);
assert.equal(st.totalCostUsd, 0.004);
setFakeLLM(() => ({ items: "깨진 응답" }));
const failed = await tracedCase("eval:broken", () => runParseGraph({ text: "사과" }));
assert.ok("error" in failed && failed.trace && !failed.trace.ok && failed.trace.llmCalls === 1);

setFakeLLM(null);
console.log(`트레이싱 테스트 통과: 시도 ${k}회 · ${once.join(" → ")} · ${traceText(trace)}`);
