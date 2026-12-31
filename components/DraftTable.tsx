"use client";

import Link from "next/link";
import { Fragment } from "react";
import {
  AMOUNTS,
  amountOf,
  emptyDraft,
  unitOptions,
  withAmount,
  withGrams,
  withNutrient,
  withQuantity,
  withUnit,
  type DraftItem,
} from "@/lib/draft";
import { KFCDB, ORIGIN_INFO, ORIGINS } from "@/lib/foodOrigins";
import type { FoodItem, FoodSource, ParseCheck } from "@/lib/schema";
import { NumInput } from "./NumInput";
import { traceText } from "@/lib/traceFormat";

const NUTRIENTS = [
  ["calories", "kcal"],
  ["carbs_g", "탄"],
  ["protein_g", "단"],
  ["fat_g", "지"],
] as const;

// 음식 목록 편집 표 — 새 기록 입력과 저장된 기록 편집에서 함께 사용
// 좁은 화면(휴대폰)에서는 음식마다 두 줄: 이름·수량·단위·빼기 / kcal·탄·단·지
export function DraftTable({ items, onChange }: { items: DraftItem[]; onChange: (items: DraftItem[]) => void }) {
  const update = (i: number, patch: (it: DraftItem) => DraftItem) =>
    onChange(items.map((it, j) => (j === i ? patch(it) : it)));

  const scalable = items.filter(canScale);
  const ratios = new Set(scalable.map(amountOf));
  return (
    <div className="space-y-1">
      {scalable.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-gray-500">전체 양</span>
          <AmountButtons
            name="전체"
            value={ratios.size === 1 ? [...ratios][0] : undefined}
            onPick={(r) => onChange(items.map((it) => (canScale(it) ? withAmount(it, r) : it)))}
          />
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm max-sm:block">
          <thead className="text-gray-500 max-sm:hidden">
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
          <tbody className="max-sm:block max-sm:divide-y max-sm:divide-gray-200 dark:max-sm:divide-gray-800">
            {items.map((it, i) => (
              <Fragment key={i}>
              <tr
                className={`max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-1 max-sm:gap-y-1.5 max-sm:pt-2 ${hasAmountRow(it) ? "max-sm:border-b-0!" : "max-sm:pb-2"} ${it.warn ? "bg-amber-50 dark:bg-amber-950/40" : ""}`}
              >
                <td className="whitespace-nowrap sm:py-0.5 max-sm:flex max-sm:min-w-0 max-sm:basis-[calc(100%-9rem)] max-sm:items-center">
                  {it.warn && (
                    <span title={it.warn} className="mr-0.5 cursor-help" aria-label="영양정보 확인 필요">
                      ⚠️
                    </span>
                  )}
                  <SourceBadge source={it.source} />
                  <input
                    value={it.name}
                    placeholder="음식 이름"
                    onChange={(e) => update(i, (x) => ({ ...x, name: e.target.value }))}
                    aria-label="음식 이름"
                    title={it.name}
                    className="w-40 rounded border px-1 max-sm:w-0 max-sm:grow"
                  />
                </td>
                <td className="text-center max-sm:w-12">
                  <NumInput
                    value={it.quantity}
                    onChange={(q) => update(i, (x) => withQuantity(x, q))}
                    className="w-12 max-sm:w-full"
                  />
                </td>
                <td className="text-center max-sm:w-16">
                  <UnitCell it={it} onChange={(next) => update(i, () => next)} />
                </td>
                {NUTRIENTS.map(([k, label]) => (
                  <td
                    key={k}
                    className={`text-center max-sm:order-1 max-sm:min-w-0 max-sm:grow ${k === "calories" ? "max-sm:basis-[26%]" : "max-sm:basis-[20%]"}`}
                  >
                    <label className="max-sm:flex max-sm:items-center max-sm:gap-1">
                      <span className="text-xs text-gray-500 sm:sr-only">{label}</span>
                      <NumInput
                        value={it[k]}
                        onChange={(v) => update(i, (x) => withNutrient(x, k, v))}
                        className="w-12 max-sm:w-0 max-sm:grow max-sm:px-0.5"
                      />
                    </label>
                  </td>
                ))}
                <td className="max-sm:w-5 max-sm:text-center">
                  <button
                    onClick={() => onChange(items.filter((_, j) => j !== i))}
                    className="text-red-500"
                    aria-label={`${it.name || "항목"} 빼기`}
                  >
                    ✕
                  </button>
                </td>
              </tr>
              {hasAmountRow(it) && (
                <tr className={`max-sm:block ${it.warn ? "bg-amber-50 dark:bg-amber-950/40" : ""}`}>
                  <td colSpan={8} className="max-sm:block max-sm:pt-1.5 max-sm:pb-2 sm:pb-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      {canScale(it) && (
                        <AmountButtons
                          name={it.name}
                          value={amountOf(it)}
                          onPick={(r) => update(i, (x) => withAmount(x, r))}
                        />
                      )}
                      {it.per.grams > 0 && (
                        <label className="flex items-center gap-1 text-gray-500">
                          중량
                          <NumInput
                            value={it.grams}
                            onChange={(g) => update(i, (x) => withGrams(x, g))}
                            className="w-14 text-foreground"
                          />
                          {it.source?.type === "label" ? "g·ml" : "g"}
                        </label>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <button onClick={() => onChange([...items, emptyDraft()])} className="text-xs text-gray-500 hover:underline">
        + 직접 입력 줄 추가
      </button>
    </div>
  );
}

// 적게·보통·많이로 바꿀 수 있는 줄: 분석한 양이 있고 계산할 값이 있을 때 (빈 직접 입력 줄은 제외)
const canScale = (it: DraftItem) => !!it.base && (it.per.calories > 0 || it.per.grams > 0);

const hasAmountRow = (it: DraftItem) => canScale(it) || it.per.grams > 0;

// 분석한 양이 "보통". 적게는 절반, 많이는 1.5배
function AmountButtons({
  name,
  value,
  onPick,
}: {
  name: string;
  value: number | undefined;
  onPick: (ratio: number) => void;
}) {
  return (
    <span role="group" aria-label={`${name || "항목"} 먹은 양`} className="inline-flex gap-1">
      {AMOUNTS.map((a) => (
        <button
          key={a.label}
          onClick={() => onPick(a.ratio)}
          aria-pressed={value === a.ratio}
          title={a.ratio === 1 ? "분석한 양 그대로" : `분석한 양의 ${a.ratio}배`}
          className={`rounded-full border px-2.5 py-1 ${value === a.ratio ? "brand-fill" : "text-gray-600 dark:text-gray-300"}`}
        >
          {a.label}
        </button>
      ))}
    </span>
  );
}

// 단위: 중량을 알면 "그릇 / 1인분 / 100g / g" 중에서 골라 수량을 환산, 모르면(직접 입력 줄) 글자로 입력
function UnitCell({ it, onChange }: { it: DraftItem; onChange: (it: DraftItem) => void }) {
  const opts = unitOptions(it);
  if (opts.length === 0) {
    return (
      <input
        value={it.unit}
        onChange={(e) => onChange({ ...it, unit: e.target.value })}
        aria-label="단위"
        className="w-14 rounded border px-1 text-right max-sm:w-full"
      />
    );
  }
  return (
    <select
      value={0}
      onChange={(e) => onChange(withUnit(it, opts[Number(e.target.value)]))}
      aria-label={`${it.name || "항목"} 단위`}
      title="단위를 바꾸면 먹은 양은 그대로 두고 수량만 환산해요"
      className="w-20 rounded border bg-transparent px-1 text-right max-sm:w-full"
    >
      {opts.map((o, k) => (
        <option key={o.label} value={k}>
          {k === 0 ? it.unit : o.label}
        </option>
      ))}
    </select>
  );
}

// 여러 명이 함께 먹는 상차림: 추정 인원으로 1인분을 나눴다고 알리고, 인원을 바꿀 수 있게 함
// AI가 1명으로 봤어도 사진 속 음식이 이만큼 많으면 인원을 물어봄
export const MANY_DISHES = 8;

export function SharedMealNote({
  estimated,
  people,
  count,
  onChange,
}: {
  estimated: number;
  people: number;
  count: number; // 음식 가짓수
  onChange: (n: number) => void;
}) {
  const options = [...new Set([1, 2, 3, 4, 5, 6, estimated])].sort((a, b) => a - b);
  return (
    <div className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
      <div>
        {estimated > 1
          ? `👥 여러 명이 함께 먹는 상차림으로 보여요 (사진 속 약 ${estimated}인분). `
          : `👥 음식이 ${count}가지로 많아요. 혼자 다 드셨나요? 함께 드셨다면 인원을 고르면 1인분으로 나눠요. `}
        {people > 1 ? `${people}명으로 나눈 1인분을 기록해요.` : "나누지 않고 전체를 기록해요."}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <span>몇 명이 드셨나요?</span>
        {options.map((n) => (
          <button
            key={n}
            onClick={() => onChange(n)}
            aria-pressed={n === people}
            className={`rounded border px-2 py-0.5 ${
              n === people
                ? "border-sky-600 bg-sky-600 text-white"
                : "border-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900"
            }`}
          >
            {n === 1 ? "혼자 다 먹음" : `${n}명`}
          </button>
        ))}
      </div>
    </div>
  );
}

// 영양값 출처 표시: 식약처·해외 공공 DB에서 계산(초록) / AI 추정(회색). 직접 고쳤거나 예전 기록이면 표시 안 함
export function SourceBadge({ source }: { source?: FoodSource }) {
  if (!source) return null;
  if (source.type === "label") {
    return (
      <span
        title={source.estimated ? "열량은 포장 라벨 값, 탄수화물·단백질·지방은 비슷한 음식으로 추정" : "포장 라벨에서 읽은 값"}
        className="mr-1 shrink-0 rounded bg-sky-100 px-1 text-[10px] text-sky-800 dark:bg-sky-900/50 dark:text-sky-300"
      >
        {source.estimated ? "라벨·추정" : "라벨"}
      </span>
    );
  }
  const db = source.type === "db";
  const origin = source.type === "db" && source.origin ? ORIGIN_INFO[source.origin] : undefined;
  return (
    <span
      title={
        db
          ? `${origin ? `${origin.short} 식품영양 DB` : source.dose ? "식약처 건강기능식품 DB" : source.product ? "식약처 가공식품 DB" : "식약처 식품영양성분 DB"}: ${source.name}${source.brand ? ` (${source.brand})` : ""}${source.products ? ` · 같은 종류 제품 ${source.products}개의 중앙값` : source.merged ? ` · 자료 ${source.merged}개 평균` : ` · ${source.code}`}`
          : "DB에서 맞는 음식을 못 찾아 AI가 추정한 값"
      }
      className={`mr-1 cursor-help rounded px-1 text-[10px] ${
        db
          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300"
          : "bg-gray-100 text-gray-500 dark:bg-gray-800"
      }`}
    >
      {db ? (origin ? `${origin.country} DB` : "DB") : "AI"}
    </span>
  );
}

// AI가 정한 양과 DB 평균값으로 계산한 음식이 있으면 대략치라고 알림 (라벨을 읽거나 직접 적은 값만 있으면 표시 안 함)
export function EstimateNote({ items }: { items: FoodItem[] }) {
  if (!items.some((i) => i.source?.type === "db" || i.source?.type === "ai")) return null;
  return (
    <p className="rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300">
      📏 정확한 값이 아니라 <b>대략적인 수치</b>예요. 양을 적지 않은 음식은 보통 먹는 양으로 계산했으니, 실제와 다르면
      수량·중량을 고쳐 주세요. 음식 아래에 <b>적게(절반)·보통·많이(1.5배)</b>가 보이면 눌러서 바로 바꿀 수 있어요.
    </p>
  );
}

// 공공 DB 값을 쓴 음식의 출처를 글로 표시 (휴대폰에서는 배지 설명을 볼 수 없고, 출처 표기가 이용 조건)
export function DbSourceNote({ items }: { items: FoodItem[] }) {
  const used = ORIGINS.map((o) => ({
    o,
    names: [...new Set(items.flatMap((i) => (i.source?.type === "db" && i.source.origin === o ? [i.source.name] : [])))],
  })).filter((u) => u.names.length);
  const db = items.flatMap((i) => (i.source?.type === "db" && !i.source.origin ? [i.source] : []));
  const kinds = [...new Map(db.flatMap((s) => (s.products ? [[s.code, s] as const] : []))).values()];
  const supplements = [...new Map(db.flatMap((s) => (s.dose && !s.products ? [[s.code, s] as const] : []))).values()];
  if (!used.length && !db.length) return null;
  return (
    <p className="text-xs break-words text-gray-500">
      {kinds.length > 0 && (
        <>
          {kinds.map((s) => `${s.name}: 제품 이름이 없어 같은 종류 제품 ${s.products!.toLocaleString()}개의 중앙값으로 계산했어요. `)}
          제품 이름을 적으면 그 제품 값으로 계산해요.
          <br />
        </>
      )}
      {supplements.map((s) => (
        <span key={s.code} className="block">
          💊 {s.name} {s.dose} 기준 신고 함량: {s.nutrients ?? "비타민·무기질 함량이 DB에 없어요"}
        </span>
      ))}
      출처:{" "}
      {db.length > 0 && `${KFCDB.notice} (${KFCDB.noticeEn})`}
      {db.length > 0 && used.length > 0 && " · "}
      {used.map(({ o, names }, i) => (
        <span key={o}>
          {i > 0 && " · "}
          {ORIGIN_INFO[o].agency}, {ORIGIN_INFO[o].dataset} — {names.join(", ")}
        </span>
      ))}{" "}
      <Link href="/sources" className="underline">
        이용 조건
      </Link>
    </p>
  );
}

// 음식 분석 그래프(분석 → 영양정보 검사 → 재분석) 결과 안내
export function ParseCheckNote({ check }: { check: ParseCheck }) {
  const retried = check.attempts > 1;
  const general = check.issues.filter((i) => !i.item); // 특정 항목이 아닌 문제 (예: 입력한 음식 누락)
  const last = check.log.at(-1);
  const grounded =
    last?.db !== undefined && last.count > 0 ? (
      <div className="text-xs text-gray-500">
        🔎 {last.count}개 중 {last.db}개는 공공 식품영양 DB 값으로 계산했어요 (DB 배지에 마우스를 올리면 근거
        항목이 보여요)
      </div>
    ) : null;
  const meta = (
    <>
      {grounded}
      {check.trace && <div className="text-xs text-gray-400">{traceText(check.trace)}</div>}
    </>
  );
  if (!retried && check.issues.length === 0) return meta;
  return (
    <>
      {meta}
      <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
        {retried && (
          <div>
            🔁 영양정보가 부족해서 {check.attempts - 1}번 다시 분석했어요
            {check.issues.length === 0 ? " — 모두 보완됨 ✅" : ""}
          </div>
        )}
        {check.issues.length > 0 && (
          <div>⚠️ 표시된 항목은 영양값을 직접 확인해 주세요. (아이콘에 마우스를 올리면 이유가 보여요)</div>
        )}
        {general.map((g, i) => (
          <div key={i}>• {g.message}</div>
        ))}
        {retried && (
          <details className="mt-1">
            <summary className="cursor-pointer select-none text-amber-700/80">검사 과정 보기</summary>
            <ul className="mt-1 space-y-0.5">
              {check.log.map((l) => (
                <li key={l.attempt}>
                  {l.attempt}차: {l.count}개 음식
                  {l.db !== undefined ? ` (DB ${l.db}개)` : ""} · {l.issues.length ? l.issues.join(" / ") : "문제 없음"}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </>
  );
}
