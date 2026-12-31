/*
 * 사진에서 본 양은 어림이라 부를 때마다 조금씩 다릅니다(닭강정 90g·120g·150g).
 * 정확한 척하지 않고 정해진 단계로 맞춰, 비슷하게 본 양은 같은 숫자가 되게 합니다.
 */
const GRID = [5, 10, 15, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 350, 400, 500, 600, 700, 800, 1000];

const nearest = (x: number, steps: number[]) =>
  steps.reduce((a, b) => (Math.abs(Math.log(b / x)) < Math.abs(Math.log(a / x)) ? b : a));

/** 1인분 참고량을 알면: 1인분 근처(0.65~1.6배)는 1인분, 적으면 ¼·½인분, 많으면 반 인분 단위. 모르면 흔한 중량 단계로 */
export function roundPhotoGrams(grams: number, portion?: number): number {
  if (!(grams > 0)) return grams;
  if (portion && portion > 0) {
    const n = grams / portion;
    if (n >= 0.2) return Math.round(portion * (n < 0.65 ? nearest(n, [0.25, 0.5]) : n < 1.6 ? 1 : Math.round(n * 2) / 2));
  }
  return grams > 1000 ? Math.round(grams / 100) * 100 : nearest(grams, GRID);
}
