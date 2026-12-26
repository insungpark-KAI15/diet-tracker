"use client";

import { useEffect, useMemo, useState } from "react";
import { btn, LabelButton, LabelPanel } from "@/components/LabelPanel";
import { NumInput } from "@/components/NumInput";
import type { Products } from "@/components/useProducts";
import type { Profile } from "@/lib/goal";
import type { MealEntry } from "@/lib/schema";
import { loadWaterGoal, saveWaterGoal } from "@/lib/storage";
import { dayWater, validMl, waterGoalFor } from "@/lib/water";

const CUPS = [200, 500];

export function WaterCard({
  date,
  profile,
  dayEntries,
  products,
  onSetProfile,
}: {
  date: string;
  profile: Profile | null;
  dayEntries: MealEntry[];
  products: Products;
  onSetProfile: () => void;
}) {
  const { logs, addWater } = products;
  const [ownGoal, setOwnGoal] = useState<number | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [custom, setCustom] = useState(0);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 외부 저장소에서 초기값을 한 번 불러오는 용도
    setOwnGoal(loadWaterGoal());
  }, []);

  const today = useMemo(() => logs.filter((l) => l.date === date), [logs, date]);
  const sum = useMemo(() => dayWater(today, dayEntries), [today, dayEntries]);
  const goal = ownGoal ?? waterGoalFor(profile);

  function setGoal(ml: number | null) {
    setOwnGoal(ml);
    saveWaterGoal(ml);
  }

  return (
    <section className="space-y-3 rounded-xl border p-4" aria-label="물·음료 기록">
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="text-sm text-gray-500">💧 마신 물·음료</div>
          <div className="text-2xl font-bold">
            {sum.total.toLocaleString()} <span className="text-sm font-normal">/ {goal.toLocaleString()} mL</span>
          </div>
        </div>
        <button onClick={() => setGoalOpen((o) => !o)} className="rounded border px-1.5 py-0.5 text-xs text-gray-500">
          목표 설정
        </button>
      </div>

      <div
        className="flex h-3 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800"
        role="progressbar"
        aria-label="마신 물·음료"
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={Math.min(sum.total, goal)}
      >
        <div className="h-full bg-sky-500" style={{ width: `${(sum.water / Math.max(goal, sum.total)) * 100}%` }} />
        <div className="h-full bg-amber-400" style={{ width: `${(sum.drink / Math.max(goal, sum.total)) * 100}%` }} />
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-gray-500">
        <span>
          <span className="text-sky-500">●</span> 물 {sum.water.toLocaleString()} · <span className="text-amber-400">●</span> 음료{" "}
          {sum.drink.toLocaleString()} mL
        </span>
        <span>{sum.total >= goal ? "목표를 채웠어요" : `${(goal - sum.total).toLocaleString()} mL 남음`}</span>
      </div>

      {goalOpen && (
        <div className="space-y-2 rounded-lg bg-gray-100 p-3 text-xs dark:bg-gray-800">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-1">
              하루 목표
              <NumInput value={goal} onChange={(n) => validMl(n) && setGoal(Math.round(n))} className="w-16 py-0.5" /> mL
            </label>
            {ownGoal !== null && (
              <button onClick={() => setGoal(null)} className="underline">
                기준으로 되돌리기
              </button>
            )}
          </div>
          <p>
            {ownGoal !== null
              ? "직접 정한 목표입니다."
              : profile
                ? `${profile.age}세 ${profile.sex === "female" ? "여성" : "남성"} 기준입니다.`
                : "나이·성별을 몰라 1,000mL로 두었습니다. "}
            {ownGoal === null && !profile && (
              <button onClick={onSetProfile} className="underline">
                나이·성별 넣기
              </button>
            )}
          </p>
          <p className="text-gray-500">
            한국인 영양소 섭취기준의 액체 수분 충분섭취량(물·음료·우유)입니다. 음식 속 수분은 따로입니다. 신장·심장 질환 등으로
            수분을 제한한다면 의료진이 정한 양을 목표로 넣으세요.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {CUPS.map((ml) => (
          <button key={ml} onClick={() => addWater(ml)} className={btn}>
            +{ml}mL
          </button>
        ))}
        <span className="flex items-center gap-1 text-sm">
          <span className="sr-only">직접 입력</span>
          <NumInput value={custom} onChange={setCustom} className="w-16 py-1.5" /> mL
          <button
            onClick={() => {
              addWater(custom);
              if (validMl(custom)) setCustom(0);
            }}
            disabled={custom <= 0}
            className={btn}
          >
            추가
          </button>
        </span>
        <LabelButton products={products} from="water">
          📷 라벨 찍기
        </LabelButton>
      </div>

      <LabelPanel products={products} place="water" />

      {(today.length > 0 || sum.fromMeals.length > 0) && (
        <div className="flex flex-wrap gap-1.5 text-xs text-gray-600 dark:text-gray-300">
          {today.map((l) => (
            <span key={l.id} className="rounded bg-gray-100 px-2 py-0.5 dark:bg-gray-800">
              {l.name} {l.ml}mL
              <button
                onClick={() => products.removeLog(l.id)}
                aria-label={`${l.name} ${l.ml}mL 지우기`}
                className="ml-1 px-1 text-red-500"
              >
                ✕
              </button>
            </span>
          ))}
          {sum.fromMeals.map((f, i) => (
            <span key={i} title="아래 식사 기록에서 가져온 양" className="rounded border px-2 py-0.5">
              식사 기록: {f.name} {f.ml}mL
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
