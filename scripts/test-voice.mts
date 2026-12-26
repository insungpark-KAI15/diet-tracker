// 음성 입력 텍스트 다듬기 단위 테스트 (API 호출 없음)
// 실행: npx tsx scripts/test-voice.mts
import assert from "node:assert/strict";
import { mock } from "node:test";
import { cleanTranscript, joinResults, listen, mergeTranscript, voiceErrorMessage, type Recognition } from "../lib/voice";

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

const res = (...t: string[]) => ({ results: t.map((transcript) => ({ 0: { transcript } })) });
assert.equal(joinResults(res("김치", "김치찌개", "김치찌개 반 그릇").results), "김치찌개 반 그릇");
assert.equal(joinResults(res("김치찌개", " 공기밥").results), "김치찌개 공기밥");

// 브라우저별 동작 흉내
mock.timers.enable({ apis: ["setTimeout"] });
function run() {
  const log: string[] = [];
  const r = { start() {}, stop() { log.push("stop"); }, abort() {} } as unknown as Recognition;
  const s = listen(r, { text: (t) => log.push("글:" + t), interim: () => {}, error: (m) => log.push("안내:" + m), end: () => log.push("끝") });
  return { r, s, log };
}
// 확정 신호 없이 끝나도 들은 말을 넣음 (한 번만)
let v = run();
v.r.onstart!(); v.r.onresult!(res("김치찌개")); const end = v.r.onend!; end(); end();
assert.deepEqual(v.log, ["글:김치찌개", "끝"]);
// 끝 신호가 아예 없어도 스스로 마무리
v = run();
v.r.onstart!(); v.r.onresult!(res("바나나 하나"));
mock.timers.tick(4000); mock.timers.tick(2000);
assert.deepEqual(v.log, ["stop", "글:바나나 하나", "끝"]);
// 들은 말 없이 조용히 끝나면 안내
v = run();
v.r.onstart!(); v.r.onend!();
assert.match(v.log[0], /안내:말소리가/);
// 오류만 오고 끝 신호가 없어도 이유를 알리고 버튼이 풀림
v = run();
v.r.onerror!({ error: "not-allowed" }); mock.timers.tick(2000);
assert.match(v.log[0], /안내:마이크 권한/);
assert.equal(v.log.at(-1), "끝");
// 권한 창에서 멈추거나 화면을 벗어나면 조용히 취소
v = run(); v.s.stop();
assert.deepEqual(v.log, ["끝"]);
v = run(); v.r.onstart!(); v.r.onresult!(res("밥")); v.s.cancel();
assert.deepEqual(v.log, ["끝"]);
mock.timers.reset();

console.log("test-voice: 모두 통과");
