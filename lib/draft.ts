import type { FoodItem, ParseCheck } from "./schema";

// 편집 중인 음식 한 줄.
// per: 1단위당 값 — 수량을 0으로 지웠다가 다시 입력해도 영양값이 복구됨
// warn: 재분석 후에도 남은 영양정보 문제 (사용자 확인 필요)
export const SCALED = ["grams", "calories", "carbs_g", "protein_g", "fat_g"] as const;
export type Scaled = (typeof SCALED)[number];
// keep: 직접 입력·자주 먹은 음식으로 넣은 줄. 다시 분석해도 지우지 않고, 상차림 인원 나누기에서도 제외
export type DraftItem = FoodItem & { per: Record<Scaled, number>; warn?: string; keep?: boolean };

export function toDraft(it: FoodItem, warn?: string): DraftItem {
  const q = it.quantity > 0 ? it.quantity : 1;
  return {
    ...it,
    warn,
    quantity: q,
    per: Object.fromEntries(SCALED.map((k) => [k, it[k] / q])) as Record<Scaled, number>,
  };
}

export function toItem(d: DraftItem): FoodItem {
  const it: Partial<DraftItem> = { ...d };
  delete it.per;
  delete it.warn;
  delete it.keep;
  return it as FoodItem;
}

// /api/parse 결과 → 편집용 목록 (남은 문제는 해당 항목에 warn으로 표시)
export function draftsFromParse(items: FoodItem[], check?: ParseCheck): DraftItem[] {
  const left = check?.issues ?? [];
  return items.map((it) =>
    toDraft(
      it,
      left
        .filter((x) => x.item === it.name)
        .map((x) => x.message)
        .join("\n") || undefined,
    ),
  );
}

// 직접 입력용 빈 줄
export function emptyDraft(): DraftItem {
  return keepDraft({
    name: "",
    original: "직접 입력",
    quantity: 1,
    unit: "개",
    grams: 0,
    calories: 0,
    carbs_g: 0,
    protein_g: 0,
    fat_g: 0,
  });
}

// 분석 결과가 아닌 줄 (직접 입력, 자주 먹은 음식)
export function keepDraft(it: FoodItem): DraftItem {
  return { ...toDraft(it), keep: true };
}

export function withQuantity(it: DraftItem, q: number): DraftItem {
  return {
    ...it,
    quantity: q,
    ...(Object.fromEntries(SCALED.map((k) => [k, it.per[k] * q])) as Record<Scaled, number>),
  };
}

// 영양값을 직접 고치면 더 이상 DB·AI 값이 아니므로 출처를 지움 (중량만 고치면 유지)
// 여러 명 상차림: 인원을 from → to로 바꿀 때 모든 줄의 수량을 from/to 배로 (직접 고친 값도 비율대로 유지)
export function reshare(items: DraftItem[], from: number, to: number): DraftItem[] {
  if (from === to || to < 1) return items;
  return items.map((it) => (it.keep ? it : withQuantity(it, Math.round(((it.quantity * from) / to) * 100) / 100)));
}

export function withNutrient(it: DraftItem, k: Scaled, v: number): DraftItem {
  const source = k === "grams" ? it.source : undefined;
  return { ...it, [k]: v, source, per: it.quantity > 0 ? { ...it.per, [k]: v / it.quantity } : it.per };
}

// ── 분량 단위 바꾸기: 지금 단위 / 식약처 1인분 / 100g / g. 먹은 양(총 중량·영양값)은 그대로 두고 수량만 환산
export type UnitOption = { unit: string; grams: number; label: string };

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export function unitOptions(it: DraftItem): UnitOption[] {
  const cur = it.per.grams;
  if (!(cur > 0)) return [];
  const opts: UnitOption[] = [{ unit: it.unit, grams: cur, label: `${it.unit} (${Math.round(cur)}g)` }];
  const portion = it.source?.type === "db" ? it.source.portion : undefined;
  if (portion && it.unit !== "인분") opts.push({ unit: "인분", grams: portion, label: `1인분 (${portion}g)` });
  if (it.unit !== "100g") opts.push({ unit: "100g", grams: 100, label: "100g" });
  if (it.unit !== "g") opts.push({ unit: "g", grams: 1, label: "g" });
  return opts;
}

export function withUnit(it: DraftItem, opt: UnitOption): DraftItem {
  const cur = it.per.grams;
  if (!(cur > 0) || opt.unit === it.unit) return it;
  const ratio = opt.grams / cur;
  const per = Object.fromEntries(SCALED.map((k) => [k, it.per[k] * ratio])) as Record<Scaled, number>;
  const quantity = round(it.grams / opt.grams, opt.grams === 1 ? 0 : 2);
  return {
    ...it,
    unit: opt.unit,
    per,
    quantity,
    ...(Object.fromEntries(SCALED.map((k) => [k, per[k] * quantity])) as Record<Scaled, number>),
  };
}
