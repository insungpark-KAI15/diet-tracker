import { HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { foodByCode, scaleFood, searchFoods } from "./foodDb";
import { structuredModel } from "./llm";
import { tracedNode } from "./trace";
import { groundPickSchema, parseResultSchema, type FoodIssue, type FoodItem } from "./schema";

/*
 * 음식 분석 그래프
 *
 *   START → analyze → ground → check ─┬─ 문제 없음 / 음식 아님 / 최대 시도 → END
 *              ▲                       │
 *              └──── 영양정보 부족 ────┘  누락·이상값을 짚어 주고 다시 분석
 *
 *   analyze: LLM이 음식·양(g)을 정하고 영양값을 추정 (+ 식약처 DB 검색어)
 *   ground : 식약처 DB에서 후보를 코드로 찾고, LLM이 맞는 후보를 고르면
 *            영양값을 DB 값(100g당) × 중량으로 다시 계산. 못 고르면 AI 추정값 유지
 */

export const MAX_PARSE_ATTEMPTS = 2;

const RULES = `당신은 한국 식단 영양 분석가입니다.
규칙:
- 숫자는 음식마다 자연스러운 기본 단위의 개수입니다. 예: 간장=큰술, 계란/특란=개, 밥=공기(210g), 버터=조각(10g), 김치=접시, 우유=컵(200ml), 라면=봉지, 바나나=개.
- grams는 실제로 먹은 상태의 총중량입니다. 라면·국수·찌개는 조리 후 국물 포함(라면 1봉지 ≈ 550g), 밥은 지은 밥 기준입니다.
- 각 항목의 영양값(grams, calories, carbs_g, protein_g, fat_g)은 quantity를 모두 곱한 총량입니다. 한국 식품 영양 DB 기준의 현실적인 값을 씁니다.
- 칼로리는 탄수화물×4 + 단백질×4 + 지방×9와 대략 맞아야 합니다(술은 예외).
- db_query에는 식약처 식품영양성분 DB에서 찾을 이름을 DB 표기로 적습니다. 예: 계란 → 달걀_삶은것, 닭가슴살 → 닭고기_가슴_구운것, 공기밥 → 쌀밥. 브랜드·가게를 말했으면 업체명도 넣습니다(예: 스타벅스 카페 라떼).
- 음식이 아닌 입력은 items를 빈 배열로 둡니다.`;

const TEXT_PROMPT = `${RULES}
- 사용자는 "음식이름+숫자"를 공백으로 나열해 입력합니다. 숫자가 없으면 1로 봅니다. 줄임말·오타는 가장 그럴듯한 음식으로 해석합니다.
- 입력한 음식은 하나도 빠뜨리지 말고, original에는 입력 원문 토큰을 그대로 씁니다.
- people은 항상 1입니다. 입력한 양은 이미 사용자가 먹은 양입니다.`;

const IMAGE_PROMPT = `${RULES}
- 사용자가 식사 사진을 보냅니다. 사진 속 음식을 각각 식별하고, 그릇 크기와 양을 보고 실제 먹은 양을 추정합니다.
- original에는 사진에서 본 모습을 짧게 씁니다(예: "흰 쌀밥 한 공기", "계란후라이 2개").
- 사용자가 메모를 함께 보내면 메모 내용(음식 이름, 양)을 사진보다 우선합니다.
- 여러 명이 함께 먹는 상차림이면 people에 인원을 추정합니다(밥그릇·국그릇·수저 수, 같은 메뉴가 몇 그릇인지 참고). 항목의 quantity와 grams는 사진에 보이는 전체 양으로 적고 나누지 않습니다. 한 사람 식사면 1. 메모에 인원("혼자", "셋이서")이 있으면 그것을 따릅니다.`;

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
        issues.push({
          message: `입력한 '${token}'의 영양정보가 결과에 없습니다. 빠뜨리지 말고 추가하세요.`,
        });
      }
    }
  }

  for (const it of items) {
    const label = `${it.name}(${it.original})`;
    // DB에서 계산한 값은 공식 분석값이라 0kcal·탄단지 환산 차이를 문제 삼지 않음
    const fromDb = it.source?.type === "db";
    if (it.quantity <= 0) issues.push({ item: it.name, message: `${label}의 수량이 0입니다.` });
    if (it.grams <= 0)
      issues.push({
        item: it.name,
        message: `${label}의 중량(g)이 비어 있습니다.`,
      });
    // 식약처 1인분 참고량과 너무 다르면 중량을 다시 보게 함 (라면 건면 120g × 조리 라면 값 같은 실수)
    const portion = it.source?.type === "db" ? it.source.portion : undefined;
    // 사용자가 "짜장면 200g"처럼 중량을 직접 적었으면 그 양을 믿음
    const explicitGrams = /\d\s*(g|ml|kg|그램)/i.test(it.original);
    if (portion && !explicitGrams && it.quantity > 0 && it.grams > 0 && servingUnit(it)) {
      const per = Math.round(it.grams / it.quantity);
      if (per < portion * PORTION_MIN || per > portion * PORTION_MAX) {
        issues.push({
          item: it.name,
          message: `${label}을 1${it.unit}에 ${per}g으로 잡았는데 식약처 1인분 참고량은 ${portion}g입니다. 실제로 먹는 상태(조리 후) 1${it.unit} 중량이 맞는지 다시 확인하세요.`,
        });
      }
    }
    if (fromDb) continue;
    if (it.calories <= 0 && !ZERO_KCAL.test(it.name)) {
      issues.push({
        item: it.name,
        message: `${label}의 칼로리가 0입니다. 실제 영양값을 넣으세요.`,
      });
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

// 1인분 참고량과 비교할 단위 (만두 "개"처럼 1인분보다 작은 단위는 제외). 업체 메뉴는 잔·개·컵도 1개 = 1메뉴
const SERVING_UNITS = /인분|그릇|공기|접시|대접|뚝배기|줄|사발/;
const BRAND_UNITS = /잔|개|컵|인분|그릇|접시|세트/;
const servingUnit = (it: FoodItem) =>
  (it.source?.type === "db" && it.source.brand ? BRAND_UNITS : SERVING_UNITS).test(it.unit);
// 1인분 참고량 대비 허용 범위 (어른·아이, 곱빼기·반 그릇을 감안해 넓게)
export const PORTION_MIN = 0.45;
export const PORTION_MAX = 2.2;

export type ParseLog = {
  attempt: number;
  count: number;
  db?: number;
  issues: string[];
};

const ParseState = Annotation.Root({
  input: Annotation<ParseInput>,
  items: Annotation<FoodItem[] | null>,
  queries: Annotation<string[][]>, // 항목별 DB 검색어 (analyze → ground)
  people: Annotation<number>, // 사진이 여러 명 상차림이면 추정 인원 (화면에서 1인분으로 나눔)
  attempt: Annotation<number>,
  issues: Annotation<FoodIssue[]>,
  log: Annotation<ParseLog[]>({
    reducer: (a, b) => a.concat(b),
    default: () => [],
  }),
});
type State = typeof ParseState.State;

function baseMessages({ text, image }: ParseInput): BaseMessage[] {
  if (!image) return [new SystemMessage(TEXT_PROMPT), new HumanMessage(text!)];
  return [
    new SystemMessage(IMAGE_PROMPT),
    new HumanMessage({
      content: [
        { type: "image_url", image_url: { url: image } },
        {
          type: "text",
          text: text ? `메모: ${text}` : "이 식사의 영양을 분석해 주세요.",
        },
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
${JSON.stringify(state.items.map((it) => ({ ...it, source: undefined })))}

문제가 있는 항목을 고치거나 빠진 음식을 추가해서, 전체 목록을 다시 주세요. 문제없는 항목은 그대로 두세요.`,
      ),
    );
  }
  const { items, people } = await structuredModel(parseResultSchema, "record_nutrition").invoke(messages);
  return {
    items: items.map((it) => ({ ...it, db_query: undefined, source: { type: "ai" as const } })),
    queries: items.map((it) => it.db_query ?? []),
    // 글 입력은 이미 먹은 양이라 나누지 않음
    people: state.input.image && people > 1 ? Math.min(Math.round(people), 20) : 1,
    attempt: state.attempt + 1,
  };
}

// ── 노드 2: 식약처 DB 근거 붙이기
const CANDIDATES = 6;
const r1 = (n: number) => Math.round(n * 10) / 10;

async function ground(state: State): Promise<Partial<State>> {
  const items = state.items ?? [];
  const cands = items.map((it, i) => searchFoods([...(state.queries?.[i] ?? []), it.name], CANDIDATES));
  if (!cands.some((c) => c.length)) return {};

  const list = items
    .map((it, i) => {
      const lines = cands[i].map(
        (f) =>
          `  - code=${f.code} | ${f.name}${f.brand ? ` (${f.brand})` : ""} | ${f.kind} | 100g당 ${f.kcal ?? "?"}kcal${f.portion ? ` | 1인분 ${f.portion}g` : ""}`,
      );
      return `[${i}] ${it.name} (입력: ${it.original}, ${it.grams}g)\n${lines.join("\n") || "  (후보 없음)"}`;
    })
    .join("\n");
  const { picks } = await structuredModel(groundPickSchema, "pick_food_db").invoke([
    new SystemMessage(`음식마다 식약처 식품영양성분 DB 후보 중 같은 음식을 하나 고르세요.
- 조리 상태(생것/삶은것/구운것)와 종류가 맞아야 합니다. 비슷하지만 다른 음식이면 고르지 말고 빈 문자열을 주세요.
- 조리 상태를 말하지 않았으면 보통 먹는 상태를 고릅니다 (예: 닭가슴살 → 구운것·삶은것, 계란 → 삶은것). 생으로 먹는 과일·채소는 생것.
- 사용자가 말한 부위·종류(예: 닭가슴살 → 가슴, 현미밥 → 현미)가 있으면 그것이 들어간 항목을 고릅니다. 더 넓은 항목(닭가슴살 → 닭고기_구운것)으로 대신하지 않습니다.
- 후보에 음식 이름과 정확히 같은 항목(예: 미역국 → "미역국")이 있으면 그것을 고릅니다. 그런 항목이 없으면 말하지 않은 재료가 덧붙지 않은 항목을 고릅니다(미역국 → 미역국_소고기 ✗).
- 기본 항목이 없고 재료·양념 같은 세부 종류만 알 수 없으면, 비우지 말고 가장 흔한 항목을 고릅니다 (예: 장조림 → 소고기 장조림, 취나물 → 취나물무침). 음식 자체가 다를 때만 빈 문자열을 줍니다.
- 사용자가 브랜드나 가게를 말했으면 그 업체 항목을, 말하지 않았다면 브랜드 없는 일반 항목을 고릅니다.
- 모든 음식에 대해 index와 code를 주세요.`),
    new HumanMessage(list),
  ]);

  const next = items.map((it, i) => {
    const code = picks.find((p) => p.index === i)?.code;
    const food = code && cands[i].some((c) => c.code === code) ? foodByCode(code) : undefined;
    if (!food || food.kcal === null || it.grams <= 0) return { ...it, source: { type: "ai" as const } };
    const v = scaleFood(food, it.grams);
    return {
      ...it,
      // 업체 메뉴는 탄수화물·지방이 비어 있는 경우가 많아, 빈 성분만 AI 추정값을 유지
      calories: Math.round(v.calories ?? it.calories),
      carbs_g: r1(v.carbs_g ?? it.carbs_g),
      protein_g: r1(v.protein_g ?? it.protein_g),
      fat_g: r1(v.fat_g ?? it.fat_g),
      source: {
        type: "db" as const,
        code: food.code,
        name: food.name,
        ...(food.brand ? { brand: food.brand } : {}),
        ...(food.merged ? { merged: food.merged } : {}),
        ...(food.portion ? { portion: food.portion } : {}),
      },
    };
  });
  return { items: next };
}

// ── 노드 2: 영양정보 검사 (코드로 계산)
type Checker = typeof checkFoodItems;
const makeCheck =
  (checker: Checker) =>
  (state: State): Partial<State> => {
    const items = state.items ?? [];
    const issues = items.length ? checker(items, state.input.image ? undefined : state.input.text) : [];
    const db = items.filter((i) => i.source?.type === "db").length;
    return {
      issues,
      log: [
        {
          attempt: state.attempt,
          count: items.length,
          db,
          issues: issues.map((i) => i.message),
        },
      ],
    };
  };

// ── 분기: 문제 없거나, 음식이 아니거나(빈 결과), 시도를 다 쓰면 종료
function route(state: State) {
  return state.issues.length === 0 || state.attempt >= MAX_PARSE_ATTEMPTS ? END : "analyze";
}

// checker·grounder는 테스트에서 바꿔 끼울 수 있게 인자로 받음
export function buildParseGraph(checker: Checker = checkFoodItems, grounder: typeof ground = ground) {
  return new StateGraph(ParseState)
    .addNode("analyze", tracedNode("analyze", analyze))
    .addNode("ground", tracedNode("ground", grounder))
    .addNode("check", tracedNode("check", makeCheck(checker)))
    .addEdge(START, "analyze")
    .addEdge("analyze", "ground")
    .addEdge("ground", "check")
    .addConditionalEdges("check", route, ["analyze", END])
    .compile();
}

export const parseGraph = buildParseGraph();

export async function runParseGraph(input: ParseInput, graph = parseGraph) {
  const final = await graph.invoke({
    input,
    items: null,
    queries: [],
    people: 1,
    attempt: 0,
    issues: [],
  });
  return {
    items: final.items ?? [],
    people: final.people ?? 1,
    issues: final.issues,
    attempts: final.attempt,
    log: final.log,
  };
}
