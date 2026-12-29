// 분석 단계가 입력한 이름을 전혀 다른 음식으로 바꿔 읽었는지 코드로 확인 (예: 낯선 외국 이름을 오타로 보고 다른 음식으로 바꿈)
import { ALIASES } from "./docs/foodAliases";
import { isKnownWord, normalize } from "./foodDb";
import type { FoodIssue, FoodItem } from "./schema";

/** 이만큼은 소리가 겹쳐야 오타·줄임말로 봄 (떡뽁이 → 떡볶이 0.75) */
const MIN_SIMILAR = 0.75;

// 한글을 자모로 풀어 비교 (글자 단위로는 '계랸'과 '계란'도 다른 글자)
const jamo = (s: string) => [...normalize(s).normalize("NFD")].map((c) => BASE[c] ?? c);
// 받침을 같은 소리의 첫소리로 맞춤 (NFD는 첫소리 ㄴ과 받침 ㄴ을 다른 글자로 둠)
const FINALS = "ᆨᆩᆫᆮᆯᆷᆸᆺᆻᆼᆽᆾᆿᇀᇁᇂ";
const INITIALS = "ᄀᄁᄂᄃᄅᄆᄇᄉᄊᄋᄌᄎᄏᄐᄑᄒ";
const BASE: Record<string, string> = Object.fromEntries([...FINALS].map((c, i) => [c, INITIALS[i]]));

/** 입력 낱말의 소리가 이름에 순서대로 얼마나 들어 있는지 (0~1, 가장 긴 공통 부분열) */
export function soundOverlap(word: string, name: string): number {
  const a = jamo(word);
  const b = jamo(name);
  if (!a.length) return 1;
  let row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    for (let j = 1; j <= b.length; j++) next[j] = x === b[j - 1] ? row[j - 1] + 1 : Math.max(row[j], next[j - 1]);
    row = next;
  }
  return row[b.length] / a.length;
}

// 이름이 입력보다 짧은 경우(신라면 → 라면)도 같은 음식으로 봄
const similar = (w: string, name: string) => soundOverlap(w, name) >= MIN_SIMILAR || soundOverlap(name, w) >= MIN_SIMILAR;
const known = (w: string) => Object.hasOwn(ALIASES, normalize(w)) || isKnownWord(w);

/** 입력에 아는 음식 낱말이 없고, 이름과 소리도 다름 (한글이 없는 입력은 판단하지 않음) */
export function unrelated(original: string, name: string): boolean {
  const words = original.match(/[가-힣]+/g) ?? [];
  return words.length > 0 && !words.some((w) => known(w) || similar(w, name));
}

/** 전혀 다른 이름으로 바뀐 항목 */
export function renamedItems(items: FoodItem[]): FoodIssue[] {
  return items.flatMap((it) => {
    if (!unrelated(it.original, it.name)) return [];
    return [
      {
        item: it.name,
        message: `입력한 '${it.original}'을 '${it.name}'(으)로 바꿔 읽었습니다. 외국 음식 이름을 소리대로 적은 것일 수 있으니 일본어·중국어 등에서 그 발음의 음식이 있는지 먼저 확인하고, 있으면 그 음식으로 고치고 name은 입력한 이름으로 쓰세요. 줄임말이나 오타가 확실하면 그대로 두세요.`,
      },
    ];
  });
}
