// 식약처 DB 근거 붙이기 확인 (실제 LLM 호출)
// 실행: npx tsx --env-file=.env.local scripts/test-ground.mts
import { runParseGraph } from "../lib/parseGraph";

for (const text of ["계란2 공기밥1 김치찌개1", "닭가슴살1 바나나1 아메리카노1", "스타벅스카페라떼1 마라탕1"]) {
  const t = Date.now();
  const r = await runParseGraph({ text });
  console.log(`\n▶ ${text}  (${r.attempts}회, ${((Date.now() - t) / 1000).toFixed(1)}s)`);
  for (const i of r.items) {
    const src =
      i.source?.type === "db" ? `DB:${i.source.name}${i.source.brand ? "@" + i.source.brand : ""}` : "AI 추정";
    console.log(
      `  ${i.name} ${i.quantity}${i.unit} ${i.grams}g → ${i.calories}kcal 탄${i.carbs_g} 단${i.protein_g} 지${i.fat_g}  [${src}]`,
    );
  }
  if (r.issues.length)
    console.log(
      "  남은 문제:",
      r.issues.map((x) => x.message),
    );
}
