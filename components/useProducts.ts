"use client";

import { useEffect, useState } from "react";
import { postJson, resizeImage } from "@/lib/image";
import { estimateText, fillMacros, mergeLabels, productItem, validSize, type LabelNutrition, type LabelResult, type Product } from "@/lib/product";
import { sumNutrition, type FoodItem, type Meal } from "@/lib/schema";
import { loadProducts, loadWater, saveProducts, saveWater } from "@/lib/storage";
import { validMl, MAX_DRINK_ML, type FluidKind, type WaterLog } from "@/lib/water";

/** 라벨 화면이 열리는 자리: 물 카드 / 음식 입력칸 */
export type Place = "water" | "food";
const placeOf = (p: Pick<Product, "kind">): Place => (p.kind === "food" ? "food" : "water");

// 라벨로 등록한 제품과 물 기록. 물 카드와 음식 입력칸이 함께 씀
export function useProducts({ date, meal, onItem }: { date: string; meal: Meal; onItem: (item: FoodItem) => void }) {
  const [logs, setLogs] = useState<WaterLog[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [label, setLabel] = useState<LabelResult | null>(null); // 라벨에서 읽어 확인 중인 값
  const [place, setPlace] = useState<Place>("water");
  const [picked, setPicked] = useState<string | null>(null); // 먹은 양을 고르는 중인 제품
  const [scans, setScans] = useState(0); // 라벨을 새로 읽을 때마다 확인 화면을 새 값으로 다시 그림
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState<{ text: string; place: Place; error?: boolean } | null>(null);

  // 브라우저 저장소에서 처음 한 번 불러옴 (page.tsx의 기록과 같은 방식)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 외부 저장소에서 초기값을 한 번 불러오는 용도
    setLogs(loadWater());
    setProducts(loadProducts());
  }, []);

  function updateLogs(next: WaterLog[]) {
    setLogs(next);
    saveWater(next);
  }
  function updateProducts(next: Product[]) {
    setProducts(next);
    saveProducts(next);
  }

  function addWater(ml: number, kind: FluidKind = "water", name = "물") {
    if (!validMl(ml))
      return setMessage({ text: `1~${MAX_DRINK_ML.toLocaleString()}mL 사이로 넣어 주세요.`, place: "water", error: true });
    updateLogs([...logs, { id: crypto.randomUUID(), date, ml: Math.round(ml), kind, name }]);
    setMessage(null);
  }

  function eat(p: Product, amount: number) {
    const n = Math.round(amount);
    if (!validSize(n)) return setMessage({ text: "양을 넣어 주세요.", place: placeOf(p), error: true });
    const item = productItem(p, n);
    if (item) {
      onItem(item);
      setMessage({ text: `${p.name} ${n}${p.unit}을 ${meal} 기록에 넣었어요 (${item.calories}kcal)`, place: placeOf(p) });
    } else if (p.kind !== "food") {
      addWater(n, p.kind, p.name);
    }
    updateProducts(products.map((x) => (x.id === p.id ? { ...x, last: n } : x)));
    setPicked(null);
  }

  /** current: 확인 중인 값(고친 내용 포함). 있으면 다른 면으로 보고 합침 */
  async function scan(file: File | undefined, from: Place, current?: LabelResult) {
    if (!file || reading) return;
    setMessage(null);
    setLabel(current ?? null);
    setPicked(null);
    setPlace(from);
    setReading(true);
    try {
      // 라벨의 작은 글씨를 읽어야 해서 식사 사진보다 크게 보냄
      const read = await postJson<LabelResult>("/api/label", { image: await resizeImage(file, 1568, 0.88) });
      setLabel(current ? mergeLabels(current, read) : read);
      setScans((n) => n + 1);
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "라벨을 읽지 못했습니다.", place: from, error: true });
    } finally {
      setReading(false);
    }
  }

  /** 라벨에 없는 탄단지를 기존 음식 분석(식약처 DB 우선)으로 추정해 라벨 열량에 맞춤 */
  async function estimate(l: LabelResult, n: LabelNutrition, size: number): Promise<LabelNutrition | null> {
    setMessage(null);
    try {
      const { items } = await postJson<{ items: FoodItem[] }>("/api/parse", { text: estimateText(l.name, l.dish, size, l.unit) });
      const filled = fillMacros(n, sumNutrition(items));
      if (filled) return filled;
      throw new Error("추정하지 못했습니다. 직접 넣어 주세요.");
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "추정하지 못했습니다.", place, error: true });
      return null;
    }
  }

  function save(p: Product) {
    // 같은 이름·크기면 새 값으로 바꿈
    updateProducts([p, ...products.filter((x) => !(x.name === p.name && x.size === p.size))]);
    setLabel(null);
    setPicked(p.id);
  }

  return {
    logs,
    products,
    label,
    scans,
    place,
    picked: products.find((p) => p.id === picked),
    reading,
    message,
    meal,
    addWater,
    removeLog: (id: string) => updateLogs(logs.filter((l) => l.id !== id)),
    eat,
    scan,
    estimate,
    save,
    cancel: () => setLabel(null),
    toggle: (id: string) => setPicked((v) => (v === id ? null : id)),
    remove: (id: string) => {
      updateProducts(products.filter((p) => p.id !== id));
      setPicked(null);
    },
    placeOf,
  };
}
export type Products = ReturnType<typeof useProducts>;
