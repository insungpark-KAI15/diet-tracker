"use client";

import { useState } from "react";
import { NumInput } from "@/components/NumInput";
import {
  ACTIVITIES,
  AIMS,
  AMDR,
  DEFAULT_PROFILE,
  calcGoal,
  profileError,
  type Activity,
  type Aim,
  type Profile,
} from "@/lib/goal";

const chip = (on: boolean) =>
  `rounded-lg border px-3 py-1 text-sm ${on ? "border-transparent brand-fill" : "text-gray-600 dark:text-gray-300"}`;

// 신체 정보로 KDRIs 에너지필요추정량을 계산해 목표 칼로리로 설정
export function GoalCalculator({
  initial,
  onApply,
  onClose,
}: {
  initial: Profile | null;
  onApply: (goal: number, profile: Profile) => void;
  onClose: () => void;
}) {
  const [p, setP] = useState<Profile>(initial ?? DEFAULT_PROFILE);
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((prev) => ({ ...prev, [k]: v }));
  const err = profileError(p);
  const r = calcGoal(p);

  return (
    <div className="space-y-3 rounded-lg border border-emerald-300 bg-emerald-50/50 p-3 text-sm dark:border-emerald-800 dark:bg-emerald-950/30">
      <div className="flex items-center justify-between">
        <div className="font-medium">🎯 내 몸에 맞는 기준</div>
        <button onClick={onClose} className="text-gray-400" aria-label="닫기">
          ✕
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(["female", "male"] as const).map((s) => (
          <button key={s} onClick={() => set("sex", s)} className={chip(p.sex === s)}>
            {s === "female" ? "여성" : "남성"}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1">
          나이 <NumInput value={p.age} onChange={(n) => set("age", n)} className="w-12 py-0.5" /> 세
        </label>
      </div>
      <div className="flex gap-4">
        <label className="flex items-center gap-1">
          키 <NumInput value={p.heightCm} onChange={(n) => set("heightCm", n)} className="w-14 py-0.5" /> cm
        </label>
        <label className="flex items-center gap-1">
          몸무게 <NumInput value={p.weightKg} onChange={(n) => set("weightKg", n)} className="w-14 py-0.5" /> kg
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-gray-500">활동 수준</span>
        <select
          value={p.activity}
          onChange={(e) => set("activity", Number(e.target.value) as Activity)}
          className="w-full rounded border bg-transparent px-2 py-1"
        >
          {ACTIVITIES.map((a, i) => (
            <option key={a.label} value={i}>
              {a.label} — {a.hint}
            </option>
          ))}
        </select>
      </label>

      <div className="flex gap-2">
        {(Object.keys(AIMS) as Aim[]).map((a) => (
          <button key={a} onClick={() => set("aim", a)} className={`${chip(p.aim === a)} flex-1`}>
            {AIMS[a].label}
            {AIMS[a].delta !== 0 && (
              <span className="ml-1 text-xs opacity-70">
                {AIMS[a].delta > 0 ? "+" : ""}
                {AIMS[a].delta}
              </span>
            )}
          </button>
        ))}
      </div>

      {err || !r ? (
        <div className="text-amber-600">{err}</div>
      ) : (
        <div className="space-y-2 rounded-lg bg-white p-3 dark:bg-gray-900">
          <div className="flex items-baseline justify-between">
            <span className="text-gray-500">권장 목표</span>
            <span className="text-2xl font-bold">{r.goal.toLocaleString()} kcal</span>
          </div>
          <div className="text-xs text-gray-500">
            유지 칼로리(에너지필요추정량) {r.eer.toLocaleString()} kcal · BMI {r.bmi}
            {r.floored && <div className="text-amber-600">건강을 위해 감량 목표를 최저선까지만 낮췄어요</div>}
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            {(
              [
                ["탄수화물", "carbs"],
                ["단백질", "protein"],
                ["지방", "fat"],
              ] as const
            ).map(([label, k]) => (
              <div key={label} className="rounded bg-gray-100 p-1.5 dark:bg-gray-800">
                <div className="text-gray-500">{label}</div>
                <div className="text-base font-semibold">{r.target.pct[k]}%</div>
                <div className="font-medium">{r.target.grams[k]}g</div>
                <div className="text-gray-400">
                  적정 {AMDR[k][0]}–{AMDR[k][1]}%
                </div>
              </div>
            ))}
          </div>
          <ul className="list-disc space-y-0.5 pl-4 text-xs text-gray-600 dark:text-gray-300">
            {r.target.reasons.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <button
            onClick={() => onApply(r.goal, p)}
            className="w-full rounded-lg brand-fill py-2 font-medium"
          >
            내 기준으로 설정
          </button>
        </div>
      )}
      <div className="text-[11px] leading-snug text-gray-400">
        한국인 영양소 섭취기준(보건복지부) 2020 에너지필요추정량 공식, 2025 에너지적정비율 기준. 개인별 단백질 양의
        근거는 화면 아래 데이터 출처에 있어요. 임신·수유 중이거나 신장 질환 등 질환이 있으면 이 기준을 쓰지 말고 전문가와
        상의하세요.
      </div>
    </div>
  );
}
