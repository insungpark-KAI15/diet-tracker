// 음식 분석 평가: eval/cases.json을 실제 그래프로 돌려 칼로리 오차·DB 매칭 정확도를 잽니다.
// 실행: npx tsx --env-file=.env.local scripts/eval-parse.mts [--mode db,agent,...] [--set A|B] [--limit N]
//   ai           : DB 근거 단계를 건너뛴 그래프 (LLM 추정값만) — 비교 기준선
//   db           : 고정 파이프라인 (코드가 한 번 검색 → Sonnet이 한 번 고름)
//   agent        : 영양 DB 에이전트 (Haiku가 검색 도구를 직접 써 가며 고름)
//   agent-sonnet : 같은 에이전트를 Sonnet으로
//   db-noq, agent-noq : 분석 단계의 DB 검색어(db_query)를 버리고 음식 이름만으로 시작 (검색이 어려운 상황 재현)
// 결과: eval/results/<mode>.json, eval/REPORT.md
//   --world : 해외 음식 세트(eval/cases-world.json, 세트 = JP·US·TW) → eval/results/world-<mode>.json, eval/REPORT-world.md
//   --product : 포장 제품 세트(eval/cases-product.json) → eval/results/product-<mode>.json, eval/REPORT-product.md
//   이번에 돌리지 않은 방식도 같은 케이스 수의 이전 결과 파일이 있으면 리포트에 함께 싣습니다 (실행 시각 표시).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { foodByName, scaleFood } from "../lib/foodDb";
import { kindMedian, productByName } from "../lib/processedFoodDb";
import type { Origin } from "../lib/foodOrigins";
import { worldFoodByName } from "../lib/worldFoodDb";
import { scoreCase, summarize, type ItemScore, type Summary, type Truth } from "../lib/eval/metrics";
import { COST_ROWS, costStats, tracedCase, type CostStats } from "../lib/eval/cost";
import { pool } from "../lib/eval/pool";
import { agentPicker } from "../lib/agents/nutritionAgent";
import { fixedPicker, type Picker } from "../lib/grounding";
import { MODELS } from "../lib/llm";
import { buildParseGraph, checkFoodItems, makeGround, runParseGraph } from "../lib/parseGraph";
import { summaryOf, type Span, type TraceSummary } from "../lib/trace";

type Case = {
  id: string;
  set: string;
  input: string;
  expect: { token: string; food: string; grams: number; accept?: string[]; origin?: Origin; maker?: string; kind?: true }[];
};
const MODES = {
  ai: "AI 추정만",
  db: "고정 파이프라인",
  agent: "DB 에이전트(Haiku)",
  "agent-sonnet": "DB 에이전트(Sonnet)",
  "db-noq": "고정 · 검색어 없음",
  "agent-noq": "에이전트 · 검색어 없음",
} as const;
type Mode = keyof typeof MODES;
const MODE_LABEL: Record<Mode, string> = MODES;
const ALL_MODES = Object.keys(MODES) as Mode[];

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const modes = (arg("mode") ?? "db,agent,ai").split(",") as Mode[];
for (const m of modes) if (!ALL_MODES.includes(m)) throw new Error(`모르는 mode: ${m} (가능: ${ALL_MODES.join(", ")})`);
const CONCURRENCY = 4;
const world = process.argv.includes("--world");
const product = process.argv.includes("--product");
const casesFile = world ? "eval/cases-world.json" : product ? "eval/cases-product.json" : "eval/cases.json";
const resultFile = (m: Mode) => `eval/results/${world ? "world-" : product ? "product-" : ""}${m}.json`;

const root = process.cwd();
const all = (JSON.parse(readFileSync(path.join(root, casesFile), "utf8")) as { cases: Case[] }).cases;
const cases = all.filter((c) => !arg("set") || c.set === arg("set")).slice(0, Number(arg("limit") ?? Infinity));

const SETS = [...new Set(all.map((c) => c.set))];

// 정답: DB 100g당 값 × 정답 중량
function truthsOf(c: Case): Truth[] {
  return c.expect.map((e) => {
    const food = e.kind
      ? kindMedian(e.food)
      : e.maker !== undefined
        ? productByName(e.food, e.maker)
        : e.origin ? worldFoodByName(e.origin, e.food) : foodByName(e.food);
    if (!food) throw new Error(`${c.id}: DB에 '${e.food}' 항목이 없습니다.`);
    const v = scaleFood(food, e.grams);
    return { ...e, calories: Math.round(v.calories ?? 0), protein_g: v.protein_g ?? 0 };
  });
}

// 분석 에이전트가 준 검색어를 버리고 음식 이름만 남김
const noQuery =
  (picker: Picker): Picker =>
  (items) =>
    picker(items.map((it) => ({ ...it, queries: [] })));
