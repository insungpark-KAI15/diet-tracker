import { NextResponse, type NextRequest } from "next/server";

// 사이트 전체(페이지 + /api)를 브라우저 기본 로그인 창으로 보호합니다.
// 비밀번호는 환경변수 SITE_PASSWORD 로 설정합니다. (아이디는 아무거나 입력해도 됨)
// SITE_PASSWORD 가 없으면 보호 없이 통과합니다 — 로컬 개발용.
export function proxy(request: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  if (!password) return NextResponse.next();

  const header = request.headers.get("authorization") ?? "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    const decoded = atob(encoded);
    const given = decoded.slice(decoded.indexOf(":") + 1);
    if (given === password) return NextResponse.next();
  }

  return new NextResponse("비밀번호가 필요합니다.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="diet-tracker", charset="UTF-8"' },
  });
}

export const config = {
  // 정적 파일은 제외하고 나머지 모든 경로에 적용
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
