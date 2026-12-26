// 라벨로 등록한 제품(생수·음료·포장 식품): 영양값 환산과 먹은 만큼 기록하기 (AI 호출 없음)
import type { FoodItem } from "./schema";
import type { FluidKind } from "./water";

export type LabelNutrition = {
  calories: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
  sugar_g: number | null;
  sodium_mg: number | null;
};
export type ProductKind = FluidKind | "food";
export type SizeUnit = "mL" | "g";

export type Product = {
  id: string;
  name: string;
  kind: ProductKind;
  unit: SizeUnit;
  size: number; // 한 개(병·봉지) 전체
  piece?: number; // 표의 기준량이 전체보다 작으면 그 양 (예: 80 g × 3개 중 1개)
  nutrition: LabelNutrition | null; // 전체 기준. null이면 라벨에서 못 읽음
  minerals: string[];
  allergens: string[];
  estimated?: true; // 탄단지가 라벨에 없어 비슷한 음식으로 추정함
  last: number; // 마지막에 먹은 양 — 다음에 버튼 한 번으로 같은 양을 기록
};

export type LabelNote = { field: "name" | "size" | "table"; text: string };
/** 라벨 사진에서 읽은 값 (확인 전) */
export type LabelResult = {
  name: string;
  kind: ProductKind;
  unit: SizeUnit;
  size: number | null; // 한 개(병·봉지) 전체
  nutrition: LabelNutrition | null; // 라벨 표에 적힌 그대로 (basis당)
  basis: number | null; // 표의 기준량. null이면 전체, 0이면 못 읽음
  table: 0 | 1 | 2 | 3; // 영양성분표: 못 읽음 / 열량만 / 탄단지 없는 표(나트륨·당류) / 탄단지까지
  dish: string; // 음식 종류 (탄단지 추정에만 씀)
  estimated?: true; // 탄단지를 추정으로 채움
  minerals: string[];
  allergens: string[];
  notes: LabelNote[]; // 확인이 필요한 점
};

/** 같은 제품의 다른 면을 합침 (앞면의 제품명 + 뒷면의 표). 먼저 읽은 값을 우선하고 빈 곳만 채움 */
export function mergeLabels(a: LabelResult, b: LabelResult): LabelResult {
  const t = b.table > a.table ? b : a; // 표를 더 잘 읽은 쪽
  const s = a.size !== null || b.size === null ? a : b;
  const n = a.name || !b.name ? a : b;
  const pick = (r: LabelResult, field: LabelNote["field"]) => r.notes.filter((x) => x.field === field);
  const notes = [...pick(n, "name"), ...pick(s, "size"), ...pick(t, "table")];
  if (t.nutrition && t.basis !== null && s.size !== null && t.unit !== s.unit)
    notes.push({ field: "table", text: `내용량(${s.unit})과 영양성분표(${t.unit})의 단위가 다릅니다. 같은 제품인지 확인해 주세요.` });
  if (a.size !== null && b.size !== null && a.size !== b.size)
    notes.push({ field: "size", text: `두 사진의 내용량이 다릅니다(${a.size}${a.unit}, ${b.size}${b.unit}). 같은 제품인지 확인해 주세요.` });
  return {
    name: n.name,
    kind: t.table ? t.kind : a.kind,
    unit: s.size !== null ? s.unit : t.unit,
    size: s.size,
    nutrition: t.nutrition,
    basis: t.basis,
    table: t.table,
    dish: a.dish || b.dish,
    ...(t.estimated ? { estimated: true as const } : {}),
    minerals: a.minerals.length ? a.minerals : b.minerals,
    allergens: [...new Set([...a.allergens, ...b.allergens])],
    notes,
  };
}

type Macros = Pick<LabelNutrition, "carbs_g" | "protein_g" | "fat_g">;
const macroKcal = (m: Macros) => m.carbs_g * 4 + m.protein_g * 4 + m.fat_g * 9;
/** 열량은 있는데 탄단지가 모두 비었는지 */
export const lacksMacros = (n: LabelNutrition) => n.calories > 0 && macroKcal(n) === 0;

/** 탄단지 추정에 쓸 음식 분석 입력. 띄어쓰기는 음식 구분으로 읽히므로 없앰 */
export function estimateText(name: string, dish: string, size: number, unit: SizeUnit): string {
  const flat = (s: string) => s.replace(/[\s()]+/g, "");
  const [n, d] = [flat(name), flat(dish)];
  return `${n && d && !n.includes(d) ? `${n}(${d})` : n || d}${size}${unit}`;
}

/** 비슷한 음식의 탄단지 비율을 라벨 열량에 맞춤. 열량·당류·나트륨은 라벨 값 그대로. 쓸 수 없으면 null */
export function fillMacros(n: LabelNutrition, like: Macros): LabelNutrition | null {
  const kcal = macroKcal(like);
  if (!(kcal > 0)) return null;
  const r1 = (v: number) => Math.round(((v * n.calories) / kcal) * 10) / 10;
  return { ...n, carbs_g: r1(like.carbs_g), protein_g: r1(like.protein_g), fat_g: r1(like.fat_g) };
}

export const MAX_SIZE = 5000;
export const validSize = (n: number) => Number.isFinite(n) && n >= 1 && n <= MAX_SIZE;

/** 식약처 1일 영양성분 기준치 (라벨의 % 계산에 쓰는 값) */
export const DAILY = { sodium_mg: 2000, sugar_g: 100 } as const;
export const dailyPct = (k: keyof typeof DAILY, v: number) => Math.round((v / DAILY[k]) * 100);

/** basis만큼의 값 → amount만큼의 값 */
export function scaleNutrition(n: LabelNutrition, basis: number, amount: number): LabelNutrition {
  const k = amount / basis;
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

/** 먹은 양의 식사 기록. 물·0kcal 음료처럼 영양값이 없으면 null (음료는 마신 양만 따로 기록) */
export function productItem(p: Product, amount: number): FoodItem | null {
  const n = p.nutrition && scaleNutrition(p.nutrition, p.size, amount);
  if (!n || (p.kind !== "food" && !(n.calories > 0 || n.carbs_g > 0 || n.protein_g > 0 || n.fat_g > 0))) return null;
  const food = p.kind === "food";
  return {
    name: p.name,
    original: food ? `${p.name} (라벨)` : `${p.name} ${amount}mL`,
    quantity: amount,
    unit: p.unit,
    grams: amount,
    calories: n.calories,
    carbs_g: n.carbs_g,
    protein_g: n.protein_g,
    fat_g: n.fat_g,
    source: { type: "label", ...(food ? { food: true as const } : {}), ...(p.estimated ? { estimated: true as const } : {}) },
  };
}
