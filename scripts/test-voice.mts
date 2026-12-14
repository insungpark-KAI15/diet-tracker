// 음성 입력 텍스트 다듬기 단위 테스트 (API 호출 없음)
// 실행: npx tsx scripts/test-voice.mts
import assert from "node:assert/strict";
import { cleanTranscript, mergeTranscript, voiceErrorMessage } from "../lib/voice";

assert.equal(cleanTranscript("김치찌개 반 그릇이랑 공기밥."), "김치찌개 반 그릇이랑 공기밥");
assert.equal(cleanTranscript("  바나나   하나 "), "바나나 하나");
assert.equal(cleanTranscript("라면 먹었어?!"), "라면 먹었어");

assert.equal(mergeTranscript("", "김치찌개 반 그릇."), "김치찌개 반 그릇");
assert.equal(mergeTranscript("밥1", "계란말이 두 조각"), "밥1, 계란말이 두 조각");
assert.equal(mergeTranscript("밥1, ", "김치"), "밥1, 김치"); // 쉼표 중복 없음
assert.equal(mergeTranscript("밥1", "  ."), "밥1"); // 빈 인식 결과는 무시

assert.equal(voiceErrorMessage("aborted"), null);
assert.match(voiceErrorMessage("not-allowed")!, /마이크 권한/);
assert.match(voiceErrorMessage("이상한코드")!, /다시 시도/);

console.log("test-voice: 모두 통과");
