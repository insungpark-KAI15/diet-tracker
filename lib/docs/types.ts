// 화면과 서버가 함께 쓰는 문서 Q&A 결과 타입
import type { Origin } from "../foodOrigins";
import type { TraceSummary } from "../trace";

export type Citation = { id: number; title: string; page: number; url: string; quote: string };
export type Candidate = { title: string; page: number; score: number; used: boolean };
export type Evaluation = { grounded: boolean; relevant: boolean; unsupported: string[]; reason: string };

/** 공공 음식 DB의 100g당 값. portion은 1인분 참고 중량(g). origin이 있으면 해외 DB 값이고 original은 그 DB의 원문 이름 */
export type FoodFact = {
  name: string;
  origin?: Origin;
  original?: string;
  portion: number | null;
  /** 캔 음료의 한 캔 용량(mL). 있으면 1인분 대신 한 캔 값을 보여 줌 (1mL를 1g으로 계산) */
  canMl?: number;
  kcal: number | null;
  carbs: number | null;
  protein: number | null;
  fat: number | null;
  sugar: number | null;
  sodium: number | null;
};

/** 성인 나트륨 만성질환위험감소섭취량(mg/일) — 2025 한국인 영양소 섭취기준 */
export const SODIUM_LIMIT = 2300;

export type AskResult = {
  /** answered: 평가 통과 · no_docs: 관련 자료 없음(답변 생성 안 함) · food: 문서는 없고 음식 DB 정보만 있음 · held: 평가를 통과하지 못해 보류 */
  status: "answered" | "no_docs" | "food" | "held";
  message: string;
  citations: Citation[];
  /** 질문에 나온 음식의 영양정보 (문서 답변과 별개로 DB 값을 그대로) */
  foods: FoodFact[];
  evaluation: Evaluation | null;
  candidates: Candidate[];
  attempts: number;
  issues: string[];
  trace?: TraceSummary;
};
