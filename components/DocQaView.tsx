"use client";

import { useState } from "react";
import { postJson } from "@/lib/image";
import type { AskResult } from "@/lib/docs/types";
import { traceText } from "@/lib/traceFormat";

const EXAMPLES = ["나트륨은 하루에 얼마까지 괜찮아?", "탄수화물·단백질·지방 비율은 어떻게 맞춰?", "단 음료는 줄여야 해?"];

const STATUS = {
  answered: { label: "✅ 평가 통과", box: "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30" },
  no_docs: { label: "📭 관련 자료 없음", box: "bg-gray-50 dark:bg-gray-900" },
  held: { label: "⚠️ 답변 보류", box: "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30" },
} as const;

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
          <p className="text-sm text-gray-500">공식 문서에 있는 내용만 답합니다. 관련 자료가 없으면 답변을 만들지 않습니다.</p>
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
            className="rounded bg-emerald-600 px-4 py-2 text-white disabled:opacity-50"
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
