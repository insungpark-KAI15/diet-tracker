// 마신 물·음료 기록: 하루 목표, 기록에서 마신 양 계산, "내 음료" 기록하기 (AI 호출 없음)
import type { Profile, Sex } from "./goal";
import type { FoodItem, MealEntry } from "./schema";

/*
 * 목표: 2020 한국인 영양소 섭취기준 수분 충분섭취량 중 "액체" (물 + 음료 + 우유, mL/일)
 *   출처: 2020 한국인 수분 섭취기준 설정과 앞으로의 과제,
 *         J Nutr Health 2022;55(4):419 Table 1. 2025 개정에서도 수분은 유지.
 *   음식 속 수분까지 더한 "총수분"은 마시는 양의 기준으로 쓰지 않음 (같은 논문의 주의).
 */
const FLUID_AI: Record<Sex, readonly (readonly [minAge: number, ml: number])[]> = {
  male: [[75, 1100], [65, 1000], [50, 1000], [30, 1200], [19, 1200]],
  female: [[75, 1000], [65, 900], [50, 1000], [30, 1000], [19, 1000]],
};
/** 나이·성별을 모를 때 */
export const DEFAULT_WATER_GOAL = 1000;

export function waterGoalFor(p: Pick<Profile, "sex" | "age"> | null): number {
  return (p && FLUID_AI[p.sex].find(([min]) => p.age >= min)?.[1]) || DEFAULT_WATER_GOAL;
}

export type FluidKind = "water" | "drink";

/** 물·0kcal 음료 기록 한 번. 열량이 있는 음료는 식사 기록에 넣고 거기서 마신 양을 셈 */
export type WaterLog = { id: string; date: string; ml: number; kind: FluidKind; name: string };

export type DrinkNutrition = {
  calories: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
  sugar_g: number | null;
  sodium_mg: number | null;
};

/** 라벨로 등록한 제품. nutrition은 한 병 전체 값, null이면 라벨에서 못 읽음 */
export type SavedDrink = {
  id: string;
  name: string;
  kind: FluidKind;
  ml: number;
  nutrition: DrinkNutrition | null;
  minerals: string[];
  lastMl: number; // 마지막에 마신 양 — 다음에 버튼 한 번으로 같은 양을 기록
};

/** 라벨 표(basisMl당)의 값 → 한 병(ml) 값 */
export function perBottle(n: DrinkNutrition, basisMl: number, ml: number): DrinkNutrition {
  const k = ml / basisMl;
  const r1 = (v: number) => Math.round(v * k * 10) / 10;
  return {
    calories: Math.round(n.calories * k),
    carbs_g: r1(n.carbs_g),
    protein_g: r1(n.protein_g),
    fat_g: r1(n.fat_g),
    sugar_g: n.sugar_g === null ? null : r1(n.sugar_g),
    sodium_mg: n.sodium_mg === null ? null : Math.round(n.sodium_mg * k),
  };
}

export const MAX_DRINK_ML = 5000;
export const validMl = (ml: number) => Number.isFinite(ml) && ml >= 1 && ml <= MAX_DRINK_ML;

// ── 식사 기록에 적은 물·음료 찾기 ("물1", "아메리카노1")
const WATER = /^(물|생수|냉수|온수|얼음물|정수기물|정수|미지근한물|따뜻한물|찬물|탄산수|먹는샘물|미네랄워터)$/;
// 이름이 음료로 끝나야 함: 우유식빵·커피사탕·물냉면은 제외
const DRINK =
  /(커피|아메리카노|라[떼테]|카푸치노|마[키끼]아[토또]|카페모카|에스프레소|콜드브루|[가-힣]차|밀크티|버블티|허브티|우유|두유|주스|쥬스|콜라|사이다|에이드|스무디|이온음료|탄산음료|스포츠음료|음료|음료수|식혜|수정과)(제로|라이트)?$/;
const ALCOHOL = /소주|맥주|와인|막걸리|위스키|하이볼|사케|청주|칵테일|보드카|고량주/;

export function fluidKind(name: string): FluidKind | null {
  const n = name.replace(/\([^)]*\)|\[[^\]]*\]|\s/g, "");
  if (!n || ALCOHOL.test(name)) return null;
  return WATER.test(n) ? "water" : DRINK.test(n) ? "drink" : null;
}

// 라벨로 넣은 음료는 이름(예: 포카리스웨트)만으로 알 수 없어 기록 형식으로 알아봄 (영양값을 고치면 source가 지워짐)
const fromLabel = (it: FoodItem) => it.source?.type === "label" || (it.unit === "mL" && /\dmL$/.test(it.original));
const itemFluid = (it: FoodItem): FluidKind | null => (fromLabel(it) ? "drink" : fluidKind(it.name));

export type DayWater = {
  total: number;
  water: number;
  drink: number;
  /** 식사 기록에서 가져온 음료 (1g을 1mL로 봄) */
  fromMeals: { name: string; ml: number }[];
};

export function dayWater(logs: WaterLog[], entries: MealEntry[]): DayWater {
  const sum = { water: 0, drink: 0 };
  for (const l of logs) sum[l.kind] += l.ml;
  const fromMeals: DayWater["fromMeals"] = [];
  for (const it of entries.flatMap((e) => e.items)) {
    const kind = itemFluid(it);
    const ml = Math.round(it.grams);
    if (!kind || !(ml > 0)) continue;
    sum[kind] += ml;
    fromMeals.push({ name: it.name, ml });
  }
  return { total: sum.water + sum.drink, ...sum, fromMeals };
}

/** 마신 양만큼의 영양값 */
export function drinkItem(d: SavedDrink, ml: number): FoodItem | null {
  const n = d.nutrition;
  if (!n || !(n.calories > 0 || n.carbs_g > 0 || n.protein_g > 0 || n.fat_g > 0)) return null;
  const k = ml / d.ml;
  const r1 = (v: number) => Math.round(v * k * 10) / 10;
  return {
    name: d.name,
    original: `${d.name} ${ml}mL`,
    quantity: ml,
    unit: "mL",
    grams: ml,
    calories: Math.round(n.calories * k),
    carbs_g: r1(n.carbs_g),
    protein_g: r1(n.protein_g),
    fat_g: r1(n.fat_g),
    source: { type: "label" },
  };
}
