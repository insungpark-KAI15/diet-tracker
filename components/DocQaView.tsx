"use client";

import { useState } from "react";
import { KFCDB, ORIGIN_INFO, ORIGINS } from "@/lib/foodOrigins";
import { postJson } from "@/lib/image";
import { DAILY } from "@/lib/product";
import { SODIUM_LIMIT, type AskResult, type FoodFact } from "@/lib/docs/types";
import { traceText } from "@/lib/traceFormat";

const EXAMPLES = ["나트륨은 하루에 얼마까지 괜찮아?", "탄수화물·단백질·지방 비율은 어떻게 맞춰?", "단 음료는 줄여야 해?", "김치"];

const STATUS = {
  answered: { label: "✅ 평가 통과", box: "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30" },
  no_docs: { label: "📭 관련 자료 없음", box: "bg-gray-50 dark:bg-gray-900" },
  food: { label: "🍚 음식 정보", box: "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30" },
  held: { label: "⚠️ 답변 보류", box: "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30" },
} as const;

const show = (v: number | null, unit: string) => (v === null ? "자료 없음" : `${v.toLocaleString()}${unit}`);

const servingName = (f: FoodFact) => (f.canMl ? `한 캔(${f.canMl}mL)` : `1인분 ${f.portion}g`);

/** 100g당 값과 하루 기준 대비 비율. 값이 없으면 0이 아니라 "자료 없음" */
function DailyLine({ label, value, unit, daily, food }: { label: string; value: number | null; unit: string; daily: number; food: FoodFact }) {
  const serving = food.canMl ?? food.portion;
  const pct = (v: number) => `${Math.round((v / daily) * 100)}%`;
  return (
    <div className="mt-1 text-xs">
      {label} {show(value, unit)}
      {value !== null && <> · 하루 기준의 약 {pct(value)}</>}
      {value !== null && serving && (
        <>
          {" "}
          ({servingName(food)}이면 약 {pct((value * serving) / 100)})
        </>
      )}
    </div>
  );
}

/** 공공 음식 DB 값을 그대로 보여 줌. 비교(%)도 AI가 아니라 여기서 계산 */
function FoodFacts({ foods }: { foods: FoodFact[] }) {
  const origins = ORIGINS.filter((o) => foods.some((f) => f.origin === o));
  return (
    <div className="space-y-2 border-t pt-3">
      <div className="font-medium">🍚 음식 영양정보 (100g당)</div>
      <ul className="space-y-2">
        {foods.map((f) => (
          <li key={f.name} className="rounded-lg border bg-white p-3 dark:bg-gray-950">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="font-medium">
                {f.name}
                {f.origin && (
                  <span className="ml-1 text-xs font-normal text-gray-500">
                    {ORIGIN_INFO[f.origin].flag} {ORIGIN_INFO[f.origin].country} 자료
                  </span>
                )}
              </span>
              <span>
                {show(f.kcal, "kcal")}
                {f.canMl && f.kcal !== null && (
                  <span className="ml-1 text-xs text-gray-500">· {servingName(f)} 약 {Math.round((f.kcal * f.canMl) / 100)}kcal</span>
                )}
              </span>
            </div>
            <div className="text-xs text-gray-500">
              탄수화물 {show(f.carbs, "g")} · 단백질 {show(f.protein, "g")} · 지방 {show(f.fat, "g")}
            </div>
            <DailyLine label="당류" value={f.sugar} unit="g" daily={DAILY.sugar_g} food={f} />
            <DailyLine label="나트륨" value={f.sodium} unit="mg" daily={SODIUM_LIMIT} food={f} />
          </li>
        ))}
      </ul>
      <p className="text-xs text-gray-500">
        {foods.some((f) => !f.origin) && <>출처: {KFCDB.notice} ({KFCDB.noticeEn}). </>}하루 기준은 당류 {DAILY.sugar_g}g(식약처 1일 영양성분 기준치), 나트륨 {SODIUM_LIMIT.toLocaleString()}mg(2025 한국인 영양소 섭취기준, 성인)이에요.
        만드는 법과 제품에 따라 값이 달라질 수 있어요.{foods.some((f) => f.canMl) && " 한 캔 값은 1mL를 1g으로 계산한 어림값이에요."}
      </p>
      {origins.map((o) => (
        <p key={o} className="text-xs break-words text-gray-500">
          {ORIGIN_INFO[o].flag} 식약처 음식 DB에 없어 {ORIGIN_INFO[o].country} 공공 자료를 썼어요:{" "}
          {foods.filter((f) => f.origin === o).map((f) => `${f.name}(${f.original})`).join(", ")}. {ORIGIN_INFO[o].notice.join(" ")}
        </p>
      ))}
    </div>
  );
}

