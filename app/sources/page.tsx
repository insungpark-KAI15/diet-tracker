import type { Metadata } from "next";
import Link from "next/link";
import { ORIGIN_INFO, ORIGINS } from "@/lib/foodOrigins";

export const metadata: Metadata = { title: "데이터 출처와 이용 조건 | imaorol 식단 기록" };

const link = "break-all underline";

export default function SourcesPage() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-5 p-4 sm:p-6">
      <Link href="/" className="text-sm underline">
        ← 식단 기록으로
      </Link>
      <h1 className="text-xl font-bold">데이터 출처와 이용 조건</h1>
      <p className="text-sm">
        음식 영양값은 식약처 DB에서 먼저 찾고, 같은 음식이 없는 외국 음식만 아래 해외 공공 DB에서 찾습니다. 음식 이름은
        원문 그대로이고, 값은 이 앱이 쓰는 성분만 골라 먹은 양에 맞게 계산한 것입니다. 각 기관이 이 앱을 보증하거나
        추천한다는 뜻은 아닙니다.
      </p>

      <section className="space-y-1 rounded-xl border p-4 text-sm">
        <h2 className="font-semibold">🇰🇷 한국</h2>
        <p>식품의약품안전처, 전국통합식품영양성분정보 표준데이터 (음식, 원재료성식품)</p>
        <p>
          <a className={link} href="https://www.data.go.kr/data/15100070/standard.do">
            공공데이터포털 — 음식
          </a>
          {" · "}
          <a className={link} href="https://www.data.go.kr/data/15100065/standard.do">
            원재료성식품
          </a>
        </p>
      </section>

      {ORIGINS.map((o) => {
        const s = ORIGIN_INFO[o];
        return (
          <section key={o} className="space-y-1 rounded-xl border p-4 text-sm">
            <h2 className="font-semibold">
              {s.flag} {s.country}
            </h2>
            <p>{s.agency}</p>
            <p>
              <a className={link} href={s.dataUrl}>
                {s.dataset}
              </a>
            </p>
            <p>
              이용 조건:{" "}
              <a className={link} href={s.licenseUrl}>
                {s.license}
              </a>
            </p>
            <div className="mt-2 rounded bg-gray-100 p-2 text-xs dark:bg-gray-800">
              {s.notice.map((n) => (
                <p key={n} className="break-words">
                  {n}
                </p>
              ))}
            </div>
          </section>
        );
      })}
    </main>
  );
}
