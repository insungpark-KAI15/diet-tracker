// 평가 스크립트 공용: 케이스를 트레이스와 함께 실행하고, 시간·토큰·비용 통계를 냄
import { TracedError, withTrace, type Trace, type TraceSummary } from "../trace";

/** fn을 트레이스 안에서 실행. 실패해도 trace는 돌려줌 */
export async function tracedCase<T>(
  name: string,
  fn: () => Promise<T>,
): Promise<{ result: T; trace: Trace } | { error: string; trace?: Trace }> {
  try {
    return await withTrace(name, fn);
  } catch (e) {
    if (e instanceof TracedError) return { error: String(e.original), trace: e.trace };
    return { error: String(e) };
  }
}

export type CostStats = {
  runs: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  avgLlmCalls: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  avgCostUsd: number;
  totalCostUsd: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** 순위 기반 백분위 (nearest-rank) */
export function percentile(values: number[], p: number) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

export function costStats(traces: (TraceSummary | undefined)[]): CostStats {
  const ts = traces.filter((t): t is TraceSummary => !!t);
  const n = ts.length || 1;
  const sum = (f: (t: TraceSummary) => number) => ts.reduce((a, t) => a + f(t), 0);
  const total = sum((t) => t.costUsd);
  const ms = ts.map((t) => t.ms);
  return {
    runs: ts.length,
    avgMs: Math.round(sum((t) => t.ms) / n),
    p50Ms: percentile(ms, 50),
    p95Ms: percentile(ms, 95),
    avgLlmCalls: r2(sum((t) => t.llmCalls) / n),
    avgInputTokens: Math.round(sum((t) => t.inputTokens) / n),
    avgOutputTokens: Math.round(sum((t) => t.outputTokens) / n),
    avgCostUsd: Math.round((total / n) * 1e5) / 1e5,
    totalCostUsd: Math.round(total * 1e4) / 1e4,
  };
}

const sec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const num = (n: number) => n.toLocaleString("en-US");

/** 리포트 표에 붙일 행: [지표 이름, 값 만들기] */
export const COST_ROWS: [string, (c: CostStats) => string][] = [
  ["응답 시간 평균 / p50 / p95", (c) => `${sec(c.avgMs)} / ${sec(c.p50Ms)} / ${sec(c.p95Ms)}`],
  ["LLM 호출 (건당 평균)", (c) => `${c.avgLlmCalls}회`],
  ["토큰 입력 / 출력 (건당 평균)", (c) => `${num(c.avgInputTokens)} / ${num(c.avgOutputTokens)}`],
  ["비용 (건당 평균)", (c) => `$${c.avgCostUsd.toFixed(4)}`],
  ["비용 (전체)", (c) => `$${c.totalCostUsd.toFixed(3)}`],
];
