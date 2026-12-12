/**
 * 식약처 「전국통합식품영양성분정보」 표준데이터(음식 + 원재료성식품)를 받아 data/foods.json 을 만듭니다.
 * 출처: 공공데이터포털 (제공: 식품의약품안전처)
 *   - 음식:       https://www.data.go.kr/data/15100070/standard.do
 *   - 원재료성식품: https://www.data.go.kr/data/15100065/standard.do
 *
 *   npx tsx scripts/build-food-db.mts
 *
 * 포털 화면의 다운로드 버튼과 같은 JSON 엔드포인트를 씁니다(별도 API 키 불필요).
 */
import { writeFile, mkdir } from "node:fs/promises";

const DATASETS = [
  { pk: "15100070", kind: "음식" },
  { pk: "15100065", kind: "원재료" },
] as const;
const BASE = "https://www.data.go.kr/download";
const PER_PAGE = 10000;

type Row = Record<string, string | number | null>;

// 앱에서 쓰는 열만 남깁니다. 값은 NUT_CON_SRTR_QUA(영양성분함량기준량, 보통 100g) 기준입니다.
const KEEP = {
  FOOD_CD: "code",
  FOOD_NM: "name",
  FOOD_LV3_NM: "category",
  FOOD_LV4_NM: "group",
  REST_NM: "brand",
  NUT_CON_SRTR_QUA: "base",
  SERV_SIZE: "serving",
  FOOD_SIZE: "weight",
  ENERC: "kcal",
  PROT: "protein",
  FATCE: "fat",
  CHOCDF: "carbs",
  SUGAR: "sugar",
  FIBTG: "fiber",
  NAT: "sodium",
} as const;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (diet-tracker data build)" } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json() as Promise<T>;
}

const rows: (Row & { _kind: string })[] = [];
for (const { pk, kind } of DATASETS) {
  const head = await getJson<{
    totalCount: number;
    tableVO: { colNmList: string[]; svcTableNm: string };
  }>(`${BASE}/columList.json?pk=${pk}&ext=JSON`);
  console.log(`${kind}: 전체 ${head.totalCount.toLocaleString()}건`);
  for (let page = 1; (page - 1) * PER_PAGE < head.totalCount; page++) {  // 포털 페이지는 1부터
    const q = new URLSearchParams({
      publicDataPk: pk,
      totalCount: String(head.totalCount),
      svcTableNm: head.tableVO.svcTableNm,
      perPage: String(PER_PAGE),
      page: String(page),
    });
    for (const c of head.tableVO.colNmList) q.append("colNmList", c);
    const data = await getJson<unknown>(`${BASE}/standard.json?${q}`);
    const list = (Array.isArray(data) ? data : ((data as { data?: Row[] }).data ?? [])) as Row[];
    rows.push(...list.map((r) => ({ ...r, _kind: kind })));
    console.log(`  ${page}페이지: ${list.length.toLocaleString()}건`);
  }
}

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};
const grams = (v: unknown) => {
  const m = String(v ?? "").match(/([\d.]+)\s*(g|ml|mL)/);
  return m ? parseFloat(m[1]) : null;
};

const foods = rows
  .map((r) => {
    const o: Record<string, unknown> = {};
    for (const [src, dst] of Object.entries(KEEP)) o[dst] = r[src] ?? null;
    return {
      code: String(o.code),
      kind: r._kind, // 음식 | 원재료
      name: String(o.name ?? "").trim(),
      category: String(o.category ?? "").trim(),
      group: String(o.group ?? "").trim(),
      brand: o.brand && String(o.brand).trim() !== "해당없음" ? String(o.brand).trim() : "",
      base: grams(o.base) ?? 100, // 영양성분 기준량(g)
      serving: grams(o.serving), // 1인(회)분량 참고량(g)
      weight: grams(o.weight), // 식품중량(g)
      kcal: num(o.kcal),
      protein: num(o.protein),
      fat: num(o.fat),
      carbs: num(o.carbs),
      sugar: num(o.sugar),
      fiber: num(o.fiber),
      sodium: num(o.sodium),
    };
  })
  .filter((f) => f.name && f.kcal !== null);

// 같은 음식이 출처만 달리 여러 번 실린 경우가 많아, 이름·업체·주요 수치가 같으면 하나만 남깁니다.
const seen = new Set<string>();
const unique = foods.filter((f) => {
  const key = [f.name, f.brand, f.kcal, f.protein, f.fat, f.carbs, f.sodium, f.weight].join("|");
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});
console.log(`중복 제거: ${foods.length.toLocaleString()} → ${unique.length.toLocaleString()}건`);

await mkdir(new URL("../data/", import.meta.url), { recursive: true });
await writeFile(
  new URL("../data/foods.json", import.meta.url),
  JSON.stringify({
    source: "식품의약품안전처 전국통합식품영양성분정보 표준데이터(음식 15100070, 원재료성식품 15100065), 공공데이터포털 data.go.kr",
    builtAt: new Date().toISOString().slice(0, 10),
    count: unique.length,
    foods: unique,
  }),
);
console.log(`저장: data/foods.json (${unique.length.toLocaleString()}건)`);
