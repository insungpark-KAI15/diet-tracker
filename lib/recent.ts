import type { FoodItem, MealEntry } from "./schema";

/*
 * 자주 먹은 음식: 저장된 기록에서 최근 N일 동안 먹은 횟수가 많은 음식.
 * 누르면 가장 최근에 기록한 양·영양값 그대로 추가합니다 (AI 호출 없음).
 */
export type FrequentFood = { name: string; count: number; last: number; item: FoodItem };

export function frequentFoods(
  entries: MealEntry[],
  { from = "", limit = 8 }: { from?: string; limit?: number } = {},
): FrequentFood[] {
  const map = new Map<string, FrequentFood>();
  for (const e of entries) {
    if (from && e.date < from) continue;
    const at = e.updatedAt ?? e.createdAt;
    for (const it of e.items) {
      const name = it.name.trim();
      if (!name || it.calories < 0) continue;
      const prev = map.get(name);
      if (!prev) map.set(name, { name, count: 1, last: at, item: it });
      else {
        prev.count++;
        if (at >= prev.last) {
          prev.last = at;
          prev.item = it;
        }
      }
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.last - a.last).slice(0, limit);
}
