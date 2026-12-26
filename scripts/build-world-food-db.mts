/**
 * 해외 공공 영양 DB(일본·미국·대만)를 받아 data/foods-world.json 을 만듭니다.
 * 출처·이용 조건: lib/foodOrigins.ts, data/DATA_LICENSES.md
 *
 *   npx tsx scripts/build-world-food-db.mts        # unzip 명령이 필요합니다 (macOS·리눅스 기본)
 *
 * 음식 이름은 원문 그대로 두고, 앱에서 쓰는 성분만 100g당 값으로 옮깁니다.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Origin } from "../lib/foodOrigins";

const URLS: Record<Origin, string> = {
  JP: "https://www.mext.go.jp/content/20260327-mxt_kagsei-mext-000029402_02.xlsx",
  US: "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip",
  TW: "https://data.fda.gov.tw/data/opendata/export/20/json",
};

type Row = {
  code: string;
  origin: Origin;
  name: string;
  alias?: string;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  sugar: number | null;
  fiber: number | null;
  sodium: number | null;
};

const dir = mkdtempSync(path.join(tmpdir(), "world-food-"));
async function download(origin: Origin) {
  const res = await fetch(URLS[origin], { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) throw new Error(`${origin}: ${res.status} ${URLS[origin]}`);
  const file = path.join(dir, `${origin}.zip`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}
const unzip = (file: string, entry: string) =>
  execFileSync("unzip", ["-p", file, entry], { encoding: "utf8", maxBuffer: 1024 ** 3 }).replace(/^\uFEFF/, "");

const r2 = (n: number) => Math.round(n * 100) / 100;

// ── 일본: xlsx(zip 안의 XML). "Tr"=미량 → 0, "(1.2)"=추정값 → 1.2, "-"=미측정 → 없음
const jpNum = (s?: string) => {
  const t = (s ?? "").replace(/[()†*\s]/g, "");
  if (t === "Tr") return 0;
  return t && Number.isFinite(Number(t)) ? r2(Number(t)) : null;
};
const unescape = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function parseJP(file: string): Row[] {
  const strings = [...unzip(file, "xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    // <rPh>는 읽는 법(후리가나)이라 이름에서 제외
    unescape([...m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("")),
  );
  const rows = [...unzip(file, "xl/worksheets/sheet1.xml").matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map((m) => {
    const o: Record<string, string> = {};
    for (const c of m[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = c[3]?.match(/<v>([^<]*)<\/v>/)?.[1];
      if (v !== undefined) o[c[1]] = /t="s"/.test(c[2]) ? strings[Number(v)] : unescape(v);
    }
    return o;
  });
  // 열 위치가 바뀌면 조용히 틀린 값을 넣지 않도록 성분 식별자 행으로 확인
  const ids = rows.find((r) => r.G === "ENERC_KCAL");
  const want = { J: "PROT-", M: "FAT-", U: "CHOCDF-", S: "FIB-", X: "NA" };
  for (const [col, id] of Object.entries(want)) if (ids?.[col]?.trim() !== id) throw new Error(`일본 표 형식이 바뀜: ${col}≠${id}`);
  return rows
    .filter((r) => /^\d{5}$/.test(r.B ?? ""))
    .map((r) => ({
      code: `JP-${r.B}`,
      origin: "JP",
      name: r.D.trim(),
      kcal: jpNum(r.G),
      protein: jpNum(r.J),
      fat: jpNum(r.M),
      carbs: jpNum(r.U),
      sugar: null, // 이 표에는 당류 합계가 없음
      fiber: jpNum(r.S),
      sodium: jpNum(r.X),
    }));
}

// ── 미국: 조사용 음식(FNDDS). 완성 요리가 많음. 분유·이유식은 제외
type UsFood = {
  foodCode: string;
  description: string;
  wweiaFoodCategory?: { wweiaFoodCategoryDescription?: string };
  foodNutrients: { nutrient: { number: string }; amount?: number }[];
};
function parseUS(file: string): Row[] {
  const { SurveyFoods } = JSON.parse(unzip(file, "*.json")) as { SurveyFoods: UsFood[] };
  return SurveyFoods.filter(
    (f) => !/^(Baby|Formula)\b/.test(f.wweiaFoodCategory?.wweiaFoodCategoryDescription ?? ""),
  ).map((f) => {
    const v = (no: string) => {
      const n = f.foodNutrients.find((x) => x.nutrient.number === no)?.amount;
      return n === undefined ? null : r2(n);
    };
    return {
      code: `US-${f.foodCode}`,
      origin: "US",
      name: f.description.trim(),
      kcal: v("208"),
      protein: v("203"),
      fat: v("204"),
      carbs: v("205"),
      sugar: v("269"),
      fiber: v("291"),
      sodium: v("307"),
    };
  });
}

// ── 대만: 음식 × 성분이 한 줄씩. 빈 값은 미측정
type TwRow = Record<"整合編號" | "樣品名稱" | "俗名" | "分析項" | "含量單位" | "每100克含量", string | null>;
function parseTW(file: string): Row[] {
  const FIELD: Record<string, [keyof Row, string]> = {
    熱量: ["kcal", "kcal"],
    粗蛋白: ["protein", "g"],
    粗脂肪: ["fat", "g"],
    總碳水化合物: ["carbs", "g"],
    糖質總量: ["sugar", "g"],
    膳食纖維: ["fiber", "g"],
    鈉: ["sodium", "mg"],
  };
  const byCode = new Map<string, Row>();
  for (const r of JSON.parse(unzip(file, "*.json")) as TwRow[]) {
    const code = `TW-${r.整合編號}`;
    let food = byCode.get(code);
    if (!food) {
      const alias = r.俗名?.trim();
      food = {
        code,
        origin: "TW",
        name: (r.樣品名稱 ?? "").trim(),
        ...(alias ? { alias } : {}),
        kcal: null,
        protein: null,
        fat: null,
        carbs: null,
        sugar: null,
        fiber: null,
        sodium: null,
      };
      byCode.set(code, food);
    }
    const field = FIELD[r.分析項 ?? ""];
    const text = r.每100克含量?.trim();
    if (!field || !text) continue;
    if (r.含量單位 !== field[1]) throw new Error(`대만 단위가 바뀜: ${r.分析項} ${r.含量單位}`);
    if (Number.isFinite(Number(text))) Object.assign(food, { [field[0]]: r2(Number(text)) });
  }
  return [...byCode.values()];
}

try {
  const [jp, us, tw] = await Promise.all([download("JP"), download("US"), download("TW")]);
  const all = [...parseJP(jp), ...parseUS(us), ...parseTW(tw)];
  const foods = all.filter((f) => f.name && f.kcal !== null).sort((a, b) => (a.code < b.code ? -1 : 1));
  for (const o of ["JP", "US", "TW"]) console.log(o, foods.filter((f) => f.origin === o).length, "건");
  writeFileSync(
    new URL("../data/foods-world.json", import.meta.url),
    `{"licenses":"data/DATA_LICENSES.md","builtAt":"${new Date().toISOString().slice(0, 10)}","count":${foods.length},"foods":[\n${foods.map((f) => JSON.stringify(f)).join(",\n")}\n]}\n`,
  );
  console.log(`저장: data/foods-world.json (${foods.length.toLocaleString()}건)`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
