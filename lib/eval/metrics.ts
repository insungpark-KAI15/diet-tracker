import type { FoodItem } from "../schema";

/*
 * 음식 분석 평가 채점 (API 호출 없음, 순수 함수)
 * 정답 항목과 분석 결과를 입력 토큰으로 짝짓고, 칼로리 오차·DB 매칭 정확도를 계산합니다.
 */

export type Truth = {
  token: string; // 입력에 들어 있는 낱말. 결과 항목의 original/name과 짝짓는 데 씀
  aliases?: string[]; // 짝짓기에 함께 쓸 다른 이름 (사진 평가: "공기밥" ↔ "쌀밥")
  food: string; // 정답 DB 항목 이름
  accept?: string[]; // 같은 음식의 다른 DB 이름 (함께 정답 처리)
  grams: number;
  calories: number;
  protein_g: number; // 모르면 NaN → 단백질 오차 집계에서 빠짐
};

export type ItemScore = {
  token: string;
  food: string;
  truthKcal: number;
  predKcal: number | null; // 짝이 없으면(누락) null
  ape: number; // 칼로리 절대 백분율 오차. 누락이면 1(100%)
  truthGrams: number;
  predGrams: number | null;
  proteinErr: number | null; // 단백질 절대 오차(g)
  source: "db" | "ai" | "missing";
  dbName?: string;
  dbCorrect: boolean | null; // DB 근거일 때만: 정답 항목을 골랐는지
};

const norm = (s: string) => s.replace(/\s+/g, "");

/** 정답 항목마다 결과 항목 하나를 짝지음. 원문(original)에 토큰이 들어 있으면 우선, 다음은 이름 */
export function align(truths: Pick<Truth, "token" | "aliases">[], items: Pick<FoodItem, "name" | "original">[]) {
  const used = new Set<number>();
  return truths.map((t) => {
    const toks = [t.token, ...(t.aliases ?? [])].map(norm).filter(Boolean);
    const tests = [
      (it: (typeof items)[number]) => toks.some((tok) => norm(it.original) === tok),
      (it: (typeof items)[number]) => toks.some((tok) => norm(it.original).includes(tok)),
      (it: (typeof items)[number]) =>
        toks.some((tok) => norm(it.name).includes(tok) || (norm(it.name) !== "" && tok.includes(norm(it.name)))),
    ];
    for (const test of tests) {
      const j = items.findIndex((it, k) => !used.has(k) && test(it));
      if (j >= 0) {
        used.add(j);
        return j;
      }
    }
    return -1;
  });
}

export function scoreCase(truths: Truth[], items: FoodItem[]): { items: ItemScore[]; extra: number } {
  const pairs = align(truths, items);
  const scores = truths.map((t, i): ItemScore => {
    const it = pairs[i] >= 0 ? items[pairs[i]] : undefined;
    if (!it) {
      return {
        token: t.token,
        food: t.food,
        truthKcal: t.calories,
        predKcal: null,
        ape: 1,
        truthGrams: t.grams,
        predGrams: null,
        proteinErr: null,
        source: "missing",
        dbCorrect: null,
      };
    }
    const db = it.source?.type === "db" ? it.source : undefined;
    return {
      token: t.token,
      food: t.food,
      truthKcal: t.calories,
      predKcal: it.calories,
      ape: t.calories > 0 ? Math.abs(it.calories - t.calories) / t.calories : it.calories > 0 ? 1 : 0,
      truthGrams: t.grams,
      predGrams: it.grams,
      proteinErr: Math.abs(it.protein_g - t.protein_g),
      source: db ? "db" : "ai",
      dbName: db?.name,
      dbCorrect: db ? db.name === t.food || (t.accept ?? []).includes(db.name) : null,
    };
  });
  return { items: scores, extra: items.length - pairs.filter((p) => p >= 0).length };
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (x: number) => Math.round(x * 1000) / 10;

export type Summary = {
  items: number;
  missing: number;
  extra: number;
  mape: number; // %
  medianApe: number; // %
  within10: number; // %
  within20: number; // %
  gramsMape: number; // 중량 오차 %
  proteinMae: number; // g
  dbRate: number; // DB 근거 비율 %
  dbAccuracy: number | null; // DB 근거 중 정답 항목 비율 %
};

export function summarize(scores: ItemScore[], extra = 0): Summary {
  const found = scores.filter((s) => s.source !== "missing");
  const db = found.filter((s) => s.source === "db");
  return {
    items: scores.length,
    missing: scores.length - found.length,
    extra,
    mape: pct(mean(scores.map((s) => s.ape))),
    medianApe: pct(median(scores.map((s) => s.ape))),
    within10: pct(mean(scores.map((s) => (s.ape <= 0.1 ? 1 : 0)))),
    within20: pct(mean(scores.map((s) => (s.ape <= 0.2 ? 1 : 0)))),
    gramsMape: pct(mean(found.map((s) => Math.abs((s.predGrams ?? 0) - s.truthGrams) / s.truthGrams))),
    proteinMae: Math.round(mean(found.map((s) => s.proteinErr ?? NaN).filter((x) => Number.isFinite(x))) * 10) / 10,
    dbRate: pct(found.length ? db.length / found.length : 0),
    dbAccuracy: db.length ? pct(db.filter((s) => s.dbCorrect).length / db.length) : null,
  };
}
