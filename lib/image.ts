import { noteError } from "./inquiry";

// 업로드 전에 사진을 줄여서 JPEG data URL로 변환 (전송량·비용 절감, Vercel 요청 크기 제한 회피)
export async function resizeImage(file: File, maxSide = 1280, quality = 0.85): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("이미지를 처리할 수 없습니다.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } catch {
    throw new Error("이 사진 형식은 열 수 없습니다. JPG나 PNG로 시도해 주세요.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 실패해도 사용자 작업에 영향이 없거나(모으기) 문의 창에서 직접 안내하는 요청
const QUIET = new Set(["/api/collect", "/api/inquiry"]);

// 서버가 JSON이 아닌 응답(시간 초과 페이지 등)을 줘도 한국어 메시지로 처리
export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    const message = "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.";
    if (!QUIET.has(url)) noteError(url, message);
    throw new Error(message);
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const message = data?.error ?? `서버 응답 오류 (${res.status}). 잠시 후 다시 시도해 주세요.`;
    if (!QUIET.has(url)) noteError(`${url} ${res.status}`, message);
    throw new Error(message);
  }
  return data as T;
}
