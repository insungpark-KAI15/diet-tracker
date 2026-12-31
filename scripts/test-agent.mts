// 영양 DB 에이전트 테스트 — 고정 응답으로 도구 호출 루프를 확인 (API 키·비용 없음)
// 실행: npx tsx scripts/test-agent.mts
import assert from "node:assert/strict";
import { ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { agentPicker, MAX_AGENT_TURNS } from "../lib/agents/nutritionAgent";
import { foodByCode } from "../lib/foodDb";
import { MODELS, setFakeLLM } from "../lib/llm";
import { buildParseGraph, checkFoodItems, makeGround, runParseGraph } from "../lib/parseGraph";
import { costOf, PRICES, withTrace, type Span } from "../lib/trace";

const EGG = "D327-758010000-0001"; // 달걀_삶은것
const RICE = "쌀밥";
assert.equal(foodByCode(EGG)?.name, "달걀_삶은것");

const item = (name: string, grams: number, queries: string[] = []) => ({ name, original: name, grams, queries });
const pick = (index: number, code: string) => ({ index, code });
const usage = { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 };
/** 마지막 도구 결과에서 이름이 정확히 같은 항목의 code를 찾음 */
const codeIn = (messages: BaseMessage[], name: string) => {
  const tool = messages.filter((m) => m instanceof ToolMessage).at(-1);
  return String(tool?.content).match(new RegExp(`code=(\\S+) \\| ${name} \\|`))?.[1] ?? "";
};
const firstCode = (messages: BaseMessage[], name: string) =>
  String(messages[1].content).match(new RegExp(`code=(\\S+) \\| ${name} \\|`))?.[1] ?? "";

// 1) 미리 찾은 후보에 맞는 항목이 있으면 검색 없이 한 번에 제출
{
  let calls = 0;
  setFakeLLM((name, messages) => {
    assert.equal(name, "nutrition_agent");
    calls++;
    return { tool_calls: [{ name: "submit_picks", args: { picks: [pick(0, firstCode(messages, RICE))] } }] };
  });
  const [food] = await agentPicker()([item("쌀밥", 210, ["쌀밥"])]);
  assert.equal(food?.name, "쌀밥");
  assert.equal(calls, 1);
}

// 2) 후보가 엉뚱하면(계란 → 계란빵·계란덮밥) 검색어를 바꿔 찾고 제출. 트레이스에 도구 실행·Haiku 비용
{
  const prompts: BaseMessage[][] = [];
  setFakeLLM((_name, messages) => {
    prompts.push([...messages]); // 같은 배열이 계속 늘어나므로 복사
    if (prompts.length === 1) {
      assert.ok(!String(messages[1].content).includes("달걀_삶은것"), "처음 후보에는 달걀_삶은것이 없어야 함");
      return { tool_calls: [{ name: "search_food_db", args: { query: "달걀_삶은것" } }], __usage: usage };
    }
    return {
      tool_calls: [{ name: "submit_picks", args: { picks: [pick(0, codeIn(messages, "달걀_삶은것"))] } }],
      __usage: usage,
    };
  });
  const { result, trace } = await withTrace("agent", () => agentPicker()([item("계란", 100)]));
  assert.equal(result[0]?.code, EGG);
  assert.equal(prompts.length, 2);
  // 두 번째 호출은 도구 결과(검색 결과)를 받고 이어서 판단
  assert.ok(prompts[1].some((m) => m instanceof ToolMessage && String(m.content).includes(EGG)));
  assert.deepEqual(
    trace.spans.map((s: Span) => `${s.kind}:${s.name}`),
    ["llm:nutrition_agent", "tool:search_food_db", "llm:nutrition_agent"],
  );
  assert.ok(trace.spans.filter((s) => s.kind === "llm").every((s) => s.model === MODELS.haiku));
  assert.equal(trace.costUsd, 2 * costOf(usage, MODELS.haiku));
  assert.ok(costOf(usage, MODELS.haiku) < costOf(usage, MODELS.sonnet) / 10, "Haiku가 Sonnet보다 10배 이상 저렴");
  assert.equal(PRICES[MODELS.haiku].input, 0.1);
}

// 3) 본 적 없는 code를 지어내면 받아들이지 않음 (AI 추정값 유지)
{
  setFakeLLM(() => ({ tool_calls: [{ name: "submit_picks", args: { picks: [pick(0, EGG)] } }] }));
  const [food] = await agentPicker()([item("쌀밥", 210, ["쌀밥"])]);
  assert.equal(food, undefined, "검색 결과에 없던 달걀 code는 무시");
}

// 4) 도구 없이 글로 답하면 멈추고 AI 추정값 유지
{
  let calls = 0;
  setFakeLLM(() => {
    calls++;
    return { content: "쌀밥은 code=... 입니다" };
  });
  assert.deepEqual(await agentPicker()([item("쌀밥", 210)]), [undefined]);
  assert.equal(calls, 1);
}

// 5) 계속 검색만 하면 MAX_AGENT_TURNS에서 멈춤. 마지막 전에 "제출하라"는 안내를 받음
{
  const prompts: BaseMessage[][] = [];
  setFakeLLM((_n, messages) => {
    prompts.push([...messages]); // 같은 배열이 계속 늘어나므로 복사
    return { tool_calls: [{ name: "search_food_db", args: { query: `계란${prompts.length}` } }] };
  });
  assert.deepEqual(await agentPicker()([item("계란", 100)]), [undefined]);
  assert.equal(prompts.length, MAX_AGENT_TURNS);
  assert.ok(String(prompts.at(-1)!.at(-1)!.content).includes("submit_picks"));
}

// 6) 잘못된 제출 형식은 오류를 돌려주고 다시 기회를 줌
{
  let n = 0;
  setFakeLLM((_n, messages) => {
    n++;
    if (n === 1) return { tool_calls: [{ name: "submit_picks", args: { picks: "달걀" } }] };
    return { tool_calls: [{ name: "submit_picks", args: { picks: [pick(0, firstCode(messages, RICE))] } }] };
  });
  const [food] = await agentPicker()([item("쌀밥", 210, ["쌀밥"])]);
  assert.equal(food?.name, "쌀밥");
  assert.equal(n, 2);
}

// 7) 음식 분석 그래프에 꽂으면: 분석 에이전트(Sonnet) → 영양 DB 에이전트(Haiku) → 검수(코드)
{
  setFakeLLM((name, messages) => {
    if (name === "record_nutrition") {
      return {
        items: [
          {
            name: "계란",
            original: "계란2",
            quantity: 2,
            unit: "개",
            grams: 100,
            calories: 999, // 일부러 틀린 AI 값 → DB 값으로 바뀌어야 함
            carbs_g: 1,
            protein_g: 12.6,
            fat_g: 10.6,
            db_query: [],
            world_query: [],
            product_query: [],
            product_grams: 0,
          },
        ],
        people: 1,
      };
    }
    if (messages.some((m) => m instanceof ToolMessage)) {
      return { tool_calls: [{ name: "submit_picks", args: { picks: [pick(0, codeIn(messages, "달걀_삶은것"))] } }] };
    }
    return { tool_calls: [{ name: "search_food_db", args: { query: "달걀_삶은것" } }] };
  });
  const graph = buildParseGraph(checkFoodItems, makeGround(agentPicker()));
  const { result, trace } = await withTrace("parse", () => runParseGraph({ text: "계란2" }, graph));
  const [egg] = result.items;
  assert.equal(egg.source?.type, "db");
  assert.equal(egg.source?.type === "db" && egg.source.code, EGG);
  assert.equal(egg.calories, Math.round((foodByCode(EGG)!.kcal! * 100) / 100));
  assert.deepEqual(trace.spans.map((s) => `${s.kind}:${s.name}`).slice(0, 6), [
    "node:analyze",
    "llm:record_nutrition",
    "node:ground",
    "llm:nutrition_agent",
    "tool:search_food_db",
    "llm:nutrition_agent",
  ]);
  assert.equal(trace.spans.find((s) => s.name === "record_nutrition")?.model, MODELS.sonnet);
}

setFakeLLM(null);
console.log("영양 DB 에이전트 테스트 통과 (7개 시나리오)");
