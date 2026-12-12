"use client";

import { useState } from "react";

const fmt = (n: number) => String(Math.round(n * 10) / 10);

// 편집 중에는 입력한 글자를 그대로 보여줌 → "1." "0.5" 같은 소수 입력이 가능
export function NumInput({
  value,
  onChange,
  className = "",
}: {
  value: number;
  onChange: (n: number) => void;
  className?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      inputMode="decimal"
      value={text ?? fmt(value)}
      onFocus={(e) => {
        setText(fmt(value));
        e.target.select();
      }}
      onBlur={() => setText(null)}
      onChange={(e) => {
        const v = e.target.value;
        if (!/^\d*\.?\d*$/.test(v)) return;
        setText(v);
        const n = parseFloat(v);
        onChange(Number.isFinite(n) ? n : 0);
      }}
      className={`rounded border px-1 text-right ${className}`}
    />
  );
}
