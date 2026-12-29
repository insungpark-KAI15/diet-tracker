// 질문에 나온 음식의 영양정보를 공공 음식 DB에서 찾음 (AI가 값을 쓰지 않음)
// 이름만 비슷한 다른 음식을 보여 주지 않도록, 이름이 분명히 맞는 항목만 씁니다. (콜라 ≠ 콜라비)
import { foodByName, foodsOfKind, normalize, searchFoods, type Food } from "../foodDb";
import { worldFoodByName } from "../worldFoodDb";
import { ALIASES, type AliasTarget } from "./foodAliases";
import type { FoodFact } from "./types";

export const MAX_FOODS = 5;

type Found = { food: Food; label: string; canMl?: number };
/** "오징어류_오징어_육_생것_대표_평균" → "오징어 생것" */
const labelOf = (name: string) => {
  const parts = name.split("_").map((p) => p.trim());
  if (parts.length > 1 && parts[0].endsWith("류")) parts.shift();
  return parts.filter((p) => !["육", "대표", "평균"].includes(p)).join(" ");
};
const found = (food: Food): Found => ({ food, label: labelOf(food.name) });

/** 별칭이 가리키는 DB 항목. DB를 새로 만들 때 이름이 바뀌면 undefined (test-docs가 잡음) */
export function resolveAlias(t: AliasTarget): Found | undefined {
  if (typeof t === "string") {
    const food = foodByName(t);
    return food && found(food);
  }
  const food = worldFoodByName(t.origin, t.name);
  return food && { food, label: t.label, canMl: t.canMl };
}

// 종류를 말하지 않았는데 말린 것·가루·부산물이 먼저 나오면 값이 크게 달라 뒤로 미룸
const UNUSUAL = /말린것|가루|분말|기름|부산물|젓갈|_(잎|줄기|씨|순|싹|꽃|알|껍질)/;
// 같은 종류가 여럿이면: 흔한 상태 → 대표 평균값 → 생것 → 이름이 짧은 것
const rank = (f: Food) =>
  (UNUSUAL.test(f.name) ? 1000 : 0) + (f.name.includes("대표_평균") ? 0 : 200) + (f.name.includes("생것") ? 0 : 100) + f.name.length;

function findFoods(name: string): Found[] {
  const q = normalize(name);
  if (!q) return [];
  if (Object.hasOwn(ALIASES, q)) return ALIASES[q].map(resolveAlias).filter((f): f is Found => !!f);
  const hits = searchFoods([name], 20).filter((f) => !f.brand);
  const sameHead = hits.filter((f) => normalize(f.name.split("_")[0]) === q);
  const hit =
    hits.find((f) => normalize(f.name) === q) ??
    sameHead.find((f) => !UNUSUAL.test(f.name)) ??
    hits.find((f) => normalize(f.name) === `커피${q}`) ??
    foodsOfKind(name).sort((a, b) => rank(a) - rank(b))[0];
  if (hit) return [found(hit)];
  return q.startsWith("계란") ? findFoods(q.replace("계란", "달걀")) : []; // DB는 '달걀'로 적음
}

export function foodFacts(names: string[]): FoodFact[] {
  // 음식마다 하나씩 번갈아 담아, 종류가 많은 음식(김치)이 다른 음식을 밀어내지 않게 함
  const lists = names.map(findFoods);
  const longest = Math.max(0, ...lists.map((l) => l.length));
  const mixed = Array.from({ length: longest }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat();
  const unique = new Map(mixed.map((f) => [f.food.code, f]));
  return [...unique.values()].slice(0, MAX_FOODS).map(({ food: f, label, canMl }) => {
    const per100 = (x: number | null) => (x === null ? null : Math.round((x * 1000) / (f.base || 100)) / 10);
    return {
      name: label,
      ...(f.origin ? { origin: f.origin, original: f.name } : {}),
      portion: f.portion ?? null,
      ...(canMl ? { canMl } : {}),
      kcal: per100(f.kcal),
      carbs: per100(f.carbs),
      protein: per100(f.protein),
      fat: per100(f.fat),
      sugar: per100(f.sugar),
      sodium: per100(f.sodium),
    };
  });
}
