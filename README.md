# AI 식단 트래커

먹은 음식을 글이나 사진으로 기록하면 AI가 영양 성분을 분석하고, 오늘 남은 목표에 맞춰 다음 식사와 내일 식단을 추천하는 웹 앱입니다.

LLM 출력을 그대로 믿지 않는 것이 이 프로젝트의 핵심입니다. 모든 AI 기능은 **LangGraph로 "생성 → 규칙 검증 → 문제가 있으면 이유를 알려 주고 재생성"** 루프를 돌고, 검증 과정을 화면에 그대로 보여 줍니다.

**배포:** https://diet-tracker-khaki-phi.vercel.app

## 주요 기능

| 기능 | 설명 |
| --- | --- |
| 음식 분석 | "김치찌개 1인분, 밥 한 공기"처럼 쓰거나 사진을 올리면 음식별 중량·칼로리·탄단지·식이섬유·나트륨·당을 추출합니다. 결과는 저장 전에 표에서 직접 고칠 수 있습니다. |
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
| 음식 분석 | `lib/parseGraph.ts` | 2 | 누락 항목, 0g·0kcal, 1g당 칼로리 상한, 칼로리와 탄단지 합 불일치(주류 예외) |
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
scripts/                검증 규칙·그래프 테스트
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

# 그래프 루프 통합 테스트 (ANTHROPIC_API_KEY 필요, 토큰 사용)
npx tsx scripts/test-parse-loop.mts
npx tsx scripts/test-plan-loop.mts
```

## 한계와 로드맵

현재 영양 수치는 LLM의 추정치이고, 코드 검증은 "말이 안 되는 숫자"를 걸러 낼 뿐 정확도를 보장하지는 않습니다. 기록은 브라우저에만 저장됩니다.

- [ ] **공공 영양 DB 근거:** 식약처 식품영양성분 DB를 검색해 매칭하고, LLM은 항목·분량만 판단하게 하기 (RAG)
- [ ] **평가 세트:** 정답이 있는 음식 데이터로 칼로리 오차율·매칭 정확도를 측정하고 CI에서 자동 실행
- [ ] **서버 저장소와 로그인:** 여러 기기 동기화
- [ ] **운영 보호:** 사용자별 요청 제한, LLM 비용 상한, 호출별 토큰·지연 기록
