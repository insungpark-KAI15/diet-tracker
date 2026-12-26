// 서비스 개선용 음식 기록·사진 모으기. 동의한 사람 것만 보내고, 번호는 무작위라 이름·연락처와 이어지지 않음
import { z } from "zod";
import { toItem, type DraftItem } from "./draft";
import { postJson, resizeImage } from "./image";
import { MEALS, type FoodItem, type Meal } from "./schema";

/** 모으는 항목이나 목적이 바뀌면 올릴 것 — 모두에게 다시 묻게 됨 */
export const CONSENT_VERSION = 1;
const KEY = "diet-tracker:consent";

export type Choice = "all" | "records" | "none"; // 기록+사진 / 기록만 / 안 함
export type Consent = { version: number; choice: Choice; id?: string }; // id: 저장된 데이터가 있을 수 있으면 삭제할 때 씀

export function loadConsent(): Consent | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "null") as Consent | null;
    return c && c.version === CONSENT_VERSION ? c : null;
  } catch {
    return null;
  }
}

function store(c: Consent) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // 저장할 수 없으면 다음에 다시 물음
  }
  return c;
}

/** 그만 모으기(none)를 골라도 번호는 남겨 두어, 나중에 저장된 데이터를 지울 수 있게 함 */
export function choose(choice: Choice): Consent {
  const id = loadConsent()?.id ?? (choice === "none" ? undefined : crypto.randomUUID());
  return store({ version: CONSENT_VERSION, choice, ...(id ? { id } : {}) });
}

/** 서버에 저장된 내 데이터를 모두 지우고 모으기도 멈춤. 지운 건수를 돌려줌 */
export async function forgetMe(): Promise<number> {
  const id = loadConsent()?.id;
  const n = id ? (await postJson<{ deleted: number }>("/api/collect", { action: "forget", person: id })).deleted : 0;
  store({ version: CONSENT_VERSION, choice: "none" });
  return n;
}

/** 분석 직후의 AI 결과 (고치기 전) */
export type Parsed = { input: string; photo: string | null; people: number; person: boolean; items: FoodItem[] };

/** 동의했으면 AI 결과와 사용자가 저장한 값을 보냄. 실패해도 기록 저장에는 영향 없음 */
export async function contribute(p: Parsed, meal: Meal, saved: DraftItem[]) {
  const c = loadConsent();
  if (!c?.id || c.choice === "none") return;
  try {
    // 얼굴이 보이는 사진은 보내지 않음. 다시 그리므로 위치 같은 촬영 정보도 빠짐
    const photo =
      c.choice === "all" && p.photo && !p.person
        ? await resizeImage((await (await fetch(p.photo)).blob()) as File, 1024, 0.75)
        : undefined;
    const now = loadConsent(); // 사진을 줄이는 동안 동의를 거뒀으면 보내지 않음
    if (now?.id !== c.id || now.choice !== c.choice) return;
    await postJson("/api/collect", {
      action: "save",
      person: c.id,
      version: CONSENT_VERSION,
      meal,
      input: p.input,
      people: p.people,
      ai: p.items,
      saved: saved.map((d) => ({ ...toItem(d), ...(d.keep ? { added: true } : {}) })),
      photo,
    });
  } catch {
    // 모으기는 부가 기능
  }
}

const num = z.number().min(0).max(1_000_000);
const itemSchema = z.object({
  name: z.string().max(100),
  original: z.string().max(200),
  quantity: num,
  unit: z.string().max(20),
  grams: num,
  calories: num,
  carbs_g: num,
  protein_g: num,
  fat_g: num,
  source: z.object({ type: z.enum(["db", "label", "ai"]), code: z.string().max(60).optional(), name: z.string().max(200).optional() }).optional(),
  added: z.boolean().optional(), // AI 결과가 아니라 직접 넣은 줄
});
export const collectSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("forget"), person: z.uuid() }),
  z.object({
    action: z.literal("save"),
    person: z.uuid(),
    version: z.literal(CONSENT_VERSION),
    meal: z.enum(MEALS),
    input: z.string().max(500),
    people: z.number().int().min(1).max(20),
    ai: z.array(itemSchema).min(1).max(40),
    saved: z.array(itemSchema).min(1).max(60),
    // JPEG만 (base64 "/9j/" = FF D8 FF)
    photo: z.string().max(900_000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/).optional(),
  }),
]);
