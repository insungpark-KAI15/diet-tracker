/*
 * 해외 공공 영양 DB의 출처와 이용 조건 (화면·서버·데이터 생성 스크립트 공용)
 * notice는 각 기관이 요구한 출처 표기라 임의로 줄이거나 바꾸지 않습니다.
 * 특히 대만은 표기를 빠뜨리면 이용 허락이 처음부터 없던 것으로 봅니다(정부자료개방 라이선스 제3조).
 */
/** 식약처 DB 출처 표기 (식품영양성분 DB 누리집이 요구한 문구 그대로) */
export const KFCDB = {
  notice: "식품영양성분 데이터베이스",
  noticeEn: "Korean Food Composition Database system(K-FCDB)",
  url: "https://various.foodsafetykorea.go.kr/nutrient/",
} as const;

export const ORIGINS = ["JP", "US", "TW"] as const;
export type Origin = (typeof ORIGINS)[number];

export type OriginInfo = {
  flag: string;
  country: string;
  /** 배지 옆·목록에 쓰는 짧은 이름 */
  short: string;
  agency: string;
  dataset: string;
  license: string;
  licenseUrl: string;
  dataUrl: string;
  notice: string[];
};

export const ORIGIN_INFO: Record<Origin, OriginInfo> = {
  JP: {
    flag: "🇯🇵",
    country: "일본",
    short: "일본 문부과학성",
    agency: "文部科学省 (일본 문부과학성)",
    dataset: "日本食品標準成分表（八訂）増補2023年 (2026-03-27 갱신 파일)",
    license: "출처를 밝히면 자유 이용 (기관 안내문)",
    licenseUrl: "https://www.mext.go.jp/a_menu/syokuhinseibun/",
    dataUrl: "https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html",
    notice: ["日本食品標準成分表（八訂）増補2023年から引用"],
  },
  US: {
    flag: "🇺🇸",
    country: "미국",
    short: "미국 USDA",
    agency: "U.S. Department of Agriculture, Agricultural Research Service",
    dataset: "FoodData Central — Survey Foods (FNDDS 2021-2023), 2024-10-31",
    license: "CC0 1.0 (퍼블릭 도메인)",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    dataUrl: "https://fdc.nal.usda.gov/",
    notice: ["U.S. Department of Agriculture, Agricultural Research Service. FoodData Central. fdc.nal.usda.gov."],
  },
  TW: {
    flag: "🇹🇼",
    country: "대만",
    short: "대만 식약서",
    agency: "衛生福利部食品藥物管理署 (대만 위생복리부 식품약물관리서)",
    dataset: "食品營養成分資料集 (2026-10-05 파일)",
    license: "政府資料開放授權條款－第1版 (정부자료개방 라이선스 1.0)",
    licenseUrl: "https://data.gov.tw/license",
    dataUrl: "https://data.gov.tw/dataset/8543",
    notice: [
      "衛生福利部食品藥物管理署 2026 食品營養成分資料集",
      "此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。",
      "政府資料開放授權條款：https://data.gov.tw/license",
    ],
  },
};
