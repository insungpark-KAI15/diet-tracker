// 식약처 DB 근거 붙이기: 음식마다 DB 항목을 하나 고르는 "고르기 방식(Picker)"과 공용 규칙
//   - fixedPicker: 코드가 후보를 한 번 검색하고 LLM이 한 번에 고름 (고정 파이프라인)
//   - agentPicker (lib/agents/nutritionAgent.ts): 영양 DB 에이전트가 검색 도구를 직접 써 가며 고름
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { searchFoods, type Food } from "./foodDb";
import { productCandidates } from "./processedFoodDb";
import { ORIGIN_INFO } from "./foodOrigins";
import { structuredModel } from "./llm";
import { groundPickSchema } from "./schema";
import { searchWorldFoods } from "./worldFoodDb";

export type PickItem = { name: string; original: string; grams: number; queries: string[]; worldQueries?: string[]; productQueries?: string[] };
/** 음식마다 고른 DB 항목 (못 고르면 undefined → AI 추정값 유지) */
export type Picker = (items: PickItem[]) => Promise<(Food | undefined)[]>;

export const CANDIDATES = 6;
export const WORLD_CANDIDATES = 6;
export const PRODUCT_CANDIDATES = 6;

export const PICK_RULES = `음식마다 식약처 식품영양성분 DB 후보 중 같은 음식을 하나 고르세요.
- 조리 상태(생것/삶은것/구운것)와 종류가 맞아야 합니다. 비슷하지만 다른 음식이면 고르지 말고 빈 문자열을 주세요.
- 조리 상태를 말하지 않았으면 보통 먹는 상태를 고릅니다 (예: 닭가슴살 → 구운것, 계란 → 삶은것). 말했으면 말한 상태를 고릅니다(삶은 닭가슴살 → 삶은것). 생으로 먹는 과일·채소는 생것.
- '입력'이 사용자가 실제로 쓴 말입니다. 이름에 붙은 조리 상태가 입력에 없으면 짐작한 것이니 꼭 맞출 필요가 없습니다. 입력에 없는 품종이 붙은 항목보다, 조리법이 비슷한(찐것↔삶은것) 품종 없는 항목을 고릅니다 (입력 고구마, 이름 고구마(삶은것) → 고구마_찐것 ○, 고구마_밤고구마_삶은것 ✗).
- 사용자가 말한 부위·종류(예: 닭가슴살 → 가슴, 현미밥 → 현미)가 있으면 그것이 들어간 항목을 고릅니다. 더 넓은 항목(닭가슴살 → 닭고기_구운것)으로 대신하지 않습니다.
- 후보에 음식 이름과 정확히 같은 항목(예: 미역국 → "미역국")이 있으면 그것을 고릅니다. 그런 항목이 없으면 말하지 않은 재료가 덧붙지 않은 항목을 고릅니다(미역국 → 미역국_소고기 ✗).
- 기본 항목이 없고 재료·양념 같은 세부 종류만 알 수 없으면, 비우지 말고 가장 흔한 항목을 고릅니다 (예: 장조림 → 소고기 장조림, 취나물 → 취나물무침). 음식 자체가 다를 때만 빈 문자열을 줍니다.
- 사용자가 브랜드나 가게를 말했으면 그 업체 항목을, 말하지 않았다면 브랜드 없는 일반 항목을 고릅니다.
- [일본]·[미국]·[대만] 표시는 해외 공공 DB 후보입니다. 식약처 후보에 이름이 같은 음식이 있으면 식약처 것을 고릅니다. 식약처 후보가 재료나 조리법만 비슷한 한식·다른 음식이고 해외 후보에 바로 그 음식이 있으면 해외 후보를 고릅니다. 입력이 외국 이름을 소리대로 적은 것이면 그 이름의 해외 후보가 우선이고, 이름 뒤 괄호의 한국어 풀이는 짐작이니 따르지 않습니다. 해외 후보도 같은 음식이어야 하고, 이름의 뜻을 원어로 확인합니다. 세부 종류를 모르면 기본 항목(NFS 등)을 고릅니다. 음식 이름이 아니라 넓은 분류인 항목은 고르지 않습니다(우육면 → Soup, noodle, NFS ✗ / 부리토 → Burrito, NFS ○).
- [제품] 표시는 포장해서 파는 가공식품입니다. 사용자가 제품 이름을 말했으면(새우깡, 신라면) 다른 후보보다 그 제품을 고릅니다. 맛이나 크기를 말하지 않았으면 덧붙은 말이 없는 기본 제품을 고르고, 제로·저당은 말했을 때만 고릅니다.
- 제품 이름 없이 종류만 말했으면(두유, 사이다, 과자) 특정 업체의 [제품]을 고르지 않습니다. 식약처 후보에 바로 그 음식이 있으면 그것을, 없으면 [제품 n개 중간값] 항목을 고릅니다.
- [영양제] 표시는 건강기능식품입니다. [제품]과 같은 방법으로 고르고, 사용자가 영양제나 단백질 보충제를 말했을 때만 고릅니다. 일반 음식에는 고르지 않습니다.
- 모든 음식에 대해 index와 code를 주세요.`;

