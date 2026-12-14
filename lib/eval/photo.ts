import type { FoodItem } from "../schema";
import { scoreCase, summarize, type ItemScore, type Summary, type Truth } from "./metrics";

/*
 * 사진 입력 평가 (API 호출 없음, 순수 함수)
 * 정답: 사진 속 음식별 실제 중량(주방 저울) + 칼로리(직접 값 또는 식약처 DB × 중량)
 * 사진은 한 상 전체 기준 — 분석 결과도 사람 수로 나누기 전 값과 비교
 */

export type PhotoExpect = {
  token: string; // 음식 이름 (결과 항목 name과 짝지음)
  aliases?: string[]; // 다른 이름 ("공기밥" ↔ "쌀밥")
  grams: number; // 실제 중량
  food?: string; // 정답 식약처 DB 항목 이름 (있으면 칼로리 계산·DB 매칭 정확도에 씀)
  accept?: string[];
  calories?: number; // 직접 아는 칼로리 (영양성분표·라벨). 있으면 DB 계산보다 우선
  protein_g?: number;
};

export type PhotoCase = {
  id: string;
  image: string; // 케이스 파일 기준 상대 경로
  source: "self" | "aihub"; // aihub: 해외 API 전송 불가 → 평가 스크립트가 실행을 거부함
  people?: number; // 실제 인원 (상차림 인원 추정 평가)
  note?: string;
  expect: PhotoExpect[];
};

type Nutri = { calories: number; protein_g: number };
export type FoodLookup = (food: string, grams: number) => Nutri | null;

/** 정답 항목 → 채점용 Truth. 칼로리를 정할 수 없으면 오류 */
export function photoTruths(c: PhotoCase, lookup: FoodLookup): Truth[] {
  return c.expect.map((e) => {
    const db = e.food ? lookup(e.food, e.grams) : null;
    if (e.food && !db) throw new Error(`${c.id}: DB에 '${e.food}' 항목이 없습니다.`);
    const calories = e.calories ?? db?.calories;
    if (calories === undefined) throw new Error(`${c.id}: '${e.token}'에 calories나 food 중 하나가 필요합니다.`);
    return {
      token: e.token,
      aliases: e.aliases,
      food: e.food ?? "",
      accept: e.accept,
      grams: e.grams,
      calories: Math.round(calories),
      protein_g: e.protein_g ?? db?.protein_g ?? NaN,
    };
  });
}

export type PhotoScore = {
  items: ItemScore[];
  extra: number;
  truthTotal: number; // 한 상 전체 정답 칼로리
  predTotal: number; // 분석 결과 전체 칼로리 (초과 항목 포함)
  totalApe: number;
  people: { truth: number; pred: number } | null;
};

export function scorePhoto(c: PhotoCase, truths: Truth[], items: FoodItem[], predPeople: number): PhotoScore {
  const s = scoreCase(truths, items);
  // DB 정답 이름을 안 적은 항목은 매칭 정확도에서 뺌
  const scored = s.items.map((it, i) => (truths[i].food ? it : { ...it, dbCorrect: null }));
  const truthTotal = truths.reduce((a, t) => a + t.calories, 0);
  const predTotal = Math.round(items.reduce((a, it) => a + it.calories, 0));
  return {
    items: scored,
    extra: s.extra,
    truthTotal,
    predTotal,
    totalApe: truthTotal > 0 ? Math.abs(predTotal - truthTotal) / truthTotal : predTotal > 0 ? 1 : 0,
    people: c.people ? { truth: c.people, pred: predPeople } : null,
  };
}

const pct = (x: number) => Math.round(x * 1000) / 10;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export type PhotoSummary = {
  cases: number;
  totalMape: number; // 한 상 칼로리 평균 오차 %
  totalWithin20: number; // %
  peopleCases: number;
  peopleAccuracy: number | null; // 인원 정확히 맞춘 비율 %
  item: Summary; // 음식별 (기존 지표)
};

export function summarizePhotos(scores: PhotoScore[]): PhotoSummary {
  const ppl = scores.flatMap((s) => (s.people ? [s.people] : []));
  return {
    cases: scores.length,
    totalMape: pct(mean(scores.map((s) => s.totalApe))),
    totalWithin20: pct(mean(scores.map((s) => (s.totalApe <= 0.2 ? 1 : 0)))),
    peopleCases: ppl.length,
    peopleAccuracy: ppl.length ? pct(ppl.filter((p) => p.truth === p.pred).length / ppl.length) : null,
    item: summarize(
      scores.flatMap((s) => s.items),
      scores.reduce((a, s) => a + s.extra, 0),
    ),
  };
}

const IMAGE_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;

/** 폴더의 사진 중 아직 케이스가 없는 것에 빈 케이스를 만들어 줌 (--init) */
export function skeletonCases(files: string[], existing: PhotoCase[]): PhotoCase[] {
  const have = new Set(existing.map((c) => c.image));
  const added = files
    .filter((f) => IMAGE_EXT.test(f) && !have.has(f))
    .sort()
    .map((f): PhotoCase => ({
      id: f.replace(IMAGE_EXT, ""),
      image: f,
      source: "self",
      people: 1,
      expect: [{ token: "", grams: 0, food: "" }],
    }));
  return [...existing, ...added];
}

/** 정답을 다 채웠는지 (빈 이름·0g 남아 있으면 그 케이스는 건너뜀) */
export const isFilled = (c: PhotoCase) => c.expect.length > 0 && c.expect.every((e) => e.token.trim() && e.grams > 0);
