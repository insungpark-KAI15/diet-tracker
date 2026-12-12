"use client";

import { useMemo, useState } from "react";
import { sumNutrition, type MealEntry } from "@/lib/schema";
import { addDays, weekday } from "@/lib/storage";

const RANGES = [7, 30] as const;
type Range = (typeof RANGES)[number];

// 목표의 ±10% 안이면 "목표 달성"
const inGoal = (kcal: number, goal: number) => kcal >= goal * 0.9 && kcal <= goal * 1.1;

export function StatsView({
  entries,
  goal,
  endDate,
  onPickDate,
}: {
  entries: MealEntry[];
  goal: number;
  endDate: string;
  onPickDate: (date: string) => void;
}) {
  const [range, setRange] = useState<Range>(7);

  const days = useMemo(() => {
    const byDate = new Map<string, MealEntry[]>();
    for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
    return Array.from({ length: range }, (_, i) => {
      const date = addDays(endDate, i - range + 1);
      const items = (byDate.get(date) ?? []).flatMap((e) => e.items);
      return { date, items, ...sumNutrition(items) };
    });
  }, [entries, endDate, range]);

  const logged = days.filter((d) => d.items.length > 0);
  const n = logged.length || 1;
  const avg = {
    calories: Math.round(logged.reduce((s, d) => s + d.calories, 0) / n),
    carbs_g: Math.round(logged.reduce((s, d) => s + d.carbs_g, 0) / n),
    protein_g: Math.round(logged.reduce((s, d) => s + d.protein_g, 0) / n),
    fat_g: Math.round(logged.reduce((s, d) => s + d.fat_g, 0) / n),
  };
  const goalDays = logged.filter((d) => inGoal(d.calories, goal)).length;
  const macroKcal = avg.carbs_g * 4 + avg.protein_g * 4 + avg.fat_g * 9 || 1;
  const macros = [
    { label: "탄수화물", g: avg.carbs_g, pct: (avg.carbs_g * 4) / macroKcal, color: "bg-amber-400" },
    { label: "단백질", g: avg.protein_g, pct: (avg.protein_g * 4) / macroKcal, color: "bg-sky-500" },
    { label: "지방", g: avg.fat_g, pct: (avg.fat_g * 9) / macroKcal, color: "bg-rose-400" },
  ];

  const topFoods = useMemo(() => {
    const count = new Map<string, { n: number; kcal: number }>();
    for (const d of days)
      for (const it of d.items) {
        const c = count.get(it.name) ?? { n: 0, kcal: 0 };
        count.set(it.name, { n: c.n + 1, kcal: c.kcal + it.calories });
      }
    return [...count.entries()].sort((a, b) => b[1].n - a[1].n || b[1].kcal - a[1].kcal).slice(0, 5);
  }, [days]);

  const max = Math.max(goal * 1.25, ...days.map((d) => d.calories));
  const goalPos = (goal / max) * 100;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm text-gray-500">
          {addDays(endDate, -range + 1).slice(5).replace("-", "/")} ~ {endDate.slice(5).replace("-", "/")}
        </div>
        <div className="flex rounded-full border p-0.5 text-sm">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`rounded-full px-3 py-0.5 ${range === r ? "bg-black text-white dark:bg-white dark:text-black" : ""}`}
            >
              {r}일
            </button>
          ))}
        </div>
      </div>

      {/* 요약 카드 */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="하루 평균" value={logged.length ? `${avg.calories.toLocaleString()}` : "–"} unit="kcal" />
        <Stat label="목표 달성일" value={`${goalDays}`} unit={`/ ${logged.length}일`} hint="목표 ±10%" />
        <Stat label="기록한 날" value={`${logged.length}`} unit={`/ ${range}일`} />
      </div>

      {/* 칼로리 막대그래프 */}
      <section className="rounded-xl border p-4">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-semibold">일별 칼로리</span>
          <span className="flex items-center gap-3 text-xs text-gray-500">
            <Legend color="bg-emerald-500" label="목표 범위" />
            <Legend color="bg-amber-400" label="부족" />
            <Legend color="bg-red-500" label="초과" />
          </span>
        </div>
        <div className="relative h-44">
          <div
            className="absolute inset-x-0 border-t border-dashed border-gray-400"
            style={{ bottom: `${goalPos}%` }}
          >
            <span className="absolute -top-4 right-0 bg-[var(--background)] pl-1 text-[10px] text-gray-500">
              목표 {goal}
            </span>
          </div>
          <div className={`flex h-full items-end ${range === 7 ? "gap-3" : "gap-[2px]"}`}>
            {days.map((d) => {
              const color = !d.items.length
                ? ""
                : d.calories > goal * 1.1
                  ? "bg-red-500"
                  : d.calories < goal * 0.9
                    ? "bg-amber-400"
                    : "bg-emerald-500";
              return (
                <button
                  key={d.date}
                  onClick={() => onPickDate(d.date)}
                  title={`${d.date} · ${d.calories.toLocaleString()} kcal`}
                  className="group flex h-full flex-1 flex-col justify-end"
                >
                  {d.items.length > 0 && range === 7 && (
                    <span className="mb-0.5 text-center text-[10px] text-gray-500">{d.calories}</span>
                  )}
                  <div
                    className={`w-full rounded-t ${color || "bg-gray-200 dark:bg-gray-800"} group-hover:opacity-75`}
                    style={{ height: d.items.length ? `${(d.calories / max) * 100}%` : "2px" }}
                  />
                </button>
              );
            })}
          </div>
        </div>
        <div className={`mt-1 flex text-center text-[10px] text-gray-500 ${range === 7 ? "gap-3" : "gap-[2px]"}`}>
          {days.map((d, i) => (
            <div key={d.date} className="flex-1">
              {range === 7 ? (
                <>
                  {weekday(d.date)}
                  <br />
                  {Number(d.date.slice(8))}
                </>
              ) : i % 5 === 4 || i === days.length - 1 ? (
                Number(d.date.slice(8))
              ) : (
                ""
              )}
            </div>
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-gray-400">막대를 누르면 그날 기록으로 이동합니다</p>
      </section>

      {/* 영양소 비율 */}
      <section className="rounded-xl border p-4 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold">평균 영양소 비율</span>
          <span className="text-xs text-gray-500">권장 50 : 20 : 30</span>
        </div>
        {logged.length ? (
          <>
            <div className="flex h-4 w-full overflow-hidden rounded-full">
              {macros.map((m) => (
                <div key={m.label} className={m.color} style={{ width: `${m.pct * 100}%` }} />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-sm">
              {macros.map((m) => (
                <div key={m.label}>
                  <div className="flex items-center justify-center gap-1 text-gray-500">
                    <span className={`inline-block h-2 w-2 rounded-full ${m.color}`} />
                    {m.label}
                  </div>
                  <div className="font-semibold">{Math.round(m.pct * 100)}%</div>
                  <div className="text-xs text-gray-500">하루 {m.g}g</div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="text-center text-sm text-gray-500">이 기간에 기록이 없습니다.</p>
        )}
      </section>

      {/* 자주 먹은 음식 */}
      {topFoods.length > 0 && (
        <section className="rounded-xl border p-4">
          <div className="mb-2 text-sm font-semibold">자주 먹은 음식</div>
          <ol className="space-y-1 text-sm">
            {topFoods.map(([name, v], i) => (
              <li key={name} className="flex justify-between">
                <span>
                  <span className="mr-2 text-gray-400">{i + 1}</span>
                  {name}
                </span>
                <span className="text-gray-500">
                  {v.n}회 · {Math.round(v.kcal).toLocaleString()} kcal
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, unit, hint }: { label: string; value: string; unit: string; hint?: string }) {
  return (
    <div className="rounded-xl border p-3">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-xl font-bold">{value}</div>
      <div className="text-xs text-gray-500">{unit}</div>
      {hint && <div className="text-[10px] text-gray-400">{hint}</div>}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`inline-block h-2 w-2 rounded-sm ${color}`} />
      {label}
    </span>
  );
}
