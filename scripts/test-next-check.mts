// 다음 식사 추천 교체 검사 규칙 (API 호출 없음). 실행: npx tsx scripts/test-next-check.mts
import { checkNextMeal } from "../lib/nextMealGraph";
const input = { report: "", remaining: 600, rejected: ["저녁엔 생선구이(고등어 1토막)에 잡곡밥 2/3공기를 드세요."] };
const c = (menu: string, kcal: number) => ({ menu, kcal, nextMeal: "" });
console.log("정상        →", checkNextMeal(input, c("두부김치와 현미밥", 550)));
console.log("거절 반복    →", checkNextMeal(input, c("생선구이", 500)));
console.log("칼로리 초과  →", checkNextMeal(input, c("삼겹살 2인분", 1300)));
console.log("이미 목표 넘음 →", checkNextMeal({ ...input, remaining: -200 }, c("닭가슴살 샐러드", 400)));