const withPicker = (picker: Picker) => buildParseGraph(checkFoodItems, makeGround(picker));
const graphs: Record<Mode, ReturnType<typeof buildParseGraph>> = {
  ai: buildParseGraph(checkFoodItems, async () => ({})),
  db: withPicker(fixedPicker),
  agent: withPicker(agentPicker(MODELS.haiku)),
  "agent-sonnet": withPicker(agentPicker(MODELS.sonnet)),
  "db-noq": withPicker(noQuery(fixedPicker)),
  "agent-noq": withPicker(noQuery(agentPicker(MODELS.haiku))),
};

type CaseResult = {
  id: string;
  set: string;
  input: string;
  ms: number;
  attempts: number;
  extra: number;
  items: ItemScore[];
  error?: string;
  // 트레이스: 요약 + 노드·LLM 호출별 기록
  trace?: TraceSummary;
  spans?: Span[];
};

async function runCase(c: Case, mode: Mode): Promise<CaseResult> {
  const truths = truthsOf(c);
  const r = await tracedCase(`eval:${mode}:${c.id}`, () => runParseGraph({ text: c.input }, graphs[mode]));
  const base = { id: c.id, set: c.set, input: c.input, ms: r.trace?.ms ?? 0 };
  const trace = r.trace && { trace: summaryOf(r.trace), spans: r.trace.spans };
  if ("error" in r) return { ...base, attempts: 0, ...scoreCase(truths, []), error: r.error, ...trace };
  return { ...base, attempts: r.result.attempts, ...scoreCase(truths, r.result.items), ...trace };
}

type ModeReport = {
  mode: Mode;
  ranAt: string;
  sets: Record<string, Summary & { avgMs: number; avgAttempts: number; errors: number; cost: CostStats }>;
  cases: CaseResult[];
};

function report(mode: Mode, results: CaseResult[]): ModeReport {
  const sets: ModeReport["sets"] = {};
  for (const set of [...SETS, "전체"]) {
    const rs = results.filter((r) => set === "전체" || r.set === set);
    if (!rs.length) continue;
    sets[set] = {
      ...summarize(
        rs.flatMap((r) => r.items),
        rs.reduce((a, r) => a + r.extra, 0),
      ),
      avgMs: Math.round(rs.reduce((a, r) => a + r.ms, 0) / rs.length),
      avgAttempts: Math.round((rs.reduce((a, r) => a + r.attempts, 0) / rs.length) * 100) / 100,
      errors: rs.filter((r) => r.error).length,
      cost: costStats(rs.map((r) => r.trace)),
    };
  }
  return { mode, ranAt: new Date().toISOString(), sets, cases: results };
}

