import { readFileSync } from "node:fs";
import path from "node:path";
import type { Food } from "./foodDb";
import type { Origin } from "./foodOrigins";

/*
 * 해외 공공 영양 DB (data/foods-world.json, scripts/build-world-food-db.mts 로 생성)
 * 이름이 일본어·영어·중국어 원문이라 식약처 DB와 따로 검색합니다. 100g당 값. 서버에서만 씁니다.
 */
type Raw = Pick<Food, "code" | "name" | "kcal" | "protein" | "fat" | "carbs" | "sugar" | "fiber" | "sodium"> & {
  origin: Origin;
  alias?: string;
};
type Indexed = { food: Food; names: { units: Set<string>; parts: Set<string> }[] };

let cache: { index: Indexed[]; byCode: Map<string, Food> } | null = null;

const STOP = new Set(["with", "and", "or", "of", "the", "in", "a", "ns", "nfs", "to", "as", "from"]);
const CJK = /[\u3040-\u30ff\u3400-\u9fff々ー]+/g;
const fold = (s: string) => s.normalize("NFKC").toLowerCase();
const singular = (w: string) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

/** 비교 단위: 영어는 단어, 일본어·중국어는 2글자 조각 */
export function unitsOf(s: string): Set<string> {
  const t = fold(s);
  const out = new Set<string>();
  for (const w of t.match(/[a-z0-9]+/g) ?? []) if (!STOP.has(w)) out.add(singular(w));
  for (const run of t.match(CJK) ?? []) {
    if (run.length === 1) out.add(run);
    for (let i = 0; i < run.length - 1; i++) out.add(run.slice(i, i + 2));
  }
  return out;
}
/** 이름을 이루는 낱말. 검색어와 통째로 같으면 가산점 (예: "だいず ［納豆類］ 糸引き納豆", "Pad Thai, NFS") */
const partsOf = (s: string) =>
  new Set(
    fold(s)
      .split(/[,()<>[\]]|(?<=[\u3040-\u30ff\u3400-\u9fff々ー])\s+/)
      .map((p) => p.trim())
      .filter(Boolean),
  );

function load() {
  if (cache) return cache;
  const file = path.join(process.cwd(), "data", "foods-world.json");
  const { foods } = JSON.parse(readFileSync(file, "utf8")) as { foods: Raw[] };
  const index = foods.map(({ alias, ...f }): Indexed => {
    const food: Food = {
      ...f,
      kind: "해외",
      category: "",
      group: "",
      brand: "",
      base: 100,
      serving: null,
      weight: null,
    };
    const names = [f.name, ...(alias ? alias.split(/[,、，]/) : [])].filter((n) => n.trim());
    return { food, names: names.map((n) => ({ units: unitsOf(n), parts: partsOf(n) })) };
  });
  cache = { index, byCode: new Map(index.map((i) => [i.food.code, i.food])) };
  return cache;
}

export const worldFoodByCode = (code: string) => load().byCode.get(code);

/** 이름이 원문과 정확히 같은 항목 */
export const worldFoodByName = (origin: Origin, name: string) =>
  load().index.find((i) => i.food.origin === origin && i.food.name === name)?.food;

/** 원어 이름으로 후보를 찾습니다. 검색어의 절반 넘게 들어 있는 항목만, 이름이 짧고 딱 맞을수록 위로. */
export function searchWorldFoods(queries: string[], k = 6): Food[] {
  const best = new Map<Food, number>();
  for (const query of new Set(queries.map((q) => fold(q).trim()).filter(Boolean))) {
    const q = unitsOf(query);
    if (!q.size) continue;
    for (const { food, names } of load().index) {
      for (const n of names) {
        let shared = 0;
        for (const u of q) if (n.units.has(u)) shared++;
        if (shared / q.size <= 0.5) continue; // 한 낱말만 겹치는 다른 음식 제외 (牛肉麵 → 牛小排)
        const score =
          (0.65 * shared) / q.size + (0.7 * shared) / (q.size + n.units.size) + (n.parts.has(query) ? 0.25 : 0);
        if (score > (best.get(food) ?? 0)) best.set(food, score);
      }
    }
  }
  return [...best.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, k)
    .map(([food]) => food);
}
