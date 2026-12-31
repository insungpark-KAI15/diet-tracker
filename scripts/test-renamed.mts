// 다른 음식으로 바꿔 읽은 경우를 잡아 되묻는지, 원어 이름이 같은 항목을 쓰는지 확인 (고정 응답, API 키·비용 없음)
// 실행: npx tsx scripts/test-renamed.mts
import assert from "node:assert/strict";
import { foodByName } from "../lib/foodDb";
import { setFakeLLM } from "../lib/llm";
import { buildParseGraph, checkFoodItems, makeGround, runParseGraph } from "../lib/parseGraph";
import { renamedItems } from "../lib/renamed";
import type { FoodItem } from "../lib/schema";

const item = (original: string, name: string, world_query: string[] = []) => ({
  name, original, quantity: 1, unit: "개", grams: 50, calories: 100, carbs_g: 10, protein_g: 6, fat_g: 4, db_query: [], world_query, product_query: [], product_grams: 0,
});
const flagged = (original: string, name: string) => renamedItems([item(original, name) as FoodItem]).length > 0;

// 1) 소리가 전혀 다른 이름으로 바뀌면 되묻고, 오타·줄임말·아는 음식은 그냥 둠
for (const [o, n] of [["톄단 30g", "체다치즈"], ["루단 50g", "루꼴라"], ["뉴서빙 50g", "우유빙수"]]) assert.ok(flagged(o, n), o);
for (const [o, n] of [["톄단 30g", "톄단"], ["계랸2", "계란"], ["떡뽁이1", "떡볶이"], ["아아1", "아이스 아메리카노"], ["특란2", "계란"],
  ["공기밥1", "쌀밥"], ["신라면1", "라면"], ["쏘주1", "소주"], ["방토10", "방울토마토"], ["흰 쌀밥 한 공기", "쌀밥"]]) assert.ok(!flagged(o, n), o);

// 2) 되묻기는 한 번. 고치면 고친 결과를 쓰고, 그대로 답하면(줄임말) 받아들임
const graph = () => buildParseGraph(checkFoodItems, makeGround(async (items) => items.map(() => undefined)));
const run = async (text: string, answers: ReturnType<typeof item>[]) => {
  let n = 0;
  setFakeLLM(() => ({ items: [answers[Math.min(n++, answers.length - 1)]], people: 1 }));
  const r = await runParseGraph({ text }, graph());
  setFakeLLM(null);
  return { ...r, calls: n };
};
const fixed = await run("톄단 50g", [item("톄단", "체다치즈"), item("톄단", "톄단", ["鐵蛋"])]);
assert.equal(fixed.calls, 2);
assert.equal(fixed.items[0].name, "톄단");
const slang = await run("얼죽아1", [item("얼죽아1", "아이스 아메리카노")]);
assert.deepEqual([slang.calls, slang.issues.length], [2, 0]);

const run2 = async (text: string, answers: ReturnType<typeof item>[][]) => {
  let n = 0;
  setFakeLLM(() => ({ items: answers[n++], people: 1 }));
  const r = await runParseGraph({ text }, graph());
  setFakeLLM(null);
  return { ...r, calls: n };
};
// 결과가 비면 한 번만 되묻고, 그래도 비면 음식이 아닌 것으로 끝냄 (문제로 남기지 않음)
const revived = await run2("뉴서빙 50g", [[], [item("뉴서빙", "뉴서빙", ["牛舌餅"])]]);
assert.deepEqual([revived.calls, revived.items.length, revived.issues.length], [2, 1, 0]);
const notFood = await run2("안녕하세요", [[], []]);
assert.deepEqual([notFood.calls, notFood.items.length, notFood.issues.length], [2, 0, 0]);

// 3) 고르는 쪽이 비워도 원어 이름이 완전히 같으면 그 항목. 분량만 적은 "50g"은 빠진 음식이 아님
const exact = await run("뉴서빙 50g", [item("뉴서빙", "뉴서빙", ["牛舌餅"])]);
assert.equal(exact.calls, 1);
assert.ok(exact.items[0].source?.type === "db" && exact.items[0].source.name === "牛舌餅");
const none = await run("톄단 50g", [item("톄단", "톄단", ["鐵蛋"])]);
assert.equal(none.items[0].source?.type, "ai"); // 비슷하기만 하면 쓰지 않음
assert.equal(checkFoodItems([item("사과1", "사과") as FoodItem], "사과1 바나나1").length, 1); // 빠진 음식은 계속 잡음

// 4) 입력과 무관한 식약처 항목을 골랐으면 원어 이름이 같은 항목으로 바꾸고, 이름이 통하는 식약처 항목은 그대로 둠
const picked = async (original: string, world: string, mfds: string) => {
  setFakeLLM(() => ({ items: [item(original, original.replace(/\d.*/, "").trim(), [world])], people: 1 }));
  const food = foodByName(mfds)!;
  assert.ok(food, mfds);
  const r = await runParseGraph({ text: original }, buildParseGraph(checkFoodItems, makeGround(async () => [food])));
  setFakeLLM(null);
  return r.items[0].source?.type === "db" ? r.items[0].source.name : "";
};
assert.equal(await picked("뉴서빙 50g", "牛舌餅", "페이스트리"), "牛舌餅");
assert.equal(await picked("떡뽁이 50g", "牛舌餅", "떡볶이"), "떡볶이"); // 오타여도 같은 음식
assert.equal(await picked("뉴서빙 50g", "牛舌", "페이스트리"), "페이스트리"); // 똑같은 이름이 없으면 고른 것 유지

console.log("바꿔 읽은 음식 테스트 통과");
