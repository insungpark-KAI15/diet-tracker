import type { FoodItem, ParseCheck } from "./schema";

// 편집 중인 음식 한 줄.
// per: 1단위당 값 — 수량을 0으로 지웠다가 다시 입력해도 영양값이 복구됨
// warn: 재분석 후에도 남은 영양정보 문제 (사용자 확인 필요)
export const SCALED = ["grams", "calories", "carbs_g", "protein_g", "fat_g"] as const;
export type Scaled = (typeof SCALED)[number];
export type DraftItem = FoodItem & { per: Record<Scaled, number>; warn?: string };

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
  return toDraft({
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
  return items.map((it) => withQuantity(it, Math.round(((it.quantity * from) / to) * 100) / 100));
}

export function withNutrient(it: DraftItem, k: Scaled, v: number): DraftItem {
  const source = k === "grams" ? it.source : undefined;
  return { ...it, [k]: v, source, per: it.quantity > 0 ? { ...it.per, [k]: v / it.quantity } : it.per };
}