export const candidateLine = (f: Food) =>
  `  - code=${f.code} | ${f.origin ? `[${ORIGIN_INFO[f.origin].country}] ` : f.products ? `[${f.dose ? "영양제" : "제품"} ${f.products}개 중간값] ` : f.kind === "가공식품" ? "[제품] " : f.kind === "건강기능식품" ? "[영양제] " : ""}${f.name}${f.brand ? ` (${f.brand})` : ""} | ${f.kind} | ${f.dose ? `${f.dose}당` : `100${f.unit ?? "g"}당`} ${f.kcal ?? "?"}kcal${f.portion ? ` | 1인분 ${f.portion}g` : ""}`;

export const itemHeader = (it: PickItem, i: number) => `[${i}] ${it.name} (입력: ${it.original}, ${it.grams}g)`;

/** 입력 원문에서 수량·단위를 뺀 말 ("사이다 355ml" → "사이다"). 분석 단계가 "칠성사이다"로 바꿔 적어도 종류로 찾을 수 있게 */
const typed = (original: string) =>
  original.replace(/[\d.,/~]+\s*(kg|g|ml|l|그램|리터|개|봉지?|캔|병|팩|컵|통|잔|조각)?(?![a-z가-힣])/gi, " ").trim();

/** 이름·검색어로 미리 찾은 후보. 외국 음식(원어 검색어가 있음)이면 해외 DB, 포장 제품이면 가공식품 DB 후보를 뒤에 붙임 */
export const initialCandidates = (items: PickItem[]): Food[][] =>
  items.map((it) => [
    ...searchFoods([...it.queries, it.name], CANDIDATES),
    ...(it.worldQueries?.length ? searchWorldFoods(it.worldQueries, WORLD_CANDIDATES) : []),
    ...(it.productQueries?.length ? productCandidates([typed(it.original), ...it.productQueries], PRODUCT_CANDIDATES) : []),
  ]);

/** 고른 code를 후보 안에서만 받아들임 (없는 code를 지어내도 쓰지 않게) */
export function resolvePicks(
  n: number,
  picks: { index: number; code: string }[],
  allowed: (i: number) => Map<string, Food> | Food[],
): (Food | undefined)[] {
  return Array.from({ length: n }, (_, i) => {
    const code = picks.find((p) => p.index === i)?.code;
    if (!code) return undefined;
    const pool = allowed(i);
    return pool instanceof Map ? pool.get(code) : pool.find((f) => f.code === code);
  });
}

// ── 고정 파이프라인: 코드가 한 번 검색 → LLM(Sonnet)이 한 번에 고름
export const fixedPicker: Picker = async (items) => {
  const cands = initialCandidates(items);
  if (!cands.some((c) => c.length)) return items.map(() => undefined);
  const list = items
    .map((it, i) => `${itemHeader(it, i)}\n${cands[i].map(candidateLine).join("\n") || "  (후보 없음)"}`)
    .join("\n");
  const { picks } = await structuredModel(groundPickSchema, "pick_food_db").invoke([
    new SystemMessage(PICK_RULES),
    new HumanMessage(list),
  ]);
  return resolvePicks(items.length, picks, (i) => cands[i]);
};
