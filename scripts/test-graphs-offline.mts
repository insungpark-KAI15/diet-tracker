// LangGraph 분기 테스트 — 실제 Claude 대신 고정 응답 (API 키·비용 없음, 항상 같은 결과)
// 실행: npx tsx scripts/test-graphs-offline.mts
// 재분석·재생성 분기, 최대 시도 후 종료, 피드백 전달, DB 근거 계산이 코드대로 도는지 확인합니다.
import assert from "node:assert/strict";
import type { BaseMessage } from "@langchain/core/messages";
import { foodByName, scaleFood } from "../lib/foodDb";
import { setFakeLLM } from "../lib/llm";
import { runNextMeal } from "../lib/nextMealGraph";
import { MAX_PARSE_ATTEMPTS, runParseGraph } from "../lib/parseGraph";
import { initialState, MAX_ATTEMPTS, planGraph } from "../lib/planGraph";
import type { PlanMeal, PlanResult } from "../lib/schema";
import { runSwap } from "../lib/swapGraph";

// ── 고정 응답: 구조화 출력 이름별로 순서대로 응답 (함수면 받은 메시지로 응답을 만듦)
type Reply = unknown | ((messages: BaseMessage[]) => unknown);
type Call = { name: string; text: string };
function script(replies: Record<string, Reply[]>) {
  const calls: Call[] = [];
  const used: Record<string, number> = {};
  setFakeLLM((name, messages) => {
    const text = messages
      .map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)))
      .join("\n");
    calls.push({ name, text });
    // 영양 DB 에이전트(앱 기본)는 pick_food_db 응답을 submit_picks 도구 호출로 감싸서 돌려줌
    if (name === "nutrition_agent" && replies.pick_food_db) {
      const list = replies.pick_food_db;
      const i = Math.min(used[name] ?? 0, list.length - 1);
      used[name] = (used[name] ?? 0) + 1;
      const r = list[i];
      const args = typeof r === "function" ? (r as (m: BaseMessage[]) => unknown)(messages) : r;
      return { tool_calls: [{ name: "submit_picks", args }] };
    }
    const list = replies[name];
    if (!list) throw new Error(`고정 응답 없음: ${name}`);
    const i = Math.min(used[name] ?? 0, list.length - 1); // 다 쓰면 마지막 응답 반복
    used[name] = (used[name] ?? 0) + 1;
    const r = list[i];
    return typeof r === "function" ? (r as (m: BaseMessage[]) => unknown)(messages) : r;
  });
  return calls;
}

const food = (name: string, original: string, grams: number, kcal: number, extra: Record<string, unknown> = {}) => ({
  name,
  original,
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
  ...extra,
});
const parse = (items: unknown[], people = 1) => ({ items, people });
const noPick = { picks: [] };
// DB 후보 목록에서 이름이 정확히 같은 항목의 code를 고름 (실제 LLM의 "같은 이름 우선" 규칙 흉내)
const pickExact = (messages: BaseMessage[]) => {
  const list = String(messages[1].content);
  const picks = [...list.matchAll(/^\[(\d+)\] (\S+)/gm)].map(([, idx, name]) => {
    const m = list.match(new RegExp(`code=(\\S+) \\| ${name} \\|`));
    return { index: Number(idx), code: m?.[1] ?? "" };
  });
  return { picks };
};

const results: { name: string; detail: string }[] = [];
async function scenario(name: string, fn: () => Promise<string>) {
  try {
    results.push({ name, detail: await fn() });
  } catch (e) {
    setFakeLLM(null);
    console.error(`✗ ${name}\n`, e);
    process.exit(1);
  }
}

// ── 음식 분석 그래프
await scenario("분석 · 빠진 음식 → 재분석 후 통과", async () => {
  const calls = script({
    record_nutrition: [
      parse([food("쌀밥", "밥1", 210, 300)]), // 1차: 계란을 빠뜨림
      parse([food("쌀밥", "밥1", 210, 300), food("삶은 달걀", "계란2", 100, 150)]),
    ],
    pick_food_db: [noPick],
  });
  const r = await runParseGraph({ text: "밥1 계란2" });
  assert.equal(r.attempts, 2);
  assert.deepEqual(r.issues, []);
  assert.equal(r.items.length, 2);
  // 2차 분석 요청에 1차 문제점이 피드백으로 들어갔는지
  const second = calls.filter((c) => c.name === "record_nutrition")[1].text;
  assert.match(second, /입력한 '계란2'의 영양정보가 결과에 없습니다/);
  return `시도 ${r.attempts}회 · 2차 요청에 누락 피드백 포함`;
});

await scenario("분석 · 계속 실패 → 최대 시도 후 문제와 함께 종료", async () => {
  script({ record_nutrition: [parse([food("정체불명", "뭔가1", 100, 0)])], pick_food_db: [noPick] });
  const r = await runParseGraph({ text: "뭔가1" });
  assert.equal(r.attempts, MAX_PARSE_ATTEMPTS);
  assert.match(r.issues[0].message, /칼로리가 0/);
  return `시도 ${r.attempts}회 · 남은 문제 "${r.issues[0].message.slice(0, 20)}…"`;
});

