"use client";

import { useState } from "react";
import type { Targets } from "@/lib/goal";
import { postJson } from "@/lib/image";
import { noteError } from "@/lib/inquiry";
import {
  MEALS,
  planTotal,
  toDayMeals,
  type Meal,
  type MealEntry,
  type PlanEvent,
  type PlanResponse,
  type PlanTotal,
  type SwapResponse,
} from "@/lib/schema";
import { addDays, weekday } from "@/lib/storage";
import { readNdjson } from "@/lib/stream";
import { PlanMealRow } from "./PlanMealRow";
import { useCachedAi } from "./useCachedAi";
import { traceText } from "@/lib/traceFormat";

// LangGraph 진행 상황 한 줄
type Step = { text: string; state: "run" | "ok" | "fail" };

export function PlanCard({
  date,
  goal,
  targets,
  dayEntries,
  recentFoods,
}: {
  date: string;
  goal: number;
  targets: Targets;
  dayEntries: MealEntry[];
  recentFoods: string[];
}) {
  const sig = `${goal}|${targets.proteinMinG}|${targets.aim ?? ""}|${targets.pct ? Object.values(targets.pct).join("/") : ""}|${dayEntries.map((e) => `${e.id}:${e.updatedAt ?? 0}`).join(",")}`;
  const { result: plan, stale, loading, error, request, update } = useCachedAi<PlanResponse>(
    "plan",
    "/api/plan",
    date,
    sig,
  );
  const [steps, setSteps] = useState<Step[]>([]);
  const [swapping, setSwapping] = useState<Meal | null>(null);
  const [swapError, setSwapError] = useState<{ meal: Meal; msg: string } | null>(null);

  // 한 끼만 다른 메뉴로 교체 (서버: 제안 → 검증 → 재제안 LangGraph)
  async function swapMeal(meal: Meal, reason: string): Promise<boolean> {
    if (!plan || swapping) return false;
    setSwapping(meal);
    setSwapError(null);
    try {
      const prev = plan.swaps?.[meal];
      const res = await postJson<SwapResponse>("/api/plan/swap", {
        goal,
        meal,
        plan: { focus: plan.focus, meals: plan.meals },
        rejected: prev?.rejected ?? [],
        reason: reason.trim() || undefined,
        recentFoods,
        targets,
      });
      const current = plan.meals.find((m) => m.meal === meal)!;
      update({
        ...plan,
        meals: plan.meals.map((m) => (m.meal === meal ? res.meal : m)),
        total: res.total,
        swapCheck: { meal, issues: [...res.issues, ...res.dayIssues] },
        swaps: {
          ...plan.swaps,
          [meal]: { rejected: [...new Set([...(prev?.rejected ?? []), current.menu])], previous: current },
        },
      });
      return true;
    } catch (e) {
      setSwapError({ meal, msg: e instanceof Error ? e.message : "메뉴를 바꾸지 못했습니다." });
      return false;
    } finally {
      setSwapping(null);
    }
  }

  // 바로 전 메뉴로 되돌리기 (되돌린 메뉴도 거절 목록에 남겨 다음 교체 때 다시 안 나오게)
  function undoSwap(meal: Meal) {
    const info = plan?.swaps?.[meal];
    if (!plan || !info?.previous) return;
    const current = plan.meals.find((m) => m.meal === meal)!;
    const next = { ...plan, meals: plan.meals.map((m) => (m.meal === meal ? info.previous! : m)) };
    update({
      ...next,
      total: planTotal(next),
      swapCheck: undefined,
      swaps: { ...plan.swaps, [meal]: { rejected: [...new Set([...info.rejected, current.menu])] } },
    });
  }

  // 서버의 생성→검증 루프 이벤트를 받아 단계별로 표시
  const ask = () => {
    const body = { date, goal, meals: toDayMeals(dayEntries), recentFoods, targets };
    return request(body, async () => {
      setSteps([{ text: "1차 식단 짜는 중…", state: "run" }]);
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        const message = data?.error ?? `서버 응답 오류 (${res.status}). 잠시 후 다시 시도해 주세요.`;
        noteError(`/api/plan ${res.status}`, message);
        throw new Error(message);
      }
      let result: PlanResponse | null = null;
      let failure = "";
      const done = (list: Step[]): Step[] =>
        list.map((st, i) => (i === list.length - 1 && st.state === "run" ? { ...st, state: "ok" } : st));
      await readNdjson<PlanEvent>(res, (e) => {
        if (e.type === "generated") {
          setSteps((l) => [...done(l), { text: `${e.attempt}차 식단 검증 중…`, state: "run" }]);
        } else if (e.type === "validated") {
          setSteps((l) => {
            const base = l.slice(0, -1);
            const verdict: Step = e.issues.length
              ? { text: `${e.attempt}차 검증: ${e.total.calories}kcal · ${e.issues[0]}`, state: "fail" }
              : { text: `${e.attempt}차 검증 통과: ${e.total.calories}kcal · 단백질 ${e.total.protein_g}g`, state: "ok" };
            const next: Step[] = e.willRetry ? [{ text: `피드백 반영해서 ${e.attempt + 1}차 수정 중…`, state: "run" }] : [];
            return [...base, verdict, ...next];
          });
        } else if (e.type === "done") result = e.result;
        else if (e.type === "error") failure = e.error;
      });
      if (failure || !result) {
        const message = failure || "추천 결과를 받지 못했습니다.";
        noteError("/api/plan", message);
        throw new Error(message);
      }
      return result;
    });
  };

  if (dayEntries.length === 0 && !plan) return null;
  const next = addDays(date, 1);
  const nextLabel = `${Number(next.slice(5, 7))}/${Number(next.slice(8))}(${weekday(next)})`;
  const diff = plan ? plan.total.calories - goal : 0;

  return (
    <section className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 space-y-3 dark:border-teal-900 dark:bg-teal-950/30">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-semibold">🍱 내일 식단 추천</div>
          <div className="text-xs text-gray-500">{nextLabel} · 이 날 기록을 바탕으로</div>
        </div>
        <button
          onClick={ask}
          disabled={loading || dayEntries.length === 0}
          className="shrink-0 rounded-full bg-teal-600 px-3 py-1 text-sm text-white disabled:opacity-50"
        >
          {loading ? "식단 짜는 중…" : plan ? "다시 추천" : "내일 식단 추천받기"}
        </button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <StepList steps={steps} />}
      {stale && !loading && (
        <p className="text-xs text-teal-700 dark:text-teal-300">기록이 바뀌었어요. 다시 추천받으면 최신 기록을 반영합니다.</p>
      )}

      {plan ? (
        <div className={`space-y-3 ${stale || loading ? "opacity-60" : ""}`}>
          <p className="text-sm font-medium">{plan.focus}</p>
          {plan.check && <CheckBadge check={plan.check} />}
          {plan.swapCheck && (
            <p className={`text-xs ${plan.swapCheck.issues.length ? "text-amber-700 dark:text-amber-400" : "text-teal-700 dark:text-teal-300"}`}>
              🔄 {plan.swapCheck.meal} 메뉴 교체 후 하루 기준 재검사:{" "}
              {plan.swapCheck.issues.length ? plan.swapCheck.issues.join(" / ") : "통과 ✅"}
            </p>
          )}

          <div className="space-y-2">
            {[...plan.meals]
              .sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal))
              .map((m) => (
                <PlanMealRow
                  key={m.meal}
                  meal={m}
                  previous={plan.swaps?.[m.meal]?.previous}
                  busy={swapping === m.meal}
                  disabled={loading || (swapping !== null && swapping !== m.meal)}
                  error={swapError?.meal === m.meal ? swapError.msg : undefined}
                  onSwap={(reason) => swapMeal(m.meal, reason)}
                  onUndo={() => undoSwap(m.meal)}
                />
              ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
            <span className="font-semibold">
              합계 {plan.total.calories.toLocaleString()} kcal
              <span className="ml-1 font-normal text-gray-500">
                (목표 {diff === 0 ? "그대로" : `${diff > 0 ? "+" : ""}${diff}`})
              </span>
            </span>
            <span className="text-xs text-gray-500">
              탄 {Math.round(plan.total.carbs_g)}g · 단 {Math.round(plan.total.protein_g)}g · 지{" "}
              {Math.round(plan.total.fat_g)}g
            </span>
          </div>
          {plan.total.fiber_g != null && <ExtraNutrients total={plan.total} goal={goal} />}
        </div>
      ) : (
        !loading && (
          <p className="text-sm text-gray-500">
            오늘 부족했던 영양소를 채우고 목표 칼로리에 맞춘 내일 아침·점심·저녁 식단을 짜 드려요.
          </p>
        )
      )}
    </section>
  );
}

