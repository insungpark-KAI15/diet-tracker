# AI 식단 트래커

먹은 음식을 글이나 사진으로 기록하면 AI가 영양 성분을 분석하고, 오늘 남은 목표에 맞춰 다음 식사와 내일 식단을 추천하는 웹 앱입니다.

LLM 출력을 그대로 믿지 않는 것이 이 프로젝트의 핵심입니다. 모든 AI 기능은 **LangGraph로 "생성 → 규칙 검증 → 문제가 있으면 이유를 알려 주고 재생성"** 루프를 돌고, 검증 과정을 화면에 그대로 보여 줍니다.

**배포:** https://diet-tracker-khaki-phi.vercel.app

## 주요 기능

| 기능 | 설명 |
| --- | --- |
| 음식 분석 | "김치찌개 1인분, 밥 한 공기"처럼 쓰거나 사진을 올리면 음식별 중량·칼로리·탄단지·식이섬유·나트륨·당을 추출합니다. 결과는 저장 전에 표에서 직접 고칠 수 있습니다. |
| 식약처 DB 근거 | 분석한 음식을 식약처 식품영양성분 DB(음식·원재료 22,743건)에서 찾아, 맞는 항목이 있으면 영양값을 **DB의 100g당 값 × 중량**으로 다시 계산합니다. 항목마다 `DB`/`AI` 배지로 출처를 보여 주고, 마우스를 올리면 근거 항목 이름이 보입니다. |
| 상차림 인원 | 사진이 여러 명이 함께 먹는 상차림이면 AI가 인원을 추정해 **1인분으로 나눠** 기록합니다. "몇 명이 드셨나요?" 버튼으로 바로 고칠 수 있고, 표에서 고친 값도 비율대로 유지됩니다. |
| 재분석 루프 | 수치가 비었거나 0g, 0kcal(물·블랙커피 등 예외 제외), 1g당 9.5kcal 초과, 칼로리와 탄단지 합이 맞지 않으면 이유를 붙여 다시 분석합니다. |
| AI 코치 | 오늘 기록과 목표를 보고 평가·개선점을 알려 주고 다음 식사를 추천합니다. |
| 내일 식단 추천 | 하루 목표 칼로리 ±5%, 탄단지 비율, 식이섬유 25g 이상, 나트륨 2,300mg 이하, 당 20% 이하 등을 코드로 검증하고, 통과할 때까지 다시 짭니다. 진행 단계가 실시간으로 표시됩니다. |
| 메뉴 교체 | 추천 메뉴가 마음에 안 들면 끼니 단위로 바꿀 수 있습니다. 칼로리 ±10%를 지키고 하루 기준에 새 문제를 만들지 않는 메뉴만 받아들이며, 되돌리기도 됩니다. |
| 기록 관리 | 저장한 기록 편집, 최근 7일·30일 통계 탭, 날짜별 AI 결과 캐시(같은 기록이면 다시 호출하지 않음) |

## 구조

```mermaid
flowchart LR
    U(["사용자"]) --> UI["Next.js 화면<br/>app/page.tsx · components/"]
    UI <--> LS[("브라우저 저장소<br/>기록·목표·AI 결과 캐시")]
    UI -- 글·사진 --> P["/api/parse"]
    UI -- 오늘 기록 --> C["/api/coach<br/>/api/coach/next"]
    UI -- 기록·목표 --> PL["/api/plan (NDJSON 스트림)<br/>/api/plan/swap"]
    subgraph SERVER["Vercel 서버리스 함수"]
        P --> G1["parseGraph"]
        G1 -- 후보 검색 --> DB[("식약처 영양성분 DB<br/>data/foods.json")]
        C --> G2["nextMealGraph"]
        PL --> G3["planGraph · swapGraph"]
    end
    G1 & G2 & G3 -- 구조화 출력 --> CL["Claude API<br/>claude-sonnet-5-5"]
```

### 검증 루프 (LangGraph)

네 그래프 모두 같은 모양입니다. 검증은 LLM이 아닌 **코드 규칙**이 하므로 결과가 결정적이고 테스트할 수 있습니다.

```mermaid
flowchart LR
    S((시작)) --> G["생성<br/>LLM 구조화 출력"]
    G --> V{"규칙 검증<br/>(코드)"}
    V -- 통과 --> E((끝))
    V -- "문제 있음 + 횟수 남음" --> F["문제 목록을 프롬프트에 추가"] --> G
    V -- 횟수 소진 --> E2(("마지막 결과 +<br/>남은 문제 표시"))
```

