import { ChatAnthropic } from "@langchain/anthropic";
import type { BaseMessage } from "@langchain/core/messages";
import type { z } from "zod";

// 테스트 전용: 실제 Claude 대신 고정 응답을 주는 함수 (name = 구조화 출력 이름)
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
    // 고정 응답도 실제와 같은 스키마로 검증 (스키마가 바뀌면 테스트가 깨지게)
    return { invoke: async (messages) => schema.parse(await f(name, messages)) };
  }
  return new ChatAnthropic({ model: "claude-sonnet-5-5", maxRetries: 1 }).withStructuredOutput<z.infer<T>>(schema, {
    name,
    method: "jsonSchema",
  });
}

export function missingKeyResponse() {
  if (process.env.ANTHROPIC_API_KEY) return null;
  return Response.json({ error: "서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다." }, { status: 500 });
}
