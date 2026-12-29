// 영양 DB 에이전트: 식약처 DB 검색 도구를 직접 써 가며 음식마다 맞는 항목을 고릅니다.
//
//   ┌─ 미리 찾은 후보와 함께 시작 ─┐
//   │  LLM ──search_food_db──▶ 검색 결과 ──▶ LLM ... (최대 MAX_AGENT_TURNS번)
//   └──────── submit_picks(고른 code) ────▶ 끝
//
// 고정 파이프라인(lib/grounding.ts fixedPicker)은 검색어를 한 번만 쓰지만, 에이전트는 후보가
// 마음에 안 들면 DB 표기로 검색어를 바꿔 다시 찾습니다. 고른 code는 에이전트가 실제로 본 후보
// 안에서만 받아들입니다. 기본 모델은 Haiku(단순한 고르기 작업이라 저렴한 모델로 충분한지 평가로 확인).
import { HumanMessage, SystemMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { z } from "zod";
import { searchFoods, type Food } from "../foodDb";
import { searchWorldFoods } from "../worldFoodDb";
import { MODELS, toolModel, type ModelId, type ToolSpec } from "../llm";
import { groundPickSchema } from "../schema";
import { traceTool } from "../trace";
import { candidateLine, initialCandidates, itemHeader, PICK_RULES, resolvePicks, type Picker } from "../grounding";

export const MAX_AGENT_TURNS = 4;
const SEARCH_RESULTS = 8;

const searchArgs = z.object({ query: z.string().min(1).max(40).describe("검색어 하나") });
const SEARCH: ToolSpec = {
  name: "search_food_db",
  description:
    "식약처 식품영양성분 DB에서 이름으로 항목을 찾습니다. DB 표기(예: 달걀_삶은것, 쌀밥, 닭고기_가슴_구운것)로 검색하면 잘 찾습니다. 업체 메뉴는 업체명을 함께 적습니다.",
  schema: searchArgs,
};
const SEARCH_WORLD: ToolSpec = {
  name: "search_world_db",
  description:
    "일본·미국·대만 공공 영양 DB에서 외국 음식을 찾습니다. 한국어가 아니라 현지어나 영어 이름으로 검색합니다(예: 納豆, 擔仔麵, pad thai). 일본 음식은 한자와 히라가나 표기로, 대만·중국 음식은 번체자로 찾습니다.",
  schema: searchArgs,
};
const SUBMIT: ToolSpec = {
  name: "submit_picks",
  description: "모든 음식에 대해 고른 DB 항목 code를 제출합니다. 마지막에 한 번만 호출합니다.",
  schema: groundPickSchema,
};

const PROMPT = `당신은 식약처 식품영양성분 DB에서 음식을 찾는 영양 DB 담당자입니다.
${PICK_RULES}

작업 방법:
- 음식마다 이름으로 미리 찾은 후보가 붙어 있습니다. 맞는 후보가 있으면 바로 고릅니다.
- 맞는 후보가 없거나 조리 상태·부위·종류가 다른 것뿐일 때만 search_food_db로 다른 검색어를 시도합니다. 음식 하나에 검색은 2번까지만 합니다. 여러 음식을 찾아야 하면 검색을 한 번에 같이 호출합니다.
- 외국 음식인데 후보에 바로 그 음식이 없으면, 비슷한 음식을 고르기 전에 search_world_db에서 현지어 이름(다른 표기나 다른 이름)으로 찾습니다. 한식과 일반 식재료에는 쓰지 않습니다.
- code는 미리 찾은 후보나 검색 결과에 나온 것만 쓸 수 있습니다.
- 다 정했으면 submit_picks를 한 번 호출합니다. 일반 글로 답하지 않습니다.`;

export function agentPicker(model: ModelId = MODELS.haiku): Picker {
  return async (items) => {
    const seen = new Map<string, Food>(); // 에이전트가 본 후보 전부 (code → 항목)
    const remember = (fs: Food[]) => fs.forEach((f) => seen.set(f.code, f));

    const cands = initialCandidates(items);
    cands.forEach(remember);
    const list = items
      .map((it, i) => `${itemHeader(it, i)}\n${cands[i].map(candidateLine).join("\n") || "  (후보 없음)"}`)
      .join("\n");
    const messages: BaseMessage[] = [new SystemMessage(PROMPT), new HumanMessage(list)];
    const agent = toolModel("nutrition_agent", [SEARCH, SEARCH_WORLD, SUBMIT], model);

    for (let turn = 1; turn <= MAX_AGENT_TURNS; turn++) {
      const res = await agent.invoke(messages);
      messages.push(res);
      const calls = res.tool_calls ?? [];

      const submit = calls.find((c) => c.name === SUBMIT.name);
      if (submit) {
        const parsed = groundPickSchema.safeParse(submit.args);
        if (parsed.success) return resolvePicks(items.length, parsed.data.picks, () => seen);
      }
      if (!calls.length) break; // 도구 없이 글로 답함 → 포기 (AI 추정값 유지)

      // 호출한 도구마다 결과를 돌려줌 (Anthropic은 tool_use마다 tool_result가 있어야 다음 턴 가능)
      for (const call of calls) {
        let content: string;
        if (call.name === SEARCH.name || call.name === SEARCH_WORLD.name) {
          const q = searchArgs.safeParse(call.args);
          content = q.success
            ? await traceTool(call.name, () => {
                const search = call.name === SEARCH.name ? searchFoods : searchWorldFoods;
                const found = search([q.data.query], SEARCH_RESULTS);
                remember(found);
                return `"${q.data.query}" 검색 결과:\n${found.map(candidateLine).join("\n") || "  (결과 없음)"}`;
              })
            : "검색어가 올바르지 않습니다.";
        } else if (call.name === SUBMIT.name) {
          content = "제출 형식이 올바르지 않습니다. picks: [{index, code}] 형태로 다시 제출하세요.";
        } else {
          content = `없는 도구입니다: ${call.name}`;
        }
        messages.push(new ToolMessage({ tool_call_id: call.id ?? "", content }));
      }
      if (turn === MAX_AGENT_TURNS - 1) {
        messages.push(new HumanMessage("검색은 여기까지입니다. 지금까지 본 후보로 submit_picks를 호출하세요."));
      }
    }
    return items.map(() => undefined);
  };
}
