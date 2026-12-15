// 자체 트레이싱: 요청 한 번(또는 평가 케이스 하나) 동안 그래프 노드·LLM 호출마다
// 걸린 시간, 토큰, 추정 비용을 모읍니다. 외부 서비스 키 없이 동작합니다.
//   - API: 서버 로그에 JSON 한 줄 + 응답의 check.trace (요약)
//   - 평가 스크립트: 케이스별 trace를 결과 JSON·리포트에 기록
import { AsyncLocalStorage } from "node:async_hooks";

export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };

export type Span = {
  kind: "node" | "llm";
  name: string;
  /** 트레이스 시작부터 몇 ms 뒤에 시작했는지 */
  at: number;
  ms: number;
  usage?: Usage;
  costUsd?: number;
  error?: string;
};

export type TraceSummary = {
  ms: number;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

export type Trace = TraceSummary & {
  id: string;
  name: string;
  startedAt: string;
  ok: boolean;
  error?: string;
  spans: Span[];
};

// claude-sonnet-5-5 단가 (USD / 100만 토큰). 캐시 쓰기는 5분 캐시 기준 입력의 1.25배
export const PRICE = { model: "claude-sonnet-5-5", input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 } as const;

/** usage.input은 캐시 읽기·쓰기를 포함한 전체 입력 토큰 (LangChain usage_metadata 기준) */
export function costOf(u: Usage): number {
  const plain = Math.max(0, u.input - u.cacheRead - u.cacheWrite);
  const usd =
    (plain * PRICE.input + u.cacheRead * PRICE.cacheRead + u.cacheWrite * PRICE.cacheWrite + u.output * PRICE.output) /
    1_000_000;
  return Math.round(usd * 1e6) / 1e6;
}

type Recorder = { t0: number; spans: Span[] };
const store = new AsyncLocalStorage<Recorder>();

const now = () => performance.now();
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

/** 트레이스 안에서 fn을 실행. 트레이스 밖이면 그냥 실행 */
async function span<T>(kind: Span["kind"], name: string, fn: () => Promise<T>, usageOf?: (r: T) => Usage | undefined) {
  const rec = store.getStore();
  if (!rec) return fn();
  const start = now();
  const s: Span = { kind, name, at: Math.round(start - rec.t0), ms: 0 };
  rec.spans.push(s); // 시작 순서대로 쌓이게 먼저 넣음
  try {
    const r = await fn();
    const u = usageOf?.(r);
    if (u) Object.assign(s, { usage: u, costUsd: costOf(u) });
    return r;
  } catch (e) {
    s.error = errText(e);
    throw e;
  } finally {
    s.ms = Math.round(now() - start);
  }
}

/** LLM 호출 하나를 기록. usageOf로 응답에서 토큰 사용량을 꺼냄 */
export function traceLlm<T>(name: string, fn: () => Promise<T>, usageOf: (r: T) => Usage | undefined) {
  return span("llm", name, fn, usageOf);
}

/** LangGraph 노드 함수를 감싸서 노드 실행 시간을 기록 */
export function tracedNode<S, R>(name: string, fn: (state: S) => R | Promise<R>) {
  return (state: S) => span("node", name, async () => fn(state));
}

export function summarize(spans: Span[], ms: number): TraceSummary {
  const llm = spans.filter((s) => s.kind === "llm");
  return {
    ms,
    llmCalls: llm.length,
    inputTokens: llm.reduce((a, s) => a + (s.usage?.input ?? 0), 0),
    outputTokens: llm.reduce((a, s) => a + (s.usage?.output ?? 0), 0),
    costUsd: Math.round(llm.reduce((a, s) => a + (s.costUsd ?? 0), 0) * 1e6) / 1e6,
  };
}

/** 실패해도 trace는 남도록 에러에 붙여서 다시 던짐 */
export class TracedError extends Error {
  constructor(
    readonly original: unknown,
    readonly trace: Trace,
  ) {
    super(errText(original));
  }
}

let seq = 0;
const newId = () => `${Date.now().toString(36)}-${(seq++ % 1296).toString(36).padStart(2, "0")}`;

/** fn 실행 동안의 노드·LLM 호출을 모아 trace로 돌려줌 */
export async function withTrace<T>(name: string, fn: () => Promise<T>): Promise<{ result: T; trace: Trace }> {
  const rec: Recorder = { t0: now(), spans: [] };
  const base = { id: newId(), name, startedAt: new Date().toISOString() };
  const finish = (ok: boolean, error?: string): Trace => {
    const ms = Math.round(now() - rec.t0);
    return { ...base, ...summarize(rec.spans, ms), ok, ...(error ? { error } : {}), spans: rec.spans };
  };
  try {
    const result = await store.run(rec, fn);
    return { result, trace: finish(true) };
  } catch (e) {
    throw new TracedError(e, finish(false, errText(e)));
  }
}

/** 서버 로그에 JSON 한 줄로 남김 (Vercel 로그에서 type:"trace"로 검색). TRACE_LOG=off면 끔 */
export function logTrace(trace: Trace) {
  if (process.env.TRACE_LOG === "off") return;
  console.log(JSON.stringify({ type: "trace", ...trace }));
}

/** API 라우트용: 트레이스를 남기고 결과와 요약을 돌려줌. 실패하면 원래 에러를 다시 던짐 */
export async function traced<T>(name: string, fn: () => Promise<T>): Promise<{ result: T; trace: TraceSummary }> {
  try {
    const { result, trace } = await withTrace(name, fn);
    logTrace(trace);
    return { result, trace: summaryOf(trace) };
  } catch (e) {
    if (e instanceof TracedError) {
      logTrace(e.trace);
      throw e.original;
    }
    throw e;
  }
}

export function summaryOf(t: Trace): TraceSummary {
  return {
    ms: t.ms,
    llmCalls: t.llmCalls,
    inputTokens: t.inputTokens,
    outputTokens: t.outputTokens,
    costUsd: t.costUsd,
  };
}