function StepList({ steps }: { steps: Step[] }) {
  return (
    <ol className="space-y-1 text-sm">
      {steps.map((st, i) => (
        <li key={i} className={`flex gap-2 ${st.state === "fail" ? "text-amber-700 dark:text-amber-400" : "text-gray-600 dark:text-gray-300"}`}>
          <span className={st.state === "run" ? "animate-pulse" : ""}>
            {st.state === "run" ? "⏳" : st.state === "ok" ? "✅" : "🔁"}
          </span>
          <span>{st.text}</span>
        </li>
      ))}
      <li className="text-xs text-gray-400">한 번 짜는 데 15~25초 걸려요. 기준에 안 맞으면 자동으로 다시 고칩니다.</li>
    </ol>
  );
}

function CheckBadge({ check }: { check: NonNullable<PlanResponse["check"]> }) {
  const last = check.log[check.log.length - 1];
  return (
    <details className="rounded-lg bg-white/60 px-3 py-2 text-xs dark:bg-black/20">
      <summary className="cursor-pointer select-none">
        {check.passed ? "✅ 영양 기준 검증 통과" : "⚠️ 일부 기준 미달"}
        <span className="text-gray-500"> · {check.attempts}회 시도{check.attempts > 1 ? " (자동 수정됨)" : ""}</span>
      </summary>
      <ul className="mt-2 space-y-1 text-gray-600 dark:text-gray-300">
        <li className="text-gray-500">
          기준: 목표 ±5% · 단백질 최소량↑ · 탄단지 비율 · 식이섬유 25g↑ · 나트륨 2,300mg↓ · 당류 · 끼니별 칼로리 계산
        </li>
        {check.log.map((l) => (
          <li key={l.attempt}>
            {l.attempt}차: {l.total.calories}kcal · {l.issues.length ? l.issues.join(" / ") : "통과"}
          </li>
        ))}
        {!check.passed && last && <li className="text-amber-700">최대 시도 후에도 남은 문제가 있어 마지막 안을 보여드려요.</li>}
        {check.trace && <li className="text-gray-400">{traceText(check.trace)}</li>}
      </ul>
    </details>
  );
}

