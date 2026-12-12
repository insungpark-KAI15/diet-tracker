"use client";

import { useState } from "react";

// "다른 메뉴로 바꾸기" 공용 UI: 조건 빠른 선택 + 직접 입력 + 실행/닫기
// 내일 식단 추천의 끼니 교체, AI 코치의 다음 식사 추천 교체에서 함께 사용
export function SwapControls({
  quickReasons,
  busy,
  busyText,
  submitLabel = "다른 메뉴로",
  onSubmit,
  onClose,
}: {
  quickReasons: string[];
  busy: boolean;
  busyText: string;
  submitLabel?: string;
  onSubmit: (reason: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");

  async function submit() {
    if (busy) return;
    if (await onSubmit(reason)) setReason("");
  }

  if (busy) return <p className="text-xs text-gray-500">⏳ {busyText}</p>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {quickReasons.map((r) => (
          <button
            key={r}
            onClick={() => setReason(r)}
            className={`rounded-full border px-2 py-0.5 text-xs ${reason === r ? "border-teal-500 bg-teal-50 dark:bg-teal-950" : ""}`}
          >
            {r}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && submit()}
          placeholder="원하는 조건 (선택): 예) 생선 말고, 따뜻한 국물로"
          className="min-w-0 flex-1 rounded border px-2 py-1 text-xs"
        />
        <button onClick={submit} className="rounded bg-teal-600 px-3 py-1 text-xs text-white">
          {submitLabel}
        </button>
        <button onClick={onClose} className="rounded border px-2 py-1 text-xs">
          닫기
        </button>
      </div>
    </div>
  );
}
