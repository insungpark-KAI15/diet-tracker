"use client";

import { useState } from "react";
import { NumInput } from "@/components/NumInput";
import { PoseFigure } from "@/components/PoseFigure";
import {
  amountText, burned, dayExercise, DEFAULT_KG, EXERCISES, exerciseById, intakeNote, LEVELS, MAX_WALK, putLog, ROUTINES, setLog, setSeconds,
  suggestRoutine, WALK, WALK_MINUTES, walkLog, type Exercise, type ExerciseLog, type Level,
} from "@/lib/exercise";
import type { Profile } from "@/lib/goal";
import { figureTop } from "@/lib/pose";

const pill = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? "brand-fill" : ""}`;
const ALL = ROUTINES.length; // 묶음 버튼 마지막: 전체 목록

export type ExerciseProps = {
  date: string;
  isToday: boolean;
  logs: ExerciseLog[];
  onChange: (logs: ExerciseLog[]) => void;
  level: Level;
  onLevel: (l: Level) => void;
  profile: Profile | null;
  intake: number;
  goal: number;
  onSetProfile: () => void;
};

export function ExerciseView({ date, isToday, logs, onChange, level, onLevel, profile, intake, goal, onSetProfile }: ExerciseProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const [minutes, setMinutes] = useState(0);
  const kg = profile?.weightKg ?? DEFAULT_KG;
  const day = dayExercise(logs, date);
  const suggested = suggestRoutine(logs, date);
  const now = picked ?? suggested;
  const list = now === ALL ? EXERCISES : ROUTINES[now].ids.map((id) => exerciseById(id)!);
  const total = list.reduce(
    (s, e) => {
      const sec = setSeconds(e, e.dose[level]);
      return { min: s.min + sec / 60, kcal: s.kcal + burned(e.met, kg, sec) };
    },
    { min: 0, kcal: 0 },
  );
  const walked = day.list.find((l) => l.id === WALK.id);
  const walk = (min: number) => onChange(putLog(logs, date, WALK.id, min > 0 ? walkLog(date, min, kg) : null));

  return (
    <div className="space-y-5">
      <section className="space-y-2 rounded-xl border p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="text-sm text-gray-500">🏃 {isToday ? "오늘" : date.slice(5).replace("-", "/")} 한 운동</div>
            <div className="text-3xl font-bold">
              {day.minutes}
              <span className="text-base font-normal">분 · 약 {day.kcal.toLocaleString()} kcal</span>
            </div>
          </div>
          <div className="text-sm text-gray-500">
            먹은 양 {intake.toLocaleString()} / {goal.toLocaleString()} kcal
          </div>
        </div>
        <p className="text-sm">{intakeNote(intake, goal, kg, isToday)}</p>
        <p className="text-xs text-gray-500">
          목표 칼로리에는 평소 활동량이 이미 들어 있어요. 운동한 만큼 더 먹지 않아도 됩니다.
          {!profile && (
            <>
              {" "}
              몸무게를 몰라 {DEFAULT_KG}kg으로 계산했어요.{" "}
              <button onClick={onSetProfile} className="underline">
                몸무게 넣기
              </button>
            </>
          )}
        </p>
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">집에서 하는 맨몸 운동</h2>
          {now !== ALL && (
            <span className="text-sm text-gray-500">
              약 {Math.round(total.min)}분 · 약 {Math.round(total.kcal)} kcal
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="운동 묶음">
          {[...ROUTINES.map((r) => r.name), "전체"].map((name, i) => (
            <button key={name} onClick={() => setPicked(i)} aria-pressed={now === i} className={pill(now === i)}>
              {name}
              {i === suggested && <span className="ml-1 text-xs">추천</span>}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="운동 수준">
          <span className="text-gray-500">수준</span>
          {LEVELS.map((l) => (
            <button key={l} onClick={() => onLevel(l)} aria-pressed={level === l} className={pill(level === l)}>
              {l}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-500">세트를 마칠 때마다 번호를 누르세요. 마지막으로 누른 번호를 한 번 더 누르면 취소됩니다.</p>
        <ul className="space-y-3">
          {list.map((e) => (
            <ExerciseCard
              key={e.id}
              e={e}
              level={level}
              kg={kg}
              log={day.list.find((l) => l.id === e.id)}
              onSets={(n) => onChange(putLog(logs, date, e.id, n > 0 ? setLog(date, e, level, n, kg) : null))}
            />
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <div className="flex items-center gap-3">
          <div className="w-24 shrink-0">
            <PoseFigure pose={WALK.poses[0]} label="걷는 자세" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="font-semibold">걷기 {walked && <span className="text-sm font-normal text-emerald-600 dark:text-emerald-400">✓ {walked.minutes}분 · 약 {Math.round(walked.kcal)} kcal</span>}</h2>
            <p className="text-sm">{WALK.tip}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {WALK_MINUTES.map((m) => (
            <button key={m} onClick={() => walk(m)} aria-pressed={walked?.minutes === m} className={pill(walked?.minutes === m)}>
              {m}분
            </button>
          ))}
          <label className="flex items-center gap-1">
            <span className="sr-only">걸은 시간 직접 입력</span>
            <NumInput value={minutes} onChange={setMinutes} className="w-14 py-1" /> 분
          </label>
          <button
            onClick={() => {
              walk(Math.min(MAX_WALK, Math.round(minutes)));
              setMinutes(0);
            }}
            disabled={!(minutes >= 1)}
            className="rounded border px-3 py-1 disabled:opacity-50"
          >
            기록
          </button>
          {walked && (
            <button onClick={() => walk(0)} className="text-red-500 underline">
              지우기
            </button>
          )}
        </div>
      </section>

      <section className="space-y-1 rounded-xl bg-gray-100 p-4 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
        <p>
          <b>아프거나 어지럽거나 가슴이 답답하면 바로 멈추세요.</b> 심장·관절 질환이 있거나, 임신 중이거나, 오랫동안 운동을 쉬었다면 시작하기 전에
          의사와 상의하세요.
        </p>
        <p>같은 근육을 쓰는 운동은 하루 쉬고 하는 것이 좋습니다. 그래서 묶음을 번갈아 추천합니다.</p>
        <p>
          칼로리는 운동 강도 표와 몸무게로 계산한 대략치이고 쉬는 시간을 포함합니다. 60세 이상은 차이가 더 클 수 있습니다. 세트와 횟수는 이 앱이 정한
          일반적인 예이며 의학적 처방이 아닙니다.{" "}
          <a href="/sources" className="underline">
            출처
          </a>
        </p>
      </section>
    </div>
  );
}

function ExerciseCard({ e, level, kg, log, onSets }: { e: Exercise; level: Level; kg: number; log?: ExerciseLog; onSets: (n: number) => void }) {
  const d = e.dose[level];
  const top = figureTop(e.poses);
  const done = log?.sets ?? 0;
  const count = Math.max(d.sets, done); // 수준을 낮춰도 이미 한 세트는 보임
  return (
    <li className={`space-y-2 rounded-lg border p-3 ${done >= d.sets ? "border-emerald-400" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="font-semibold">
          {done >= d.sets && "✓ "}
          {e.name} <span className="text-xs font-normal text-gray-500">{e.part}</span>
        </h3>
        <span className="text-xs text-gray-500">약 {Math.round(burned(e.met, kg, setSeconds(e, d)))} kcal</span>
      </div>
      <p className="text-sm">
        <b>
          {amountText(e, d)} × {d.sets}세트
        </b>{" "}
        · 세트 사이 {d.rest}초 쉬기
      </p>
      <div className="flex items-center gap-1">
        <PoseFigure pose={e.poses[0]} label={e.labels[0]} top={top} />
        <span aria-hidden className="text-gray-400">
          {e.id === "plank" ? "" : "→"}
        </span>
        <PoseFigure pose={e.poses[1]} label={e.labels[1]} top={top} />
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`${e.name} 마친 세트`}>
        {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            onClick={() => onSets(n === done ? n - 1 : n)}
            aria-pressed={n <= done}
            aria-label={`${n}세트`}
            className={`h-9 w-9 rounded-full border text-sm ${n <= done ? "brand-fill" : ""}`}
          >
            {n}
          </button>
        ))}
        <span className="text-xs text-gray-500">{done > 0 ? `${log?.amount} × ${done}세트 기록` : "세트"}</span>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer">하는 법</summary>
        <ol className="list-decimal space-y-1 pl-5 pt-2">
          {e.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <p className="pt-2">
          <b>자주 하는 실수:</b> {e.mistake}
        </p>
        <p className="pt-1">
          <b>더 쉽게:</b> {e.easier}
        </p>
      </details>
    </li>
  );
}
