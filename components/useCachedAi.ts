"use client";

import { useMemo, useState } from "react";
import { postJson } from "@/lib/image";
import { loadAi, saveAi, type AiKind, type CachedAi } from "@/lib/storage";

// AI 코치·내일 추천 카드 공통: 날짜별 캐시, 로딩/에러 상태, 기록 변경 감지(stale)
// 이 훅을 쓰는 컴포넌트는 마운트 후(date가 정해진 뒤)에만 렌더되므로 localStorage 접근이 안전함
export function useCachedAi<T>(kind: AiKind, url: string, date: string, sig: string) {
  const [saved, setSaved] = useState<{ date: string; value: CachedAi<T> } | null>(null);
  const cached = useMemo(() => (saved?.date === date ? saved.value : loadAi<T>(kind, date)), [saved, date, kind]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState({ date: "", msg: "" });

  // 기본은 JSON POST. 스트리밍처럼 다른 방식이 필요하면 fetcher를 넘김
  async function request(body: unknown, fetcher: () => Promise<T> = () => postJson<T>(url, body)) {
    const forDate = date;
    setLoading(true);
    setErr({ date: forDate, msg: "" });
    try {
      const result = await fetcher();
      const next = { sig, result, at: Date.now() };
      setSaved({ date: forDate, value: next });
      saveAi(kind, forDate, next);
    } catch (e) {
      setErr({ date: forDate, msg: e instanceof Error ? e.message : "요청에 실패했습니다." });
    } finally {
      setLoading(false);
    }
  }

  // 결과 일부만 바꿔 저장 (예: 추천 식단의 한 끼 교체). 기록 변경 감지 기준(sig)은 그대로 둠
  function update(result: T) {
    if (!cached) return;
    const next = { ...cached, result };
    setSaved({ date, value: next });
    saveAi(kind, date, next);
  }

  return {
    update,
    result: cached?.result ?? null,
    stale: !!cached && cached.sig !== sig,
    loading,
    error: err.date === date ? err.msg : "",
    request,
  };
}
