"use client";

import { useState } from "react";
import { draftsFromParse, toDraft, toItem, type DraftItem } from "@/lib/draft";
import { postJson } from "@/lib/image";
import { MEALS, sumNutrition, type FoodItem, type Meal, type MealEntry, type ParseCheck } from "@/lib/schema";
import { DraftTable, EstimateNote, ParseCheckNote, DbSourceNote } from "./DraftTable";

// 저장된 끼니 기록 한 장. "편집"을 누르면 그 자리에서 수정
export function EntryCard({
  entry,
  onSave,
  onDelete,
}: {
  entry: MealEntry;
  onSave: (next: MealEntry) => void;
  onDelete: () => void;
}) {
  const [edit, setEdit] = useState<{ meal: Meal; items: DraftItem[] } | null>(null);
  const [addText, setAddText] = useState("");
  const [adding, setAdding] = useState(false);
  const [addCheck, setAddCheck] = useState<ParseCheck | null>(null);
  const [error, setError] = useState("");
  const t = sumNutrition(entry.items);

  const startEdit = () => {
    setEdit({ meal: entry.meal, items: entry.items.map((it) => toDraft(it)) });
    setAddText("");
    setAddCheck(null);
    setError("");
  };
  const cancel = () => setEdit(null);

  // 텍스트로 음식을 분석해서 기존 목록 뒤에 추가
  async function addByText() {
    if (!edit || adding || !addText.trim()) return;
    setAdding(true);
    setError("");
    try {
      const data = await postJson<{ items: FoodItem[]; check?: ParseCheck }>("/api/parse", { text: addText.trim() });
      setEdit((e) => e && { ...e, items: [...e.items, ...draftsFromParse(data.items, data.check)] });
      setAddCheck(data.check ?? null);
      setAddText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "분석 실패");
    } finally {
      setAdding(false);
    }
  }

  function save() {
    if (!edit) return;
    const items = edit.items.filter((it) => it.name.trim());
    if (items.length === 0) {
      if (confirm("음식이 하나도 없습니다. 이 기록을 삭제할까요?")) onDelete();
      return;
    }
    onSave({ ...entry, meal: edit.meal, items: items.map(toItem), updatedAt: Date.now() });
    setEdit(null);
  }

  if (!edit) {
    return (
      <div className="rounded-xl border p-4">
        <div className="flex items-center justify-between">
          <div className="font-semibold">
            {entry.meal} <span className="text-sm font-normal text-gray-500">· {t.calories} kcal</span>
            {entry.updatedAt && <span className="ml-1 text-xs font-normal text-gray-400">(수정됨)</span>}
          </div>
          <div className="flex gap-3 text-sm">
            <button onClick={startEdit} className="text-gray-600 hover:underline dark:text-gray-300">
              편집
            </button>
            <button onClick={onDelete} className="text-red-500 hover:underline">
              삭제
            </button>
          </div>
        </div>
        <ul className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          {entry.items.map((it, i) => (
            <li key={i}>
              {it.name} {Math.round(it.quantity * 10) / 10}
              {it.unit} — {Math.round(it.calories)} kcal (탄 {Math.round(it.carbs_g)} / 단 {Math.round(it.protein_g)} /
              지 {Math.round(it.fat_g)})
            </li>
          ))}
        </ul>
        <DbSourceNote items={entry.items} />
      </div>
    );
  }

  const editTotal = sumNutrition(edit.items);
  return (
    <div className="rounded-xl border-2 border-sky-400 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold">✏️ 기록 편집</div>
        <div className="flex shrink-0 gap-1">
          {MEALS.map((m) => (
            <button
              key={m}
              onClick={() => setEdit({ ...edit, meal: m })}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${edit.meal === m ? "brand-fill" : ""}`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <DraftTable items={edit.items} onChange={(items) => setEdit({ ...edit, items })} />
      <EstimateNote items={edit.items} />
      <DbSourceNote items={edit.items} />

      <div className="flex gap-2">
        <input
          value={addText}
          onChange={(e) => setAddText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && addByText()}
          placeholder="음식 추가: 예) 김치1 계란후라이1"
          className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
        />
        <button
          onClick={addByText}
          disabled={adding || !addText.trim()}
          className="rounded brand-fill px-3 py-1 text-sm font-medium disabled:opacity-50"
        >
          {adding ? "분석 중…" : "분석해서 추가"}
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {addCheck && <ParseCheckNote check={addCheck} />}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          합계 {editTotal.calories} kcal
          <span className="ml-1 text-gray-500">
            (원래 {t.calories} kcal{editTotal.calories !== t.calories ? `, ${editTotal.calories > t.calories ? "+" : ""}${editTotal.calories - t.calories}` : ""})
          </span>
        </span>
        <div className="ml-auto flex shrink-0 gap-2">
          <button onClick={cancel} className="rounded border px-3 py-1.5 text-sm">
            취소
          </button>
          <button onClick={save} className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white">
            변경 저장
          </button>
        </div>
      </div>
    </div>
  );
}
