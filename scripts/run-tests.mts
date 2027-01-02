// API 키 없이 도는 테스트 전부 실행 (CI·로컬 공용). 하나라도 실패하면 종료 코드 1
// 실행: npm test
// Claude를 실제로 부르는 통합 테스트(test-parse-loop, test-plan-loop, test-ground)와 평가(eval-*)는 제외
import { spawnSync } from "node:child_process";
import path from "node:path";

const TESTS = [
  "test-graphs-offline", // 그래프 분기 (고정 응답)
  "test-trace", // 노드·LLM 트레이스, 토큰·비용
  "test-agent", // 영양 DB 에이전트 도구 호출 루프
  "test-world-food", // 해외 공공 DB: 검색, 우선순위, 출처 표기
  "test-processed-food", // 가공식품 DB: 제품 검색, 종류별 중앙값, 포장 중량, 출처 표기
  "test-photo-stable", // 사진: 양 단계 맞추기, 같은 사진은 같은 결과
  "test-renamed", // 다른 음식으로 바꿔 읽으면 되묻기
  "test-docs", // 영양 문서 Q&A: 검색, 자료 없음, 인용 확인, 평가 실패 시 보류
  "test-limit", // 하루 사용 한도, 공개 설정
  "test-collect", // 동의한 기록 저장·삭제·보관 기간, 기능별 통계
  "test-water", // 물 목표·마신 양 계산, 라벨 읽기 검사
  "test-exercise", // 맨몸 운동: 칼로리·시간 계산, 추천 순서, 자세 그림
  "test-goal",
  "test-photo-eval",
  "test-eval-metrics",
  "test-draft",
  "test-portion-recent",
  "test-voice",
  // 아래는 검사 결과를 출력만 함 (오류 없이 도는지 확인)
  "test-food-check",
  "test-swap-check",
  "test-next-check",
];

const env = { ...process.env, ANTHROPIC_API_KEY: "", DATABASE_URL: "", USAGE_DATABASE_URL: "" }; // 실수로 실제 API를 부르지 않게
const failed: string[] = [];
for (const name of TESTS) {
  const file = path.join("scripts", `${name}.mts`);
  const t = Date.now();
  const r = spawnSync(process.execPath, ["--import", "tsx", file], { env, encoding: "utf8" });
  const ok = r.status === 0;
  console.log(`${ok ? "✓" : "✗"} ${name} (${Date.now() - t}ms)`);
  if (!ok) {
    failed.push(name);
    console.log((r.stdout + r.stderr).trim().split("\n").slice(-30).join("\n"));
  }
}
console.log(
  failed.length
    ? `\n실패 ${failed.length}/${TESTS.length}: ${failed.join(", ")}`
    : `\n통과 ${TESTS.length}/${TESTS.length}`,
);
process.exit(failed.length ? 1 : 0);
