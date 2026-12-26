"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { NumInput } from "@/components/NumInput";
import type { Profile } from "@/lib/goal";
import { postJson, resizeImage } from "@/lib/image";
import type { LabelResult } from "@/lib/label";
import type { FoodItem, Meal, MealEntry } from "@/lib/schema";
import { loadDrinks, loadWater, loadWaterGoal, saveDrinks, saveWater, saveWaterGoal } from "@/lib/storage";
import { dayWater, drinkItem, MAX_DRINK_ML, perBottle, validMl, waterGoalFor, type FluidKind, type SavedDrink, type WaterLog } from "@/lib/water";

const CUPS = [200, 500];
const btn = "rounded-lg border px-3 py-1.5 text-sm hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-800";

export function WaterCard({
  date,
  meal,
  profile,
  dayEntries,
  onDrink,
  onSetProfile,
}: {
  date: string;
  meal: Meal;
  profile: Profile | null;
  dayEntries: MealEntry[];
  /** 열량이 있는 음료는 식사 기록에 넣음 (마신 양은 거기서 셈) */
  onDrink: (item: FoodItem) => void;
  onSetProfile: () => void;
}) {
  const [logs, setLogs] = useState<WaterLog[]>([]);
  const [drinks, setDrinks] = useState<SavedDrink[]>([]);
  const [ownGoal, setOwnGoal] = useState<number | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [custom, setCustom] = useState(0);
  const [label, setLabel] = useState<LabelResult | null>(null); // 라벨에서 읽어 확인 중인 값
  const [picked, setPicked] = useState<string | null>(null); // 마신 양을 고르는 중인 제품
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // 브라우저 저장소에서 처음 한 번 불러옴 (page.tsx의 기록과 같은 방식)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 외부 저장소에서 초기값을 한 번 불러오는 용도
    setLogs(loadWater());
    setDrinks(loadDrinks());
    setOwnGoal(loadWaterGoal());
  }, []);

  const today = useMemo(() => logs.filter((l) => l.date === date), [logs, date]);
  const sum = useMemo(() => dayWater(today, dayEntries), [today, dayEntries]);
  const goal = ownGoal ?? waterGoalFor(profile);
  const pickedDrink = drinks.find((d) => d.id === picked);

  function updateLogs(next: WaterLog[]) {
    setLogs(next);
    saveWater(next);
  }
  function updateDrinks(next: SavedDrink[]) {
    setDrinks(next);
    saveDrinks(next);
  }
  function setGoal(ml: number | null) {
    setOwnGoal(ml);
    saveWaterGoal(ml);
  }

  function addLog(ml: number, kind: FluidKind = "water", name = "물") {
    if (!validMl(ml)) return setMessage({ text: `1~${MAX_DRINK_ML.toLocaleString()}mL 사이로 넣어 주세요.`, error: true });
    updateLogs([...logs, { id: crypto.randomUUID(), date, ml: Math.round(ml), kind, name }]);
    setMessage(null);
  }

  function drink(d: SavedDrink, amount: number, list = drinks) {
    const ml = Math.round(amount);
    if (!validMl(ml)) return setMessage({ text: "마신 양을 넣어 주세요.", error: true });
    const item = drinkItem(d, ml);
    if (item) {
      onDrink(item);
      setMessage({ text: `${d.name} ${ml}mL를 ${meal} 기록에 넣었어요 (${item.calories}kcal)` });
    } else {
      addLog(ml, d.kind, d.name);
    }
    updateDrinks(list.map((x) => (x.id === d.id ? { ...x, lastMl: ml } : x)));
    setPicked(null);
  }

  async function readPhoto(file: File | undefined) {
    if (!file || reading) return;
    setMessage(null);
    setLabel(null);
    setPicked(null);
    setReading(true);
    try {
      // 라벨의 작은 글씨를 읽어야 해서 식사 사진보다 크게 보냄
      setLabel(await postJson<LabelResult>("/api/label", { image: await resizeImage(file, 1568, 0.88) }));
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "라벨을 읽지 못했습니다.", error: true });
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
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
          <button key={ml} onClick={() => addLog(ml)} className={btn}>
            +{ml}mL
          </button>
        ))}
        <span className="flex items-center gap-1 text-sm">
          <span className="sr-only">직접 입력</span>
          <NumInput value={custom} onChange={setCustom} className="w-16 py-1.5" /> mL
          <button
            onClick={() => {
              addLog(custom);
              if (validMl(custom)) setCustom(0);
            }}
            disabled={custom <= 0}
            className={btn}
          >
            추가
          </button>
        </span>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="물·음료 라벨 사진"
          onChange={(e) => readPhoto(e.target.files?.[0])}
        />
        <button onClick={() => fileRef.current?.click()} disabled={reading} className={btn}>
          {reading ? "읽는 중…" : "📷 라벨 찍기"}
        </button>
      </div>

      {drinks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-gray-500">⭐ 내 음료</span>
          {drinks.map((d) => (
            <span key={d.id} className="flex max-w-full items-stretch rounded-full border">
              <button onClick={() => drink(d, d.lastMl)} title="지난번과 같은 양을 바로 기록" className="min-w-0 truncate py-1 pl-3 pr-1.5">
                {d.name} <span className="text-gray-400">{d.lastMl}mL</span>
              </button>
              <button
                onClick={() => setPicked(picked === d.id ? null : d.id)}
                aria-label={`${d.name} 양 고르기`}
                aria-expanded={picked === d.id}
                className="border-l px-2.5 text-gray-500"
              >
                ⋯
              </button>
            </span>
          ))}
        </div>
      )}

      {pickedDrink && (
        <DrinkPicker
          key={pickedDrink.id}
          drink={pickedDrink}
          onDrink={(ml) => drink(pickedDrink, ml)}
          onRemove={() => {
            updateDrinks(drinks.filter((d) => d.id !== pickedDrink.id));
            setPicked(null);
          }}
        />
      )}

      {label && (
        <LabelForm
          label={label}
          onCancel={() => setLabel(null)}
          onSave={(d) => {
            // 같은 이름·용량이면 새 값으로 바꿈
            updateDrinks([d, ...drinks.filter((x) => !(x.name === d.name && x.ml === d.ml))]);
            setLabel(null);
            setPicked(d.id);
          }}
        />
      )}

      {message && (
        <p role="status" className={`text-sm ${message.error ? "text-red-600" : "text-gray-500"}`}>
          {message.text}
        </p>
      )}

      {(today.length > 0 || sum.fromMeals.length > 0) && (
        <div className="flex flex-wrap gap-1.5 text-xs text-gray-600 dark:text-gray-300">
          {today.map((l) => (
            <span key={l.id} className="rounded bg-gray-100 px-2 py-0.5 dark:bg-gray-800">
              {l.name} {l.ml}mL
              <button
                onClick={() => updateLogs(logs.filter((x) => x.id !== l.id))}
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

// 마신 양 고르기
function DrinkPicker({ drink: d, onDrink, onRemove }: { drink: SavedDrink; onDrink: (ml: number) => void; onRemove: () => void }) {
  const [ml, setMl] = useState(0);
  const n = d.nutrition;
  return (
    <div className="space-y-2 rounded-lg bg-gray-100 p-3 text-sm dark:bg-gray-800">
      <div>
        <b>{d.name}</b> 얼마나 마셨나요?
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {([["한 병 다", 1], ["반 병", 0.5], ["¼", 0.25]] as const).map(([t, k]) => (
          <button key={t} onClick={() => onDrink(d.ml * k)} className={btn}>
            {t} <span className="text-xs text-gray-500">{Math.round(d.ml * k)}mL</span>
          </button>
        ))}
        <span className="flex items-center gap-1">
          <NumInput value={ml} onChange={setMl} className="w-16 py-1.5" /> mL
          <button onClick={() => onDrink(ml)} disabled={!validMl(ml)} className={btn}>
            기록
          </button>
        </span>
      </div>
      <div className="space-y-0.5 text-xs text-gray-500">
        {n && (
          <p>
            한 병({d.ml}mL): {n.calories}kcal · 탄 {n.carbs_g}g · 단 {n.protein_g}g · 지 {n.fat_g}g
            {n.sugar_g !== null && ` · 당류 ${n.sugar_g}g`}
            {n.sodium_mg !== null && ` · 나트륨 ${n.sodium_mg}mg`}
          </p>
        )}
        {d.minerals.length > 0 && <p>무기물질(라벨 표시, 참고용): {d.minerals.join(", ")}</p>}
        <button onClick={onRemove} className="text-red-500 underline">
          내 음료에서 빼기
        </button>
      </div>
    </div>
  );
}

const FIELDS = [
  ["calories", "열량", "kcal"],
  ["carbs_g", "탄수화물", "g"],
  ["sugar_g", "당류", "g"],
  ["protein_g", "단백질", "g"],
  ["fat_g", "지방", "g"],
  ["sodium_mg", "나트륨", "mg"],
] as const;

// 라벨에서 읽은 값 확인·수정. 확인을 눌러야 저장됨
function LabelForm({ label, onSave, onCancel }: { label: LabelResult; onSave: (d: SavedDrink) => void; onCancel: () => void }) {
  const [name, setName] = useState(label.name);
  const [ml, setMl] = useState(label.ml ?? 0);
  const [n, setN] = useState(label.nutrition);
  const [basis, setBasis] = useState(label.basisMl); // null이면 한 병 전체
  const basisMl = basis ?? ml;
  const ok = name.trim() && validMl(ml) && (!n || validMl(basisMl));
  const total = n && ok ? perBottle(n, basisMl, ml) : null;
  return (
    <div className="space-y-3 rounded-lg border-2 border-sky-400 p-3 text-sm">
      <div className="font-medium">라벨에서 읽은 값이 맞는지 확인해 주세요</div>
      {label.notes.length > 0 && (
        <ul className="space-y-0.5 rounded bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          {label.notes.map((t) => (
            <li key={t}>⚠️ {t}</li>
          ))}
        </ul>
      )}
      <label className="flex items-center gap-2">
        <span className="shrink-0 text-gray-500">제품명</span>
        <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 rounded border px-2 py-1" />
      </label>
      <label className="flex items-center gap-1">
        <span className="mr-1 text-gray-500">한 병 용량</span>
        <NumInput value={ml} onChange={setMl} className="w-20 py-1" /> mL
      </label>
      {n && (
        <div>
          <label className="mb-1.5 flex items-center gap-1 text-xs text-gray-500">
            영양성분표에 적힌 값 — <NumInput value={basisMl} onChange={setBasis} className="w-14 py-0.5" /> mL당
          </label>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3">
            {FIELDS.map(([k, t, unit]) => (
              <label key={k} className="flex items-center justify-between gap-1 text-xs">
                <span className="text-gray-500">{t}</span>
                {n[k] === null ? (
                  <span className="text-gray-400">정보 없음</span>
                ) : (
                  <span>
                    <NumInput value={n[k]} onChange={(v) => setN({ ...n, [k]: v })} className="w-14 py-0.5" /> {unit}
                  </span>
                )}
              </label>
            ))}
          </div>
          {total && (
            <p className="mt-2 text-xs">
              한 병 {Math.round(ml)}mL를 다 마시면 <b>{total.calories}kcal</b>
              {total.sugar_g !== null && <> · 당류 {total.sugar_g}g</>}
            </p>
          )}
        </div>
      )}
      {label.minerals.length > 0 && (
        <p className="text-xs text-gray-500">무기물질(라벨 표시, 참고용): {label.minerals.join(", ")}</p>
      )}
      <div className="flex justify-end gap-2">
        <button onClick={onCancel} className="rounded border px-3 py-1.5">
          취소
        </button>
        <button
          disabled={!ok}
          onClick={() =>
            onSave({
              id: crypto.randomUUID(),
              name: name.trim(),
              kind: label.kind,
              ml: Math.round(ml),
              nutrition: total,
              minerals: label.minerals,
              lastMl: Math.round(ml),
            })
          }
          className="rounded brand-fill px-3 py-1.5 font-medium disabled:opacity-50"
        >
          맞아요, 저장
        </button>
      </div>
    </div>
  );
}
