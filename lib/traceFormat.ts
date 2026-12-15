// 화면·리포트용 트레이스 요약 문구 (브라우저에서도 쓰므로 lib/trace.ts와 분리)
import type { TraceSummary } from "./trace";

const n = (v: number) => v.toLocaleString("ko-KR");

/** 예: ⏱ 4.2초 · LLM 2회 · 토큰 3,410 (입력 3,100 / 출력 310) · 약 $0.0093 */
export function traceText(t: TraceSummary) {
  const tokens = t.inputTokens + t.outputTokens;
  return [
    `⏱ ${(t.ms / 1000).toFixed(1)}초`,
    `LLM ${t.llmCalls}회`,
    tokens ? `토큰 ${n(tokens)} (입력 ${n(t.inputTokens)} / 출력 ${n(t.outputTokens)})` : null,
    tokens ? `약 $${t.costUsd.toFixed(4)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
