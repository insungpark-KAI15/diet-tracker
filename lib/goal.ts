// 목표 칼로리 자동 계산 — 한국인 영양소 섭취기준(KDRIs) 에너지필요추정량(EER)
//
// EER = α + β×연령 + PA×(γ×체중kg + δ×신장m)   (성인 19세 이상)
// 상수·계수: 2020 KDRIs (IOM 공식 채택)
//   출처: 2020 한국인 에너지필요추정량 설정 및 앞으로의 과제, J Nutr Health 2021;54(6):573 (Table 1, 2)
// 탄단지 비율: 2025 KDRIs 에너지적정비율 — 탄수화물 50–65%, 단백질 10–20%, 지방 15–30%

import { z } from "zod";

export type Sex = "male" | "female";
export type Activity = 0 | 1 | 2 | 3; // 비활동적, 저활동적, 활동적, 매우 활동적
export type Aim = "lose" | "keep" | "gain";

export type Profile = {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: Activity;
  aim: Aim;
};

const EER_COEF: Record<Sex, { a: number; b: number; w: number; h: number; pa: readonly number[] }> = {
  male: { a: 662, b: -9.53, w: 15.91, h: 539.6, pa: [1.0, 1.11, 1.25, 1.48] },
  female: { a: 354, b: -6.91, w: 9.36, h: 726, pa: [1.0, 1.12, 1.27, 1.45] },
};

export const ACTIVITIES: { label: string; hint: string }[] = [
  { label: "비활동적", hint: "대부분 앉아서 생활, 운동 거의 안 함" },
  { label: "저활동적", hint: "가벼운 활동, 하루 30~60분 걷기 정도 (한국 성인 대부분)" },
  { label: "활동적", hint: "규칙적인 운동, 하루 1시간 이상 중간 강도" },
  { label: "매우 활동적", hint: "고강도 운동이나 육체노동을 매일" },
];

// 감량 −500kcal ≈ 주 0.5kg, 증량은 체지방 증가를 줄이려 +300kcal
export const AIMS: Record<Aim, { label: string; delta: number }> = {
  lose: { label: "감량", delta: -500 },
  keep: { label: "유지", delta: 0 },
  gain: { label: "증량", delta: 300 },
};

// 감량 시 이 아래로는 내리지 않음 (영양 결핍 위험 — 일반적인 최저 권고선)
export const MIN_GOAL: Record<Sex, number> = { male: 1500, female: 1200 };

export const AMDR = {
  carbs: [50, 65],
  protein: [10, 20],
  fat: [15, 30],
} as const;
const KCAL_PER_G = { carbs: 4, protein: 4, fat: 9 } as const;

export const LIMITS = {
  age: [19, 100],
  heightCm: [120, 230],
  weightKg: [30, 250],
} as const;

export function profileError(p: Profile): string | null {
  if (!(p.age >= LIMITS.age[0])) return "만 19세 이상 성인 기준 공식이에요";
  if (p.age > LIMITS.age[1]) return "나이를 확인해 주세요";
  if (!(p.heightCm >= LIMITS.heightCm[0] && p.heightCm <= LIMITS.heightCm[1])) return "키를 확인해 주세요 (cm)";
  if (!(p.weightKg >= LIMITS.weightKg[0] && p.weightKg <= LIMITS.weightKg[1])) return "몸무게를 확인해 주세요 (kg)";
  return null;
}

export function eer(p: Pick<Profile, "sex" | "age" | "heightCm" | "weightKg" | "activity">): number {
  const c = EER_COEF[p.sex];
  return c.a + c.b * p.age + c.pa[p.activity] * (c.w * p.weightKg + c.h * (p.heightCm / 100));
}

export const bmi = (p: Pick<Profile, "heightCm" | "weightKg">) => p.weightKg / (p.heightCm / 100) ** 2;

export type MacroRange = { carbs: [number, number]; protein: [number, number]; fat: [number, number] };

