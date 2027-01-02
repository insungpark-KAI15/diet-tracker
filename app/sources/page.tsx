import type { Metadata } from "next";
import Link from "next/link";
import { KFCDB, ORIGIN_INFO, ORIGINS } from "@/lib/foodOrigins";

export const metadata: Metadata = { title: "데이터 출처와 이용 조건 | imaorol 식단 기록" };

const link = "break-all underline";
const PROTEIN_SOURCES = [
  ["65세 이상 1.0~1.2g", "PROT-AGE Study Group, JAMDA 2013;14(8):542", "10.1016/j.jamda.2013.05.021"],
  ["체중 감량 1.2~1.6g", "Leidy 외, Am J Clin Nutr 2015;101(6):1320S", "10.3945/ajcn.114.084038"],
  ["규칙적 운동 1.2~2.0g", "AND·DC·ACSM 공동 입장문, J Acad Nutr Diet 2016;116(3):501", "10.1016/j.jand.2015.12.006"],
  ["활동량이 많을 때 1.4~2.0g", "ISSN 입장문, J Int Soc Sports Nutr 2017;14:20", "10.1186/s12970-017-0177-8"],
] as const;

export default function SourcesPage() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-5 p-4 sm:p-6">
      <Link href="/" className="text-sm underline">
        ← 식단 기록으로
      </Link>
      <h1 className="text-xl font-bold">데이터 출처와 이용 조건</h1>
      <p className="text-sm">
        음식 영양값은 식약처 DB에서 먼저 찾고(포장 제품은 가공식품 DB, 영양제는 건강기능식품 DB), 같은 음식이 없는 외국 음식만 아래 해외 공공 DB에서 찾습니다. 음식 이름은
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
        <p>
          식품의약품안전처, 가공식품 DB (2026-12-24 파일, 343,836건), 건강기능식품 DB (2026-12-24 파일, 7,952건){" · "}
          <a className={link} href={KFCDB.url}>
            식품영양성분 데이터베이스 누리집
          </a>
        </p>
        <p>
          가공식품은 이름과 업체가 같은 제품을 합쳐 중앙값을 쓰고, 열량이 성분과 맞지 않는 등 입력 실수로 보이는 자료는
          뺐습니다. 제품 이름 없이 종류만 적으면(예: 두유) 같은 종류 제품들의 중앙값을 이 앱이 계산해 씁니다. 업체가 신고한
          값이라 지금 파는 제품의 포장 표시와 다를 수 있습니다. 건강기능식품은 1회분(1정, 2캡슐 등) 기준으로 맞춰 계산하고, 기능이나 섭취 여부를
          권하지 않습니다.
        </p>
        <div className="mt-2 rounded bg-gray-100 p-2 text-xs dark:bg-gray-800">
          <p>{KFCDB.notice}</p>
          <p>{KFCDB.noticeEn}</p>
        </div>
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

      <section className="space-y-1 rounded-xl border p-4 text-sm">
        <h2 className="font-semibold">🎯 목표 칼로리와 개인별 탄단지</h2>
        <p>
          칼로리는 2020 한국인 영양소 섭취기준의 에너지필요추정량, 허용 범위는 2025 에너지적정비율(탄수화물 50~65%, 단백질
          10~20%, 지방 15~30%)입니다. 그 안에서 단백질을 나이·활동량·목표에 맞춰 체중 1kg당 1.0~1.4g으로 정하고, 지방은 25%를
          기본으로, 나머지를 탄수화물로 두되 60%를 넘는 만큼은 지방으로 옮깁니다. 아래 자료의 범위 안에서 앱이 고른 값이며 의학적 처방이 아닙니다.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          {PROTEIN_SOURCES.map(([label, title, doi]) => (
            <li key={doi}>
              {label}:{" "}
              <a className={link} href={`https://doi.org/${doi}`}>
                {title}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-1 rounded-xl border p-4 text-sm">
        <h2 className="font-semibold">💧 물 목표</h2>
        <p>
          2020 한국인 영양소 섭취기준 수분 충분섭취량 중 액체 수분 (물·음료·우유). 2025년 개정에서도 같은 기준을 유지했습니다.
        </p>
        <p>
          수치 출처:{" "}
          <a className={link} href="https://doi.org/10.4163/jnh.2022.55.4.419">
            2020 한국인 수분 섭취기준 설정과 앞으로의 과제, J Nutr Health 2022;55(4):419
          </a>
        </p>
      </section>

      <section className="space-y-1 rounded-xl border p-4 text-sm">
        <h2 className="font-semibold">🏃 운동 칼로리</h2>
        <p>
          운동 강도(MET) × 몸무게 × 시간으로 계산합니다. 강도는 아래 표의 값을 그대로 썼습니다: 맨몸 근력 운동 3.0(02056), 가벼운 맨몸 체조
          2.8(02024), 보통 세기 맨몸 체조 3.8(02022), 평지 보통 빠르기 걷기 3.8(17190). 제자리 걷기·버드독·데드버그·슈퍼맨처럼 표에 이름이 없는
          운동은 비슷한 항목의 값을 썼습니다. 19~59세 기준이며 세트 수, 횟수, 자세 그림과 설명은 이 앱이 만든 것입니다.
        </p>
        <p>
          <a className={link} href="https://pacompendium.com/">
            Herrmann SD 외, 2024 Adult Compendium of Physical Activities, J Sport Health Sci 2024;13(1):6-12
          </a>
        </p>
      </section>
    </main>
  );
}
