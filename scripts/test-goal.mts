// 목표 칼로리 계산 단위 테스트 (API 호출 없음)
// 실행: npx tsx scripts/test-goal.mts
import assert from "node:assert/strict";
import { calcGoal, eer, macroRange, profileError, type Profile } from "../lib/goal";

const near = (a: number, b: number, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

// 공식 손계산: 남 30세 175cm 70kg 저활동(1.11)
// 662 − 9.53×30 + 1.11×(15.91×70 + 539.6×1.75) = 662 − 285.9 + 1.11×(1113.7 + 944.3) = 2660.48
near(eer({ sex: "male", age: 30, heightCm: 175, weightKg: 70, activity: 1 }), 2660.48);
// 여 30세 160cm 55kg 비활동(1.0): 354 − 207.3 + 514.8 + 1161.6 = 1823.1
near(eer({ sex: "female", age: 30, heightCm: 160, weightKg: 55, activity: 0 }), 1823.1);
// 여 매우 활동적 1.45
near(eer({ sex: "female", age: 30, heightCm: 160, weightKg: 55, activity: 3 }), 354 - 207.3 + 1.45 * (514.8 + 1161.6));

const base: Profile = { sex: "male", age: 30, heightCm: 175, weightKg: 70, activity: 1, aim: "keep" };
const keep = calcGoal(base)!;
assert.equal(keep.eer, 2660);
assert.equal(keep.goal, 2660);
assert.equal(keep.floored, false);
assert.equal(keep.bmi, 22.9);
assert.equal(calcGoal({ ...base, aim: "lose" })!.goal, 2160);
assert.equal(calcGoal({ ...base, aim: "gain" })!.goal, 2960);

// 감량 최저선: 여 70세 150cm 42kg 비활동 → EER ≈ 1366, −500 하면 866 → 1200에서 멈춤
const small = calcGoal({ sex: "female", age: 70, heightCm: 150, weightKg: 42, activity: 0, aim: "lose" })!;
assert.ok(small.eer > 1200 && small.eer < 1500, String(small.eer));
assert.equal(small.goal, 1200);
assert.equal(small.floored, true);
// 유지 칼로리가 최저선보다 낮으면 감량해도 유지 칼로리 (더 깎지 않음)
const tiny = calcGoal({ sex: "female", age: 90, heightCm: 140, weightKg: 32, activity: 0, aim: "lose" })!;
assert.ok(tiny.eer < 1200, String(tiny.eer));
assert.equal(tiny.goal, Math.round(tiny.eer / 10) * 10);
assert.equal(tiny.floored, true);

// 탄단지 범위 (2025 KDRIs): 2000kcal → 탄 250–325g, 단 50–100g, 지 33–67g
assert.deepEqual(macroRange(2000), { carbs: [250, 325], protein: [50, 100], fat: [33, 67] });
assert.deepEqual(keep.macros, macroRange(2660));

// 입력 검증
assert.match(profileError({ ...base, age: 17 })!, /19세/);
assert.match(profileError({ ...base, heightCm: 1.75 })!, /키/);
assert.match(profileError({ ...base, weightKg: 0 })!, /몸무게/);
assert.equal(profileError({ ...base, age: NaN }) !== null, true);
assert.equal(calcGoal({ ...base, age: 15 }), null);
assert.equal(profileError(base), null);

console.log("test-goal: all passed");

// ── AI 코치·내일 식단에 넘기는 개인 목표
import { AMDR, macroTarget, targetsFor, targetsSchema, targetsText, type Activity } from "../lib/goal";
import { checkPlanKeyed, planTotal } from "../lib/planGraph";
import type { PlanMeal, PlanResult } from "../lib/schema";

assert.deepEqual(targetsFor(2000, null), { proteinMinG: 60 }); // 프로필 없으면 기존 기준
assert.deepEqual(targetsFor(2160, base), { proteinMinG: 70, aim: "keep", pct: { carbs: 60, protein: 13, fat: 27 } }); // 체중 1g/kg
// 20% 상한에 걸려도 최소와 최대가 겹치지 않음 (맞출 수 있는 목표)
const capped = targetsFor(1200, { ...base, weightKg: 75, aim: "lose" });
assert.deepEqual([capped.pct?.protein, capped.proteinMinG], [20, 54]);

// 개인 기준: 같은 2000kcal라도 몸과 생활에 따라 다름
const t = (o: Partial<Profile>, kcal = 2000) => macroTarget(kcal, { ...base, ...o });
assert.deepEqual([t({}).perKg, t({ age: 70 }).perKg, t({ aim: "lose" }).perKg, t({ activity: 2 }).perKg, t({ activity: 3, age: 70 }).perKg], [1, 1.2, 1.2, 1.2, 1.4]);
assert.deepEqual(t({}).pct, { carbs: 60, protein: 14, fat: 26 });
assert.deepEqual(t({ activity: 3 }).pct, { carbs: 55, protein: 20, fat: 25 });
// 비만이면 BMI 25 체중(175cm → 76.6kg)으로 계산
assert.equal(t({ weightKg: 130 }).pct.protein, t({ weightKg: 76.5625 }).pct.protein);
assert.match(t({ weightKg: 130 }).reasons.join(), /77kg/);
// 어떤 사람이어도 합이 100%이고 적정 범위 안이며 API 형식에 맞음
for (const sex of ["male", "female"] as const)
  for (const age of [19, 40, 65, 100])
    for (const heightCm of [120, 165, 230])
      for (const weightKg of [30, 60, 250])
        for (const activity of [0, 1, 2, 3] as Activity[])
          for (const aim of ["lose", "keep", "gain"] as const) {
            const p: Profile = { sex, age, heightCm, weightKg, activity, aim };
            const g = calcGoal(p)!;
            const pct = g.target.pct;
            assert.equal(pct.carbs + pct.protein + pct.fat, 100);
            for (const k of ["carbs", "protein", "fat"] as const) assert.ok(pct[k] >= AMDR[k][0] && pct[k] <= AMDR[k][1], JSON.stringify([p, pct]));
            const tg = targetsFor(g.goal, p);
            targetsSchema.parse(tg);
            assert.ok(tg.proteinMinG < macroRange(g.goal).protein[1]);
          }
assert.match(targetsText(2000, targetsFor(2000, base)), /맞춘 기준.*탄수화물 60% · 단백질 14% · 지방 26%/);
assert.match(targetsText(2000, { proteinMinG: 70, aim: "lose" }), /탄수화물 250~325g.*단백질 최소 70g, 최대 100g.*지방 33~67g.*감량/);

// 내일 식단 검사: 비율은 에너지적정비율, 단백질 최소는 개인값
const meal = (kcal: number, c: number, p: number, f: number): PlanMeal => ({
  meal: "점심",
  menu: "x",
  items: [],
  calories: kcal,
  carbs_g: (kcal * c) / 400,
  protein_g: (kcal * p) / 400,
  fat_g: (kcal * f) / 900,
  fiber_g: 30,
  sodium_mg: 700,
  sugar_g: 10,
  tip: "",
});
const day = (c: number, p: number, f: number): PlanResult => ({
  focus: "",
  meals: (["아침", "점심", "저녁"] as const).map((m) => ({ ...meal(2000 / 3, c, p, f), meal: m })),
});
const keys = (pl: PlanResult, t?: Parameters<typeof checkPlanKeyed>[3]) =>
  checkPlanKeyed(pl, planTotal(pl), 2000, t).map((i) => i.key);
assert.deepEqual(keys(day(55, 18, 27)), []); // 탄 55 · 단 18(90g) · 지 27
assert.deepEqual(keys(day(64, 13, 23)), []); // 예전 규칙(탄 ≤60%, 단 ≥15%)이면 걸렸지만 기준 안
assert.deepEqual(keys(day(45, 25, 30)), ["carbs_ratio", "protein_ratio"]);
assert.deepEqual(keys(day(55, 13, 32)), ["fat_ratio"]); // 단 13% = 65g ≥ 60g
assert.deepEqual(keys(day(55, 13, 32), { proteinMinG: 80 }), ["protein", "fat_ratio"]); // 개인 최소 80g

console.log("test-goal (targets): all passed");
