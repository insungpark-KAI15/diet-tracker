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

let cache: { index: Indexed[]; byCode: Map<string, Food>; words: Set<string> } | null = null;

const STOP = new Set(["with", "and", "or", "of", "the", "in", "a", "ns", "nfs", "to", "as", "from"]);
const CJK = /[\u3040-\u30ff\u3400-\u9fff々ー]+/g;
/** 표기 통일: 전각·대소문자, 가타카나 → 히라가나 (エビフライ = えびフライ) */
const fold = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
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
  const words = new Set(index.flatMap((i) => i.names.flatMap((n) => [...n.units])).filter((u) => /^[a-z]{3,}$/.test(u)));
  cache = { index, byCode: new Map(index.map((i) => [i.food.code, i.food])), words };
  return cache;
}

/** 붙여 쓴 영어 낱말을 자료에 있는 두 낱말로 나눈 검색어 (meatloaf → meat loaf). 나눌 것이 없으면 null */
function splitCompounds(query: string): string | null {
  const { words } = load();
  const split = query.replace(/[a-z]{6,}/g, (w) => {
    for (let i = 3; i <= w.length - 3; i++)
      if (words.has(w.slice(0, i)) && words.has(w.slice(i))) return `${w.slice(0, i)} ${w.slice(i)}`;
    return w;
  });
  return split === query ? null : split;
}

export const worldFoodByCode = (code: string) => load().byCode.get(code);

/** 이름이 원문과 정확히 같은 항목 */
export const worldFoodByName = (origin: Origin, name: string) =>
  load().index.find((i) => i.food.origin === origin && i.food.name === name)?.food;

/** 이름 전체가 원어 이름과 똑같은 항목 (표기만 통일해 비교) */
export function worldFoodByExactName(query: string): Food | undefined {
  const q = fold(query).trim();
  return q ? load().index.find((i) => fold(i.food.name).trim() === q)?.food : undefined;
}

/** 원어 이름으로 후보를 찾습니다. 검색어의 절반 넘게 들어 있는 항목만, 이름이 짧고 딱 맞을수록 위로. */
export function searchWorldFoods(queries: string[], k = 6): Food[] {
  const best = new Map<Food, number>();
  const folded = queries.map((q) => fold(q).trim());
  for (const query of new Set(folded.flatMap((q) => [q, splitCompounds(q) ?? ""]).filter(Boolean))) {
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
