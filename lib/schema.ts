import { z } from "zod";
import type { Origin } from "./foodOrigins";
import type { TraceSummary } from "./trace";

const nonneg = () => z.number().nonnegative();

export const foodItemSchema = z.object({
  name: z.string().describe("표준 음식 이름 (예: 계란(특란))"),
  original: z.string().describe("입력 원문 토큰 또는 사진에서 본 음식 설명 (예: 특란5)"),
  quantity: nonneg().describe("기본 단위의 개수"),
  unit: z.string().describe("단위: 큰술, 개, 공기, 조각, 접시 ..."),
  grams: nonneg().describe("총 중량(g)"),
  calories: nonneg().describe("총 열량(kcal)"),
  carbs_g: nonneg().describe("총 탄수화물(g)"),
  protein_g: nonneg().describe("총 단백질(g)"),
  fat_g: nonneg().describe("총 지방(g)"),
});

// LLM이 돌려주는 형식. 합계는 서버에서 계산하므로 받지 않음.
// db_query·world_query는 DB 검색용으로만 쓰고 저장하지 않음
export const parseResultSchema = z.object({
  items: z
    .array(
      foodItemSchema.extend({
        db_query: z
          .array(z.string())
          .describe(
            "식약처 식품영양성분 DB에서 찾을 이름 1~3개. DB 표기 방식으로 (예: 달걀_삶은것, 닭고기_가슴, 쌀밥, 김치찌개)",
          ),
        world_query: z
          .array(z.string())
          .describe(
            "외국에서 온 요리·식품(빵·과자·음료 포함)의 현지어 이름 1~4개. 일본은 한자, 히라가나, 한자와 가나를 섞은 표기 모두, 대만·중국은 번체자, 그 밖은 영어 (예: 낫토 → 納豆·なっとう, 단자이몐 → 擔仔麵, 팟타이 → pad thai). 한식과 일반 식재료는 빈 배열",
          ),
        product_query: z
          .array(z.string())
          .describe(
            "포장해서 파는 가공식품이면 제품 이름 1~2개. 제품명을 말했으면 업체명과 함께 (예: 농심 새우깡), 종류만 말했으면 종류 이름 (예: 두유, 사이다, 과자). 영양제·단백질 보충제도 같은 방법으로 (예: 센트룸 포맨, 비타민C, 오메가3, 프로틴). 집밥·외식 음식과 원재료는 빈 배열",
          ),
        product_grams: nonneg().describe(
          "product_query가 있으면 먹은 양을 포장된 상태 그대로 잰 총중량(g·ml). 라면은 끓이기 전 무게(1봉지 120). 아니면 0",
        ),
      }),
    )
    .describe("인식한 음식 목록. 음식이 아니면 빈 배열"),
  people: z
    .number()
    .int()
    .min(1)
    .describe("여러 명이 함께 먹는 상차림이면 추정 인원, 한 사람 식사면 1. 항목의 양은 나누지 않은 전체 양"),
  person: z.boolean().optional().describe("사진에 사람 얼굴이 조금이라도 보이면(비친 모습·배경 포함) true. 포장에 인쇄된 사람 얼굴도 true. 손·손가락만 보이거나 글 입력이면 false"),
});

// DB 매칭 고르기: 음식마다 후보 code 하나 또는 빈 문자열
export const groundPickSchema = z.object({
  picks: z.array(
    z.object({
      index: z.number().int(),
      code: z.string().describe("고른 후보의 code. 맞는 후보가 없으면 빈 문자열"),
    }),
  ),
});

export const coachResultSchema = z.object({
  summary: z.string().describe("하루 식단 한 줄 총평"),
  good: z.array(z.string()).describe("잘한 점 1~3개, 각각 한 문장"),
  improve: z.array(z.string()).describe("개선할 점 1~3개, 각각 한 문장"),
  nextMeal: z.string().describe("다음 식사 또는 내일을 위한 구체적인 메뉴 추천 한두 문장"),
});

export const MEALS = ["아침", "점심", "저녁", "간식"] as const;
export type Meal = (typeof MEALS)[number];

