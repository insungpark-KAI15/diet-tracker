// 음성 입력 → 분석 입력칸 텍스트 (순수 함수, 브라우저 API 없음)

/** 음성 인식 결과 다듬기: 끝 마침표·물음표 제거, 공백 정리 */
export function cleanTranscript(said: string) {
  return said
    .replace(/[.。!?！？]+$/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** 이미 적힌 입력 뒤에 말한 내용을 붙임 ("밥1" + "김치찌개 반 그릇" → "밥1, 김치찌개 반 그릇") */
export function mergeTranscript(base: string, said: string) {
  const s = cleanTranscript(said);
  if (!s) return base;
  const b = base.trim().replace(/[,，]\s*$/u, "");
  return b ? `${b}, ${s}` : s;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "마이크 권한을 허용해 주세요. 주소창 왼쪽 자물쇠 아이콘에서 바꿀 수 있어요.",
  "service-not-allowed": "이 브라우저에서는 음성 인식을 쓸 수 없어요.",
  "no-speech": "말소리가 들리지 않았어요. 다시 눌러 말해 주세요.",
  "audio-capture": "마이크를 찾지 못했어요.",
  network: "음성 인식 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.",
};

/** SpeechRecognition 오류 코드 → 안내 문구 (aborted는 사용자가 멈춘 것이라 표시 안 함) */
export function voiceErrorMessage(code: string): string | null {
  if (code === "aborted") return null;
  return ERRORS[code] ?? "음성 인식 중 문제가 생겼어요. 다시 시도해 주세요.";
}
