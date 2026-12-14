"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { voiceErrorMessage } from "@/lib/voice";

// 브라우저 내장 음성 인식 (Chrome·Edge·Safari). TS 기본 타입에 없어서 쓰는 부분만 정의
type RecResult = { isFinal: boolean; 0: { transcript: string } };
type RecEvent = { resultIndex: number; results: { length: number; [i: number]: RecResult } };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = new () => Recognition;

function getRecognition(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noop = () => () => {};

/**
 * 🎤 버튼: 누르고 말하면 말이 끝날 때 onText(최종 문장)를 부름.
 * 말하는 중간 결과는 onInterim으로, 오류는 onError로 넘김 (지원하지 않는 브라우저에서는 버튼을 숨김)
 */
export function VoiceButton({
  disabled,
  onText,
  onInterim,
  onError,
}: {
  disabled?: boolean;
  onText: (text: string) => void;
  onInterim: (text: string) => void;
  onError: (message: string) => void;
}) {
  // 서버 렌더에서는 false, 브라우저에서 지원 여부 확인 (hydration 불일치 없음)
  const supported = useSyncExternalStore(
    noop,
    () => getRecognition() !== null,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);

  // 화면을 벗어나면 마이크 끄기
  useEffect(() => () => rec.current?.abort(), []);

  if (!supported) return null;

  function toggle() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const Ctor = getRecognition();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "ko-KR";
    r.interimResults = true;
    r.continuous = false; // 말을 멈추면 자동으로 끝남
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) onText(res[0].transcript);
        else interim += res[0].transcript;
      }
      onInterim(interim);
    };
    r.onerror = (e) => {
      const msg = voiceErrorMessage(e.error);
      if (msg) onError(msg);
    };
    r.onend = () => {
      setListening(false);
      onInterim("");
      rec.current = null;
    };
    rec.current = r;
    onError("");
    try {
      r.start();
      setListening(true);
    } catch {
      onError("음성 인식을 시작하지 못했어요. 다시 시도해 주세요.");
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={disabled}
      className={`rounded border px-3 py-2 disabled:opacity-50 ${listening ? "animate-pulse border-red-400 bg-red-50 dark:bg-red-950" : ""}`}
      title={listening ? "듣는 중 — 누르면 멈춤" : "말로 기록 (예: 점심에 김치찌개 반 그릇이랑 공기밥)"}
      aria-label={listening ? "음성 입력 멈추기" : "말로 기록"}
      aria-pressed={listening}
    >
      🎤
    </button>
  );
}
