import { HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { MIXED_PLATE, roundPhotoGrams } from "./amount";
import { scaleFood, type Food } from "./foodDb";
import { agentPicker } from "./agents/nutritionAgent";
import { fixedPicker, type Picker } from "./grounding";
import { doses, packGrams } from "./processedFoodDb";
import { structuredModel } from "./llm";
import { renamedItems, unrelated } from "./renamed";
import { tracedNode } from "./trace";
import { worldFoodByExactName } from "./worldFoodDb";
import { parseResultSchema, type FoodIssue, type FoodItem } from "./schema";

/*
 * 음식 분석 그래프 (멀티 에이전트)
 *
 *   START → analyze → ground → check ─┬─ 문제 없음 / 음식 아님 / 최대 시도 → END
 *              ▲                       │
 *              └──── 검수 피드백 ──────┘  누락·이상값을 짚어 주고 다시 분석
 *
 *   analyze: 분석 에이전트(Sonnet, 사진 가능) — 음식·양(g)을 정하고 영양값 추정 (+ 식약처 DB 검색어)
 *   ground : 영양 DB 에이전트 — 식약처 DB에서 맞는 항목을 골라 영양값을 DB 값(100g당) × 중량으로 다시 계산.
 *            고르는 방식은 바꿔 끼울 수 있음 (lib/grounding.ts 고정 파이프라인, lib/agents/nutritionAgent.ts 에이전트)
 *   check  : 검수 — 코드 규칙으로 누락·불가능한 값을 찾아 분석 에이전트에게 돌려보냄
 *   흐름 제어(어느 노드로 갈지, 몇 번까지 재시도할지)는 LangGraph가 맡음
 */

export const MAX_PARSE_ATTEMPTS = 2;

const RULES = `당신은 한국 식단 영양 분석가입니다.
규칙:
- 숫자는 음식마다 자연스러운 기본 단위의 개수입니다. 예: 간장=큰술, 계란/특란=개, 밥=공기(210g), 버터=조각(10g), 김치=접시, 우유=컵(200ml), 라면=봉지, 바나나=개.
- grams는 실제로 먹은 상태의 총중량입니다. 라면·국수·찌개는 조리 후 국물 포함(라면 1봉지 ≈ 550g), 밥은 지은 밥 기준입니다.
- 각 항목의 영양값(grams, calories, carbs_g, protein_g, fat_g)은 quantity를 모두 곱한 총량입니다. 한국 식품 영양 DB 기준의 현실적인 값을 씁니다.
- 칼로리는 탄수화물×4 + 단백질×4 + 지방×9와 대략 맞아야 합니다(술은 예외).
- db_query에는 식약처 식품영양성분 DB에서 찾을 이름을 DB 표기로 적습니다. 예: 계란 → 달걀_삶은것, 닭가슴살 → 닭고기_가슴_구운것, 공기밥 → 쌀밥. 브랜드·가게를 말했으면 업체명도 넣습니다(예: 스타벅스 카페 라떼).
- world_query는 외국에서 온 요리·식품이면 꼭 적습니다. 외국식 빵·과자·젤리·음료·절임·가공품도 포함하고, 한국에서 흔히 먹는 것이어도 적습니다. 한식과 일반 식재료는 빈 배열입니다.
- world_query는 그 나라 글자로 적습니다: 일본 음식은 한자 표기, 전부 히라가나로 풀어 쓴 표기, 일부만 가나로 쓴 표기를 모두(일본 자료는 어려운 한자만 가나로 바꿔 적은 이름이 많음), 대만·중국 음식은 번체자, 그 밖은 영어. 표기나 이름이 여러 가지면 나눠서 적습니다.
- 처음 보는 이름은 일본어·중국어 발음을 한글로 옮긴 것일 수 있습니다. 비슷한 글자의 다른 음식으로 바꾸지 말고, 발음에 맞는 외국 음식을 먼저 떠올립니다. name에는 그 이름을 그대로 쓰고 비슷한 한식 이름을 괄호로 덧붙이지 않습니다.
- product_query는 포장해서 파는 가공식품(과자, 음료, 라면, 두유, 가공유, 빙과, 즉석식품 등)일 때만 적습니다. 카페·식당 메뉴, 집에서 만든 음식, 과일·고기 같은 원재료는 빈 배열입니다. 중량을 말하지 않았으면 product_grams는 그 제품 한 봉지·한 캔·한 개의 실제 포장 중량으로 잡습니다.
- 영양제·건강기능식품·단백질 보충제도 음식처럼 항목으로 넣고 product_query를 적습니다. quantity와 unit은 먹은 개수입니다(정·캡슐·포·스쿱). 약국 의약품은 음식이 아닙니다.
- 음식이 아닌 입력은 items를 빈 배열로 둡니다.`;

const TEXT_PROMPT = `${RULES}
- 사용자는 "음식이름+숫자"를 공백으로 나열해 입력합니다. 숫자가 없으면 1로 봅니다. 줄임말·오타는 가장 그럴듯한 음식으로 해석합니다.
- 입력한 음식은 하나도 빠뜨리지 말고, original에는 입력 원문 토큰을 그대로 씁니다.
- people은 항상 1입니다. 입력한 양은 이미 사용자가 먹은 양입니다.`;

const IMAGE_PROMPT = `${RULES}
- 사용자가 식사 사진을 보냅니다. 사진 속 음식을 각각 식별하고, 그릇 크기와 양을 보고 실제 먹은 양을 추정합니다.
- 사진에서는 음식 이름과 양을 정하는 것이 가장 중요합니다. 영양값은 식약처 DB에서 다시 계산합니다.
- 한 접시·식판·도시락에 여러 음식이 나눠 담겼으면 음식마다 1인분이 아닙니다. 먼저 그 접시에 담긴 음식 전체의 무게를 정하고(보통 200~450g), 차지하는 넓이와 높이대로 음식별로 나눕니다. 가까이서 찍어 크게 보이는 것을 양이 많은 것으로 보지 않습니다. 따로 담긴 밥 한 공기·국·찌개·면 한 그릇과 음료는 그 그릇의 양대로 적습니다.
- name과 db_query 첫 번째는 식약처 DB에 있을 법한 가장 일반적인 요리 이름 하나로 씁니다(스파게티, 닭볶음, 무국). 사진으로 확실하지 않은 양념·재료·조리법을 덧붙이거나 여러 이름을 이어 붙이지 않습니다. 비슷한 요리 중 무엇인지 애매하면 한국에서 더 흔한 이름을 고릅니다.
- original에는 사진에서 본 모습을 짧게 씁니다(예: "흰 쌀밥 한 공기", "계란후라이 2개").
- 사용자가 메모를 함께 보내면 메모 내용(음식 이름, 양)을 사진보다 우선합니다.
- 여러 명이 함께 먹는 상차림이면 people에 인원을 추정합니다(밥그릇·국그릇·수저 수, 같은 메뉴가 몇 그릇인지 참고). 항목의 quantity와 grams는 사진에 보이는 전체 양으로 적고 나누지 않습니다. 한 사람 식사면 1. 메모에 인원("혼자", "셋이서")이 있으면 그것을 따릅니다.
- person은 음식과 별개로 사진 전체(배경, 가장자리, 유리·숟가락에 비친 모습, 포장에 인쇄된 작은 인물 사진)를 훑어 사람 얼굴이 하나라도 있으면 true로 적습니다. 손이나 팔만 보이면 false입니다. 애매하면 true입니다.`;

export type ParseInput = { text?: string; image?: string };

const AMOUNT_ONLY = /^[\d.,/~]+(g|kg|mg|ml|l|cc|그램|킬로|리터|개|인분|그릇|공기|컵|잔|조각|봉지|접시|캔|병|줄|장|큰술|스푼)?$/i;
const ZERO_KCAL = /비타민|유산균|영양제|마그네슘|아연|칼슘|철분|루테인|엽산|비오틴|물|생수|탄산수|아메리카노|블랙\s*커피|에스프레소|녹차|보리차|옥수수수염차|제로|다이어트/;
const ALCOHOL = /소주|맥주|와인|막걸리|위스키|하이볼|사케|청주|칵테일|보드카|고량주/;

// ── 영양정보 검사: 누락된 음식, 0이거나 불가능한 값
export function checkFoodItems(items: FoodItem[], text?: string, photo = false): FoodIssue[] {
  const issues: FoodIssue[] = [];

  // 텍스트 입력이면 토큰마다 결과에 대응하는 항목이 있어야 함
  if (text) {
    const norm = (s: string) => s.replace(/\s+/g, "");
    const originals = items.map((i) => norm(i.original));
    // 쉼표로 나열해도 됨. 숫자 사이 쉼표(1,000ml)는 나누지 않음
    for (const token of text.split(/\s+|,(?!\d)|(?<!\d),|[、，;]/).filter(Boolean)) {
      const t = norm(token);
      if (AMOUNT_ONLY.test(t)) continue; // "50g"처럼 분량만 적은 토큰은 음식이 아님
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
    // 사진의 양은 이미 1인분 단계로 맞췄고, 식판 반찬처럼 적게 담긴 것도 많아 되묻지 않음
    if (portion && !photo && !explicitGrams && it.quantity > 0 && it.grams > 0 && servingUnit(it)) {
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
  worldQueries: Annotation<string[][]>, // 외국 음식의 원어 이름 (해외 DB 검색용)
  products: Annotation<{ queries: string[]; grams: number }[]>, // 포장 제품 이름과 포장 상태 중량 (가공식품 DB용)
  people: Annotation<number>, // 사진이 여러 명 상차림이면 추정 인원 (화면에서 1인분으로 나눔)
  person: Annotation<boolean>, // 사진에 얼굴이 보임 (모으기에서 제외). 모르면 true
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
  const { items, people, person } = await structuredModel(parseResultSchema, "record_nutrition").invoke(messages);
  return {
    items: items.map((it) => ({ ...it, db_query: undefined, world_query: undefined, product_query: undefined, product_grams: undefined, source: { type: "ai" as const } })),
    queries: items.map((it) => it.db_query ?? []),
    worldQueries: items.map((it) => it.world_query ?? []),
    products: items.map((it) => ({ queries: it.product_query ?? [], grams: it.product_grams ?? 0 })),
    // 글 입력은 이미 먹은 양이라 나누지 않음
    people: state.input.image && people > 1 ? Math.min(Math.round(people), 20) : 1,
    person: state.person || (!!state.input.image && person !== false),
    attempt: state.attempt + 1,
  };
}

// ── 노드 2: 식약처 DB 근거 붙이기
// 음식마다 DB 항목을 고르는 방식(picker)을 바꿔 끼울 수 있음: 고정 파이프라인 / 영양 DB 에이전트
const r1 = (n: number) => Math.round(n * 10) / 10;

// 가공식품 값은 포장된 상태(라면은 끓이기 전) 기준이라 중량도 그 상태로 맞춤. 중량을 직접 적었으면 그대로
const EXPLICIT_GRAMS = /\d\s*(g|ml|l|kg|그램|리터)(?![a-z])/i;
const PACK_UNITS = /봉|개|캔|병|팩|컵|통|곽|포/;
function productAmount(it: FoodItem, food: Food, asSold: number): number {
  if (EXPLICIT_GRAMS.test(it.original)) return it.grams;
  const total = asSold > 0 ? asSold : it.grams;
  if (it.quantity <= 0 || !PACK_UNITS.test(it.unit)) return total;
  return r1(packGrams(food, total / it.quantity) * it.quantity);
}

// 영양제는 알·포 개수로 계산 (한 알 무게를 AI가 짐작한 값은 쓰지 않음). 중량을 직접 적었으면 그대로
function supplementAmount(it: FoodItem, food: Food): number {
  if (/\d\s*(g|그램)(?![a-z])/i.test(it.original) || /^(g|그램)$/i.test(it.unit)) return it.grams;
  return food.base * doses(food, it.quantity > 0 ? it.quantity : 1, it.unit);
}

// DB 값이 분석 단계가 본 열량과 크게 다르면 다른 음식을 고른 것 (부대찌개 → 일본 닭완자 235kcal/100g).
// 같은 음식을 제대로 고른 122건은 모두 0.45~1.46배였음. 몇 kcal짜리 반찬은 배수가 커도 영향이 없어 둠
const DENSITY_MIN = 0.4;
const DENSITY_MAX = 2;
const DENSITY_KCAL = 100;
/** 사진에만 씀: 글 입력은 이름이 확실해 AI 값이 틀려도 DB 값으로 바로잡아야 함. 음식 전체 열량으로 비교. 포장 제품(끓이기 전 중량)·영양제·업체 메뉴는 기준이 달라 비교하지 않음 */
export function wrongDensity(it: Pick<FoodItem, "grams" | "calories">, food: Food): boolean {
  if (food.kind === "가공식품" || food.kind === "건강기능식품" || food.brand) return false;
  if (food.kcal === null || it.grams <= 0 || it.calories <= 0) return false;
  const db = scaleFood(food, it.grams).calories ?? 0;
  const ratio = db / it.calories;
  return (ratio > DENSITY_MAX || ratio < DENSITY_MIN) && Math.abs(db - it.calories) > DENSITY_KCAL;
}

export function makeGround(picker: Picker) {
  return async function ground(state: State): Promise<Partial<State>> {
    const items = state.items ?? [];
    if (!items.length) return {};
    const foods = await picker(
      items.map((it, i) => ({
        name: it.name,
        original: it.original,
        grams: it.grams,
        queries: state.queries?.[i] ?? [],
        worldQueries: state.worldQueries?.[i] ?? [],
        productQueries: state.products?.[i]?.queries ?? [],
      })),
    );
    // 사진의 양은 어림이라 정해진 단계로 맞춤. 메모에 중량을 적었으면 그대로
    const fromPhoto = !!state.input.image && !EXPLICIT_GRAMS.test(state.input.text ?? "");
    const next = items.map((it, i) => {
      // 고르는 쪽이 비워 두었거나 입력과 이름이 무관한 식약처 항목(뉴서빙 → 페이스트리)을 골랐는데,
      // 분석 단계가 첫 번째로 적은 원어 이름과 똑같은 해외 항목이 있으면 그것을 씀 (牛舌餅처럼 글자 뜻이 엉뚱해 보이는 경우)
      const pick = foods[i];
      const exact =
        !pick || (!pick.origin && unrelated(it.original, pick.name))
          ? worldFoodByExactName(state.worldQueries?.[i]?.[0] ?? "")
          : undefined;
      const food = exact ?? pick;
      if (!food || food.kcal === null || (it.grams <= 0 && food.kind !== "건강기능식품") || (state.input.image && wrongDensity(it, food))) {
        const g = fromPhoto ? roundPhotoGrams(it.grams) : it.grams;
        const f = it.grams > 0 ? g / it.grams : 1;
        return {
          ...it,
          grams: g,
          calories: Math.round(it.calories * f),
          carbs_g: r1(it.carbs_g * f),
          protein_g: r1(it.protein_g * f),
          fat_g: r1(it.fat_g * f),
          source: { type: "ai" as const },
        };
      }
      const supplement = food.kind === "건강기능식품";
      const product = food.kind === "가공식품" || supplement;
      const grams = supplement ? supplementAmount(it, food) : product ? productAmount(it, food, state.products?.[i]?.grams ?? 0)
        : fromPhoto ? roundPhotoGrams(it.grams, food.portion, items.length >= MIXED_PLATE) : it.grams;
      const v = scaleFood(food, grams);
      return {
        ...it,
        grams: supplement ? Math.round(grams * 100) / 100 : grams,
        // 업체 메뉴는 탄수화물·지방이 비어 있는 경우가 많아, 빈 성분만 AI 추정값을 유지
        calories: Math.round(v.calories ?? it.calories),
        carbs_g: r1(v.carbs_g ?? it.carbs_g),
        protein_g: r1(v.protein_g ?? it.protein_g),
        fat_g: r1(v.fat_g ?? it.fat_g),
        source: {
          type: "db" as const,
          code: food.code,
          name: food.name,
          ...(food.origin ? { origin: food.origin } : {}),
          ...(food.brand ? { brand: food.brand } : {}),
          ...(food.merged ? { merged: food.merged } : {}),
          ...(food.portion ? { portion: food.portion } : {}),
          ...(product ? { product: true as const } : {}),
          ...(food.dose ? { dose: food.dose } : {}),
          ...(food.nutrients ? { nutrients: food.nutrients } : {}),
          ...(food.products ? { products: food.products } : {}),
        },
      };
    });
    return { items: next };
  };
}

// ── 노드 2: 영양정보 검사 (코드로 계산)
type Checker = typeof checkFoodItems;
// 글 입력인데 결과가 비면 한 번만 되물음. 정말 음식이 아니면 다시 빈 목록으로 답하고 끝남
export const EMPTY_RESULT: FoodIssue = {
  message:
    "음식이 아니라고 보고 빈 목록을 주었습니다. 처음 보는 낱말이면 외국 음식 이름을 소리대로 적은 것일 수 있으니 일본어·중국어 등에서 그 발음의 음식이 있는지 확인하고, 있으면 그 음식으로 답하세요. 인사말·물건처럼 음식이 아닌 것이 분명하면 빈 목록을 그대로 주세요.",
};
const makeCheck =
  (checker: Checker) =>
  (state: State): Partial<State> => {
    const items = state.items ?? [];
    const issues = items.length ? [...checker(items, state.input.image ? undefined : state.input.text, !!state.input.image)] : [];
    // 다른 음식으로 바꿔 읽은 것 같으면 한 번만 되물음 (줄임말이면 다시 답해도 같으므로 그때는 받아들임)
    if (!state.input.image && state.attempt === 1) issues.push(...(items.length ? renamedItems(items) : [EMPTY_RESULT]));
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

// ── 분기: 문제 없거나, 음식이 아니거나(다시 물어도 빈 결과), 시도를 다 쓰면 종료
function route(state: State) {
  return state.issues.length === 0 || state.attempt >= MAX_PARSE_ATTEMPTS ? END : "analyze";
}

/**
 * 앱 기본: 영양 DB 에이전트(Haiku). 평가(eval/REPORT.md)에서 DB 매칭 정확도가 고정 파이프라인과 같고
 * 건당 비용은 약 29% 낮았으며, 검색어가 부실할 때 스스로 다시 검색해 더 많이 찾았음.
 * PARSE_GROUNDER=fixed 로 고정 파이프라인(Sonnet이 한 번 고름)으로 되돌릴 수 있음
 */
export const defaultPicker = (): Picker => (process.env.PARSE_GROUNDER === "fixed" ? fixedPicker : agentPicker());

// checker·grounder는 테스트에서 바꿔 끼울 수 있게 인자로 받음
export function buildParseGraph(checker: Checker = checkFoodItems, grounder = makeGround(defaultPicker())) {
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
    worldQueries: [],
    products: [],
    people: 1,
    person: false,
    attempt: 0,
    issues: [],
  });
  return {
    items: final.items ?? [],
    people: final.people ?? 1,
    person: final.person,
    issues: final.issues,
    attempts: final.attempt,
    log: final.log,
  };
}