| 그래프 | 파일 | 최대 시도 | 검증 내용 |
| --- | --- | --- | --- |
| 음식 분석 | `lib/parseGraph.ts` | 2 | 누락 항목, 0g·0kcal, 1g당 칼로리 상한, 칼로리와 탄단지 합 불일치(주류·DB 값 예외) |

### 음식 분석: 식약처 DB 근거 붙이기

```mermaid
flowchart LR
    A["analyze (LLM)<br/>음식·단위·중량 + 추정 영양값<br/>+ DB 표기 검색어"] --> S["후보 검색 (코드)<br/>2글자 조각 유사도<br/>음식마다 6개"]
    S --> P["후보 고르기 (LLM 1회)<br/>같은 음식·조리 상태만<br/>없으면 빈 값"]
    P -- 고름 --> D["DB 100g당 값 × 중량<br/>source: db"]
    P -- 못 고름 --> AI["AI 추정값 유지<br/>source: ai"]
    D & AI --> C{"규칙 검증"}
```

- LLM은 **무엇을 얼마나 먹었는지**(항목·중량)를 판단하고, 숫자는 가능하면 DB에서 가져옵니다.
- 검색어는 분석 단계에서 DB 표기로 받습니다(계란 → `달걀_삶은것`, 공기밥 → `쌀밥`). 동의어 사전 없이 표기 차이를 메웁니다.
- 같은 이름의 자료가 조사 출처별로 여러 개이고 값이 2~3배 다를 때가 있어(쌀밥 120·166kcal/100g), 100g당 값을 평균해 하나로 합칩니다.
- 업체 메뉴는 사용자가 업체명을 말했을 때만 우선합니다. 업체 자료에 빠진 성분(탄수화물·지방이 비어 있는 경우가 많음)은 AI 추정값을 씁니다.
| 내일 식단 | `lib/planGraph.ts` | 3 | 하루 칼로리·탄단지 비율·식이섬유·나트륨·당, 빠진 끼니, 끼니별 칼로리 배분 |
| 메뉴 교체 | `lib/swapGraph.ts` | 2 | 거절한 메뉴·중복 메뉴, 칼로리 ±10%, 교체로 새로 생긴 하루 기준 위반 |
| 다음 식사 | `lib/nextMealGraph.ts` | 2 | 거절한 메뉴, 오늘 남은 칼로리 대비 상한 |

## 기술 스택

- **프론트엔드:** Next.js 16 (App Router), React 19, Tailwind CSS 4
- **AI:** LangChain JS (`@langchain/anthropic`), LangGraph JS, Claude `claude-sonnet-5-5`, zod 스키마 기반 구조화 출력
- **배포:** Vercel (서버리스 함수, `proxy.ts`로 선택적 Basic Auth)

## 폴더 구조

```
app/
  page.tsx              기록·통계 탭 화면
  api/parse/            음식 분석 (글·사진)
  api/coach/            AI 코치, next/ 다음 식사 추천·교체
  api/plan/             내일 식단 (NDJSON 스트림), swap/ 메뉴 교체
components/             카드·표·입력 컴포넌트, useCachedAi 훅
lib/
  *Graph.ts             LangGraph 그래프와 검증 규칙
  llm.ts                Claude 모델 + 구조화 출력 헬퍼
  schema.ts             zod 스키마, 영양 합계 계산
  storage.ts            브라우저 저장소 (날짜별 기록·캐시)
  foodDb.ts             식약처 DB 로드·후보 검색·중량 환산
  eval/metrics.ts       평가 채점 (짝짓기·오차·요약)
data/foods.json         식약처 식품영양성분 DB (scripts/build-food-db.mts 로 생성)
scripts/                검증 규칙·그래프 테스트, eval-parse.mts 평가 실행
eval/                   평가 세트(cases.json)·결과·리포트
proxy.ts                SITE_PASSWORD 가 있으면 Basic Auth
```

## 시작하기

Node.js 20 이상이 필요합니다.

```bash
npm install
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env.local
npm run dev            # http://localhost:3000
```

| 환경변수 | 필수 | 설명 |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | 예 | Claude API 키 |
| `SITE_PASSWORD` | 아니오 | 설정하면 사이트 전체에 Basic Auth (아이디는 아무거나) |

## 테스트

```bash
# 검증 규칙 단위 테스트 (API 호출 없음)
npx tsx scripts/test-food-check.mts
npx tsx scripts/test-swap-check.mts
npx tsx scripts/test-next-check.mts
npx tsx scripts/test-eval-metrics.mts   # 평가 채점 함수
npx tsx scripts/test-draft.mts          # 편집 표 계산 (상차림 인원 나누기)

# 그래프 루프 통합 테스트 (ANTHROPIC_API_KEY 필요, 토큰 사용)
npx tsx scripts/test-parse-loop.mts
npx tsx --env-file=.env.local scripts/test-ground.mts   # 식약처 DB 매칭 결과 확인
npx tsx scripts/test-plan-loop.mts
```

