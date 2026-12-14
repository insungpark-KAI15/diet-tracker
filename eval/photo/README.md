# 사진 분석 평가 세트

사진을 넣었을 때 음식 인식, 중량, 칼로리, 상차림 인원 추정이 얼마나 맞는지 잽니다.
글 입력 평가(`eval/cases.json`)와 달리 **정답 중량을 주방 저울로 직접 잰 사진**을 씁니다.

> 사진·정답·결과는 이 폴더 아래 하위 폴더(예: `eval/photo/self/`)에만 두며 git에 올리지 않습니다 (`.gitignore`).
> 저장소에는 이 안내와 `example.cases.json`만 있습니다. 공개는 리포트의 **요약 수치**만 합니다.

## 1. 사진 찍기

1. 그릇 무게를 먼저 재 두고(또는 저울 영점), 음식을 담은 뒤 음식마다 무게를 잽니다.
2. 먹기 전에 위에서 45° 정도로 한 상 전체가 나오게 찍습니다. 저울·메모는 사진에 안 나오게 합니다.
3. 포장 식품은 영양성분표의 칼로리를 적어 두면 가장 정확한 정답이 됩니다.
4. 여러 명 상차림이면 실제 인원을 적어 둡니다 (인원 추정 평가).

처음에는 10~20장이면 충분합니다. 한식 백반, 면, 분식, 배달, 편의점처럼 종류를 섞어 주세요.

## 2. 정답 적기

```bash
# 사진을 eval/photo/self/ 에 넣고 빈 정답 파일 만들기 (HEIC도 됨)
npx tsx scripts/eval-photo.mts --dir eval/photo/self --init
```

`eval/photo/self/cases.json`의 `expect`를 채웁니다. 형식은 `example.cases.json` 참고.

| 필드 | 필수 | 설명 |
| --- | --- | --- |
| `token` | 예 | 음식 이름. 분석 결과 이름과 짝지을 때 씀 |
| `aliases` | 아니오 | 다른 이름 (`공기밥`, `계란말이` 등) |
| `grams` | 예 | 실제 중량 (그릇 제외) |
| `food` | 둘 중 하나 | 정답 식약처 DB 항목 이름 → 칼로리 = DB 100g당 값 × 중량, DB 매칭 정확도에도 씀 |
| `calories` | 둘 중 하나 | 직접 아는 칼로리 (영양성분표). `food`보다 우선 |
| `accept` | 아니오 | 같은 음식의 다른 DB 이름 |
| `protein_g` | 아니오 | 직접 아는 단백질 |
| `people` | 아니오 | 실제 인원 |
| `source` | 예 | `self`(직접 찍음). `aihub`가 있으면 실행하지 않음 |

정답이 비어 있는(이름 없음·0g) 케이스는 건너뜁니다.

## 3. 실행

```bash
npx tsx --env-file=.env.local scripts/eval-photo.mts --dir eval/photo/self            # DB 근거 vs AI 추정만
npx tsx --env-file=.env.local scripts/eval-photo.mts --dir eval/photo/self --mode db --limit 3
```

결과는 `eval/photo/self/results/*.json`, `eval/photo/self/REPORT.md`에 저장됩니다.
사진은 앱과 같게 긴 변 1280px JPEG로 줄여 보냅니다 (macOS `sips`).

지표: 한 상 칼로리 오차(초과 인식 항목 포함), 음식별 칼로리·중량 오차, 누락/초과 음식, DB 매칭 정확도, 인원 정확도.

## AI Hub 데이터

AI Hub 데이터는 이 평가에 쓸 수 없습니다. AI Hub 답변(2026-12): 데이터 학습·평가는 승인받은 신청자의 국내 로컬 환경에서만 해야 하고, Claude 같은 해외 API에 입력하는 것은 국외 반출·제3자 제공이라 저장·학습 여부와 관계없이 불가하며 예외 승인 절차도 없습니다. 재가공 데이터(추출한 중량·칼로리 표 등)도 외부 공개·배포가 금지됩니다.
그래서 `source: "aihub"` 케이스가 하나라도 있으면 스크립트가 실행을 거부합니다.
