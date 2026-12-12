// 재분석 분기 확인: 1차 결과에서 '버터'를 일부러 빼서 "영양정보 누락"을 만들고 2차에서 채워지는지 본다
// 실행: npx tsx --env-file=.env.local scripts/test-parse-loop.mts
import { buildParseGraph, checkFoodItems, runParseGraph } from "../lib/parseGraph";

let first = true;
const graph = buildParseGraph((items, text) => {
  if (first) {
    first = false;
    // 1차 결과에서 버터를 지운 것처럼 검사 → 누락으로 판정되어야 함
    return checkFoodItems(items.filter((i) => !i.original.includes("버터")), text);
  }
  return checkFoodItems(items, text);
});

const r = await runParseGraph({ text: "간장1 특란5 버터1 밥1" }, graph);
console.log("attempts:", r.attempts);
for (const l of r.log) console.log(` ${l.attempt}차: ${l.count}개 항목, 문제 =`, l.issues);
console.log("최종:", r.items.map((i) => `${i.name} ${Math.round(i.calories)}kcal`).join(", "));
