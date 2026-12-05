import { z } from "zod";

export const foodItemSchema = z.object({
  name: z.string(), // 표준 음식 이름 (예: 계란(특란))
  original: z.string(), // 사용자가 입력한 원문 토큰 (예: 특란5)
  quantity: z.number(),
  unit: z.string(), // 큰술, 개, 공기, 조각 ...
  grams: z.number(),
  calories: z.number(),
  carbs_g: z.number(),
  protein_g: z.number(),
  fat_g: z.number(),
});

export const nutritionSchema = z.object({
  calories: z.number(),
  carbs_g: z.number(),
  protein_g: z.number(),
  fat_g: z.number(),
});

export const parseResultSchema = z.object({
  items: z.array(foodItemSchema),
  total: nutritionSchema,
});

export type FoodItem = z.infer<typeof foodItemSchema>;
export type Nutrition = z.infer<typeof nutritionSchema>;
export type ParseResult = z.infer<typeof parseResultSchema>;

export const MEALS = ["아침", "점심", "저녁", "간식"] as const;
export type Meal = (typeof MEALS)[number];

export type MealEntry = {
  id: string;
  date: string; // YYYY-MM-DD
  meal: Meal;
  input: string;
  items: FoodItem[];
  createdAt: number;
};

const r1 = (n: number) => Math.round(n * 10) / 10;

export function sumNutrition(items: Pick<FoodItem, keyof Nutrition>[]): Nutrition {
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
