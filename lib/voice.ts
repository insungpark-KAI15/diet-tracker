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
  "service-not-allowed": "이 브라우저에서는 음성 인식을 쓸 수 없어요. 크롬이나 사파리로 열어 주세요.",
  "no-speech": "말소리가 들리지 않았어요. 다시 눌러 말해 주세요.",
  "audio-capture": "마이크를 찾지 못했어요. 마이크가 연결되어 있는지, 다른 앱이 쓰고 있지 않은지 확인해 주세요.",
  network: "음성 인식 서버에 연결하지 못했어요. 인터넷 연결을 확인하거나 크롬·사파리로 열어 주세요.",
};

/** SpeechRecognition 오류 코드 → 안내 문구 (aborted는 사용자가 멈춘 것이라 표시 안 함) */
export function voiceErrorMessage(code: string): string | null {
  if (code === "aborted") return null;
  return ERRORS[code] ?? "음성 인식 중 문제가 생겼어요. 다시 시도해 주세요.";
}

// 브라우저 내장 음성 인식 (Chrome·Edge·Safari). TS 기본 타입에 없어서 쓰는 부분만 정의
type RecEvent = { results: { length: number; [i: number]: { 0: { transcript: string } } } };
export type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((e: RecEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

/** 지금까지 들은 말 전체. 안드로이드는 "김치" → "김치찌개"처럼 앞말을 포함해 다시 주기도 하므로 겹치면 긴 쪽만 남김 */
export function joinResults(results: RecEvent["results"]): string {
  const parts: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const t = results[i][0].transcript.trim();
    if (!t) continue;
    const last = parts.at(-1);
    if (last && t.startsWith(last)) parts[parts.length - 1] = t;
    else parts.push(t);
  }
  return parts.join(" ");
}

export const LISTENING = "듣는 중이에요. 말해 주세요";
const NO_RESULT_MS = 12_000; // 듣기 시작했는데 아무 말도 인식되지 않음
const QUIET_MS = 4_000; // 말한 뒤 조용하면 끝냄
const STOP_WAIT_MS = 2_000; // 멈추라고 했는데 끝났다는 신호가 없음

/**
 * 음성 인식 한 번. 브라우저마다 '확정' 신호나 '끝' 신호를 빠뜨리기도 해서,
 * 확정 여부와 상관없이 마지막까지 들은 말을 끝날 때 한 번 넘기고, 들은 말이 없으면 꼭 이유를 알림
 */
export function listen(
  r: Recognition,
  on: { text: (t: string) => void; interim: (t: string) => void; error: (m: string) => void; end: () => void },
) {
  let heard = "";
  let started = false;
  let done = false;
  let failed: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = (ms: number, fn: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
  const finish = (silent = false) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    r.onstart = r.onresult = r.onerror = r.onend = null;
    on.interim("");
    if (!silent) {
      if (cleanTranscript(heard)) on.text(heard);
      else {
        const msg = voiceErrorMessage(failed ?? "no-speech");
        if (msg) on.error(msg);
      }
    }
    on.end();
  };
  const stop = () => {
    wait(STOP_WAIT_MS, () => {
      finish();
      r.abort();
    });
    r.stop();
  };
  r.lang = "ko-KR";
  r.interimResults = true;
  r.continuous = false; // 말을 멈추면 자동으로 끝남
  r.onstart = () => {
    started = true;
    on.interim(LISTENING);
    wait(NO_RESULT_MS, stop);
  };
  r.onresult = (e) => {
    heard = joinResults(e.results);
    on.interim(heard || LISTENING);
    wait(QUIET_MS, stop);
  };
  r.onerror = (e) => {
    failed = e.error;
    wait(STOP_WAIT_MS, () => finish()); // 오류 뒤에 끝 신호가 안 오는 브라우저
  };
  r.onend = () => finish();
  r.start();
  return {
    /** 사용자가 멈춤: 들은 말은 넣음. 권한 창에서 멈췄으면 조용히 취소 */
    stop: () => {
      if (started) return stop();
      finish(true);
      r.abort();
    },
    /** 화면을 벗어남: 버림 */
    cancel: () => {
      finish(true);
      r.abort();
    },
  };
}