export function macroRange(kcal: number): MacroRange {
  const g = (k: keyof typeof AMDR) =>
    AMDR[k].map((pct) => Math.round((kcal * pct) / 100 / KCAL_PER_G[k])) as [number, number];
  return { carbs: g("carbs"), protein: g("protein"), fat: g("fat") };
}

// ── 개인별 탄단지 기준: 단백질을 몸에 맞게 먼저 정하고, 나머지를 적정비율 안에서 나눔
// 단백질 g/kg 근거 (화면 출처: app/sources/page.tsx)
//   기본 1.0  한국인 권장섭취량(0.91)보다 조금 여유 있게
//   65세 이상 1.2  PROT-AGE 1.0~1.2 (JAMDA 2013;14:542)
//   감량 1.2  1.2~1.6 (Am J Clin Nutr 2015;101:1320S)
//   활동적 1.2  1.2~2.0 (AND·DC·ACSM, J Acad Nutr Diet 2016;116:501) / 매우 활동적 1.4  1.4~2.0 (ISSN 2017;14:20)
const FAT_PCT = 25; // 적정비율(15~30%) 안에서 앱이 정한 값
const CARBS_PCT_MAX = 60; // 적정비율 끝(65%)에 붙지 않게, 넘는 만큼은 지방으로 (단백질 최소 10%여도 지방 30% 이내)
const FULL_WEIGHT_BMI = 25; // 이보다 무거우면 체지방만큼 단백질이 늘지 않게 이 BMI의 체중으로 계산

export type MacroTarget = {
  pct: { carbs: number; protein: number; fat: number };
  grams: { carbs: number; protein: number; fat: number };
  perKg: number; // 체중 1kg당 단백질 기준
  reasons: string[]; // 왜 이렇게 정했는지 (화면 표시용)
};

export function macroTarget(kcal: number, p: Profile): MacroTarget {
  const needs: [number, string][] = [[1.0, "기본"]];
  if (p.age >= 65) needs.push([1.2, "65세 이상은 근육을 지키려고"]);
  if (p.aim === "lose") needs.push([1.2, "감량 중 근육을 지키려고"]);
  if (p.aim === "gain") needs.push([1.2, "체중을 늘릴 때 근육을 만들려고"]);
  if (p.activity === 2) needs.push([1.2, "규칙적으로 운동해서"]);
  if (p.activity === 3) needs.push([1.4, "운동·활동량이 많아서"]);
  const perKg = Math.max(...needs.map(([n]) => n));
  const why = needs.filter(([n]) => n === perKg).map(([, t]) => t);
  const full = FULL_WEIGHT_BMI * (p.heightCm / 100) ** 2;
  const weight = Math.min(p.weightKg, full);

  const want = weight * perKg;
  const raw = ((want * KCAL_PER_G.protein) / kcal) * 100;
  const protein = Math.min(AMDR.protein[1], Math.max(AMDR.protein[0], Math.round(raw)));
  const fat = Math.max(FAT_PCT, 100 - protein - CARBS_PCT_MAX);
  const pct = { carbs: 100 - protein - fat, protein, fat };
  const g = (k: keyof typeof pct) => Math.round((kcal * pct[k]) / 100 / KCAL_PER_G[k]);

  const reasons = [
    perKg === 1 ? "단백질은 체중 1kg당 1g으로 잡았어요." : `${why.join(", ")} 단백질을 체중 1kg당 ${perKg}g으로 잡았어요.`,
  ];
  if (weight < p.weightKg) reasons.push(`단백질은 체지방을 고려해 BMI ${FULL_WEIGHT_BMI}에 해당하는 체중(${Math.round(full)}kg)으로 계산했어요.`);
  if (raw > AMDR.protein[1] + 0.5) reasons.push(`단백질이 적정 범위를 넘지 않게 ${AMDR.protein[1]}%까지만 잡았어요.`);
  if (raw < AMDR.protein[0] - 0.5) reasons.push(`단백질을 적정 범위의 최소인 ${AMDR.protein[0]}%로 올렸어요.`);
  return { pct, grams: { carbs: g("carbs"), protein: g("protein"), fat: g("fat") }, perKg, reasons };
}

