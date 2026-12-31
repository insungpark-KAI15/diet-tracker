# 데이터 출처와 이용 조건

이 폴더의 자료는 각 기관의 공공데이터를 가공한 것입니다. 앱 코드와 이용 조건이 다르며, 다시 배포할 때도 아래 표기를 함께 남겨야 합니다. 어느 기관도 이 앱을 보증하거나 추천하지 않습니다.

## foods.json — 한국

식품의약품안전처 「전국통합식품영양성분정보 표준데이터」 음식(15100070), 원재료성식품(15100065). 공공데이터포털 https://www.data.go.kr

> 식품영양성분 데이터베이스 / Korean Food Composition Database system(K-FCDB)

## foods-processed.tsv.gz — 한국 가공식품

식품의약품안전처 식품영양성분 데이터베이스 「가공식품 DB」 2026-12-24 파일(343,836건). https://various.foodsafetykorea.go.kr/nutrient/

> 식품영양성분 데이터베이스
>
> Korean Food Composition Database system(K-FCDB)

기관 안내: "영양성분DB 활용 시 반드시 데이터 출처를 표기해 주시기 바랍니다."

가공 내용(`scripts/build-processed-food-db.py`): 이름·업체·종류·100g(100ml)당 열량과 6개 성분·포장 중량만 골랐습니다. 이름과 업체가 같은 제품은 합쳐 중앙값을 쓰고, 성분과 열량이 맞지 않거나 음료 한 병 값을 100ml 칸에 적은 것으로 보이는 자료는 뺐습니다. 업체 이름에서 "주식회사"·공장 이름을 뺐습니다.

## supplements.tsv.gz — 한국 건강기능식품

식품의약품안전처 식품영양성분 데이터베이스 「건강기능식품 DB」 2026-12-24 파일(7,952건). https://various.foodsafetykorea.go.kr/nutrient/

> 식품영양성분 데이터베이스
>
> Korean Food Composition Database system(K-FCDB)

가공 내용(`scripts/build-supplement-db.py`): 모든 값을 1회분(1정·2캡슐·1포) 기준으로 맞췄습니다. 원자료의 100g(100000mg) 표기는 자리만 채운 것으로 보고 1회분 값으로 읽었고, 하루치로 적은 값은 1회분으로 나눴습니다. 이름과 업체가 같은 제품은 합쳤고, 무게와 열량이 맞지 않는 자료는 뺐습니다.

## foods-world.json — 일본·미국·대만

가공 내용: 열량·단백질·지방·탄수화물·당류·식이섬유·나트륨만 골라 100g당 값으로 옮기고 소수 둘째 자리로 반올림했습니다. 이름은 원문 그대로입니다. 열량이 없는 항목, 미국의 분유·이유식은 뺐습니다. 일본 표의 추정값 괄호는 떼고, 미량(Tr)은 0으로 적었습니다.

### 일본 (code `JP-`)

> 日本食品標準成分表（八訂）増補2023年から引用

文部科学省. 2026-03-27 갱신 파일. 기관 안내: 자유롭게 이용할 수 있고, 앱 등에 2차 이용할 때는 출처를 적을 것. https://www.mext.go.jp/a_menu/syokuhinseibun/

### 미국 (code `US-`)

> U.S. Department of Agriculture, Agricultural Research Service. FoodData Central. fdc.nal.usda.gov.

Survey Foods (FNDDS 2021-2023), 2024-10-31. CC0 1.0. https://fdc.nal.usda.gov/

### 대만 (code `TW-`)

> 衛生福利部食品藥物管理署 2026 食品營養成分資料集
>
> 此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。
>
> 政府資料開放授權條款：https://data.gov.tw/license

2026-10-05 파일. https://data.gov.tw/dataset/8543

이 표기를 빠뜨리면 이용 허락이 처음부터 없던 것으로 봅니다(라이선스 제3조 제2항).
