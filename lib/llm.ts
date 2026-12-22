import { ChatAnthropic } from "@langchain/anthropic";
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { z } from "zod";
import { DEFAULT_MODEL, traceLlm, type ModelId, type Usage } from "./trace";

export const MODELS = { sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5", opus: "claude-opus-5-6" } as const satisfies Record<
  string,
  ModelId
>;
export type { ModelId };

// 테스트 전용: 실제 Claude 대신 고정 응답을 주는 함수 (name = 구조화 출력·에이전트 이름)
// - structuredModel: 구조화 출력 객체를 돌려줌
// - toolModel: { tool_calls?: [{ name, args }], content?: string } 를 돌려줌
// 응답에 __usage를 넣으면 토큰 사용량으로 기록됨 (트레이스 테스트용)
export type FakeLLM = (name: string, messages: BaseMessage[]) => unknown | Promise<unknown>;
let fake: FakeLLM | null = null;

/** 테스트에서만 호출. null을 넘기면 실제 모델로 돌아감 */
export function setFakeLLM(fn: FakeLLM | null) {
  fake = fn;
}

const chat = (model: ModelId) => new ChatAnthropic({ model, maxRetries: 1 });

// Sonnet 5.5는 thinking을 끌 수 없어서, 강제 tool calling 대신
// Anthropic 기본 제공 구조화 출력(jsonSchema)을 사용
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- withStructuredOutput 제약과 동일
export function structuredModel<T extends z.ZodType<Record<string, any>>>(
  schema: T,
  name: string,
  model: ModelId = DEFAULT_MODEL,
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
          model,
        ).then((r) => r.parsed),
    };
  }
  const runnable = chat(model).withStructuredOutput<z.infer<T>>(schema, {
    name,
    method: "jsonSchema",
    includeRaw: true,
  });
  return {
    invoke: (messages) =>
      traceLlm(
        name,
        async () => {
          const out = await runnable.invoke(messages);
          // includeRaw면 파싱 실패가 예외 대신 parsed: null로 옴 → 예전처럼 실패로 처리
          if (out.parsed == null) {
            throw (out as { parsing_error?: unknown }).parsing_error ?? new Error(`${name}: 구조화 출력 파싱 실패`);
          }
          return { parsed: out.parsed, usage: usageOf(out.raw) };
        },
        (r) => r.usage,
        model,
      ).then((r) => r.parsed),
  };
}

export type ToolSpec = { name: string; description: string; schema: z.ZodType };

/**
 * 도구를 쓸 수 있는 모델 (에이전트용). 응답 AIMessage의 tool_calls를 보고 호출하는 쪽이 도구를 실행합니다.
 * Sonnet/Haiku 5.5는 tool_choice 강제(any/tool)가 안 되므로 auto로 두고 프롬프트로 유도합니다.
 */
export function toolModel(
  name: string,
  tools: ToolSpec[],
  model: ModelId = MODELS.haiku,
): { invoke(messages: BaseMessage[]): Promise<AIMessage> } {
  if (fake) {
    const f = fake;
    return {
      invoke: (messages) =>
        traceLlm(
          name,
          async () => {
            const raw = ((await f(name, messages)) ?? {}) as {
              tool_calls?: { name: string; args: Record<string, unknown> }[];
              content?: string;
              __usage?: Usage;
            };
            const msg = new AIMessage({
              content: raw.content ?? "",
              tool_calls: (raw.tool_calls ?? []).map((c, i) => ({ ...c, id: `fake_${messages.length}_${i}` })),
            });
            return { msg, usage: raw.__usage };
          },
          (r) => r.usage,
          model,
        ).then((r) => r.msg),
    };
  }
  const bound = chat(model).bindTools(
    tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: z.toJSONSchema(t.schema) as Record<string, unknown> & { type: "object" },
    })),
  );
  return {
    invoke: (messages) =>
      traceLlm(
        name,
        async () => {
          const msg = (await bound.invoke(messages)) as AIMessage;
          return { msg, usage: usageOf(msg) };
        },
        (r) => r.usage,
        model,
      ).then((r) => r.msg),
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
