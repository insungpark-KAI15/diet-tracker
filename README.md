# AI 식단 트래커

**🔗 바로 써 보기:** https://diet-tracker-khaki-phi.vercel.app (로그인 없이 사용, 하루 AI 사용 횟수 제한 있음)

[![글과 사진으로 식사를 기록하고 AI 코치와 문서 Q&A를 쓰는 시연 화면](docs/demo.gif)](https://diet-tracker-khaki-phi.vercel.app/demo.mp4)

**[▶ 시연 영상 보기 (57초)](https://diet-tracker-khaki-phi.vercel.app/demo.mp4)** · 글로 기록 → 사진으로 기록 → AI 코치 → 문서 Q&A

**[📄 실행 로그·평가 요약 (PDF)](https://diet-tracker-khaki-phi.vercel.app/report.pdf)** · 운영 서버 로그, 음식 분석 오차, 문서 Q&A 평가 결과

<sub>AI 응답을 기다리는 구간은 2.5배 빠르게 편집했습니다. 음식 사진: [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Kimchi_jjigae_-_Kogi,_Brighton_2023-11-15.jpg) (CC0)</sub>

먹은 음식을 글이나 사진으로 기록하면 AI가 영양 성분을 분석하고, 오늘 남은 목표에 맞춰 다음 식사와 내일 식단을 추천하는 웹 앱입니다.

LLM 출력을 그대로 믿지 않는 것이 이 프로젝트의 핵심입니다. 모든 AI 기능은 **LangGraph로 "생성 → 규칙 검증 → 문제가 있으면 이유를 알려 주고 재생성"** 루프를 돌고, 검증 과정을 화면에 그대로 보여 줍니다.

## 주요 기능

| 기능 | 설명 |
| --- | --- |
| 음식 분석 | "김치찌개 1인분, 밥 한 공기"처럼 쓰거나 사진을 올리면 음식별 중량·칼로리·탄단지·식이섬유·나트륨·당을 추출합니다. 결과는 저장 전에 표에서 직접 고칠 수 있습니다. |
| 식약처 DB 근거 | 분석한 음식을 식약처 식품영양성분 DB(음식·원재료 22,743건)에서 찾아, 맞는 항목이 있으면 영양값을 **DB의 100g당 값 × 중량**으로 다시 계산합니다. 항목마다 `DB`/`AI` 배지로 출처를 보여 주고, 마우스를 올리면 근거 항목 이름이 보입니다. |
| 분량 단위 | 표에서 단위를 "그릇 / 1인분(식약처 참고량) / 100g / g" 중에서 고르면 먹은 양은 그대로 두고 수량만 환산합니다. |
| 목표 칼로리 계산 | 성별·나이·키·몸무게·활동 수준을 넣으면 한국인 영양소 섭취기준(KDRIs)의 에너지필요추정량 공식으로 유지 칼로리를 계산하고, 감량(−500)·유지·증량(+300)을 반영해 목표로 설정합니다. 감량은 최저선(남 1,500 / 여 1,200kcal) 밑으로 내리지 않습니다. 목표에 맞는 탄단지 g 범위(2025 KDRIs 에너지적정비율)는 하루 요약에도 표시됩니다. |
| 음성 입력 | 🎤를 누르고 "점심에 김치찌개 반 그릇이랑 공기밥"처럼 말하면 입력칸에 받아 적습니다. 확인·수정 후 분석합니다. 브라우저 내장 음성 인식(Chrome·Edge·Safari)을 쓰며, 지원하지 않는 브라우저에서는 버튼이 보이지 않습니다. |
| 자주 먹은 음식 | 최근 30일 기록에서 자주 먹은 음식을 버튼으로 보여 주고, 누르면 AI 호출 없이 바로 추가합니다. 이렇게 넣은 줄은 다시 분석해도 남습니다. |
| 물·음료 기록 | `+200mL` 같은 버튼으로 마신 물을 기록하고 나이·성별 기준(한국인 영양소 섭취기준 액체 수분)과 비교합니다. "물1", "아메리카노1"처럼 식사에 적은 음료도 합쳐서 셉니다. |
| 포장 라벨 촬영 | 생수·음료·편의점 식품의 라벨을 찍으면 AI가 제품명·내용량·영양성분·알레르기 표시를 **보이는 글자만** 옮기고, 환산과 이상값 검사는 코드가 합니다. 앞면과 뒷면을 나눠 찍으면 합쳐집니다. 삼각김밥·도시락처럼 라벨에 탄수화물·단백질·지방이 없으면 비슷한 음식의 비율을 라벨 열량에 맞춰 추정하고 "라벨·추정"으로 표시합니다. 확인한 제품은 "내 음료"·"내 제품"에 저장되어 다음부터 AI 없이 버튼 한 번으로 기록됩니다. |
| 서비스 개선용 데이터 | 동의한 사용자만 음식 기록(입력, AI 분석값, 고친 값)과, 따로 동의하면 음식 사진을 모읍니다. 무작위 번호로 구분하고 6개월 뒤 자동 삭제하며, 앱의 [안내 화면](https://diet-tracker-khaki-phi.vercel.app/privacy)에서 언제든 멈추거나 지울 수 있습니다. 앱 DB 계정은 저장·삭제만 할 수 있습니다. 준비: `scripts/setup-collect.mts`, 내보내기: `scripts/export-collected.mts`. |
| 상차림 인원 | 사진이 여러 명이 함께 먹는 상차림이면 AI가 인원을 추정해 **1인분으로 나눠** 기록합니다. AI가 1명으로 봤어도 사진 속 음식이 8가지 이상이면 "혼자 다 드셨나요?"라고 물어봅니다. "몇 명이 드셨나요?" 버튼으로 바로 고칠 수 있고, 표에서 고친 값도 비율대로 유지됩니다. |
| 재분석 루프 | 수치가 비었거나 0g, 0kcal(물·블랙커피 등 예외 제외), 1g당 9.5kcal 초과, 칼로리와 탄단지 합이 맞지 않으면 이유를 붙여 다시 분석합니다. |
| AI 코치 | 오늘 기록과 목표를 보고 평가·개선점을 알려 주고 다음 식사를 추천합니다. 목표 계산기로 신체 정보를 넣었으면 체중 기준 단백질 최소량과 감량/증량 목표를 반영합니다. |
| 내일 식단 추천 | 하루 목표 칼로리 ±5%, 탄단지 비율(한국인 영양소 섭취기준 에너지적정비율), 개인 단백질 최소량, 식이섬유 25g 이상, 나트륨 2,300mg 이하, 당 20% 이하 등을 코드로 검증하고, 통과할 때까지 다시 짭니다. 진행 단계가 실시간으로 표시됩니다. |
| 메뉴 교체 | 추천 메뉴가 마음에 안 들면 끼니 단위로 바꿀 수 있습니다. 칼로리 ±10%를 지키고 하루 기준에 새 문제를 만들지 않는 메뉴만 받아들이며, 되돌리기도 됩니다. |
| 영양 문서 Q&A | 공식 문서(2025 한국인 영양소 섭취기준, 한국인을 위한 식생활지침)를 검색해 **관련 자료가 있을 때만** 출처와 함께 답합니다. 자료가 없으면 답변을 만들지 않고 "관련 자료가 없습니다"로 끝냅니다. 작성된 답변은 다른 Claude 모델이 평가하고, 통과하지 못하면 보여 주지 않습니다. |
| 트레이싱 | 요청마다 그래프 노드·LLM 호출별 걸린 시간, 토큰, 추정 비용을 기록합니다. 서버 로그에 JSON 한 줄로 남고, 화면의 검사 기록 아래에 "⏱ 4.2초 · LLM 2회 · 토큰 4,154 · 약 $0.0103"처럼 요약이 보입니다. 외부 서비스 키 없이 동작합니다. |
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
        P --> G1["parseGraph<br/>(분석 → 영양 DB → 검수)"]
        G1 -- search_food_db 도구 --> DB[("식약처 영양성분 DB<br/>data/foods.json")]
        C --> G2["nextMealGraph"]
        PL --> G3["planGraph · swapGraph"]
    end
    G1 & G2 & G3 -- 구조화 출력 --> CL["Claude API<br/>claude-sonnet-5-5"]
    G1 -- 도구 호출 --> CH["Claude API<br/>claude-haiku-5-5"]
```

### 멀티 에이전트: 음식 분석

음식 분석은 역할이 다른 에이전트들이 LangGraph 위에서 나눠 맡습니다 (`lib/parseGraph.ts`).

```mermaid
flowchart LR
    S((입력<br/>글·사진)) --> A["분석 에이전트<br/>Sonnet 5.5 · 사진 인식<br/>음식·중량·추정값·DB 검색어"]
    A --> N["영양 DB 에이전트<br/>Haiku 5.5 · 도구 호출<br/>search_food_db → submit_picks"]
    N <-. 검색 .-> DB[("식약처 DB<br/>22,743건")]
    N --> R{"검수<br/>(코드 규칙)"}
    R -- 통과 --> E((결과))
    R -- "누락·이상값 피드백<br/>(최대 2회)" --> A
```

| 역할 | 모델 | 하는 일 | 파일 |
| --- | --- | --- | --- |
| 분석 에이전트 | Sonnet 5.5 | 글·사진에서 음식, 단위, 먹은 중량을 정하고 영양값을 추정. DB 표기 검색어도 제안 | `lib/parseGraph.ts` analyze |
| 영양 DB 에이전트 | Haiku 5.5 | 미리 찾은 후보에서 고르고, 맞는 게 없으면 **검색어를 바꿔 직접 다시 검색**(최대 4턴). 고른 code는 실제로 본 후보 안에서만 인정 | `lib/agents/nutritionAgent.ts` |
| 검수 | 코드 | 누락 음식, 0g·0kcal, 1g당 칼로리 상한, 탄단지 합 불일치, 1인분 참고량 이탈을 찾아 분석 에이전트에게 돌려보냄 | `checkFoodItems` |
| 조율 | LangGraph | 노드 순서, 재시도 횟수, 상태(음식 목록·검색어·검수 결과) 전달 | `buildParseGraph` |

- **모델을 나눈 이유:** 사진 인식과 분량 판단은 어려워 Sonnet, 후보 고르기는 단순해서 Haiku(입력 단가 1/20)로 충분한지 평가로 확인했습니다. 아래 [평가](#평가)에서 DB 매칭 정확도는 같고 건당 비용은 29% 낮았습니다.
- **고정 파이프라인과 비교:** 예전 방식(코드가 한 번 검색 → Sonnet이 한 번 고름, `lib/grounding.ts`)은 `PARSE_GROUNDER=fixed`로 되돌릴 수 있습니다. 에이전트는 검색어가 부실할 때 스스로 다시 찾습니다(계란 → 계란빵·계란덮밥만 나오면 `달걀_삶은것`으로 재검색).
- AI 코치·내일 식단·메뉴 교체·다음 식사는 각자 맡은 그래프(에이전트)가 따로 있습니다.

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
| 음식 분석 | `lib/parseGraph.ts` | 2 | 누락 항목, 0g·0kcal, 1g당 칼로리 상한, 칼로리와 탄단지 합 불일치(주류·DB 값 예외), 식약처 1인분 참고량의 0.45~2.2배 밖 중량(직접 적은 중량 제외) |

### 음식 분석: 식약처 DB 근거 붙이기

```mermaid
flowchart LR
    A["분석 에이전트<br/>음식·단위·중량 + 추정 영양값<br/>+ DB 표기 검색어"] --> S["후보 검색 (코드)<br/>2글자 조각 유사도<br/>음식마다 6개"]
    S --> P["영양 DB 에이전트<br/>같은 음식·조리 상태만<br/>없으면 재검색 또는 빈 값"]
    P -- 고름 --> D["DB 100g당 값 × 중량<br/>source: db"]
    P -- 못 고름 --> AI["AI 추정값 유지<br/>source: ai"]
    D & AI --> C{"규칙 검증"}
```

- LLM은 **무엇을 얼마나 먹었는지**(항목·중량)를 판단하고, 숫자는 가능하면 DB에서 가져옵니다.
- 검색어는 분석 단계에서 DB 표기로 받습니다(계란 → `달걀_삶은것`, 공기밥 → `쌀밥`). 동의어 사전 없이 표기 차이를 메웁니다.
- 같은 이름의 자료가 조사 출처별로 여러 개이고 값이 2~3배 다를 때가 있어(쌀밥 120·166kcal/100g), 100g당 값을 평균해 하나로 합칩니다.
- **1인분 참고량:** 식약처 자료의 식품중량은 출처마다 뜻이 달라 가정식(D1) → 외식 재료량 기반(D4) → 산업체급식(D7) → 프랜차이즈 메뉴(D2) 순으로 씁니다(분석 기준 100g, 어린이 급식 분량은 제외). AI가 잡은 1인분 중량이 이 값의 0.45~2.2배를 벗어나면 다시 분석합니다.
- 업체 메뉴는 사용자가 업체명을 말했을 때만 우선합니다. 업체 자료에 빠진 성분(탄수화물·지방이 비어 있는 경우가 많음)은 AI 추정값을 씁니다.
| 내일 식단 | `lib/planGraph.ts` | 3 | 하루 칼로리 ±5%, 탄단지 비율(탄 50–65%·단 10–20%·지 15–30%), 단백질 최소(체중 1g/kg, 모르면 60g)·식이섬유·나트륨·당, 빠진 끼니, 끼니별 칼로리 배분 |
| 메뉴 교체 | `lib/swapGraph.ts` | 2 | 거절한 메뉴·중복 메뉴, 칼로리 ±10%, 교체로 새로 생긴 하루 기준 위반 |
| 다음 식사 | `lib/nextMealGraph.ts` | 2 | 거절한 메뉴, 오늘 남은 칼로리 대비 상한 |

### 영양 문서 Q&A (RAG)

```mermaid
flowchart LR
    Q((질문)) --> S["검색<br/>Haiku: 문서식 검색어<br/>Postgres: 조각 찾기"]
    DB[("Neon Postgres<br/>doc_chunks")] --> S
    S --> P{"관련 조각 고르기<br/>Haiku"}
    P -- 없음 --> N(("관련 자료가<br/>없습니다"))
    P -- 있음 --> A["답변 + 원문 인용<br/>Sonnet"]
    A --> C{"인용 확인(코드)<br/>+ 평가(Opus)"}
    C -- 통과 --> E(("답변과 출처"))
    C -- "미달 (1회 재작성)" --> A
    C -- 계속 미달 --> H(("답변 보류"))
```

- **임의 생성 방지:** 관련 조각이 없으면 답변 모델을 부르지 않습니다. 평가 모델은 통과 여부만 정하고 답변을 고치지 않습니다. 평가 호출이 실패해도 답변을 내보내지 않습니다.
- **임베딩 대신 검색어 풀어 쓰기:** Anthropic에는 임베딩 API가 없어 Claude 키만으로 돌도록, Haiku가 질문을 문서 표현으로 바꾸고("짜게 먹으면?" → "나트륨 섭취 줄이기") Postgres에서 2글자 조각이 겹치는 정도로 찾습니다. 점수는 후보를 추리는 데만 쓰고, 관련성은 Haiku가 내용을 읽고 정합니다. 문서가 수백 개로 늘면 pgvector 임베딩 검색을 고려하세요.
- **문서 넣기:** `scripts/extract-docs.mts`(PDF → `data/docs/*.json`, 원문과 대조 후 커밋) → `scripts/load-docs.mts`(JSON → Neon).
- **평가:** `scripts/eval-docs.mts`가 답해야 할 질문 7개와 자료가 없는 질문 6개를 실제 Claude로 확인합니다 (약 $0.15).
- **로컬 개발:** `DATABASE_URL`이 없으면 개발 서버가 메모리 Postgres(PGlite)에 문서를 넣어 씁니다. 배포 환경에서는 Neon이 필요합니다.

## 기술 스택

- **프론트엔드:** Next.js 16 (App Router), React 19, Tailwind CSS 4
- **AI:** LangChain JS (`@langchain/anthropic`), LangGraph JS, Claude `claude-sonnet-5-5`, zod 스키마 기반 구조화 출력
- **배포:** Vercel (서버리스 함수, `proxy.ts`로 선택적 Basic Auth)

### 트레이싱

`lib/trace.ts`가 요청 하나(또는 평가 케이스 하나) 동안의 실행을 기록합니다. `AsyncLocalStorage`로 요청마다 기록을 분리하므로 동시에 들어온 요청이 섞이지 않습니다.

- **노드:** 그래프에 넣는 노드 함수를 `tracedNode()`로 감싸 실행 시간과 실패 여부를 남깁니다.
- **LLM 호출:** `structuredModel()`이 응답의 `usage_metadata`에서 입력·출력·캐시 토큰을 읽고, claude-sonnet-5-5 단가($2 / $10 per 1M 토큰, 캐시 읽기 $0.10)로 비용을 추정합니다.
- **남는 곳:** API 라우트는 `traced()`로 감싸 서버 로그(`{"type":"trace",...}`, Vercel 로그에서 검색)와 응답의 `check.trace`·`trace`에 요약을 넣습니다. 실패한 요청도 어느 노드에서 실패했는지 남습니다. `TRACE_LOG=off`로 로그를 끌 수 있습니다.

```json
{"type":"trace","name":"parse:text","ms":3509,"llmCalls":2,"inputTokens":3611,"outputTokens":141,"costUsd":0.008632,"ok":true,
 "spans":[{"kind":"node","name":"analyze","at":9,"ms":2314},
          {"kind":"llm","name":"record_nutrition","at":11,"ms":2313,"usage":{"input":2269,"output":110,"cacheRead":0,"cacheWrite":0},"costUsd":0.005638},
          {"kind":"node","name":"ground","at":2324,"ms":1167},
          {"kind":"llm","name":"pick_food_db","at":2327,"ms":1164,"usage":{"input":1342,"output":31,"cacheRead":0,"cacheWrite":0},"costUsd":0.002994},
          {"kind":"node","name":"check","at":3494,"ms":1}]}
```

## 폴더 구조

```
app/
  page.tsx              기록·통계 탭 화면
  api/parse/            음식 분석 (글·사진)
  api/label/            포장 라벨 읽기 (사진)
  api/coach/            AI 코치, next/ 다음 식사 추천·교체
  api/ask/              영양 문서 Q&A
  api/plan/             내일 식단 (NDJSON 스트림), swap/ 메뉴 교체
components/             카드·표·입력 컴포넌트, useCachedAi 훅
lib/
  *Graph.ts             LangGraph 그래프와 검증 규칙
  agents/nutritionAgent.ts  영양 DB 에이전트 (검색 도구 호출 루프)
  docs/                 영양 문서 Q&A: 그래프(askGraph), 저장·검색(db), 스키마
  grounding.ts          DB 항목 고르기 공용 규칙, 고정 파이프라인
  llm.ts                Claude 모델(Sonnet·Haiku) + 구조화 출력·도구 호출 헬퍼 (토큰 기록, 테스트용 고정 응답)
  trace.ts              트레이싱: 노드·LLM 호출별 시간·토큰·비용 기록 (traceFormat.ts는 화면용 문구)
  voice.ts              음성 입력 결과 다듬기
  schema.ts             zod 스키마, 영양 합계 계산
  storage.ts            브라우저 저장소 (날짜별 기록·캐시)
  foodDb.ts             식약처 DB 로드·후보 검색·중량 환산·1인분 참고량
  recent.ts             자주 먹은 음식
  goal.ts               목표 칼로리 계산 (KDRIs 에너지필요추정량·에너지적정비율)
  eval/metrics.ts       평가 채점 (짝짓기·오차·요약)
  eval/photo.ts         사진 평가 채점 (한 상 합계·인원)
  eval/cost.ts          평가용 트레이스 실행과 시간(p50·p95)·토큰·비용 통계
data/foods.json         식약처 식품영양성분 DB (scripts/build-food-db.mts 로 생성)
data/foods-world.json   일본·미국·대만 공공 영양 DB (scripts/build-world-food-db.mts 로 생성)
scripts/                검증 규칙·그래프 테스트, eval-parse.mts·eval-photo.mts 평가 실행
eval/                   평가 세트(cases.json)·결과·리포트, photo/ 사진 평가 안내 (데이터는 로컬)
proxy.ts                SITE_PASSWORD 가 있으면 Basic Auth
.github/workflows/ci.yml  PR마다 타입·린트·테스트·빌드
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
| `DATABASE_URL` | 문서 Q&A 배포 시 | 문서 DB(Neon) 주소. 관리자 주소로 `scripts/load-docs.mts`를 한 번 실행한 뒤 `GRANT SELECT ON doc_chunks TO diet_app`, 배포에는 읽기만 되는 `diet_app` 주소를 넣음 |
| `SITE_PASSWORD` | 아니오 | 설정하면 사이트 전체에 Basic Auth (아이디는 아무거나) |
| `PUBLIC_ACCESS` | 아니오 | `on`이면 `SITE_PASSWORD`가 있어도 비밀번호 없이 공개 |
| `USAGE_DATABASE_URL` | 배포 시 | 하루 사용 한도 저장소. `ADMIN_DATABASE_URL=... npx tsx scripts/setup-limit.mts`로 만듦. Vercel에서 없으면 AI 기능이 멈춤 |
| `DAILY_REQUEST_LIMIT` | 아니오 | 방문자 한 명이 하루에 쓸 수 있는 AI 횟수 (기본 30) |
| `DAILY_COST_LIMIT_USD` | 아니오 | 사이트 전체 하루 AI 비용 상한 (기본 1) |
| `PARSE_GROUNDER` | 아니오 | `fixed`면 영양 DB 에이전트 대신 고정 파이프라인 사용 |
| `TRACE_LOG` | 아니오 | `off`면 서버 로그에 트레이스를 남기지 않음 |

## 테스트

```bash
npm test   # API 키 없이 도는 테스트 전부 (scripts/run-tests.mts)
```

| 종류 | 파일 | 내용 |
| --- | --- | --- |
| 그래프 분기 | `test-graphs-offline.mts` | Claude 대신 **고정 응답**을 넣어 재분석·재생성 분기, 최대 시도 후 종료, 피드백 전달, DB 근거 계산, 인원 제한을 확인 (9개 시나리오) |
| 에이전트 | `test-agent.mts` | 영양 DB 에이전트: 바로 제출, 재검색 후 제출, 지어낸 code 거부, 글로만 답할 때, 턴 제한, 잘못된 제출 형식 재시도, 그래프에 꽂았을 때 (7개 시나리오) |
| 문서 Q&A | `test-docs.mts` | 메모리 Postgres로 검색·적재, 자료가 없으면 답변 LLM을 부르지 않는지, 지어낸 인용 거부, 평가 미달 시 재작성·보류 |
| 트레이싱 | `test-trace.mts` | 노드·LLM 호출 기록 순서(재분석 포함), 토큰 합계와 비용 계산, 동시 요청 분리, 실패해도 트레이스가 남는지, 평가 통계(백분위) |
| 단위 | `test-water` `test-goal` `test-photo-eval` `test-eval-metrics` `test-draft` `test-portion-recent` `test-voice` | 물 목표·마신 양·라벨 검사, 목표 칼로리·개인 목표, 사진 평가 채점, 평가 채점, 편집 표, 분량 환산, 음성 입력 다듬기 |
| 출력 확인 | `test-food-check` `test-swap-check` `test-next-check` | 검사 규칙 결과를 출력 |

고정 응답은 `lib/llm.ts`의 `setFakeLLM()`으로 넣습니다. 응답도 실제와 같은 zod 스키마로 검증하므로 스키마가 바뀌면 테스트가 깨집니다.

GitHub Actions(`.github/workflows/ci.yml`)가 PR과 main 푸시마다 타입 검사 → 린트 → `npm test` → 빌드를 돌립니다. API 키가 필요 없어 비용이 들지 않습니다.

실제 Claude를 부르는 통합 테스트와 평가는 직접 실행합니다 (토큰 사용).

```bash
npx tsx --env-file=.env.local scripts/test-parse-loop.mts
npx tsx --env-file=.env.local scripts/test-ground.mts   # 식약처 DB 매칭 결과 확인
npx tsx --env-file=.env.local scripts/test-plan-loop.mts
```

## 평가

음식 분석 정확도를 숫자로 재는 평가 세트가 있습니다 (`eval/cases.json`, 41건·52개 항목). 정답은 **식약처 DB의 100g당 값 × 정답 중량**이고, 같은 입력을 *AI 추정만(DB 단계 생략)*, *고정 파이프라인*, *영양 DB 에이전트(현재 앱)* 등 여러 방식으로 돌려 비교합니다.

| 지표 (전체 52개 항목) | AI 추정만 | 고정 파이프라인 | **DB 에이전트 (앱 기본)** |
| --- | ---: | ---: | ---: |
| 칼로리 평균 오차 (MAPE) | 19.5% | 1.1% | 1.7% |
| ±10% 이내 | 36.5% | 94.2% | 90.4% |
| ±20% 이내 | 69.2% | 98.1% | 98.1% |
| 단백질 평균 오차 | 2.7g | 0.2g | 0.2g |
| DB 매칭 정확도 | - | 100% | 100% |
| 응답 시간 평균 / p95 | 2.8s / 5.3s | 4.2s / 6.7s | 4.0s / 7.8s |
| LLM 호출 (건당) | 1회 | 2회 (Sonnet 2) | 2회 (Sonnet 1 + Haiku 1) |
| 비용 (건당) | $0.0072 | $0.0104 | **$0.0074** |

- **DB 근거의 효과:** 칼로리 오차가 19.5% → 1~2%로 줄어듭니다.
- **고정 파이프라인 → 에이전트:** DB 매칭 정확도는 같고 건당 비용이 29% 낮습니다. 오차가 조금 오른 건 "찐고구마"에 평가가 함께 인정하는 다른 항목(고구마_찐고구마)을 고른 것과, 분석 단계의 중량 추정 흔들림(식빵 70g → 80g) 때문입니다.
- **검색이 어려운 상황 (검색어 없이 음식 이름만):** 고정 파이프라인은 닭가슴살 2건을 못 찾아 AI 값으로 남겼고(DB 근거 96.2%), 에이전트는 스스로 4번 다시 검색해 1건을 더 찾았습니다(98.1%). 전체 표는 [`eval/REPORT.md`](eval/REPORT.md).
- 시간·토큰·비용은 트레이스에서 잰 값이고, 케이스별 노드·LLM·도구 호출 기록은 `eval/results/*.json`의 `spans`에 있습니다.

- **A세트(26건)** 는 "김치찌개 400g"처럼 중량을 주고 *음식을 맞게 찾고 계산하는지* 를, **B세트(15건)** 는 "라면1"처럼 일상 표현으로 *분량 추정* 까지 봅니다.
- 평가로 찾은 버그: "라면1"을 건면 중량(120g)으로 잡고 조리된 라면의 100g당 값을 곱해 **78% 과소 계산** → "조리 후 먹는 상태 중량" 규칙을 추가해 해결 (B세트 MAPE 9.6% → 2.1%).
- 회귀 확인: DB 후보 고르기 규칙을 넓혔을 때(장조림·취나물을 매칭하려고) "미역국 → 미역국_소고기" 오매칭이 생겨 MAPE가 3.9%로 올라간 것을 평가로 잡고, "이름이 정확히 같은 항목 → 기본 항목 → 가장 흔한 항목" 순서로 고쳐 되돌렸습니다. 이후 "닭가슴살 → 닭고기_구운것(통닭)" 오매칭도 잡아 "사용자가 말한 부위·종류 우선" 규칙을 더했습니다.
- **해석 주의:** 정답이 앱이 쓰는 DB와 같은 출처라서, DB 근거 방식의 낮은 오차는 "맞는 항목을 찾아 바르게 계산한다"는 뜻이지 실제 음식의 칼로리 정확도를 보장하는 것은 아닙니다. AI 추정만 방식의 19% 오차는 LLM 값이 공식 DB와 얼마나 다른지를 보여 줍니다. B세트의 정답 중량은 일반적인 1회 분량 참고값이며, 일부(밥 1공기 210g, 라면 1봉지 550g)는 프롬프트 예시와 같아 분량 추정이 실제보다 좋게 나올 수 있습니다.
- 실행하면 `eval/results/*.json`(케이스별 결과)과 `eval/REPORT.md`(표와 오차 큰 항목)가 갱신됩니다.

```bash
npx tsx --env-file=.env.local scripts/eval-parse.mts                       # 고정·에이전트·AI만 (약 $1)
npx tsx --env-file=.env.local scripts/eval-parse.mts --mode agent,agent-noq  # 방식 골라서
npx tsx --env-file=.env.local scripts/eval-parse.mts --mode db --set B --limit 5
```

### 사진 평가

사진 입력은 주방 저울로 잰 실제 중량을 정답으로 따로 평가합니다 (`scripts/eval-photo.mts`). 한 상 칼로리 오차, 음식별 오차, 놓친·더 잡은 음식, DB 매칭 정확도, 상차림 인원 정확도를 봅니다. 사진·정답은 저작권과 개인정보 때문에 저장소에 올리지 않고 로컬 폴더에만 둡니다. 찍는 법과 정답 형식은 [`eval/photo/README.md`](eval/photo/README.md)에 있습니다.

```bash
npx tsx scripts/eval-photo.mts --dir eval/photo/self --init                 # 사진마다 빈 정답 만들기
npx tsx --env-file=.env.local scripts/eval-photo.mts --dir eval/photo/self  # 평가 실행
```

## 데이터 출처

식품의약품안전처 「전국통합식품영양성분정보 표준데이터」 — 음식(15100070), 원재료성식품(15100065), 공공데이터포털 data.go.kr. 다시 받으려면 `npx tsx scripts/build-food-db.mts`.

외국 음식은 식약처 DB에 같은 음식이 없을 때만 아래 공공 DB(10,031건)에서 찾습니다. 음식 이름은 원문 그대로 두고 현지어·영어로 검색합니다. 값을 쓴 음식에는 화면에 출처를 표시하고, 기관이 요구한 표기 전문은 앱의 [데이터 출처](https://diet-tracker-khaki-phi.vercel.app/sources) 화면과 [`data/DATA_LICENSES.md`](data/DATA_LICENSES.md)에 있습니다. 다시 받으려면 `npx tsx scripts/build-world-food-db.mts`.

| 나라 | 자료 | 건수 | 이용 조건 |
| --- | --- | ---: | --- |
| 일본 | 문부과학성 日本食品標準成分表（八訂）増補2023年 | 2,538 | 출처를 밝히면 자유 이용 |
| 미국 | USDA FoodData Central, FNDDS 2021-2023 | 5,280 | CC0 1.0 |
| 대만 | 衛生福利部食品藥物管理署 食品營養成分資料集 | 2,213 | 정부자료개방 라이선스 1.0 (출처 표기 의무) |

목표 칼로리 계산은 「한국인 영양소 섭취기준」(보건복지부·한국영양학회)을 따릅니다.

- 에너지필요추정량 산출식: EER = α + β×연령 + PA×(γ×체중kg + δ×신장m), 성인 19세 이상. 2020 기준에서 채택한 IOM 공식의 상수·계수를 씁니다 (남 662 / −9.53 / 15.91 / 539.6, 여 354 / −6.91 / 9.36 / 726). 신체활동 계수는 남 1.0 / 1.11 / 1.25 / 1.48, 여 1.0 / 1.12 / 1.27 / 1.45입니다. 출처: 「2020 한국인 에너지필요추정량 설정 및 앞으로의 과제」, *J Nutr Health* 2021;54(6):573, Table 1·2 ([doi:10.4163/jnh.2021.54.6.573](https://doi.org/10.4163/jnh.2021.54.6.573)).
- 에너지적정비율(2025 개정): 탄수화물 50–65%, 단백질 10–20%, 지방 15–30%.

영양 문서 Q&A의 자료: 「2025 한국인 영양소 섭취기준」 개정 보도자료(보건복지부, 2025.12.31., [KDI 경제정보센터](https://eiec.kdi.re.kr/policy/materialView.do?num=275543)), 「한국인을 위한 식생활지침」 보도자료(보건복지부·농림축산식품부·식품의약품안전처, 2021.4.14., [농림축산식품부](https://www.mafra.go.kr/bbs/mafra/68/326885/artclView.do), 공공누리 출처표시).

## 한계와 로드맵

DB에 맞는 음식이 있으면 영양값은 DB 기준이지만, **중량(g)은 여전히 LLM 추정**이라 양 판단이 틀리면 값도 틀립니다. DB에 없는 음식은 AI 추정값이며 `AI` 배지로 표시됩니다. 가공식품(5만여 건)은 아직 넣지 않았습니다. 사진의 상차림 인원 추정은 실행마다 3~4명처럼 달라질 수 있어 화면에서 고치게 했습니다. 기록은 브라우저에만 저장됩니다.

- [x] **공공 영양 DB 근거:** 식약처 식품영양성분 DB를 검색해 매칭하고, 숫자는 DB에서 계산
- [ ] **가공식품 DB:** 바코드·제품명으로 가공식품 매칭
- [x] **평가 세트:** 정답이 있는 음식 데이터로 칼로리 오차율·매칭 정확도 측정 (`scripts/eval-parse.mts`)
- [x] **사진 평가 틀:** 실제 중량 정답으로 사진 입력을 채점하는 스크립트 (`scripts/eval-photo.mts`)
- [ ] **평가 확대·자동화:** 직접 찍은 사진 세트 수집, CI 자동 실행 (AI Hub 데이터는 해외 API 전송 불가 답변을 받아 제외)
- [ ] **서버 저장소와 로그인:** 여러 기기 동기화
- [x] **트레이싱:** 노드·LLM 호출별 시간·토큰·추정 비용 기록 (서버 로그, 화면, 평가 리포트)
- [x] **운영 보호:** 방문자별 하루 횟수, 사이트 전체 하루 LLM 비용 상한 (`lib/limit.ts`)
