import { readFileSync } from "node:fs";
import path from "node:path";
import type { Origin } from "./foodOrigins";

/*
 * 식약처 식품영양성분 DB (data/foods.json, scripts/build-food-db.mts 로 생성)
 * 서버에서만 씁니다. 영양값은 base(보통 100g)당 값입니다.
 */

export type Food = {
  code: string;
  kind: "음식" | "원재료" | "해외" | "가공식품" | "건강기능식품";
  origin?: Origin; // 해외 DB 항목이면 나라 (없으면 식약처)
  name: string;
  category: string;
  group: string;
  brand: string;
  base: number;
  serving: number | null;
  weight: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  sugar: number | null;
  fiber: number | null;
  sodium: number | null;
  merged?: number; // 같은 이름 자료를 몇 개 평균했는지 (1개면 없음)
  portion?: number; // 1인분 참고 중량(g). 없으면 모름
  // 아래는 가공식품·건강기능식품만 (lib/processedFoodDb.ts)
  unit?: "g" | "ml"; // base의 단위
  packs?: number[]; // 파는 포장의 중량(g·ml), 흔한 것부터
  products?: number; // 제품 하나가 아니라 같은 종류 제품 몇 개의 중앙값인지
  dose?: string; // 건강기능식품 1회분 ("2정"). 값과 base는 1회분 기준
  nutrients?: string; // 건강기능식품 1회분의 비타민·무기질 ("비타민 C 1000mg · 아연 10mg")
};

type Indexed = { food: Food; key: string; head: string; grams: Set<string> };

let cache: { source: string; foods: Food[]; index: Indexed[]; byCode: Map<string, Food> } | null = null;

