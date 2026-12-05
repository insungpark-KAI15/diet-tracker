"use client";

import { useEffect, useMemo, useState } from "react";
import { MEALS, sumNutrition, type FoodItem, type Meal, type MealEntry } from "@/lib/schema";
import { loadEntries, loadGoal, saveEntries, saveGoal, todayStr } from "@/lib/storage";

const NUM_FIELDS = ["quantity", "calories", "carbs_g", "protein_g", "fat_g"] as const;

export default function Home() {
  const [entries, setEntries] = useState<MealEntry[]>([]);
  const [goal, setGoal] = useState(2000);
  const [date, setDate] = useState("");
  const [meal, setMeal] = useState<Meal>("아침");
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<FoodItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setEntries(loadEntries());
    setGoal(loadGoal());
    setDate(todayStr());
  }, []);

  const dayEntries = useMemo(
    () => entries.filter((e) => e.date === date).sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal)),
    [entries, date],
  );
  const dayTotal = useMemo(() => sumNutrition(dayEntries.flatMap((e) => e.items)), [dayEntries]);

  async function analyze() {
    setError("");
    setDraft(null);
    if (!text.trim()) return setError("먹은 음식을 입력해 주세요.");
    setLoading(true);
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "분석 실패");
      setDraft(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "분석 실패");
    } finally {
      setLoading(false);
    }
  }

  function updateDraft(i: number, field: keyof FoodItem, value: string) {
    if (!draft) return;
    const next = [...draft];
    const item = { ...next[i] };
    if (field === "quantity") {
      // 수량을 바꾸면 영양값을 비례해서 조정
      const q = Number(value) || 0;
      const ratio = item.quantity > 0 ? q / item.quantity : 0;
      item.grams *= ratio;
      item.calories *= ratio;
      item.carbs_g *= ratio;
      item.protein_g *= ratio;
      item.fat_g *= ratio;
      item.quantity = q;
    } else if ((NUM_FIELDS as readonly string[]).includes(field)) {
      (item[field] as number) = Number(value) || 0;
    } else {
      (item[field] as string) = value;
    }
    next[i] = item;
    setDraft(next);
  }

  function saveDraft() {
    if (!draft || draft.length === 0) return;
    const entry: MealEntry = {
      id: crypto.randomUUID(),
      date,
      meal,
      input: text,
      items: draft,
      createdAt: Date.now(),
    };
    const next = [...entries, entry];
    setEntries(next);
    saveEntries(next);
    setDraft(null);
    setText("");
  }

  function removeEntry(id: string) {
    const next = entries.filter((e) => e.id !== id);
    setEntries(next);
    saveEntries(next);
  }

  const pct = Math.min(100, Math.round((dayTotal.calories / goal) * 100));
  const macroKcal = dayTotal.carbs_g * 4 + dayTotal.protein_g * 4 + dayTotal.fat_g * 9 || 1;

  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6 space-y-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">식단 기록</h1>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded border px-2 py-1"
        />
      </header>

      {/* 하루 요약 */}
      <section className="rounded-xl border p-4 space-y-3">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-sm text-gray-500">오늘 섭취</div>
            <div className="text-3xl font-bold">
              {dayTotal.calories.toLocaleString()} <span className="text-base font-normal">/ {goal} kcal</span>
            </div>
          </div>
          <label className="text-sm text-gray-500">
            목표{" "}
            <input
              type="number"
              value={goal}
              onChange={(e) => {
                const g = Number(e.target.value) || 0;
                setGoal(g);
                if (g > 0) saveGoal(g);
              }}
              className="w-20 rounded border px-1 py-0.5 text-right"
            />
          </label>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-gray-200">
          <div
            className={`h-full ${dayTotal.calories > goal ? "bg-red-500" : "bg-emerald-500"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="grid grid-cols-3 gap-2 text-center text-sm">
          {[
            ["탄수화물", dayTotal.carbs_g, dayTotal.carbs_g * 4],
            ["단백질", dayTotal.protein_g, dayTotal.protein_g * 4],
            ["지방", dayTotal.fat_g, dayTotal.fat_g * 9],
          ].map(([label, g, kcal]) => (
            <div key={label as string} className="rounded-lg bg-gray-100 p-2 dark:bg-gray-800">
              <div className="text-gray-500">{label}</div>
              <div className="font-semibold">{g as number}g</div>
              <div className="text-xs text-gray-500">{Math.round(((kcal as number) / macroKcal) * 100)}%</div>
            </div>
          ))}
        </div>
      </section>

      {/* 입력 */}
      <section className="rounded-xl border p-4 space-y-3">
        <div className="flex gap-2">
          {MEALS.map((m) => (
            <button
              key={m}
              onClick={() => setMeal(m)}
              className={`rounded-full px-3 py-1 text-sm border ${meal === m ? "bg-black text-white dark:bg-white dark:text-black" : ""}`}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && analyze()}
            placeholder="예: 간장1 특란5 버터1 밥1"
            className="flex-1 rounded border px-3 py-2"
          />
          <button
            onClick={analyze}
            disabled={loading}
            className="rounded bg-emerald-600 px-4 py-2 text-white disabled:opacity-50"
          >
            {loading ? "분석 중…" : "분석"}
          </button>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}

        {draft && (
          <div className="space-y-2">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-gray-500">
                  <tr>
                    <th className="text-left">음식</th>
                    <th>수량</th>
                    <th>단위</th>
                    <th>kcal</th>
                    <th>탄</th>
                    <th>단</th>
                    <th>지</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {draft.map((it, i) => (
                    <tr key={i}>
                      <td>
                        <input value={it.name} onChange={(e) => updateDraft(i, "name", e.target.value)} className="w-28 rounded border px-1" />
                      </td>
                      {(["quantity", "unit", "calories", "carbs_g", "protein_g", "fat_g"] as const).map((f) => (
                        <td key={f}>
                          <input
                            value={typeof it[f] === "number" ? Math.round((it[f] as number) * 10) / 10 : it[f]}
                            onChange={(e) => updateDraft(i, f, e.target.value)}
                            className="w-14 rounded border px-1 text-right"
                          />
                        </td>
                      ))}
                      <td>
                        <button onClick={() => setDraft(draft.filter((_, j) => j !== i))} className="text-red-500">
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm">합계 {sumNutrition(draft).calories} kcal</span>
              <button onClick={saveDraft} className="rounded bg-black px-4 py-2 text-white dark:bg-white dark:text-black">
                {meal}에 저장
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 기록 */}
      <section className="space-y-3">
        {dayEntries.length === 0 && <p className="text-center text-sm text-gray-500">이 날의 기록이 없습니다.</p>}
        {dayEntries.map((e) => {
          const t = sumNutrition(e.items);
          return (
            <div key={e.id} className="rounded-xl border p-4">
              <div className="flex items-center justify-between">
                <div className="font-semibold">
                  {e.meal} <span className="text-sm font-normal text-gray-500">· {t.calories} kcal</span>
                </div>
                <button onClick={() => removeEntry(e.id)} className="text-sm text-red-500">
                  삭제
                </button>
              </div>
              <ul className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                {e.items.map((it, i) => (
                  <li key={i}>
                    {it.name} {Math.round(it.quantity * 10) / 10}
                    {it.unit} — {Math.round(it.calories)} kcal (탄 {Math.round(it.carbs_g)} / 단 {Math.round(it.protein_g)} / 지{" "}
                    {Math.round(it.fat_g)})
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>
    </main>
  );
}
