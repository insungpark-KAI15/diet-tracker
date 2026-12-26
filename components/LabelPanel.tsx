"use client";

import { useRef, useState } from "react";
import { NumInput } from "@/components/NumInput";
import type { Place, Products } from "@/components/useProducts";
import { dailyPct, lacksMacros, scaleNutrition, validSize, type LabelNutrition, type LabelResult, type Product } from "@/lib/product";

export const btn = "rounded-lg border px-3 py-1.5 text-sm hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-800";

export function LabelButton({
  products: s,
  from,
  current,
  children,
}: {
  products: Products;
  from: Place;
  /** 확인 중인 값에 다른 면을 더할 때 */
  current?: LabelResult;
  children: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={current ? "다른 면 사진" : from === "water" ? "물·음료 라벨 사진" : "식품 라벨 사진"}
        onChange={(e) => {
          const file = e.target.files?.[0];
          s.scan(file, from, current);
          e.target.value = "";
        }}
      />
      <button onClick={() => ref.current?.click()} disabled={s.reading} className={btn}>
        {s.reading && s.place === from ? "읽는 중…" : children}
      </button>
    </>
  );
}

// 등록한 제품 목록, 먹은 양 고르기, 라벨 확인 화면
export function LabelPanel({ products: s, place }: { products: Products; place: Place }) {
  const mine = s.products.filter((p) => s.placeOf(p) === place);
  const picked = s.picked && s.placeOf(s.picked) === place ? s.picked : undefined;
  return (
    <>
      {mine.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-gray-500">⭐ {place === "water" ? "내 음료" : "내 제품"}</span>
          {mine.map((p) => (
            <span key={p.id} className="flex max-w-full items-stretch rounded-full border">
              <button onClick={() => s.eat(p, p.last)} title="지난번과 같은 양을 바로 기록" className="min-w-0 truncate py-1 pl-3 pr-1.5">
                {p.name}{" "}
                <span className="text-gray-400">
                  {p.last}
                  {p.unit}
                </span>
              </button>
              <button
                onClick={() => s.toggle(p.id)}
                aria-label={`${p.name} 양 고르기`}
                aria-expanded={picked?.id === p.id}
                className="border-l px-2.5 text-gray-500"
              >
                ⋯
              </button>
            </span>
          ))}
        </div>
      )}
      {picked && <AmountPicker key={picked.id} p={picked} meal={s.meal} onEat={(n) => s.eat(picked, n)} onRemove={() => s.remove(picked.id)} />}
      {s.label && s.place === place && <LabelForm key={s.scans} label={s.label} products={s} />}
      {s.message?.place === place && (
        <p role="status" className={`text-sm ${s.message.error ? "text-red-600" : "text-gray-500"}`}>
          {s.message.text}
        </p>
      )}
    </>
  );
}

function AmountPicker({ p, meal, onEat, onRemove }: { p: Product; meal: string; onEat: (n: number) => void; onRemove: () => void }) {
  const [n, setN] = useState(0);
  const food = p.kind === "food";
  const amounts: [string, number][] = [
    [food ? "전부" : "한 병 다", p.size],
    ...(p.piece ? ([[`표 기준 1회`, p.piece]] as [string, number][]) : []),
    ["절반", p.size / 2],
    ["¼", p.size / 4],
  ];
  return (
    <div className="space-y-2 rounded-lg bg-gray-100 p-3 text-sm dark:bg-gray-800">
      <div>
        <b>{p.name}</b> 얼마나 {food ? "드셨나요" : "마셨나요"}? <span className="text-xs text-gray-500">({meal}에 기록)</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {amounts.map(([t, v]) => (
          <button key={t} onClick={() => onEat(v)} className={btn}>
            {t}{" "}
            <span className="text-xs text-gray-500">
              {Math.round(v)}
              {p.unit}
            </span>
          </button>
        ))}
        <span className="flex items-center gap-1">
          <NumInput value={n} onChange={setN} className="w-16 py-1.5" /> {p.unit}
          <button onClick={() => onEat(n)} disabled={!validSize(n)} className={btn}>
            기록
          </button>
        </span>
      </div>
      <div className="space-y-0.5 text-xs text-gray-500">
        {p.nutrition && (
          <p>
            전체 {p.size}
            {p.unit}: {p.nutrition.calories}kcal · 탄 {p.nutrition.carbs_g}g · 단 {p.nutrition.protein_g}g · 지 {p.nutrition.fat_g}g
            <SugarSodium n={p.nutrition} />
            {p.estimated && " · 탄·단·지는 라벨에 없어 추정한 값"}
          </p>
        )}
        {p.minerals.length > 0 && <p>무기물질(라벨 표시, 참고용): {p.minerals.join(", ")}</p>}
        {p.allergens.length > 0 && <Allergens list={p.allergens} />}
        <button onClick={onRemove} className="text-red-500 underline">
          목록에서 빼기
        </button>
      </div>
    </div>
  );
}

// 당류·나트륨은 하루 기준치(식약처)의 몇 %인지 함께 표시
function SugarSodium({ n }: { n: LabelNutrition }) {
  return (
    <>
      {n.sugar_g !== null && ` · 당류 ${n.sugar_g}g(하루 기준치 ${dailyPct("sugar_g", n.sugar_g)}%)`}
      {n.sodium_mg !== null && ` · 나트륨 ${n.sodium_mg.toLocaleString()}mg(${dailyPct("sodium_mg", n.sodium_mg)}%)`}
    </>
  );
}

