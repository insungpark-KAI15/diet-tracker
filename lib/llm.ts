import { ChatAnthropic } from "@langchain/anthropic";
import type { z } from "zod";

// Sonnet 5.5는 thinking을 끌 수 없어서, 강제 tool calling 대신
// Anthropic 기본 제공 구조화 출력(jsonSchema)을 사용
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- withStructuredOutput 제약과 동일
export function structuredModel<T extends z.ZodType<Record<string, any>>>(schema: T, name: string) {
  return new ChatAnthropic({ model: "claude-sonnet-5-5", maxRetries: 1 }).withStructuredOutput<z.infer<T>>(schema, {
    name,
    method: "jsonSchema",
  });
}

export function missingKeyResponse() {
  if (process.env.ANTHROPIC_API_KEY) return null;
  return Response.json({ error: "서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다." }, { status: 500 });
}
