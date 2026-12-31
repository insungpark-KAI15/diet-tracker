import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { normalize, type Food } from "./foodDb";

/*
 * 식약처 가공식품 DB (data/foods-processed.tsv.gz, scripts/build-processed-food-db.py 로 생성)
 * 포장해서 파는 제품 약 32만 개. 값은 100g(음료는 100ml)당, 포장된 상태 그대로입니다(라면은 끓이기 전).
 * 건강기능식품(data/supplements.tsv.gz, scripts/build-supplement-db.py)도 같은 칸 순서라 함께 찾습니다. 값은 1회분(1정·2캡슐)당.
 * 양이 많아 음식 DB(foodDb.ts)와 따로 두고, 포장 제품을 입력했을 때만 읽습니다. 서버에서만 씁니다.
 */
type Row = string[]; // 코드 이름 업체 종류 단위 열량 단백질 지방 탄수화물 당류 식이섬유 나트륨 포장중량들 1회섭취참고량(건강기능식품은 1회분 중량) 합친수 [1회분 표기, 비타민·무기질]

type Db = {
  lines: string[]; // 한 줄 = 제품 하나. 칸을 미리 나누면 메모리를 수백 MB 써서, 필요할 때만 나눔
  keys: string[];
  groups: string[];
  postings: Map<number, Int32Array>;
};
let cache: Db | null = null;
const row = (id: number): Row => load().lines[id].split("\t");

const gram = (s: string, i: number) => s.charCodeAt(i) * 65536 + s.charCodeAt(i + 1);

function load(): Db {
  if (cache) return cache;
  const lines = [
    path.join(process.cwd(), "data", "foods-processed.tsv.gz"),
    path.join(process.cwd(), "data", "supplements.tsv.gz"),
  ].flatMap((file) => gunzipSync(readFileSync(file)).toString("utf8").split("\n"));
  const keys: string[] = [];
  const groups: string[] = [];
  const names = new Map<string, string>(); // 같은 종류 이름은 문자열 하나를 같이 씀
  for (const l of lines) {
    const a = l.indexOf("\t") + 1;
    const b = l.indexOf("\t", a);
    const c = l.indexOf("\t", b + 1) + 1;
    const g = l.slice(c, l.indexOf("\t", c));
    if (!names.has(g)) names.set(g, g);
    keys.push(normalize(l.slice(a, b)));
    groups.push(names.get(g)!);
  }
  // 2글자 조각 → 그 조각이 이름에 있는 제품 번호
  const count = new Map<number, number>();
  for (const k of keys) for (let i = 0; i < k.length - 1; i++) count.set(gram(k, i), (count.get(gram(k, i)) ?? 0) + 1);
  const postings = new Map<number, Int32Array>();
  const filled = new Map<number, number>();
  for (const [g, n] of count) postings.set(g, new Int32Array(n));
  keys.forEach((k, id) => {
    for (let i = 0; i < k.length - 1; i++) {
      const g = gram(k, i);
      const at = filled.get(g) ?? 0;
      postings.get(g)![at] = id;
      filled.set(g, at + 1);
    }
  });
  cache = { lines, keys, groups, postings };
  return cache;
}

const isSupplement = (id: number) => load().lines[id].startsWith("F");
const num = (s: string) => (s === "" ? null : Number(s));

function toFood(r: Row): Food {
  return {
    code: r[0],
    kind: r[15] ? "건강기능식품" : "가공식품",
    name: r[1],
    category: "",
    group: r[3],
    brand: r[2],
    base: r[15] ? Number(r[13]) : 100,
    serving: num(r[13]),
    weight: null,
    kcal: num(r[5]),
    protein: num(r[6]),
    fat: num(r[7]),
    carbs: num(r[8]),
    sugar: num(r[9]),
    fiber: num(r[10]),
    sodium: num(r[11]),
    unit: r[4] === "ml" ? "ml" : "g",
    ...(r[12] ? { packs: r[12].split(",").map(Number) } : {}),
    ...(r[15] ? { dose: r[15] } : {}),
    ...(r[16] ? { nutrients: r[16].replaceAll("|", " · ") } : {}),
  };
}

// 분석 단계가 쓰는 업체 이름 → DB 표기
const MAKER_ALIAS: Record<string, string> = { cj: "씨제이", cj제일제당: "씨제이제일제당", 삼양: "삼양식품" };

const LIGHT = /제로|라이트|무설탕|무가당|슈가프리|zero|light|저당|저칼로리|다이어트/;

/** 검색어의 조각을 많이 가진 제품 번호부터 (겹친 조각 수 포함) */
function overlap(q: string): Map<number, number> {
  const { postings } = load();
  const hits = new Map<number, number>();
  for (const g of new Set(Array.from({ length: q.length - 1 }, (_, i) => gram(q, i)))) {
    let last = -1;
    for (const id of postings.get(g) ?? []) {
      if (id === last) continue; // 이름 하나에 같은 조각이 두 번
      last = id;
      hits.set(id, (hits.get(id) ?? 0) + 1);
    }
  }
  return hits;
}

