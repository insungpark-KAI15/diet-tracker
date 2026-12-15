// 사진 입력 평가: 사진 + 실제 중량 정답으로 분석 그래프의 칼로리 오차·인원 추정을 잽니다.
// 실행:
//   npx tsx scripts/eval-photo.mts --dir eval/photo/self --init     # 사진마다 빈 정답 케이스 만들기
//   npx tsx --env-file=.env.local scripts/eval-photo.mts --dir eval/photo/self [--mode db|ai|both] [--limit N]
// 정답 형식: eval/photo/README.md
// 데이터(사진·정답·결과)는 모두 --dir 폴더 안에만 두고 git에 올리지 않습니다 (.gitignore).
// source가 "aihub"인 케이스가 있으면 실행하지 않습니다 (AI Hub 데이터는 해외 API 전송 불가).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { foodByName, scaleFood } from "../lib/foodDb";
import {
  isFilled,
  photoTruths,
  scorePhoto,
  skeletonCases,
  summarizePhotos,
  type FoodLookup,
  type PhotoCase,
  type PhotoScore,
  type PhotoSummary,
} from "../lib/eval/photo";
import { COST_ROWS, costStats, tracedCase } from "../lib/eval/cost";
import { pool } from "../lib/eval/pool";
import { buildParseGraph, checkFoodItems, parseGraph, runParseGraph } from "../lib/parseGraph";
import { summaryOf, type Span, type TraceSummary } from "../lib/trace";

type Mode = "db" | "ai";
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(`--${name}`);

const dir = path.resolve(arg("dir") ?? "eval/photo/self");
const casesPath = path.join(dir, "cases.json");
const readCases = (): PhotoCase[] =>
  existsSync(casesPath) ? (JSON.parse(readFileSync(casesPath, "utf8")) as { cases: PhotoCase[] }).cases : [];

if (flag("init")) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const before = readCases();
  const cases = skeletonCases(readdirSync(dir), before);
  writeFileSync(casesPath, JSON.stringify({ cases }, null, 2) + "\n");
  console.log(`${casesPath}: 기존 ${before.length}건 + 새 사진 ${cases.length - before.length}건`);
  console.log("각 케이스의 expect에 음식 이름(token)·실제 중량(grams)·food 또는 calories를 채우세요.");
  process.exit(0);
}

const all = readCases();
if (!all.length) {
  console.error(`${casesPath} 가 없거나 비었습니다. 먼저 --init 으로 만드세요.`);
  process.exit(1);
}
const filled = all.filter(isFilled);
const cases = filled.slice(0, Number(arg("limit") ?? Infinity));
// AI Hub 답변(2026-12): 해외 API 입력은 국외 반출·제3자 제공이라 불가, 예외 승인 없음 → 항상 막음
if (all.some((c) => c.source === "aihub")) {
  console.error(
    "AI Hub 데이터는 외부(해외) API로 보낼 수 없습니다 (AI Hub 이용정책: 국외 반출·제3자 제공 금지). 케이스에서 빼 주세요.",
  );
  process.exit(1);
}
const modes: Mode[] = arg("mode") === "db" ? ["db"] : arg("mode") === "ai" ? ["ai"] : ["db", "ai"];
const graphs: Record<Mode, typeof parseGraph> = {
  db: parseGraph,
  ai: buildParseGraph(checkFoodItems, async () => ({})),
};

const lookup: FoodLookup = (food, grams) => {
  const f = foodByName(food);
  if (!f) return null;
  const v = scaleFood(f, grams);
  return { calories: v.calories ?? 0, protein_g: v.protein_g ?? 0 };
};

// 앱과 같은 조건: 긴 변 1280px JPEG 85% (macOS sips). 다른 OS는 JPEG·PNG 원본 그대로
const tmp = mkdtempSync(path.join(tmpdir(), "eval-photo-"));
function dataUrl(file: string) {
  const src = path.join(dir, file);
  try {
    const out = path.join(tmp, path.basename(file).replace(/\.\w+$/, ".jpg"));
    execFileSync("sips", ["-Z", "1280", "-s", "format", "jpeg", "-s", "formatOptions", "85", src, "--out", out], {
      stdio: "ignore",
    });
    return `data:image/jpeg;base64,${readFileSync(out).toString("base64")}`;
  } catch {
    const type = /\.png$/i.test(file) ? "png" : "jpeg";
    return `data:image/${type};base64,${readFileSync(src).toString("base64")}`;
  }
}

type CaseResult = PhotoScore & {
  id: string;
  ms: number;
  attempts: number;
  pred: { name: string; grams: number; calories: number; source: string }[];
  error?: string;
  trace?: TraceSummary;
  spans?: Span[];
};

