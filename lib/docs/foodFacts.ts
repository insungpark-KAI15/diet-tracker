// 질문에 나온 음식의 영양정보를 식약처 DB에서 찾음 (AI가 값을 쓰지 않음)
// 이름만 비슷한 다른 음식을 보여 주지 않도록, 이름이 분명히 맞는 항목만 씁니다. (콜라 ≠ 콜라비)
import { foodByName, normalize, searchFoods, type Food } from "../foodDb";
import type { FoodFact } from "./types";

export const MAX_FOODS = 5;

/** 여러 종류를 묶어 부르는 말이나 DB와 다르게 부르는 이름 → DB 이름 */
const ALIASES: Record<string, string[]> = {
  김치: ["배추김치", "깍두기", "총각김치", "파김치", "백김치"],
  커피: ["커피_아메리카노", "커피_카페라떼", "커피_카페모카"],
  계란: ["달걀_생것"],
  달걀: ["달걀_생것"],
  삶은계란: ["달걀_삶은것"],
  삶은달걀: ["달걀_삶은것"],
  닭가슴살: ["닭고기_가슴(껍질 제거)_삶은것"],
  삼겹살: ["삼겹살구이"],
  치킨: ["닭튀김"],
};

function findFoods(name: string): Food[] {
  const q = normalize(name);
  if (!q) return [];
  const alias = Object.hasOwn(ALIASES, q) ? ALIASES[q] : null;
  if (alias) return alias.map((n) => foodByName(n)).filter((f): f is Food => !!f);
  const hits = searchFoods([name], 20).filter((f) => !f.brand);
  const hit =
    hits.find((f) => normalize(f.name) === q) ??
    hits.find((f) => normalize(f.name.split("_")[0]) === q) ??
    hits.find((f) => normalize(f.name) === `커피${q}`);
  return hit ? [hit] : [];
}

export function foodFacts(names: string[]): FoodFact[] {
  // 음식마다 하나씩 번갈아 담아, 종류가 많은 음식(김치)이 다른 음식을 밀어내지 않게 함
  const lists = names.map(findFoods);
  const longest = Math.max(0, ...lists.map((l) => l.length));
  const mixed = Array.from({ length: longest }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat();
  const found = new Map(mixed.map((f) => [f.code, f]));
  return [...found.values()].slice(0, MAX_FOODS).map((f) => {
    const per100 = (x: number | null) => (x === null ? null : Math.round((x * 1000) / (f.base || 100)) / 10);
    return {
      name: f.name.replaceAll("_", " "),
      portion: f.portion ?? null,
      kcal: per100(f.kcal),
      carbs: per100(f.carbs),
      protein: per100(f.protein),
      fat: per100(f.fat),
      sodium: per100(f.sodium),
    };
  });
}