/**
 * 제품 이름으로 찾습니다. "농심 새우깡"처럼 업체명을 함께 적으면 업체명은 떼고 이름을 비교하되 그 업체 제품에 가산점을 줍니다.
 * 이름이 절반 넘게 겹치는 것만, 이름이 딱 맞고 여러 번 신고된(많이 팔리는) 제품일수록 위로.
 */
export function searchProducts(queries: string[], k = 6): Food[] {
  const { keys } = load();
  const best = new Map<number, number>();
  const floor = 0.45; // 이보다 낮으면 이름이 많이 다른 제품
  for (const query of new Set(queries.map((q) => q.trim()).filter(Boolean))) {
    const words = query.split(/\s+/).map(normalize).filter(Boolean);
    // 전체, 그리고 낱말 하나를 업체명으로 보고 뺀 나머지
    const forms = [{ q: normalize(query), maker: "", bonus: 0 }];
    if (words.length > 1) {
      for (const w of new Set([words[0], words.at(-1)!]))
        forms.push({ q: words.filter((x) => x !== w).join("") || w, maker: MAKER_ALIAS[w] ?? w, bonus: 0.25 });
      // 업체명을 잘못 적었거나(오리온 오예스) DB와 표기가 달라도 제품 이름으로는 찾게 함
      forms.push({ q: words.slice(1).join(""), maker: "", bonus: -0.1 });
    }
    for (const { q, maker, bonus } of forms) {
      if (q.length < 2) continue;
      for (const [id, shared] of overlap(q)) {
        const n = q.length - 1;
        if (shared / n <= 0.5) continue;
        const key = keys[id];
        let score = (2 * shared) / (n + key.length - 1);
        if (key === q) score += 0.35;
        else if (key.startsWith(q)) score += 0.15;
        else if (key.includes(q)) score += 0.08;
        score += bonus;
        if (LIGHT.test(key) && !LIGHT.test(q)) score -= 0.2;
        if (score + 0.1 < floor) continue; // 줄을 나누는 일은 상위에 들 만한 것만
        const r = row(id);
        if (maker && !normalize(r[2]).includes(maker)) continue;
        score += Math.min(0.1, 0.03 * Math.log2(Number(r[14])));
        if (score > (best.get(id) ?? 0)) best.set(id, score);
      }
    }
  }
  // 업체를 모르는 자료는 이름이 같은 제품 중 업체가 적힌 것이 있으면 뺌
  const named = new Set([...best.keys()].filter((id) => row(id)[2]).map((id) => keys[id]));
  return [...best.entries()]
    .filter(([id]) => row(id)[2] || !named.has(keys[id]))
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, k)
    .map(([id]) => toFood(row(id)));
}

// 영양제를 부르는 말 → 식약처 종류 이름
const SUPPLEMENT_KINDS: Record<string, string> = {
  오메가3: "EPA 및 DHA 함유 유지",
  유산균: "프로바이오틱스",
  프로틴: "단백질",
  프로틴파우더: "단백질",
  단백질보충제: "단백질",
  단백질쉐이크: "단백질",
  단백질파우더: "단백질",
  종합비타민: "복합제품(영양소)",
  멀티비타민: "복합제품(영양소)",
  루테인: "마리골드꽃추출물",
  밀크씨슬: "밀크씨슬 추출물",
  프로폴리스: "프로폴리스추출물",
  코큐텐: "코엔자임Q10",
  철분: "철",
  msm: "엠에스엠",
  가르시니아: "가르시니아캄보지아 추출물",
};

export const MIN_KIND = 5; // 이보다 적으면 "보통 값"이라 하기 어려움
const NUTRIENT_COLS = [5, 6, 7, 8, 9, 10, 11];
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const kinds = new Map<string, Food | undefined>();

/**
 * 제품 이름 없이 종류만 말했을 때(두유, 사이다) 쓰는 값: 같은 종류 제품들의 중앙값.
 * 식약처 종류(대표식품명)와 이름이 같으면 그 종류 전체, 아니면 이름이 그 낱말로 끝나는 제품 중 가장 흔한 종류만 씁니다
 * (사이다 → 탄산음료 "…사이다"만, 사이다맛 젤리는 제외). 제로·저당 제품은 말했을 때만 넣습니다.
 */