async function runCase(c: PhotoCase, mode: Mode): Promise<CaseResult> {
  const truths = photoTruths(c, lookup);
  const r = await tracedCase(`eval-photo:${mode}:${c.id}`, () =>
    runParseGraph({ image: dataUrl(c.image) }, graphs[mode]),
  );
  const base = { id: c.id, ms: r.trace?.ms ?? 0, ...(r.trace && { trace: summaryOf(r.trace), spans: r.trace.spans }) };
  if ("error" in r) return { ...base, attempts: 0, pred: [], ...scorePhoto(c, truths, [], 1), error: r.error };
  return {
    ...base,
    attempts: r.result.attempts,
    pred: r.result.items.map((i) => ({
      name: i.name,
      grams: i.grams,
      calories: i.calories,
      source: i.source?.type === "db" ? `DB: ${i.source.name}` : "AI",
    })),
    ...scorePhoto(c, truths, r.result.items, r.result.people),
  };
}

const MODE_LABEL: Record<Mode, string> = { db: "DB 근거", ai: "AI 추정만" };

function markdown(runs: { mode: Mode; summary: PhotoSummary; results: CaseResult[] }[]) {
  const rows: [string, (s: PhotoSummary) => string][] = [
    ["한 상 칼로리 평균 오차", (s) => `${s.totalMape}%`],
    ["한 상 ±20% 이내", (s) => `${s.totalWithin20}%`],
    ["음식별 칼로리 평균 오차", (s) => `${s.item.mape}%`],
    ["음식별 ±20% 이내", (s) => `${s.item.within20}%`],
    ["중량 평균 오차", (s) => `${s.item.gramsMape}%`],
    ["누락 / 초과 음식", (s) => `${s.item.missing} / ${s.item.extra}`],
    ["DB 매칭 정확도", (s) => (s.item.dbAccuracy === null ? "-" : `${s.item.dbAccuracy}%`)],
    ["인원 정확도", (s) => (s.peopleAccuracy === null ? "-" : `${s.peopleAccuracy}% (${s.peopleCases}건)`)],
  ];
  const table = [
    `| 지표 | ${runs.map((r) => MODE_LABEL[r.mode]).join(" | ")} |`,
    `| --- | ${runs.map(() => "---:").join(" | ")} |`,
    ...rows.map(([label, f]) => `| ${label} | ${runs.map((r) => f(r.summary)).join(" | ")} |`),
    ...COST_ROWS.map(
      ([label, f]) => `| ${label} | ${runs.map((r) => f(costStats(r.results.map((c) => c.trace)))).join(" | ")} |`,
    ),
  ];
  const detail = runs.map(
    (r) => `## 케이스별 — ${MODE_LABEL[r.mode]}

| 케이스 | 정답 | 결과 | 오차 | 인원 | 놓친 음식 |
| --- | ---: | ---: | ---: | --- | --- |
${[...r.results]
  .sort((a, b) => b.totalApe - a.totalApe)
  .map(
    (c) =>
      `| ${c.id} | ${c.truthTotal}kcal | ${c.error ? "오류" : `${c.predTotal}kcal`} | ${Math.round(c.totalApe * 100)}% | ${
        c.people ? `${c.people.truth} → ${c.people.pred}` : "-"
      } | ${c.items
        .filter((i) => i.source === "missing")
        .map((i) => i.token)
        .join(", ")} |`,
  )
  .join("\n")}`,
  );
  return `# 사진 분석 평가 리포트

- 실행: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · 사진 ${runs[0].summary.cases}장 (음식 ${runs[0].summary.item.items}개)
- 정답: 실제 중량 + 칼로리(직접 값 또는 식약처 DB × 중량). 한 상 전체 기준
- 시간·토큰·비용: 자체 트레이스 기준 (claude-sonnet-5-5 단가로 추정). 케이스별 기록은 \`results/<mode>.json\`의 \`spans\`

${table.join("\n")}

${detail.join("\n\n")}
`;
}

console.log(`정답이 채워진 케이스 ${filled.length}/${all.length}건, 이번 실행 ${cases.length}건`);
const runs: { mode: Mode; summary: PhotoSummary; results: CaseResult[] }[] = [];
mkdirSync(path.join(dir, "results"), { recursive: true });
try {
  for (const mode of modes) {
    process.stdout.write(`${MODE_LABEL[mode]} `);
    const results = await pool(cases, 2, (c) => runCase(c, mode));
    const summary = summarizePhotos(results);
    console.log(" 완료", { totalMape: summary.totalMape, itemMape: summary.item.mape });
    writeFileSync(path.join(dir, `results/${mode}.json`), JSON.stringify({ summary, results }, null, 2));
    runs.push({ mode, summary, results });
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
const md = markdown(runs);
writeFileSync(path.join(dir, "REPORT.md"), md);
console.log("\n" + md);
