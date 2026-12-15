import { ChatAnthropic } from "@langchain/anthropic";
import type { AIMessage, BaseMessage } from "@langchain/core/messages";
import type { z } from "zod";
import { traceLlm, type Usage } from "./trace";

// 테스트 전용: 실제 Claude 대신 고정 응답을 주는 함수 (name = 구조화 출력 이름)
// 응답에 __usage를 넣으면 토큰 사용량으로 기록됨 (트레이스 테스트용)
export type FakeLLM = (name: string, messages: BaseMessage[]) => unknown | Promise<unknown>;
let fake: FakeLLM | null = null;

/** 테스트에서만 호출. null을 넘기면 실제 모델로 돌아감 */
export function setFakeLLM(fn: FakeLLM | null) {
  fake = fn;
}

// Sonnet 5.5는 thinking을 끌 수 없어서, 강제 tool calling 대신
// Anthropic 기본 제공 구조화 출력(jsonSchema)을 사용
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- withStructuredOutput 제약과 동일
export function structuredModel<T extends z.ZodType<Record<string, any>>>(
  schema: T,
  name: string,
): { invoke(messages: BaseMessage[]): Promise<z.infer<T>> } {
  if (fake) {
    const f = fake;
    return {
      invoke: (messages) =>
        traceLlm(
          name,
          async () => {
            const raw = (await f(name, messages)) as Record<string, unknown> | null;
            const { __usage, ...rest } = raw ?? {};
            // 고정 응답도 실제와 같은 스키마로 검증 (스키마가 바뀌면 테스트가 깨지게)
            return { parsed: schema.parse(raw && rest) as z.infer<T>, usage: __usage as Usage | undefined };
          },
          (r) => r.usage,
        ).then((r) => r.parsed),
    };
  }
  const model = new ChatAnthropic({ model: "claude-sonnet-5-5", maxRetries: 1 }).withStructuredOutput<z.infer<T>>(
    schema,
    { name, method: "jsonSchema", includeRaw: true },
  );
  return {
    invoke: (messages) =>
      traceLlm(
        name,
        async () => {
          const out = await model.invoke(messages);
          // includeRaw면 파싱 실패가 예외 대신 parsed: null로 옴 → 예전처럼 실패로 처리
          if (out.parsed == null) {
            throw (out as { parsing_error?: unknown }).parsing_error ?? new Error(`${name}: 구조화 출력 파싱 실패`);
          }
          return { parsed: out.parsed, usage: usageOf(out.raw) };
        },
        (r) => r.usage,
      ).then((r) => r.parsed),
  };
}

// LangChain usage_metadata → 트레이스 사용량 (input_tokens는 캐시 포함 전체 입력)
function usageOf(raw: BaseMessage): Usage | undefined {
  const u = (raw as AIMessage).usage_metadata;
  if (!u) return undefined;
  return {
    input: u.input_tokens,
    output: u.output_tokens,
    cacheRead: u.input_token_details?.cache_read ?? 0,
    cacheWrite: u.input_token_details?.cache_creation ?? 0,
  };
}

export function missingKeyResponse() {
  if (process.env.ANTHROPIC_API_KEY) return null;
  return Response.json({ error: "서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다." }, { status: 500 });
}