const Allergens = ({ list }: { list: string[] }) => (
  <p className="text-amber-700 dark:text-amber-400">
    알레르기 표시: {list.join(", ")} — 사진에서 읽은 것이니 알레르기가 있으면 포장을 직접 확인하세요.
  </p>
);

const FIELDS = [
  ["calories", "열량", "kcal"],
  ["carbs_g", "탄수화물", "g"],
  ["sugar_g", "당류", "g"],
  ["protein_g", "단백질", "g"],
  ["fat_g", "지방", "g"],
  ["sodium_mg", "나트륨", "mg"],
] as const;
const EMPTY: LabelNutrition = { calories: 0, carbs_g: 0, protein_g: 0, fat_g: 0, sugar_g: null, sodium_mg: null };

// 라벨에서 읽은 값 확인·수정. 확인을 눌러야 저장됨
function LabelForm({ label, products: s }: { label: LabelResult; products: Products }) {
  const food = label.kind === "food";
  const [name, setName] = useState(label.name);
  const [size, setSize] = useState(label.size ?? 0);
  // 식품은 열량이 있어야 기록할 수 있으므로, 표를 못 읽었으면 직접 넣게 빈 칸을 보여 줌
  const [n, setN] = useState(label.nutrition ?? (food ? EMPTY : null));
  const [basisText, setBasis] = useState(label.basis); // null이면 전체
  const [estimated, setEstimated] = useState(label.estimated);
  const [estimating, setEstimating] = useState(false);
  const basis = basisText ?? size;
  const ok = name.trim() && validSize(size) && (!n || validSize(basis)) && !(food && !label.nutrition && !n?.calories);
  const total = n && ok ? scaleNutrition(n, basis, size) : null;
  // 고친 내용을 지킨 채 다른 면을 더함
  const current: LabelResult = {
    ...label,
    name: name.trim(),
    size: size > 0 ? size : null,
    nutrition: label.nutrition || n?.calories ? n : null,
    basis: basisText,
    table: n && (n.carbs_g || n.protein_g || n.fat_g) && !estimated ? 3 : label.table || (n?.calories ? 1 : 0),
    estimated,
  };
  return (
    <div className="space-y-3 rounded-lg border-2 border-sky-400 p-3 text-sm">
      <div className="font-medium">라벨에서 읽은 값이 맞는지 확인해 주세요</div>
      {label.notes.length > 0 && (
        <ul className="space-y-0.5 rounded bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          {label.notes.map((t) => (
            <li key={t.text}>⚠️ {t.text}</li>
          ))}
        </ul>
      )}
      <label className="flex items-center gap-2">
        <span className="shrink-0 text-gray-500">제품명</span>
        <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 rounded border px-2 py-1" />
      </label>
      <label className="flex items-center gap-1">
        <span className="mr-1 text-gray-500">{food ? "전체 내용량" : "한 병 용량"}</span>
        <NumInput value={size} onChange={setSize} className="w-20 py-1" /> {label.unit}
      </label>
      {n && (
        <div>
          <label className="mb-1.5 flex items-center gap-1 text-xs text-gray-500">
            영양성분표에 적힌 값 — <NumInput value={basis} onChange={setBasis} className="w-14 py-0.5" /> {label.unit}당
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
          {(estimated || lacksMacros(n)) && (
            <div className="mt-2 space-y-1.5 text-xs">
              {estimated ? (
                <p className="text-gray-500">탄·단·지는 비슷한 음식의 비율을 라벨 열량에 맞춘 추정값이에요. 고칠 수 있어요.</p>
              ) : (
                <>
                  <p className="text-amber-800 dark:text-amber-300">
                    ⚠️ 탄수화물·단백질·지방은 이 사진에 없습니다. 비워 두면 하루 합계가 실제보다 적게 나와요.
                  </p>
                  <button
                    disabled={estimating || !validSize(size) || !(name.trim() || label.dish)}
                    onClick={async () => {
                      setEstimating(true);
                      const filled = await s.estimate({ ...label, name }, n, size);
                      setEstimating(false);
                      if (!filled) return;
                      setN(filled);
                      setEstimated(true);
                    }}
                    className={btn}
                  >
                    {estimating ? "추정 중…" : "✨ 탄·단·지 추정해서 채우기"}
                  </button>
                </>
              )}
            </div>
          )}
          {total && (
            <p className="mt-2 text-xs">
              전체 {size}
              {label.unit}를 다 {food ? "먹으면" : "마시면"} <b>{total.calories.toLocaleString()}kcal</b>
              <SugarSodium n={total} />
            </p>
          )}
        </div>
      )}
      {label.minerals.length > 0 && (
        <p className="text-xs text-gray-500">무기물질(라벨 표시, 참고용): {label.minerals.join(", ")}</p>
      )}
      {label.allergens.length > 0 && (
        <div className="text-xs">
          <Allergens list={label.allergens} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <LabelButton products={s} from={s.place} current={current}>
          📷 다른 면 더 찍기
        </LabelButton>
        <span className="text-xs text-gray-500">제품명이나 성분표가 다른 면에 있을 때</span>
      </div>
      <div className="flex justify-end gap-2">
        <button onClick={s.cancel} className="rounded border px-3 py-1.5">
          취소
        </button>
        <button
          disabled={!ok || estimating}
          onClick={() =>
            s.save({
              id: crypto.randomUUID(),
              name: name.trim(),
              kind: label.kind,
              unit: label.unit,
              size,
              ...(food && n && basis < size && basis !== 100 ? { piece: basis } : {}),
              nutrition: total,
              minerals: label.minerals,
              allergens: label.allergens,
              ...(estimated ? { estimated } : {}),
              last: Math.round(size),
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
