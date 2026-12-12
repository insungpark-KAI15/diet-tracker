import { HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { structuredModel } from "./llm";
import { parseResultSchema, type FoodIssue, type FoodItem } from "./schema";

/*
 * 음식 분석 그래프
 *
 *   START → analyze → check ─┬─ 문제 없음 / 음식 아님 / 최대 시도 → END
 *              ▲             │
 *              └─ 영양정보 ──┘  누락·이상값을 짚어 주고 다시 분석
 *                 부족
 */

export const MAX_PARSE_ATTEMPTS = 2;

const RULES = `당신은 한국 식단 영양 분석가입니다.
규칙:
- 숫자는 음식마다 자연스러운 기본 단위의 개수입니다. 예: 간장=큰술, 계란/특란=개, 밥=공기(210g), 버터=조각(10g), 김치=접시, 우유=컵(200ml), 라면=봉지, 바나나=개.
- 각 항목의 영양값(grams, calories, carbs_g, protein_g, fat_g)은 quantity를 모두 곱한 총량입니다. 한국 식품 영양 DB 기준의 현실적인 값을 씁니다.
- 칼로리는 탄수화물×4 + 단백질×4 + 지방×9와 대략 맞아야 합니다(술은 예외).
- 음식이 아닌 입력은 items를 빈 배열로 둡니다.`;

const TEXT_PROMPT = `${RULES}
- 사용자는 "음식이름+숫자"를 공백으로 나열해 입력합니다. 숫자가 없으면 1로 봅니다. 줄임말·오타는 가장 그럴듯한 음식으로 해석합니다.
- 입력한 음식은 하나도 빠뜨리지 말고, original에는 입력 원문 토큰을 그대로 씁니다.`;

const IMAGE_PROMPT = `${RULES}
- 사용자가 식사 사진을 보냅니다. 사진 속 음식을 각각 식별하고, 그릇 크기와 양을 보고 실제 먹은 양을 추정합니다.
- original에는 사진에서 본 모습을 짧게 씁니다(예: "흰 쌀밥 한 공기", "계란후라이 2개").
- 사용자가 메모를 함께 보내면 메모 내용(음식 이름, 양)을 사진보다 우선합니다.`;

export type ParseInput = { text?: string; image?: string };

const ZERO_KCAL = /물|생수|탄산수|아메리카노|블랙\s*커피|에스프레소|녹차|보리차|옥수수수염차|제로|다이어트/;
const ALCOHOL = /소주|맥주|와인|막걸리|위스키|하이볼|사케|청주|칵테일|보드카|고량주/;

// ── 영양정보 검사: 누락된 음식, 0이거나 불가능한 값
export function checkFoodItems(items: FoodItem[], text?: string): FoodIssue[] {
  const issues: FoodIssue[] = [];

  // 텍스트 입력이면 토큰마다 결과에 대응하는 항목이 있어야 함
  if (text) {
    const norm = (s: string) => s.replace(/\s+/g, "");
    const originals = items.map((i) => norm(i.original));
    for (const token of text.split(/\s+/).filter(Boolean)) {
      const t = norm(token);
      if (!originals.some((o) => o.includes(t) || t.includes(o))) {
        issues.push({ message: `입력한 '${token}'의 영양정보가 결과에 없습니다. 빠뜨리지 말고 추가하세요.` });
      }
    }
  }

  for (const it of items) {
    const label = `${it.name}(${it.original})`;
    if (it.quantity <= 0) issues.push({ item: it.name, message: `${label}의 수량이 0입니다.` });
    if (it.grams <= 0) issues.push({ item: it.name, message: `${label}의 중량(g)이 비어 있습니다.` });
    if (it.calories <= 0 && !ZERO_KCAL.test(it.name)) {
      issues.push({ item: it.name, message: `${label}의 칼로리가 0입니다. 실제 영양값을 넣으세요.` });
      continue;
    }
    if (it.grams > 0 && it.calories / it.grams > 9.5) {
      issues.push({
        item: it.name,
        message: `${label}가 ${it.grams}g에 ${Math.round(it.calories)}kcal로 1g당 9kcal를 넘습니다. 중량이나 칼로리를 고치세요.`,
      });
    }
    if (!ALCOHOL.test(it.name) && it.calories > 0) {
      const fromMacros = it.carbs_g * 4 + it.protein_g * 4 + it.fat_g * 9;
      if (Math.abs(fromMacros - it.calories) > Math.max(30, it.calories * 0.2)) {
        issues.push({
          item: it.name,
          message: `${label}의 칼로리 ${Math.round(it.calories)}kcal가 탄단지로 계산한 ${Math.round(fromMacros)}kcal와 맞지 않습니다.`,
        });
      }
    }
  }
  return issues;
}

export type ParseLog = { attempt: number; count: number; issues: string[] };

const ParseState = Annotation.Root({
  input: Annotation<ParseInput>,
  items: Annotation<FoodItem[] | null>,
  attempt: Annotation<number>,
  issues: Annotation<FoodIssue[]>,
  log: Annotation<ParseLog[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
});
type State = typeof ParseState.State;

function baseMessages({ text, image }: ParseInput): BaseMessage[] {
  if (!image) return [new SystemMessage(TEXT_PROMPT), new HumanMessage(text!)];
  return [
    new SystemMessage(IMAGE_PROMPT),
    new HumanMessage({
      content: [
        { type: "image_url", image_url: { url: image } },
        { type: "text", text: text ? `메모: ${text}` : "이 식사의 영양을 분석해 주세요." },
      ],
    }),
  ];
}

// ── 노드 1: 분석 (첫 시도) 또는 재분석 (부족한 영양정보 피드백 반영)
async function analyze(state: State): Promise<Partial<State>> {
  const messages = baseMessages(state.input);
  if (state.items && state.issues.length) {
    messages.push(
      new HumanMessage(
        `방금 분석 결과에서 영양정보가 부족하거나 이상한 부분이 있습니다:
${state.issues.map((i) => `- ${i.message}`).join("\n")}

이전 결과:
${JSON.stringify(state.items)}

문제가 있는 항목을 고치거나 빠진 음식을 추가해서, 전체 목록을 다시 주세요. 문제없는 항목은 그대로 두세요.`,
      ),
    );
  }
  const { items } = await structuredModel(parseResultSchema, "record_nutrition").invoke(messages);
  return { items, attempt: state.attempt + 1 };
}

// ── 노드 2: 영양정보 검사 (코드로 계산)
type Checker = typeof checkFoodItems;
const makeCheck =
  (checker: Checker) =>
  (state: State): Partial<State> => {
    const items = state.items ?? [];
    const issues = items.length ? checker(items, state.input.image ? undefined : state.input.text) : [];
    return { issues, log: [{ attempt: state.attempt, count: items.length, issues: issues.map((i) => i.message) }] };
  };

// ── 분기: 문제 없거나, 음식이 아니거나(빈 결과), 시도를 다 쓰면 종료
function route(state: State) {
  return state.issues.length === 0 || state.attempt >= MAX_PARSE_ATTEMPTS ? END : "analyze";
}

// checker는 테스트에서 검사 규칙을 바꿔 끼울 수 있게 인자로 받음
export function buildParseGraph(checker: Checker = checkFoodItems) {
  return new StateGraph(ParseState)
    .addNode("analyze", analyze)
    .addNode("check", makeCheck(checker))
    .addEdge(START, "analyze")
    .addEdge("analyze", "check")
    .addConditionalEdges("check", route, ["analyze", END])
    .compile();
}

export const parseGraph = buildParseGraph();

export async function runParseGraph(input: ParseInput, graph = parseGraph) {
  const final = await graph.invoke({ input, items: null, attempt: 0, issues: [] });
  return { items: final.items ?? [], issues: final.issues, attempts: final.attempt, log: final.log };
}