await scenario("분석 · 식약처 DB 근거 = 100g당 값 × 중량", async () => {
  script({ record_nutrition: [parse([food("쌀밥", "쌀밥 210g", 210, 999)])], pick_food_db: [pickExact] });
  const r = await runParseGraph({ text: "쌀밥 210g" });
  const want = scaleFood(foodByName("쌀밥")!, 210);
  assert.equal(r.items[0].source?.type, "db");
  assert.equal(r.items[0].calories, Math.round(want.calories!)); // AI가 준 999kcal는 버려짐
  return `AI 999kcal → DB ${r.items[0].calories}kcal`;
});

await scenario("분석 · 인원: 사진은 최대 20명, 글은 항상 1명", async () => {
  script({ record_nutrition: [parse([food("잡채", "잡채", 300, 450)], 30)], pick_food_db: [noPick] });
  const photo = await runParseGraph({ image: "data:image/jpeg;base64,AAAA" });
  const text = await runParseGraph({ text: "잡채" });
  assert.equal(photo.people, 20);
  assert.equal(text.people, 1);
  return `사진 30명 → ${photo.people}명, 글 → ${text.people}명`;
});

// ── 내일 식단 그래프
const meal = (m: PlanMeal["meal"], menu: string, kcal: number, proteinPct = 0.2): PlanMeal => ({
  meal: m,
  menu,
  items: [],
  calories: kcal,
  carbs_g: (kcal * (1 - proteinPct - 0.25)) / 4,
  protein_g: (kcal * proteinPct) / 4,
  fat_g: (kcal * 0.25) / 9,
  fiber_g: 10,
  sodium_mg: 600,
  sugar_g: 10,
  tip: "",
});
const plan = (total: number, proteinPct = 0.2): PlanResult => ({
  focus: "",
  meals: [
    meal("아침", "오트밀", total * 0.3, proteinPct),
    meal("점심", "비빔밥", total * 0.4, proteinPct),
    meal("저녁", "생선구이", total * 0.3, proteinPct),
  ],
});

await scenario("내일 식단 · 칼로리 미달 → 재생성 후 통과", async () => {
  const calls = script({ tomorrow_plan: [plan(1500), plan(2000)] });
  const r = await planGraph.invoke(initialState("오늘 기록", 2000));
  assert.equal(r.attempt, 2);
  assert.deepEqual(r.issues, []);
  assert.match(calls[1].text, /하루 합계 1500kcal가 목표 2000kcal보다 500kcal 적습니다/);
  return `시도 ${r.attempt}회 · 2차 요청에 칼로리 피드백 포함`;
});

await scenario("내일 식단 · 계속 실패 → 최대 3회 후 종료", async () => {
  script({ tomorrow_plan: [plan(1200)] });
  const r = await planGraph.invoke(initialState("오늘 기록", 2000));
  assert.equal(r.attempt, MAX_ATTEMPTS);
  assert.ok(r.issues.length > 0);
  return `시도 ${r.attempt}회 · 남은 문제 ${r.issues.length}개`;
});

await scenario("내일 식단 · 개인 단백질 최소량 적용", async () => {
  script({ tomorrow_plan: [plan(2000, 0.18)] }); // 단백질 90g
  const base = await planGraph.invoke(initialState("오늘 기록", 2000));
  const strict = await planGraph.invoke(initialState("오늘 기록", 2000, { proteinMinG: 100 }));
  assert.deepEqual(base.issues, []);
  assert.match(strict.issues[0], /단백질이 90g입니다\. 100g 이상/);
  return `기본 60g 통과 · 개인 100g이면 재생성 요청`;
});

// ── 끼니 교체 그래프
await scenario("메뉴 교체 · 거절한 메뉴 반복 → 다시 제안", async () => {
  const p = plan(2000);
  script({ replacement_meal: [meal("점심", "비빔밥 정식", 800), meal("점심", "콩국수", 800)] });
  const r = await runSwap({ plan: p, meal: "점심", goal: 2000, rejected: ["비빔밥"], recentFoods: [] });
  assert.equal(r.attempts, 2);
  assert.equal(r.meal.menu, "콩국수");
  assert.deepEqual(r.issues, []);
  return `시도 ${r.attempts}회 · 비빔밥 정식 → 콩국수`;
});

// ── 다음 식사 추천 그래프
await scenario("다음 식사 · 남은 칼로리 초과 → 가볍게 다시 추천", async () => {
  script({
    next_meal: [
      { menu: "삼겹살", kcal: 900, nextMeal: "삼겹살 2인분" },
      { menu: "두부샐러드", kcal: 300, nextMeal: "두부샐러드 한 접시" },
    ],
  });
  const r = await runNextMeal({ report: "오늘 기록", remaining: 300, rejected: ["닭가슴살 샐러드"] });
  assert.equal(r.nextMeal, "두부샐러드 한 접시");
  return `900kcal 거절 → 300kcal 추천`;
});

setFakeLLM(null);
console.log("그래프 분기 테스트 (고정 응답, API 호출 없음)\n");
for (const r of results) console.log(`✓ ${r.name}\n    ${r.detail}`);
console.log(`\n통과 ${results.length}/${results.length}`);