export const planMealSchema = z.object({
  meal: z.enum(MEALS),
  menu: z.string().describe("메뉴 이름 (예: 현미밥과 고등어구이 정식)"),
  items: z.array(z.string()).describe("구성 음식과 양 (예: 현미밥 2/3공기, 고등어구이 1토막)"),
  calories: nonneg(),
  carbs_g: nonneg(),
  protein_g: nonneg(),
  fat_g: nonneg(),
  fiber_g: nonneg().describe("식이섬유(g)"),
  sodium_mg: nonneg().describe("나트륨(mg)"),
  sugar_g: nonneg().describe("당류(g)"),
  tip: z.string().describe("이 식사를 고른 이유나 조리·외식 팁 한 문장"),
});

export const planResultSchema = z.object({
  focus: z
    .string()
    .describe("오늘 식단을 보고 내일 신경 쓸 점 한두 문장 (예: 오늘 단백질이 부족해서 내일은 단백질 위주로)"),
  meals: z.array(planMealSchema).describe("아침, 점심, 저녁 순서. 필요하면 간식 추가"),
});

// AI 코치 "다음 식사 추천" 교체용
export const nextMealSchema = z.object({
  menu: z.string().describe("추천 메뉴 이름만 짧게 (예: 두부김치와 현미밥)"),
  kcal: nonneg().describe("추천 메뉴의 대략적인 총 칼로리"),
  nextMeal: z.string().describe("다음 식사 추천 한두 문장. 메뉴, 양, 고른 이유를 구체적으로"),
});
export type NextMealAlt = z.infer<typeof nextMealSchema>;

// 영양값 출처: DB 항목에서 계산했으면 db(origin이 있으면 해외 DB, 없으면 식약처), 아니면 AI 추정 (예전 기록에는 없음)
export type FoodSource =
  | { type: "db"; code: string; name: string; origin?: Origin; brand?: string; merged?: number; portion?: number; product?: true; products?: number; dose?: string; nutrients?: string } // product: 가공식품(포장 제품), products: 같은 종류 제품 몇 개의 중앙값인지, dose·nutrients: 건강기능식품 1회분과 그 비타민·무기질
  | { type: "label"; food?: true; estimated?: true } // 포장 라벨에서 읽은 값 (food: 음료가 아닌 식품, estimated: 탄단지는 추정)
  | { type: "ai" };
export type FoodItem = z.infer<typeof foodItemSchema> & { source?: FoodSource };
// 음식 분석 검사에서 발견한 문제 (item: 해당 음식 이름, 없으면 누락 등 전체 문제)
export type FoodIssue = { item?: string; message: string };
export type ParseCheck = {
  attempts: number;
  issues: FoodIssue[];
  log: { attempt: number; count: number; db?: number; issues: string[] }[];
  trace?: TraceSummary; // 걸린 시간·토큰·추정 비용
};
export type CoachResult = z.infer<typeof coachResultSchema> & {
  // "다른 추천"으로 바꾼 기록: 거절한 추천(다시 안 나오게), 되돌리기용 이전 추천
  nextRejected?: string[];
  nextPrevious?: string;
};
export type PlanResult = z.infer<typeof planResultSchema>;
export type PlanMeal = z.infer<typeof planMealSchema>;
export type Nutrition = Pick<FoodItem, "calories" | "carbs_g" | "protein_g" | "fat_g">;

export type MealEntry = {
  id: string;
  date: string; // YYYY-MM-DD
  meal: Meal;
  input: string;
  items: FoodItem[];
  createdAt: number;
  updatedAt?: number; // 편집하면 기록
};

const r1 = (n: number) => Math.round(n * 10) / 10;

export function sumNutrition(items: Nutrition[]): Nutrition {
  const t = items.reduce(
    (a, i) => ({
      calories: a.calories + i.calories,
      carbs_g: a.carbs_g + i.carbs_g,
      protein_g: a.protein_g + i.protein_g,
      fat_g: a.fat_g + i.fat_g,
    }),
    { calories: 0, carbs_g: 0, protein_g: 0, fat_g: 0 },
  );
  return {
    calories: Math.round(t.calories),
    carbs_g: r1(t.carbs_g),
    protein_g: r1(t.protein_g),
    fat_g: r1(t.fat_g),
  };
}

