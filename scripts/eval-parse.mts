// 음식 분석 평가: eval/cases.json을 실제 그래프로 돌려 칼로리 오차·DB 매칭 정확도를 잽니다.
// 실행: npx tsx --env-file=.env.local scripts/eval-parse.mts [--mode db|ai|both] [--set A|B] [--limit N]
//   db  : 현재 앱과 같은 그래프 (analyze → 식약처 DB 근거 → check)
//   ai  : DB 근거 단계를 건너뛴 그래프 (LLM 추정값만) — 비교 기준선
// 결과: eval/results/<mode>.json, eval/REPORT.md
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { foodByName, scaleFood } from "../lib/foodDb";
import { scoreCase, summarize, type ItemScore, type Summary, type Truth } from "../lib/eval/metrics";
import { COST_ROWS, costStats, tracedCase, type CostStats } from "../lib/eval/cost";
import { pool } from "../lib/eval/pool";
import { buildParseGraph, checkFoodItems, parseGraph, runParseGraph } from "../lib/parseGraph";
import { summaryOf, type Span, type TraceSummary } from "../lib/trace";

type Case = {
  id: string;
  set: "A" | "B";
  input: string;
  expect: { token: string; food: string; grams: number; accept?: string[] }[];
};
type Mode = "db" | "ai";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const modes: Mode[] = arg("mode") === "db" ? ["db"] : arg("mode") === "ai" ? ["ai"] : ["db", "ai"];
const CONCURRENCY = 4;

const root = process.cwd();
const all = (JSON.parse(readFileSync(path.join(root, "eval/cases.json"), "utf8")) as { cases: Case[] }).cases;
const cases = all.filter((c) => !arg("set") || c.set === arg("set")).slice(0, Number(arg("limit") ?? Infinity));

// 정답: DB 100g당 값 × 정답 중량
function truthsOf(c: Case): Truth[] {
  return c.expect.map((e) => {
    const food = foodByName(e.food);
    if (!food) throw new Error(`${c.id}: DB에 '${e.food}' 항목이 없습니다.`);
    const v = scaleFood(food, e.grams);
    return { ...e, calories: Math.round(v.calories ?? 0), protein_g: v.protein_g ?? 0 };
  });
}

const graphs: Record<Mode, typeof parseGraph> = {
  db: parseGraph,
  ai: buildParseGraph(checkFoodItems, async () => ({})),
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
  for (const set of ["A", "B", "전체"]) {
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

const MODE_LABEL: Record<Mode, string> = { db: "DB 근거", ai: "AI 추정만" };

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
  const sets = ["A", "B", "전체"].filter((s) => reports.some((r) => r.sets[s]));
  const head = `| 지표 | ${sets.flatMap((s) => reports.map((r) => `${s} · ${MODE_LABEL[r.mode]}`)).join(" | ")} |`;
  const sep = `| --- | ${sets.flatMap(() => reports.map(() => "---:")).join(" | ")} |`;
  const body = rows.map(
    ([label, f]) =>
      `| ${label} | ${sets.flatMap((s) => reports.map((r) => (r.sets[s] ? f(r.sets[s]) : "-"))).join(" | ")} |`,
  );

  const worst = (r: ModeReport) =>
    r.cases
      .flatMap((c) => c.items.map((i) => ({ c, i })))
      .sort((a, b) => b.i.ape - a.i.ape)
      .slice(0, 8)
      .map(
        ({ c, i }) =>
          `| ${c.id} | ${c.input} | ${i.food} ${i.truthGrams}g = ${i.truthKcal}kcal | ${
            i.predKcal === null ? "누락" : `${i.predGrams}g = ${i.predKcal}kcal`
          } | ${Math.round(i.ape * 100)}% | ${i.source === "db" ? `DB: ${i.dbName}${i.dbCorrect ? "" : " ✗"}` : i.source} |`,
      );

  return `# 음식 분석 평가 리포트

- 실행: ${reports[0].ranAt.slice(0, 16).replace("T", " ")} UTC · 케이스 ${reports[0].cases.length}건 (항목 ${reports[0].sets["전체"]?.items ?? "-"}개)
- 정답: 식약처 식품영양성분 DB의 100g당 값 × 정답 중량 (\`eval/cases.json\`)
- A세트: 중량을 적은 입력 → 음식 매칭과 영양값 계산 정확도
- B세트: "바나나1" 같은 일상 입력 → 분량 추정까지 포함 (정답 중량은 일반적인 1회 분량 참고값)
- 실행: \`npx tsx --env-file=.env.local scripts/eval-parse.mts\`
- 시간·토큰·비용: 자체 트레이스(\`lib/trace.ts\`)로 케이스마다 그래프 노드·LLM 호출을 기록한 값. 비용은 claude-sonnet-5-5 단가($2 / $10 per 1M 토큰) 기준 추정. 케이스별 기록은 \`eval/results/<mode>.json\`의 \`spans\`

${[head, sep, ...body].join("\n")}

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
const reports: ModeReport[] = [];
for (const mode of modes) {
  process.stdout.write(`${MODE_LABEL[mode]} ${cases.length}건 `);
  const r = report(mode, await pool(cases, CONCURRENCY, (c) => runCase(c, mode)));
  const { cost, ...acc } = r.sets["전체"];
  console.log(" 완료", acc, cost);
  writeFileSync(path.join(root, `eval/results/${mode}.json`), JSON.stringify(r, null, 2));
  reports.push(r);
}
const md = markdown(reports);
writeFileSync(path.join(root, "eval/REPORT.md"), md);
console.log("\n" + md);
