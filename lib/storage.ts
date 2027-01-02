import { DEFAULT_PROFILE, type Profile } from "./goal";
import { LEVELS, type ExerciseLog, type Level } from "./exercise";
import type { MealEntry } from "./schema";
import type { Product } from "./product";
import type { WaterLog } from "./water";

const ENTRIES_KEY = "diet-tracker:entries";
const GOAL_KEY = "diet-tracker:goal";
const PROFILE_KEY = "diet-tracker:profile";
const WATER_KEY = "diet-tracker:water";
const PRODUCTS_KEY = "diet-tracker:products";
const WATER_GOAL_KEY = "diet-tracker:water-goal";
const EXERCISE_KEY = "diet-tracker:exercise";
const LEVEL_KEY = "diet-tracker:exercise-level";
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

// 목표 계산에 쓴 신체 정보 (없으면 null → 계산기 기본값)
export function loadProfile(): Profile | null {
  const p = read<Partial<Profile> | null>(PROFILE_KEY, null);
  return p ? { ...DEFAULT_PROFILE, ...p } : null;
}
export const saveProfile = (p: Profile) => write(PROFILE_KEY, p);

export const loadWater = () => read<WaterLog[]>(WATER_KEY, []);
export const saveWater = (logs: WaterLog[]) => write(WATER_KEY, logs);
export const loadProducts = () => read<Product[]>(PRODUCTS_KEY, []);
export const saveProducts = (products: Product[]) => write(PRODUCTS_KEY, products);
/** 직접 정한 물 목표. null이면 나이·성별 기준을 씀 */
export const loadWaterGoal = () => read<number | null>(WATER_GOAL_KEY, null);
export const saveWaterGoal = (ml: number | null) => write(WATER_GOAL_KEY, ml);

export const loadExercise = () => read<ExerciseLog[]>(EXERCISE_KEY, []);
export const saveExercise = (logs: ExerciseLog[]) => write(EXERCISE_KEY, logs);
export function loadLevel(): Level {
  const v = read<string>(LEVEL_KEY, LEVELS[0]);
  return LEVELS.find((l) => l === v) ?? LEVELS[0];
}
export const saveLevel = (level: Level) => write(LEVEL_KEY, level);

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