// 띄어쓰기·구분자·괄호 기호를 없애 비교용 문자열로 만듭니다. 예) "김치찌개_삼겹살" → "김치찌개삼겹살"
export const normalize = (s: string) => s.toLowerCase().replace(/[\s_ㆍ·,()[\]{}'"`-]/g, "");

const bigrams = (s: string) => {
  const out = new Set<string>();
  if (s.length === 1) out.add(s);
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
};

const NUTRIENTS = ["kcal", "protein", "fat", "carbs", "sugar", "fiber", "sodium"] as const;

/*
 * 같은 이름·같은 업체 자료가 출처(조사 차수)별로 여러 개 있고 값이 2~3배씩 다릅니다.
 * (예: 쌀밥 120·166·120kcal/100g, 김치찌개 19·61kcal/100g)
 * 어느 것을 고르느냐에 따라 결과가 흔들리지 않도록 100g당 값을 평균해 하나로 합칩니다.
 */
/*
 * 1인분 참고 중량: FOOD_SIZE(식품중량)는 자료 출처(코드 앞 2자리)마다 뜻이 다릅니다.
 *   D1 가정식(분석) · D4 외식(재료량 기반) · D7 산업체급식 → 성인 1인분  (이 순서로 우선)
 *   D2 프랜차이즈 → 메뉴 1개 (톨 355ml 등)
 *   D3 외식(분석)은 대부분 분석 기준 100g, D5·D6 초·중고 급식은 어린이 분량이라 쓰지 않음
 * 원재료(R)에는 중량이 없습니다. 정확히 100g인 값은 기준량일 가능성이 커서 쓰지 않습니다.
 */
const PORTION_PRIORITY = ["D1", "D4", "D7", "D2"];
function portionOf(group: Food[]): number | undefined {
  for (const p of PORTION_PRIORITY) {
    // 정확히 100g은 1인분이 아니라 분석 기준량인 경우가 많아 제외
    const f = group.find((x) => x.code.startsWith(p) && x.weight && x.weight > 0 && x.weight !== 100);
    if (f) return Math.round(f.weight!);
  }
  return undefined;
}

function mergeSameName(foods: Food[]): Food[] {
  const groups = new Map<string, Food[]>();
  for (const f of foods) {
    const k = `${f.name}|${f.brand}`;
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  return [...groups.values()].map((g) => {
    const portion = portionOf(g);
    if (g.length === 1) return portion ? { ...g[0], portion } : g[0];
    const per100 = (f: Food, x: number | null) => (x === null ? null : (x * 100) / (f.base || 100));
    const avg = Object.fromEntries(
      NUTRIENTS.map((n) => {
        const vals = g.map((f) => per100(f, f[n])).filter((v): v is number => v !== null);
        return [n, vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null];
      }),
    );
    return { ...g[0], ...avg, base: 100, merged: g.length, ...(portion ? { portion } : {}) };
  });
}

function load() {
  if (cache) return cache;
  const file = path.join(process.cwd(), "data", "foods.json");
  const db = JSON.parse(readFileSync(file, "utf8")) as { source: string; foods: Food[] };
  const foods = mergeSameName(db.foods);
  const index = foods.map((food) => {
    const key = normalize(food.name);
    // 업체명도 검색되게 조각에 포함 (예: "스타벅스 카페라떼")
    const grams = bigrams(key);
    if (food.brand) for (const g of bigrams(normalize(food.brand))) grams.add(g);
    return { food, key, head: normalize(food.name.split("_")[0]), grams };
  });
  cache = { source: db.source, foods, index, byCode: new Map(foods.map((f) => [f.code, f])) };
  return cache;
}

export const foodSource = () => load().source;
export const foodByCode = (code: string) => load().byCode.get(code);
/** 이름이 정확히 같은 항목 (같은 이름 자료는 평균 병합된 것). 평가 정답 계산용 */
export const foodByName = (name: string, brand = "") => load().foods.find((f) => f.name === name && f.brand === brand);

/**
 * 종류 이름이 정확히 같은 일반(업체 없는) 항목 전부. 비슷한 이름은 넣지 않습니다.
 * "배" → 배_생것, "자몽" → 자몽(그레이프프루트)_생것, "오징어" → 오징어류_오징어_육_생것
 */
export function foodsOfKind(name: string): Food[] {
  const q = normalize(name);
  if (!q) return [];
  return load().foods.filter((f) => {
    if (f.brand) return false;
    const [head, second = ""] = f.name.split("_");
    return normalize(head.replace(/\(.*\)/, "")) === q || (head.endsWith("류") && normalize(second) === q);
  });
}

let words: Set<string> | null = null;
/** DB 이름을 이루는 낱말인지 ("닭고기_가슴_구운것" → 닭고기, 가슴, 구운것). 글자가 우연히 이어진 것은 치지 않음 */
export function isKnownWord(word: string): boolean {
  words ??= new Set(load().foods.flatMap((f) => [f.name, ...f.name.split(/[\s_ㆍ·,/()[\]{}]+/)].map(normalize)).filter(Boolean));
  return words.has(normalize(word));
}

/**
 * 이름으로 후보를 찾습니다. 2글자 조각(bigram)의 겹침(Dice 계수)에
 * "이름 첫 부분이 정확히 같음" 가산점, 업체 메뉴 감점을 더합니다.
 * 같은 이름이 여러 출처로 있으면 점수가 같으니 앞의 것 하나만 남기지 않고 모두 후보로 둡니다.
 */
export function searchFoods(queries: string[], k = 8): (Food & { score: number })[] {
  const { index } = load();
  const qs = [...new Set(queries.map(normalize).filter(Boolean))];
  if (!qs.length) return [];
  const best = new Map<string, number>();
  for (const q of qs) {
    const qg = bigrams(q);
    for (const it of index) {
      let shared = 0;
      for (const g of qg) if (it.grams.has(g)) shared++;
      if (!shared) continue;
      let score = (2 * shared) / (qg.size + it.grams.size);
      if (it.head === q || it.key === q) score += 0.35;
      else if (it.key.startsWith(q)) score += 0.15;
      // 업체 메뉴: 검색어에 업체명이 있으면 가산, 없으면 감점 (일반 항목 우선)
      if (it.food.brand) score += q.includes(normalize(it.food.brand)) ? 0.25 : -0.15;
      if (score > (best.get(it.food.code) ?? 0)) best.set(it.food.code, score);
    }
  }
  return [...best.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, k)
    .map(([code, score]) => ({
      ...load().byCode.get(code)!,
      score: Math.round(score * 100) / 100,
    }));
}

/** DB 값(base g당)을 실제 먹은 중량으로 환산합니다. 값이 없는 성분은 null. */
export function scaleFood(food: Food, grams: number) {
  const f = grams / (food.base || 100);
  const v = (x: number | null) => (x === null ? null : Math.round(x * f * 10) / 10);
  return {
    calories: v(food.kcal),
    carbs_g: v(food.carbs),
    protein_g: v(food.protein),
    fat_g: v(food.fat),
    sugar_g: v(food.sugar),
    fiber_g: v(food.fiber),
    sodium_mg: v(food.sodium),
  };
}
