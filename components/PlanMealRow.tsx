"use client";

import { useState } from "react";
import type { PlanMeal } from "@/lib/schema";
import { SwapControls } from "./SwapControls";

const MEAL_ICON = { 아침: "🌅", 점심: "☀️", 저녁: "🌙", 간식: "🍪" } as const;
const QUICK_REASONS = ["더 간단하게", "외식으로", "편의점에서", "면 요리로", "고기 말고"];

// 추천 식단의 한 끼. "바꾸기"로 이 끼니만 다른 메뉴로 교체
export function PlanMealRow({
  meal: m,
  previous,
  busy,
  disabled,
  error,
  onSwap,
  onUndo,
}: {
  meal: PlanMeal;
  previous?: PlanMeal;
  busy: boolean;
  disabled: boolean;
  error?: string;
  onSwap: (reason: string) => Promise<boolean>;
  onUndo: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={`rounded-lg bg-white/80 p-3 text-sm dark:bg-black/30 ${busy ? "animate-pulse" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <div className="font-semibold">
          {MEAL_ICON[m.meal]} {m.meal} · {m.menu}
          {previous && <span className="ml-1 rounded bg-teal-100 px-1 text-xs font-normal text-teal-800 dark:bg-teal-900 dark:text-teal-200">바뀜</span>}
        </div>
        <div className="flex shrink-0 items-baseline gap-2">
          <span className="text-gray-500">{Math.round(m.calories)} kcal</span>
          <button
            onClick={() => setOpen((o) => !o)}
            disabled={disabled || busy}
            className="rounded-full border border-teal-300 px-2 text-xs text-teal-700 hover:bg-teal-50 disabled:opacity-40 dark:text-teal-300 dark:hover:bg-teal-950"
          >
            🔄 바꾸기
          </button>
        </div>
      </div>
      <div className="mt-1 text-gray-600 dark:text-gray-300">{m.items.join(" · ")}</div>
      <div className="mt-1 text-xs text-gray-500">
        탄 {Math.round(m.carbs_g)}g · 단 {Math.round(m.protein_g)}g · 지 {Math.round(m.fat_g)}g
        {m.fiber_g != null && (
          <>
            {" "}
            · 섬유 {Math.round(m.fiber_g)}g · 나트륨 {Math.round(m.sodium_mg)}mg · 당 {Math.round(m.sugar_g)}g
          </>
        )}
      </div>
      <div className="mt-1 text-xs text-teal-700 dark:text-teal-300">💡 {m.tip}</div>

      {previous && !busy && (
        <button onClick={onUndo} className="mt-1 text-xs text-gray-500 hover:underline">
          ↩ 되돌리기 (이전: {previous.menu})
        </button>
      )}

      {(open || busy) && (
        <div className="mt-2 space-y-2 border-t pt-2">
          <SwapControls
            quickReasons={QUICK_REASONS}
            busy={busy}
            busyText="비슷한 칼로리의 다른 메뉴를 찾고 검증하는 중… (10~20초)"
            onSubmit={async (reason) => {
              const ok = await onSwap(reason);
              if (ok) setOpen(false);
              return ok;
            }}
            onClose={() => setOpen(false)}
          />
        </div>
      )}
      {error && !busy && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
