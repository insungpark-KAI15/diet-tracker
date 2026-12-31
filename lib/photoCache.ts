// 똑같은 사진(과 메모)을 다시 넣으면 앞서 분석한 결과를 그대로 씀. 이 기기의 브라우저에만 저장하고 사진 자체는 저장하지 않음
import type { FoodItem, ParseCheck } from "./schema";

export type ParseAnswer = { items: FoodItem[]; people?: number; person?: boolean; check?: ParseCheck };
type Saved = { key: string; at: number; answer: ParseAnswer };

const STORE = "diet-photo-results-v1"; // 분석 방식이 크게 바뀌면 숫자를 올려 예전 결과를 버림
const MAX = 30;
const DAYS = 30;

export async function photoKey(photo: string, memo: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${memo.trim()}\n${photo}`));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function read(): Saved[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) ?? "[]") as Saved[];
    return Array.isArray(list) ? list.filter((s) => Date.now() - s.at < DAYS * 86_400_000) : [];
  } catch {
    return [];
  }
}

export const cachedAnswer = (key: string) => read().find((s) => s.key === key)?.answer;

export function rememberAnswer(key: string, answer: ParseAnswer) {
  try {
    const rest = read().filter((s) => s.key !== key);
    localStorage.setItem(STORE, JSON.stringify([{ key, at: Date.now(), answer }, ...rest].slice(0, MAX)));
  } catch {
    // 저장 공간이 없으면 다음에 다시 분석할 뿐임
  }
}
