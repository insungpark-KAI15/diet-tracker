/** 동시 실행 개수를 제한해 순서대로 결과를 모음 (평가 스크립트용) */
export async function pool<T, R>(xs: T[], n: number, fn: (x: T) => Promise<R>) {
  const out: R[] = new Array(xs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      while (next < xs.length) {
        const i = next++;
        out[i] = await fn(xs[i]);
        process.stdout.write(".");
      }
    }),
  );
  return out;
}
