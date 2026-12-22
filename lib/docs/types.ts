// 화면과 서버가 함께 쓰는 문서 Q&A 결과 타입
import type { TraceSummary } from "../trace";

export type Citation = { id: number; title: string; page: number; url: string; quote: string };
export type Candidate = { title: string; page: number; score: number; used: boolean };
export type Evaluation = { grounded: boolean; relevant: boolean; unsupported: string[]; reason: string };

export type AskResult = {
  /** answered: 평가 통과 · no_docs: 관련 자료 없음(답변 생성 안 함) · held: 평가를 통과하지 못해 보류 */
  status: "answered" | "no_docs" | "held";
  message: string;
  citations: Citation[];
  evaluation: Evaluation | null;
  candidates: Candidate[];
  attempts: number;
  issues: string[];
  trace?: TraceSummary;
};
