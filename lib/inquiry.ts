// 문의하기: 최근 오류 기억, 화면 캡처, 보내는 형식
import { z } from "zod";

export type AppError = { at: string; where: string; message: string };
const EVENT = "diet-tracker:error";
let recent: AppError[] = [];

/** 사용자에게 보인 오류를 기억해 두고(최근 5개, 이 화면에서만) 문의 버튼에 알림 */
export function noteError(where: string, message: string) {
  if (typeof window === "undefined") return;
  recent = [...recent, { at: new Date().toISOString(), where: where.slice(0, 100), message: message.slice(0, 300) }].slice(-5);
  window.dispatchEvent(new Event(EVENT));
}
export const recentErrors = () => recent;
export function clearErrors() {
  recent = [];
  window.dispatchEvent(new Event(EVENT));
}
export function onErrors(fn: () => void) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

const CAPTURE_MS = 10_000;
/** 지금 보이는 화면을 JPEG로. 화면 공유 권한 없이 페이지를 그대로 다시 그림. 실패하면 null */
export async function captureScreen(): Promise<string | null> {
  const [w, h, y] = [document.documentElement.clientWidth, window.innerHeight, window.scrollY];
  const draw = async () => {
    const { domToCanvas } = await import("modern-screenshot");
    const scale = Math.min(2, 1080 / w);
    // 긴 페이지를 통째로 그리지 않고, 보이는 만큼만 위로 밀어서 그림
    const canvas = await domToCanvas(document.body, {
      width: w,
      height: h,
      scale,
      backgroundColor: getComputedStyle(document.body).backgroundColor,
      style: { margin: "0", minHeight: "0", height: `${document.body.scrollHeight}px`, transform: `translateY(${-y}px)`, transformOrigin: "0 0" },
      filter: (n) => !(n instanceof Element && n.hasAttribute("data-no-capture")),
    });
    const url = canvas.toDataURL("image/jpeg", 0.8);
    return url.startsWith("data:image/jpeg;base64,/9j/") && url.length <= MAX_SHOT ? url : null;
  };
  return Promise.race([draw().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), CAPTURE_MS))]);
}

export const MAX_SHOT = 1_500_000;
export const inquirySchema = z
  .object({
    message: z.string().trim().max(1000),
    contact: z.string().trim().max(100),
    context: z.object({
      page: z.string().max(200),
      screen: z.string().max(40),
      browser: z.string().max(300),
      errors: z.array(z.object({ at: z.string().max(40), where: z.string().max(100), message: z.string().max(300) })).max(5),
    }),
    // JPEG만 (base64 "/9j/" = FF D8 FF)
    shot: z.string().max(MAX_SHOT).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/).optional(),
  })
  .refine((b) => b.message || b.shot || b.context.errors.length, "내용을 적거나 화면 사진을 넣어 주세요.");
export type Inquiry = z.infer<typeof inquirySchema>;