export function DocQaView() {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [result, setResult] = useState<AskResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function ask(text: string) {
    const q = text.trim();
    if (!q || loading) return;
    setQuestion(q);
    setAsked(q);
    setResult(null);
    setError("");
    setLoading(true);
    try {
      setResult(await postJson<AskResult>("/api/ask", { question: q }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "답변을 받지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border p-4 space-y-3">
        <div>
          <div className="font-semibold">📚 영양 문서에 물어보기</div>
          <p className="text-sm text-gray-500">공식 문서에 있는 내용만 답합니다. 음식 이름을 넣으면 공공 음식 DB의 영양정보도 보여 줍니다.</p>
        </div>
        <div className="flex gap-2">
          <input
            value={question}
            maxLength={300}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && ask(question)}
            placeholder="예: 나트륨은 하루에 얼마까지 괜찮아?"
            aria-label="질문"
            className="min-w-0 flex-1 rounded border px-3 py-2"
          />
          <button
            onClick={() => ask(question)}
            disabled={loading || !question.trim()}
            className="rounded brand-fill px-4 py-2 font-medium disabled:opacity-50"
          >
            {loading ? "확인 중…" : "질문"}
          </button>
        </div>
        <div className="flex flex-wrap gap-1 text-xs">
          {EXAMPLES.map((q) => (
            <button
              key={q}
              onClick={() => ask(q)}
              disabled={loading}
              className="rounded-full border px-2 py-0.5 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-800"
            >
              {q}
            </button>
          ))}
        </div>
        {loading && <p className="animate-pulse text-sm text-gray-500">문서를 찾고 답변을 평가하는 중…</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </section>

      {result && (
        <section className={`rounded-xl border p-4 space-y-3 text-sm ${STATUS[result.status].box}`}>
          <div className="flex items-start justify-between gap-2">
            <span className="font-semibold">{asked}</span>
            <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs">{STATUS[result.status].label}</span>
          </div>
          <p className="whitespace-pre-wrap leading-relaxed">{result.message}</p>

          {result.status === "no_docs" && (
            <p className="text-gray-500">
              영양소 기준(나트륨·단백질·물 등)이나 음식 이름으로 물어보세요. 위의 예시를 눌러도 됩니다.
            </p>
          )}
          {result.foods.length > 0 && <FoodFacts foods={result.foods} />}

          {result.citations.length > 0 && (
            <ul className="space-y-2 border-t pt-3">
              {result.citations.map((c, i) => (
                <li key={i}>
                  <a href={c.url} target="_blank" rel="noreferrer" className="font-medium underline">
                    [{c.id}] {c.title} · {c.page}쪽
                  </a>
                  <blockquote className="mt-0.5 border-l-2 pl-2 text-gray-500">{c.quote}</blockquote>
                </li>
              ))}
            </ul>
          )}

          <details className="border-t pt-2 text-xs text-gray-500">
            <summary className="cursor-pointer">검색·평가 기록</summary>
            <div className="mt-2 space-y-2">
              {result.evaluation && (
                <p>
                  Claude 평가: 근거 충실 {result.evaluation.grounded ? "통과" : "미달"} · 질문 관련{" "}
                  {result.evaluation.relevant ? "통과" : "미달"}. {result.evaluation.reason}
                </p>
              )}
              {result.attempts > 1 && <p>답변을 {result.attempts}번 썼습니다.</p>}
              {result.issues.map((t, i) => (
                <p key={i}>문제: {t}</p>
              ))}
              {result.candidates.length ? (
                <ul>
                  {result.candidates.map((c, i) => (
                    <li key={i}>
                      {c.used ? "● 사용" : "○ 제외"} · 유사도 {c.score.toFixed(2)} · {c.title} {c.page}쪽
                    </li>
                  ))}
                </ul>
              ) : (
                <p>검색된 문서 조각이 없습니다.</p>
              )}
              {result.trace && <p>{traceText(result.trace)}</p>}
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
