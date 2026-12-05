import { ChatAnthropic } from "@langchain/anthropic";
import { JsonOutputParser } from "@langchain/core/output_parsers";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { parseResultSchema, sumNutrition } from "@/lib/schema";

export const maxDuration = 60;

const FORMAT = `다음 JSON 형식으로만 답하세요. 설명이나 코드블록 없이 JSON만 출력합니다.
{{
  "items": [
    {{
      "name": "표준 음식 이름",
      "original": "입력 원문 토큰",
      "quantity": 숫자,
      "unit": "단위",
      "grams": 숫자,
      "calories": 숫자(kcal),
      "carbs_g": 숫자,
      "protein_g": 숫자,
      "fat_g": 숫자
    }}
  ],
  "total": {{ "calories": 숫자, "carbs_g": 숫자, "protein_g": 숫자, "fat_g": 숫자 }}
}}`;

const prompt = ChatPromptTemplate.fromMessages([
  [
    "system",
    `당신은 한국 식단 영양 분석가입니다. 사용자가 "음식이름+숫자"를 공백으로 나열해 입력합니다.
규칙:
- 숫자는 음식마다 자연스러운 기본 단위의 개수입니다. 예: 간장=큰술, 계란/특란=개, 밥=공기(210g), 버터=조각(10g), 김치=접시, 우유=컵(200ml), 라면=봉지, 바나나=개.
- 숫자가 없으면 1로 봅니다. 줄임말·오타는 가장 그럴듯한 음식으로 해석합니다.
- 각 항목의 영양값은 quantity를 모두 곱한 총량입니다. 한국 식품 영양 DB 기준의 현실적인 값을 씁니다.
- 음식이 아닌 입력은 items를 빈 배열로 둡니다.

${FORMAT}`,
  ],
  ["human", "{input}"],
]);

export async function POST(req: Request) {
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text || !text.trim()) {
    return Response.json({ error: "입력이 비어 있습니다." }, { status: 400 });
  }
  if (text.length > 500) {
    return Response.json({ error: "입력은 500자 이하로 해 주세요." }, { status: 400 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다." }, { status: 500 });
  }

  const model = new ChatAnthropic({ model: "claude-sonnet-5-5" });
  const chain = prompt.pipe(model).pipe(new JsonOutputParser());

  try {
    const raw = await chain.invoke({ input: text.trim() });
    const parsed = parseResultSchema.safeParse(raw);
    if (!parsed.success) {
      return Response.json({ error: "모델 응답 형식이 올바르지 않습니다. 다시 시도해 주세요." }, { status: 502 });
    }
    const items = parsed.data.items;
    if (items.length === 0) {
      return Response.json({ error: "음식을 인식하지 못했습니다. 예: 간장1 특란5 버터1 밥1" }, { status: 422 });
    }
    // 합계는 LLM 값을 믿지 않고 서버에서 다시 계산
    return Response.json({ items, total: sumNutrition(items) });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "분석 중 오류가 발생했습니다." }, { status: 500 });
  }
}
