import type { MealEntry } from "./schema";

const ENTRIES_KEY = "diet-tracker:entries";
const GOAL_KEY = "diet-tracker:goal";
// AI 결과는 종류별·날짜별로 캐시
const AI_KEYS = { coach: "diet-tracker:coach", plan: "diet-tracker:plan" } as const;
export type AiKind = keyof typeof AI_KEYS;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 공간 부족 등 — 화면 상태는 유지
  }
}

export const loadEntries = () => read<MealEntry[]>(ENTRIES_KEY, []);
export const saveEntries = (entries: MealEntry[]) => write(ENTRIES_KEY, entries);

export function loadGoal(): number {
  const v = Number(read<number>(GOAL_KEY, 2000));
  return v > 0 ? v : 2000;
}
export const saveGoal = (goal: number) => write(GOAL_KEY, goal);

// sig가 달라지면(기록/목표 변경) 다시 받아야 함
export type CachedAi<T> = { sig: string; result: T; at: number };
export const loadAi = <T>(kind: AiKind, date: string) =>
  read<Record<string, CachedAi<T>>>(AI_KEYS[kind], {})[date] ?? null;
export function saveAi<T>(kind: AiKind, date: string, value: CachedAi<T>) {
  write(AI_KEYS[kind], { ...read<Record<string, CachedAi<T>>>(AI_KEYS[kind], {}), [date]: value });
}

export function todayStr(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  return todayStr(new Date(y, m - 1, d + n));
}

export function weekday(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return "일월화수목금토"[new Date(y, m - 1, d).getDay()];
}