// 식이섬유·나트륨·당류: 기준 대비 막대
function ExtraNutrients({ total, goal }: { total: PlanTotal; goal: number }) {
  const sugarMax = Math.round((goal * 0.2) / 4);
  const rows = [
    { label: "식이섬유", value: total.fiber_g ?? 0, unit: "g", limit: 25, kind: "min" as const },
    { label: "나트륨", value: total.sodium_mg ?? 0, unit: "mg", limit: 2300, kind: "max" as const },
    { label: "당류", value: total.sugar_g ?? 0, unit: "g", limit: sugarMax, kind: "max" as const },
  ];
  return (
    <div className="grid grid-cols-3 gap-2 text-center text-xs">
      {rows.map((r) => {
        const ok = r.kind === "min" ? r.value >= r.limit : r.value <= r.limit;
        return (
          <div key={r.label} className="rounded-lg bg-white/70 p-2 dark:bg-black/30">
            <div className="text-gray-500">{r.label}</div>
            <div className={`font-semibold ${ok ? "" : "text-amber-600"}`}>
              {Math.round(r.value).toLocaleString()}
              {r.unit} {ok ? "✓" : "!"}
            </div>
            <div className="text-gray-400">
              기준 {r.limit.toLocaleString()}
              {r.unit} {r.kind === "min" ? "이상" : "이하"}
            </div>
          </div>
        );
      })}
    </div>
  );
}