// AI 코치·내일 추천 API로 보내는 하루 기록 (필요한 필드만, 크기 제한)
const reportItemSchema = z.object({
  name: z.string().max(60),
  quantity: z.number(),
  unit: z.string().max(20),
  calories: z.number(),
  carbs_g: z.number(),
  protein_g: z.number(),
  fat_g: z.number(),
});
export const dayMealsSchema = z
  .array(z.object({ meal: z.enum(MEALS), items: z.array(reportItemSchema).max(30) }))
  .min(1, "기록이 없습니다.")
  .max(20);
export type DayMeals = z.infer<typeof dayMealsSchema>;

export function toDayMeals(entries: MealEntry[]): DayMeals {
  return entries.map((e) => ({
    meal: e.meal,
    items: e.items.map(({ name, quantity, unit, calories, carbs_g, protein_g, fat_g }) => ({
      name,
      quantity,
      unit,
      calories,
      carbs_g,
      protein_g,
      fat_g,
    })),
  }));
}

export function formatDayReport(date: string, goal: number, meals: DayMeals) {
  const total = sumNutrition(meals.flatMap((m) => m.items));
  const lines = meals.map(
    (m) =>
      `[${m.meal}] ` +
      m.items
        .map((i) => `${i.name} ${Math.round(i.quantity * 10) / 10}${i.unit}(${Math.round(i.calories)}kcal)`)
        .join(", "),
  );
  return `날짜: ${date}
목표: ${goal} kcal
합계: ${total.calories} kcal / 탄수화물 ${total.carbs_g}g · 단백질 ${total.protein_g}g · 지방 ${total.fat_g}g
기록:
${lines.join("\n")}`;
}

// 내일 추천: LangGraph 생성→검증 루프 결과와 스트리밍 이벤트
// 내일 추천은 식이섬유·나트륨·당류까지 검사 (예전 캐시에는 없을 수 있음)
export type PlanTotal = Nutrition & {
  fiber_g?: number;
  sodium_mg?: number;
  sugar_g?: number;
};
export type CheckLog = { attempt: number; total: PlanTotal; issues: string[] };
export type PlanResponse = PlanResult & {
  total: PlanTotal;
  check?: { attempts: number; passed: boolean; log: CheckLog[]; trace?: TraceSummary }; // 예전 캐시에는 없음
  // 끼니를 바꾼 뒤 하루 전체를 다시 검사한 결과
  swapCheck?: { meal: Meal; issues: string[] };
  // 끼니별 교체 기록: 거절한 메뉴(다시 추천 안 함), 되돌리기용 이전 메뉴
  swaps?: Partial<Record<Meal, { rejected: string[]; previous?: PlanMeal }>>;
};
export type SwapResponse = {
  meal: PlanMeal;
  total: PlanTotal;
  attempts: number;
  issues: string[];
  dayIssues: string[];
};
export type PlanEvent =
  | { type: "generated"; attempt: number }
  | {
      type: "validated";
      attempt: number;
      total: PlanTotal;
      issues: string[];
      willRetry: boolean;
    }
  | { type: "done"; result: PlanResponse }
  | { type: "error"; error: string };

// 식단 하루 합계 (식이섬유·나트륨·당류 포함)
export function planTotal(plan: PlanResult): PlanTotal {
  const sum = (k: "fiber_g" | "sodium_mg" | "sugar_g") => plan.meals.reduce((s, m) => s + (m[k] ?? 0), 0);
  return {
    ...sumNutrition(plan.meals),
    fiber_g: Math.round(sum("fiber_g") * 10) / 10,
    sodium_mg: Math.round(sum("sodium_mg")),
    sugar_g: Math.round(sum("sugar_g") * 10) / 10,
  };
}