export function kindMedian(name: string): Food | undefined {
  const q = normalize(name);
  if (q.length < 2 || !/^([가-힣]+[a-z]?\d*|msm)$/.test(q)) return undefined;
  if (kinds.has(q)) return kinds.get(q);
  const { keys, groups } = load();
  const light = LIGHT.test(q);
  const usable = (id: number) => light || !LIGHT.test(keys[id]);
  const most = (ids: number[]) => {
    const n = new Map<string, number>();
    for (const id of ids) n.set(groups[id], (n.get(groups[id]) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const group = normalize(SUPPLEMENT_KINDS[q] ?? q);
  const inGroup = groups.flatMap((g, id) => (normalize(g) === group && usable(id) ? [id] : []));
  // 이름이 같은 종류가 양쪽에 있으면 식품 먼저. 별칭은 영양제만
  const foodIds = SUPPLEMENT_KINDS[q] ? [] : inGroup.filter((id) => !isSupplement(id));
  let ids = foodIds.length >= MIN_KIND ? foodIds : inGroup.filter(isSupplement);
  if (ids.length < MIN_KIND) {
    ids = [...overlap(q).keys()].filter((id) => keys[id].endsWith(q) && usable(id) && !isSupplement(id));
    // 이름이 딱 그 낱말인 제품이 있으면 그 제품의 종류로 (콜라 → 탄산음료. "…쇼콜라" 빵이 더 많아도)
    const common = most(ids.filter((id) => keys[id] === q)) ?? most(ids);
    ids = ids.filter((id) => groups[id] === common);
  }
  let rows = ids.map(row);
  // 100g당과 100ml당을 섞지 않고 많은 쪽만
  const ml = rows.filter((r) => r[4] === "ml");
  rows = ml.length * 2 >= rows.length ? ml : rows.filter((r) => r[4] !== "ml");
  let food: Food | undefined;
  if (rows.length >= MIN_KIND) {
    const supplement = !!rows[0][15];
    const col = (c: number) => rows.map((r) => num(r[c])).filter((v): v is number => v !== null);
    const v = NUTRIENT_COLS.map((c) => (col(c).length >= MIN_KIND ? Math.round(median(col(c)) * 100) / 100 : null));
    const [kcal, protein, fat, carbs, sugar, fiber, sodium] = v;
    food = {
      code: `PK-${q}`,
      kind: supplement ? "건강기능식품" : "가공식품",
      name: name.trim(),
      category: "",
      group: rows[0][3],
      brand: "",
      base: supplement ? median(rows.map((r) => Number(r[13]))) : 100,
      serving: num(rows[0][13]),
      weight: null,
      ...{ kcal, protein, fat, carbs, sugar, fiber, sodium },
      unit: rows[0][4] === "ml" ? "ml" : "g",
      products: rows.length,
      ...(supplement ? { dose: "1회분" } : {}),
    };
  }
  if (kinds.size > 500) kinds.clear();
  kinds.set(q, food);
  return food;
}

/** 이름이 같고 업체명에 maker가 들어간 제품 (평가 정답 계산용) */
export function productByName(name: string, maker = ""): Food | undefined {
  const { keys } = load();
  const q = normalize(name);
  const id = keys.findIndex((k, i) => k === q && normalize(row(i)[2]).includes(normalize(maker)));
  return id < 0 ? undefined : toFood(row(id));
}

/** 제품 검색어로 찾은 후보: 종류 전체의 중앙값이 있으면 맨 앞, 그 뒤에 제품 */
export function productCandidates(queries: string[], k: number): Food[] {
  const kind = queries.map(kindMedian).find(Boolean);
  return [...(kind ? [kind] : []), ...searchProducts(queries, k)];
}

/**
 * 한 봉지·한 캔의 중량을 실제 포장 중량에 맞춥니다. 추정이 포장 중 하나와 가까우면(0.6~1.6배) 그 포장 값,
 * 포장이 한 종류뿐인 작은 제품이면 그 값, 아니면 추정 그대로.
 */
export function packGrams(food: Food, perUnit: number): number {
  const packs = food.packs ?? [];
  const near = packs
    .filter((p) => perUnit / p >= 0.6 && perUnit / p <= 1.6)
    .sort((a, b) => Math.abs(Math.log(perUnit / a)) - Math.abs(Math.log(perUnit / b)))[0];
  if (near) return near;
  // 라면을 끓인 무게(550g)로 적은 경우처럼 추정이 크게 다를 때. 상자·묶음 포장(큰 값)에는 맞추지 않음
  return packs.length === 1 && packs[0] <= 250 && perUnit > packs[0] ? packs[0] : perUnit;
}

/** 건강기능식품을 몇 회분 먹었는지. 1회분이 2정인 제품을 1정 먹었으면 0.5 */
export function doses(food: Food, quantity: number, unit: string): number {
  const n = parseFloat(food.dose ?? "") || 1;
  if (/회|번|인분|일분/.test(unit) || food.dose === "1회분") return quantity;
  return quantity / n;
}
