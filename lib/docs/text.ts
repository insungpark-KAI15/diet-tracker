// 문서 텍스트를 조각내고 비교하는 순수 함수

/** data/docs/*.json 한 파일 = 문서 하나 */
export type SourceDoc = { id: string; title: string; url: string; pages: { page: number; text: string }[] };

const CHUNK_SIZE = 600;
const CHUNK_OVERLAP = 80;

/** 띄어쓰기·기호 차이를 무시하고 비교하기 위한 문자열. 숫자 의미가 바뀌지 않게 . , % ~ - 는 남김 */
export const squash = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}.,%~-]/gu, "");

/** 글자·숫자만 남긴 2글자 조각 (한국어 띄어쓰기·조사 차이에 강함) */
export function gramsOf(s: string): string[] {
  const t = s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return [...out];
}

/** 페이지를 넘지 않게 600자(겹침 80자)로 나눔. 가능하면 줄 끝에서 자름 */
export function chunkPage(text: string): string[] {
  const t = text.trim();
  const out: string[] = [];
  let start = 0;
  while (start < t.length) {
    let end = Math.min(start + CHUNK_SIZE, t.length);
    if (end < t.length) {
      const nl = t.lastIndexOf("\n", end);
      if (nl > start + CHUNK_SIZE / 2) end = nl;
    }
    const body = t.slice(start, end).trim();
    if (body) out.push(body);
    if (end >= t.length) break;
    start = end - CHUNK_OVERLAP;
  }
  return out;
}

/** 인용문이 원문에 그대로 있는지 (띄어쓰기·기호 차이는 허용, 너무 짧은 인용은 불인정) */
export function quoteIn(quote: string, body: string): boolean {
  const q = squash(quote);
  return q.length >= 6 && squash(body).includes(q);
}
