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

export type GoalResult = {
  eer: number; // 에너지필요추정량 (유지 칼로리)
  goal: number; // 목표 반영, 10kcal 단위
  floored: boolean; // 최저선에 걸려 올렸는지
  bmi: number;
  macros: MacroRange;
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
// 비율은 공통(AMDR), 개인별로 다른 건 단백질 최소량과 감량/유지/증량
export const targetsSchema = z.object({
  proteinMinG: z.number().min(0).max(400),
  aim: z.enum(["lose", "keep", "gain"]).optional(),
});
export type Targets = z.infer<typeof targetsSchema>;

// 체중을 모를 때 단백질 최소 기준 (기존 앱 규칙)
export const DEFAULT_PROTEIN_MIN = 60;

/** 단백질 최소 = 체중 1kg당 1g, 단 목표 칼로리의 10~20% 범위 안으로 */
export function targetsFor(goal: number, profile: Profile | null): Targets {
  if (!profile) return { proteinMinG: DEFAULT_PROTEIN_MIN };
  const [lo, hi] = macroRange(goal).protein;
  return { proteinMinG: Math.min(hi, Math.max(lo, Math.round(profile.weightKg))), aim: profile.aim };
}

/** 프롬프트용 한 줄 요약 */
export function targetsText(goal: number, t: Targets) {
  const m = macroRange(goal);
  const aim = t.aim ? ` · 목표: ${AIMS[t.aim].label}` : "";
  return `탄단지 목표(한국인 영양소 섭취기준 에너지적정비율): 탄수화물 ${m.carbs[0]}~${m.carbs[1]}g(${AMDR.carbs[0]}~${AMDR.carbs[1]}%) · 단백질 최소 ${t.proteinMinG}g, 최대 ${m.protein[1]}g(${AMDR.protein[0]}~${AMDR.protein[1]}%) · 지방 ${m.fat[0]}~${m.fat[1]}g(${AMDR.fat[0]}~${AMDR.fat[1]}%)${aim}`;
}
