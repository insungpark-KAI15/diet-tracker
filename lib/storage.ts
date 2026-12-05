import type { MealEntry } from "./schema";

const ENTRIES_KEY = "diet-tracker:entries";
const GOAL_KEY = "diet-tracker:goal";

export function loadEntries(): MealEntry[] {
  try {
    return JSON.parse(localStorage.getItem(ENTRIES_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function saveEntries(entries: MealEntry[]) {
  localStorage.setItem(ENTRIES_KEY, JSON.stringify(entries));
}

export function loadGoal(): number {
  const v = Number(localStorage.getItem(GOAL_KEY));
  return v > 0 ? v : 2000;
}

export function saveGoal(goal: number) {
  localStorage.setItem(GOAL_KEY, String(goal));
}

export function todayStr(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