export type GoalResult = {
  eer: number; // 에너지필요추정량 (유지 칼로리)
  goal: number; // 목표 반영, 10kcal 단위
  floored: boolean; // 최저선에 걸려 올렸는지
  bmi: number;
  macros: MacroRange; // 모두에게 같은 적정 범위
  target: MacroTarget; // 이 사람의 기준
};

export function calcGoal(p: Profile): GoalResult | null {
  if (profileError(p)) return null;
  const e = eer(p);
  const raw = e + AIMS[p.aim].delta;
  // 감량은 최저선까지만 (유지 칼로리 자체가 최저선보다 낮으면 유지 칼로리)
  const floor = p.aim === "lose" ? Math.min(e, MIN_GOAL[p.sex]) : 0;
  const capped = Math.max(raw, floor);
  const goal = Math.round(capped / 10) * 10;
  return {
    eer: Math.round(e),
    goal,
    floored: capped > raw,
    bmi: Math.round(bmi(p) * 10) / 10,
    macros: macroRange(goal),
    target: macroTarget(goal, p),
  };
}

export const DEFAULT_PROFILE: Profile = {
  sex: "female",
  age: 30,
  heightCm: 160,
  weightKg: 55,
  activity: 1,
  aim: "keep",
};

// ── AI 코치·내일 식단에 넘기는 개인 목표
// 허용 범위는 공통(AMDR), 개인별로 다른 건 탄단지 기준 비율, 단백질 최소량, 감량/유지/증량
export const targetsSchema = z.object({
  proteinMinG: z.number().min(0).max(400),
  aim: z.enum(["lose", "keep", "gain"]).optional(),
  pct: z.object({ carbs: z.number().min(50).max(65), protein: z.number().min(10).max(20), fat: z.number().min(15).max(30) }).optional(),
});
export type Targets = z.infer<typeof targetsSchema>;

// 체중을 모를 때 단백질 최소 기준 (기존 앱 규칙)
export const DEFAULT_PROTEIN_MIN = 60;

/** 단백질 최소는 개인 기준량. 단, 상한(20%)과 겹쳐 맞출 수 없는 목표가 되지 않게 상한의 90%까지만 */
export function targetsFor(goal: number, profile: Profile | null): Targets {
  if (!profile) return { proteinMinG: DEFAULT_PROTEIN_MIN };
  const t = macroTarget(goal, profile);
  return { proteinMinG: Math.min(t.grams.protein, Math.round(macroRange(goal).protein[1] * 0.9)), aim: profile.aim, pct: t.pct };
}

/** 프롬프트용 한 줄 요약 */
export function targetsText(goal: number, t: Targets) {
  const m = macroRange(goal);
  const own = t.pct ? ` · 이 사용자에게 맞춘 기준(신체 정보로 계산, 이 비율에 가깝게): 탄수화물 ${t.pct.carbs}% · 단백질 ${t.pct.protein}% · 지방 ${t.pct.fat}%` : "";
  const aim = t.aim ? ` · 목표: ${AIMS[t.aim].label}` : "";
  return `탄단지 목표(한국인 영양소 섭취기준 에너지적정비율): 탄수화물 ${m.carbs[0]}~${m.carbs[1]}g(${AMDR.carbs[0]}~${AMDR.carbs[1]}%) · 단백질 최소 ${t.proteinMinG}g, 최대 ${m.protein[1]}g(${AMDR.protein[0]}~${AMDR.protein[1]}%) · 지방 ${m.fat[0]}~${m.fat[1]}g(${AMDR.fat[0]}~${AMDR.fat[1]}%)${own}${aim}`;
}
