// 해외 공공 영양 DB 테스트: 원어 검색, 식약처 우선, 출처 표기 (API 키·비용 없음)
// 실행: npx tsx scripts/test-world-food.mts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ToolMessage } from "@langchain/core/messages";
import { agentPicker } from "../lib/agents/nutritionAgent";
import { ORIGIN_INFO, ORIGINS } from "../lib/foodOrigins";
import { initialCandidates } from "../lib/grounding";
import { setFakeLLM } from "../lib/llm";
import { buildParseGraph, checkFoodItems, makeGround, runParseGraph } from "../lib/parseGraph";
import { searchWorldFoods, worldFoodByCode } from "../lib/worldFoodDb";

const top = (q: string) => searchWorldFoods([q])[0]?.name ?? "";

// 1) 자료: 나라별로 들어 있고, 원본과 값이 같음 (원본 파일에서 직접 확인한 값)
const file = JSON.parse(readFileSync("data/foods-world.json", "utf8")) as { foods: { origin: string; kcal: number }[] };
for (const o of ORIGINS) assert.ok(file.foods.filter((f) => f.origin === o).length > 2000, o);
assert.ok(file.foods.every((f) => f.kcal >= 0 && f.kcal <= 950));
assert.deepEqual(
  (({ kcal, protein, fat, carbs, fiber, sodium }) => [kcal, protein, fat, carbs, fiber, sodium])(worldFoodByCode("JP-01001")!),
  [343, 12.7, 6, 64.9, 7.4, 1],
);
assert.equal(worldFoodByCode("TW-J0200201")?.sodium, 83);
assert.equal(worldFoodByCode("US-11514100")?.kcal, 54);

// 2) 원어 검색: 표기(대소문자·복수형·전각 괄호)가 달라도 찾음
assert.equal(top("pad thai"), "Pad Thai, NFS");
assert.match(top("burritos"), /burrito/i);
assert.match(top("納豆"), /納豆/);
assert.equal(top("擔仔麵"), "擔仔麵");
// 가타카나·히라가나, 붙여 쓴 영어 낱말도 같은 이름으로 봄
assert.equal(top("トンカツ"), top("とんかつ"));
assert.match(top("エビフライ"), /えびフライ/);
assert.ok(searchWorldFoods(["meatloaf"]).some((f) => /^Meat loaf/.test(f.name)));
assert.deepEqual(searchWorldFoods(["zzzz"]), []);
assert.deepEqual(searchWorldFoods([""]), []);

// 3) 한식(원어 검색어 없음)에는 해외 후보를 붙이지 않고, 외국 음식은 식약처 후보 뒤에 붙임
const it = (name: string, worldQueries: string[] = []) => ({ name, original: name, grams: 100, queries: [], worldQueries });
const [rice, natto] = initialCandidates([it("쌀밥"), it("낫토", ["納豆"])]);
assert.ok(rice.length && rice.every((f) => !f.origin));
const firstWorld = natto.findIndex((f) => f.origin);
assert.ok(firstWorld >= 0 && natto.slice(firstWorld).every((f) => f.origin));

// 4) 에이전트가 해외 DB를 도구로 찾아 고르면, 결과에 나라와 원문 이름이 남음
setFakeLLM((name, messages) => {
  if (name === "record_nutrition")
    return {
      items: [
        {
          name: "단자이몐",
          original: "단자이몐1",
          quantity: 1,
          unit: "그릇",
          grams: 400,
          calories: 999,
          carbs_g: 1,
          protein_g: 1,
          fat_g: 1,
          db_query: [],
          world_query: [],
          product_query: [],
          product_grams: 0,
        },
      ],
      people: 1,
    };
  const tool = messages.filter((m) => m instanceof ToolMessage).at(-1);
  if (!tool) return { tool_calls: [{ name: "search_world_db", args: { query: "擔仔麵" } }] };
  assert.match(String(tool.content), /\[대만\] 擔仔麵/);
  const code = String(tool.content).match(/code=(\S+) \| \[대만\] 擔仔麵/)![1];
  return { tool_calls: [{ name: "submit_picks", args: { picks: [{ index: 0, code }] } }] };
});
const { items } = await runParseGraph({ text: "단자이몐1" }, buildParseGraph(checkFoodItems, makeGround(agentPicker())));
setFakeLLM(null);
const src = items[0].source;
assert.ok(src?.type === "db" && src.origin === "TW" && src.name === "擔仔麵");
assert.equal(items[0].calories, Math.round(worldFoodByCode(src.code)!.kcal! * 4));
assert.ok(!("world_query" in items[0]) || items[0].world_query === undefined);

// 5) 이용 조건: 기관이 요구한 표기가 앱과 저장소 문서에 빠짐없이 있음
const doc = readFileSync("data/DATA_LICENSES.md", "utf8");
for (const o of ORIGINS) for (const n of ORIGIN_INFO[o].notice) assert.ok(doc.includes(n), `${o} 표기 누락: ${n}`);
assert.ok(ORIGIN_INFO.TW.notice.join().includes("https://data.gov.tw/license"));
assert.match(ORIGIN_INFO.JP.notice[0], /^日本食品標準成分表（八訂）増補2023年から引用$/);
assert.match(readFileSync("app/sources/page.tsx", "utf8"), /s\.notice\.map/);
assert.match(readFileSync("app/layout.tsx", "utf8"), /href="\/sources"/);

console.log("해외 공공 DB 테스트 통과");