function markdown(reports: ModeReport[]) {
  const rows: [string, (s: ModeReport["sets"][string]) => string][] = [
    ["칼로리 평균 오차 (MAPE)", (s) => `${s.mape}%`],
    ["칼로리 오차 중앙값", (s) => `${s.medianApe}%`],
    ["±10% 이내", (s) => `${s.within10}%`],
    ["±20% 이내", (s) => `${s.within20}%`],
    ["중량 평균 오차", (s) => `${s.gramsMape}%`],
    ["단백질 평균 오차", (s) => `${s.proteinMae}g`],
    ["DB 근거 비율", (s) => `${s.dbRate}%`],
    ["DB 매칭 정확도", (s) => (s.dbAccuracy === null ? "-" : `${s.dbAccuracy}%`)],
    ["누락 / 초과 항목", (s) => `${s.missing} / ${s.extra}`],
    ["평균 시도 횟수", (s) => `${s.avgAttempts}`],
    ...COST_ROWS.map(([label, f]): (typeof rows)[number] => [label, (s) => f(s.cost)]),
  ];
  const head = `| 지표 (전체) | ${reports.map((r) => MODE_LABEL[r.mode]).join(" | ")} |`;
  const sep = `| --- | ${reports.map(() => "---:").join(" | ")} |`;
  const body = rows.map(([label, f]) => `| ${label} | ${reports.map((r) => f(r.sets["전체"])).join(" | ")} |`);
  // 세트별 핵심 지표
  const bySet = SETS.flatMap((set) =>
    (
      [
        ["칼로리 MAPE", (x) => `${x.mape}%`],
        ["±10% 이내", (x) => `${x.within10}%`],
        ["DB 근거 비율", (x) => `${x.dbRate}%`],
        ["DB 매칭 정확도", (x) => (x.dbAccuracy === null ? "-" : `${x.dbAccuracy}%`)],
      ] as [string, (x: ModeReport["sets"][string]) => string][]
    ).map(
      ([label, f]) => `| ${set} · ${label} | ${reports.map((r) => (r.sets[set] ? f(r.sets[set]) : "-")).join(" | ")} |`,
    ),
  );

  const worst = (r: ModeReport) =>
    r.cases
      .flatMap((c) => c.items.map((i) => ({ c, i })))
      .sort((a, b) => b.i.ape - a.i.ape)
      .slice(0, 6)
      .map(
        ({ c, i }) =>
          `| ${c.id} | ${c.input} | ${i.food} ${i.truthGrams}g = ${i.truthKcal}kcal | ${
            i.predKcal === null ? "누락" : `${i.predGrams}g = ${i.predKcal}kcal`
          } | ${Math.round(i.ape * 100)}% | ${i.source === "db" ? `DB: ${i.dbName}${i.dbCorrect ? "" : " ✗"}` : i.source} |`,
      );

  return `# 음식 분석 평가 리포트

- 케이스 ${reports[0].cases.length}건 (항목 ${reports[0].sets["전체"]?.items ?? "-"}개) · 실행 시각(UTC): ${reports
    .map((r) => `${MODE_LABEL[r.mode]} ${r.ranAt.slice(0, 16).replace("T", " ")}`)
    .join(", ")}
${
    world
      ? `- 정답: 일본(JP)·미국(US)·대만(TW) 공공 영양 DB의 100g당 값 × 입력한 중량 (\`eval/cases-world.json\`). 출처 표기는 \`data/DATA_LICENSES.md\``
      : product
        ? `- 정답: 식약처 가공식품 DB의 제품 값(종류만 적은 입력은 같은 종류 제품들의 중앙값) × 정답 중량 (\`eval/cases-product.json\`)`
        : `- 정답: 식약처 식품영양성분 DB의 100g당 값 × 정답 중량 (\`eval/cases.json\`)
- A세트: 중량을 적은 입력 → 음식 매칭과 영양값 계산 정확도
- B세트: "바나나1" 같은 일상 입력 → 분량 추정까지 포함 (정답 중량은 일반적인 1회 분량 참고값)`
  }
- 실행: \`npx tsx --env-file=.env.local scripts/eval-parse.mts${world ? " --world" : product ? " --product" : ""}\`
- 시간·토큰·비용: 자체 트레이스(\`lib/trace.ts\`)로 케이스마다 그래프 노드·LLM·도구 호출을 기록한 값. 비용은 모델별 단가(Sonnet 5.5 $2 / $10, Haiku 5.5 $0.10 / $0.50 per 1M 토큰) 기준 추정. 케이스별 기록은 \`eval/results/<mode>.json\`의 \`spans\`
- 방식: ${reports.map((r) => `\`${r.mode}\` = ${MODE_LABEL[r.mode]}`).join(", ")} (설명은 \`scripts/eval-parse.mts\` 맨 위)

${[head, sep, ...body].join("\n")}

| 세트별 | ${reports.map((r) => MODE_LABEL[r.mode]).join(" | ")} |
| --- | ${reports.map(() => "---:").join(" | ")} |
${bySet.join("\n")}

${reports
  .map(
    (r) => `## 오차가 큰 항목 — ${MODE_LABEL[r.mode]}

| 케이스 | 입력 | 정답 | 결과 | 오차 | 출처 |
| --- | --- | --- | --- | ---: | --- |
${worst(r).join("\n")}`,
  )
  .join("\n\n")}
`;
}

mkdirSync(path.join(root, "eval/results"), { recursive: true });
const fresh: ModeReport[] = [];
for (const mode of modes) {
  process.stdout.write(`${MODE_LABEL[mode]} ${cases.length}건 `);
  const r = report(mode, await pool(cases, CONCURRENCY, (c) => runCase(c, mode)));
  const { cost, ...acc } = r.sets["전체"];
  console.log(" 완료", acc, cost);
  writeFileSync(path.join(root, resultFile(mode)), JSON.stringify(r, null, 2));
  fresh.push(r);
}
// 이번에 안 돌린 방식은 같은 케이스 수의 이전 결과를 함께 실음
const reports = ALL_MODES.flatMap((m): ModeReport[] => {
  const now = fresh.find((r) => r.mode === m);
  if (now) return [now];
  try {
    const old = JSON.parse(readFileSync(path.join(root, resultFile(m)), "utf8")) as ModeReport;
    return old.cases.length === cases.length && old.sets["전체"]?.cost ? [{ ...old, mode: m }] : [];
  } catch {
    return [];
  }
});
const md = markdown(reports);
writeFileSync(path.join(root, world ? "eval/REPORT-world.md" : product ? "eval/REPORT-product.md" : "eval/REPORT.md"), md);
console.log("\n" + md);
