"use client";

import { useEffect } from "react";
import { noteError } from "@/lib/inquiry";

// 화면을 그리다 오류가 났을 때. 기록은 브라우저에 그대로 남아 있음
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => noteError("화면", error.message), [error]);
  return (
    <main className="mx-auto w-full max-w-2xl space-y-3 p-6 pt-16 text-center">
      <h1 className="text-lg font-bold">화면을 표시하지 못했어요</h1>
      <p className="text-sm text-gray-500">저장한 기록은 그대로 있습니다. 계속되면 오른쪽 위의 문의하기를 눌러 주세요.</p>
      <button onClick={reset} className="rounded-lg brand-fill px-4 py-2 text-sm font-medium">
        다시 시도
      </button>
    </main>
  );
}
