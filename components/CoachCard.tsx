"use client";

import { useState } from "react";
import type { Targets } from "@/lib/goal";
import { postJson } from "@/lib/image";
import { toDayMeals, type CoachResult, type MealEntry, type NextMealAlt } from "@/lib/schema";
import { SwapControls } from "./SwapControls";
import { useCachedAi } from "./useCachedAi";

const NEXT_REASONS = ["더 간단하게", "외식으로", "배달로", "편의점에서", "가볍게"];

export function CoachCard({
  date,
  goal,
  targets,
  dayEntries,
}: {
  date: string;
  goal: number;
  targets: Targets;
  dayEntries: MealEntry[];
}) {
  // 기록이나 목표가 바뀌면 sig가 달라져서 "다시 받기"를 안내
  const sig = `${goal}|${targets.proteinMinG}|${targets.aim ?? ""}|${targets.pct ? Object.values(targets.pct).join("/") : ""}|${dayEntries.map((e) => `${e.id}:${e.updatedAt ?? 0}`).join(",")}`;
  const { result: r, stale, loading, error, request, update } = useCachedAi<CoachResult>("coach", "/api/coach", date, sig);
  const ask = () => request({ date, goal, meals: toDayMeals(dayEntries), targets });

  // "다음 식사 추천"만 다른 메뉴로 교체 (서버: 제안 → 검사 → 재제안 LangGraph)
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [swapError, setSwapError] = useState("");

  async function swapNext(reason: string): Promise<boolean> {
    if (!r || swapping) return false;
    setSwapping(true);
    setSwapError("");
    try {
      const rejected = [...new Set([...(r.nextRejected ?? []), r.nextMeal])];
      const alt = await postJson<NextMealAlt>("/api/coach/next", {
        date,
        goal,
        meals: toDayMeals(dayEntries),
        rejected,
        reason: reason.trim() || undefined,
      });
      update({ ...r, nextMeal: alt.nextMeal, nextRejected: rejected, nextPrevious: r.nextMeal });
      setSwapOpen(false);
      return true;
    } catch (e) {
      setSwapError(e instanceof Error ? e.message : "다른 추천을 받지 못했습니다.");
      return false;
    } finally {
      setSwapping(false);
    }
  }

  // 바로 전 추천으로 되돌리기 (되돌린 추천은 거절 목록에 남김)
  function undoNext() {
    if (!r?.nextPrevious) return;
    const rejected = [...new Set([...(r.nextRejected ?? []), r.nextMeal])].filter((x) => x !== r.nextPrevious);
    update({ ...r, nextMeal: r.nextPrevious, nextRejected: rejected, nextPrevious: undefined });
  }

  if (dayEntries.length === 0 && !r) return null;

  return (
    <section className="rounded-xl border border-violet-200 bg-violet-50/60 p-4 space-y-3 dark:border-violet-900 dark:bg-violet-950/30">
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold">🤖 AI 코치</div>
        <button
          onClick={ask}
          disabled={loading || dayEntries.length === 0}
          className="rounded-full bg-violet-600 px-3 py-1 text-sm text-white disabled:opacity-50"
        >
          {loading ? "분석 중…" : r ? "다시 받기" : "오늘 식단 코멘트 받기"}
        </button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {stale && !loading && (
        <p className="text-xs text-violet-700 dark:text-violet-300">기록이 바뀌었어요. 다시 받으면 최신 기록으로 분석합니다.</p>
      )}

      {r ? (
        <div className={`space-y-3 text-sm ${stale ? "opacity-60" : ""}`}>
          <p className="font-medium">{r.summary}</p>
          <CoachList title="👍 잘한 점" items={r.good} />
          <CoachList title="💡 개선할 점" items={r.improve} />
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="font-semibold text-gray-600 dark:text-gray-300">
                🍽️ 다음 식사 추천
                {r.nextPrevious && (
                  <span className="ml-1 rounded bg-violet-100 px-1 text-xs font-normal text-violet-800 dark:bg-violet-900 dark:text-violet-200">
                    바뀜
                  </span>
                )}
              </span>
              <button
                onClick={() => setSwapOpen((o) => !o)}
                disabled={loading || swapping || stale}
                title={stale ? "기록이 바뀌었어요. 먼저 코멘트를 다시 받아 주세요." : undefined}
                className="shrink-0 rounded-full border border-violet-300 px-2 text-xs text-violet-700 hover:bg-violet-50 disabled:opacity-40 dark:text-violet-300 dark:hover:bg-violet-950"
              >
                🔄 다른 추천
              </button>
            </div>
            <p className={swapping ? "animate-pulse" : ""}>{r.nextMeal}</p>
            {r.nextPrevious && !swapping && (
              <button onClick={undoNext} className="mt-1 text-xs text-gray-500 hover:underline">
                ↩ 되돌리기
              </button>
            )}
            {(swapOpen || swapping) && (
              <div className="mt-2 border-t pt-2">
                <SwapControls
                  quickReasons={NEXT_REASONS}
                  busy={swapping}
                  busyText="오늘 남은 칼로리에 맞는 다른 메뉴를 찾는 중…"
                  submitLabel="다른 추천 받기"
                  onSubmit={swapNext}
                  onClose={() => setSwapOpen(false)}
                />
              </div>
            )}
            {swapError && !swapping && <p className="mt-1 text-xs text-red-600">{swapError}</p>}
          </div>
        </div>
      ) : (
        !loading && (
          <p className="text-sm text-gray-500">기록한 식단을 바탕으로 영양 균형과 다음 식사 추천을 알려드려요.</p>
        )
      )}
    </section>
  );
}

function CoachList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="mb-1 font-semibold text-gray-600 dark:text-gray-300">{title}</div>
      <ul className="list-disc space-y-0.5 pl-5">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}