## 평가

음식 분석 정확도를 숫자로 재는 평가 세트가 있습니다 (`eval/cases.json`, 41건·52개 항목). 정답은 **식약처 DB의 100g당 값 × 정답 중량**이고, 같은 입력을 *DB 근거(현재 앱)* 와 *AI 추정만(DB 단계 생략)* 두 방식으로 돌려 비교합니다.

| 지표 (전체 52개 항목) | DB 근거 | AI 추정만 |
| --- | ---: | ---: |
| 칼로리 평균 오차 (MAPE) | **1.3%** | 16.9% |
| ±10% 이내 | **94.2%** | 30.8% |
| ±20% 이내 | **98.1%** | 63.5% |
| 단백질 평균 오차 | **0.2g** | 2.4g |
| DB 매칭 정확도 | 100% | - |
| 평균 응답 시간 | 3.5s | 2.2s |

- **A세트(26건)** 는 "김치찌개 400g"처럼 중량을 주고 *음식을 맞게 찾고 계산하는지* 를, **B세트(15건)** 는 "라면1"처럼 일상 표현으로 *분량 추정* 까지 봅니다.
- 평가로 찾은 버그: "라면1"을 건면 중량(120g)으로 잡고 조리된 라면의 100g당 값을 곱해 **78% 과소 계산** → "조리 후 먹는 상태 중량" 규칙을 추가해 해결 (B세트 MAPE 9.6% → 2.1%).
- 회귀 확인: DB 후보 고르기 규칙을 넓혔을 때(장조림·취나물을 매칭하려고) "미역국 → 미역국_소고기" 오매칭이 생겨 MAPE가 3.9%로 올라간 것을 평가로 잡고, "이름이 정확히 같은 항목 → 기본 항목 → 가장 흔한 항목" 순서로 고쳐 되돌렸습니다.
- **해석 주의:** 정답이 앱이 쓰는 DB와 같은 출처라서, DB 근거 방식의 낮은 오차는 "맞는 항목을 찾아 바르게 계산한다"는 뜻이지 실제 음식의 칼로리 정확도를 보장하는 것은 아닙니다. AI 추정만 방식의 19% 오차는 LLM 값이 공식 DB와 얼마나 다른지를 보여 줍니다. B세트의 정답 중량은 일반적인 1회 분량 참고값이며, 일부(밥 1공기 210g, 라면 1봉지 550g)는 프롬프트 예시와 같아 분량 추정이 실제보다 좋게 나올 수 있습니다.
- 실행하면 `eval/results/*.json`(케이스별 결과)과 `eval/REPORT.md`(표와 오차 큰 항목)가 갱신됩니다.

```bash
npx tsx --env-file=.env.local scripts/eval-parse.mts            # 두 방식 모두 (약 200회 호출)
npx tsx --env-file=.env.local scripts/eval-parse.mts --mode db --set B --limit 5
```

## 데이터 출처

식품의약품안전처 「전국통합식품영양성분정보 표준데이터」 — 음식(15100070), 원재료성식품(15100065), 공공데이터포털 data.go.kr. 다시 받으려면 `npx tsx scripts/build-food-db.mts`.

## 한계와 로드맵

DB에 맞는 음식이 있으면 영양값은 DB 기준이지만, **중량(g)은 여전히 LLM 추정**이라 양 판단이 틀리면 값도 틀립니다. DB에 없는 음식은 AI 추정값이며 `AI` 배지로 표시됩니다. 가공식품(5만여 건)은 아직 넣지 않았습니다. 사진의 상차림 인원 추정은 실행마다 3~4명처럼 달라질 수 있어 화면에서 고치게 했습니다. 기록은 브라우저에만 저장됩니다.

- [x] **공공 영양 DB 근거:** 식약처 식품영양성분 DB를 검색해 매칭하고, 숫자는 DB에서 계산
- [ ] **가공식품 DB:** 바코드·제품명으로 가공식품 매칭
- [x] **평가 세트:** 정답이 있는 음식 데이터로 칼로리 오차율·매칭 정확도 측정 (`scripts/eval-parse.mts`)
- [ ] **평가 확대·자동화:** 실제 영양성분표가 있는 외부 정답 추가, 사진 입력 평가, CI 자동 실행
- [ ] **서버 저장소와 로그인:** 여러 기기 동기화
- [ ] **운영 보호:** 사용자별 요청 제한, LLM 비용 상한, 호출별 토큰·지연 기록
