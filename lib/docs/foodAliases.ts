// 평소 부르는 이름 → DB 항목. 넓은 이름은 흔히 먹는 종류 몇 가지로 풀어 줍니다.
// 식약처 음식·원재료 DB에 없는 것(탄산음료·과자·두부 등)만 해외 공공 DB 항목을 씁니다.
// 비슷하지만 다른 음식으로 대신하지 않습니다. (일본 소주는 도수가 두 배라 한국 소주로 쓰지 않음)
import type { Origin } from "../foodOrigins";

/** 문자열은 식약처 DB 이름, 객체는 해외 DB 항목(name은 원문)과 화면에 보일 한국어 이름. canMl은 흔한 한 캔 용량 */
export type AliasTarget = string | { origin: Origin; name: string; label: string; canMl?: number };

const us = (label: string, name: string): AliasTarget => ({ origin: "US", name, label });
const jp = (label: string, name: string): AliasTarget => ({ origin: "JP", name, label });
/** 캔 음료: 100g당 값만으로는 적어 보여 한 캔 값도 보여 줌 */
const can = (canMl: number, origin: Origin, label: string, name: string): AliasTarget => ({ origin, name, label, canMl });

const cola = can(355, "US", "콜라", "Soft drink, cola");
const dietCola = can(355, "US", "제로콜라", "Soft drink, cola, diet");
const cider = can(355, "JP", "사이다", "＜その他＞　（炭酸飲料類）　サイダー");
const fruitSoda = can(355, "US", "과일맛 탄산음료", "Soft drink, fruit flavored, caffeine free");
const water = us("물", "Water, NFS");
const redWine = us("레드와인", "Wine, red");
const whiteWine = us("화이트와인", "Wine, white");
const chips = us("감자칩", "Potato chips, NFS");
const cookie = us("쿠키", "Cookie, NFS");
const tofu = jp("두부", "だいず　［豆腐・油揚げ類］　木綿豆腐");
const softTofu = jp("연두부", "だいず　［豆腐・油揚げ類］　絹ごし豆腐");
const yogurt = us("요거트", "Yogurt, NFS");
const greekYogurt = us("그릭요거트(플레인)", "Yogurt, Greek, whole milk, plain");
const cheddar = us("체다치즈", "Cheese, Cheddar");
const mozzarella = us("모차렐라치즈", "Cheese, Mozzarella, NFS");
const cannedTuna = us("참치캔", "Fish, tuna, canned");
const sports = us("이온음료", "Sports drink, NFS");
const energy = can(250, "US", "에너지드링크", "Energy Drink");
const orangeJuice = us("오렌지주스(100%)", "Orange juice, 100%, NFS");
const appleJuice = us("사과주스(100%)", "Apple juice, 100%");
const milkChocolate = us("초콜릿", "Chocolate candy");
const darkChocolate = us("다크초콜릿", "Dark chocolate candy");
const oatmeal = us("오트밀(물에 끓인 것)", "Oatmeal, regular or quick, made with water, no added fat");
const proteinShake = us("단백질 음료", "Nutritional drink or shake, high protein, ready-to-drink, NFS");
const nutritionBar = us("영양바", "Nutrition bar or meal replacement bar, NFS");
const soyMilk = us("두유(가당)", "Soy milk, sweetened");
const plainSoyMilk = us("두유(무가당)", "Soy milk, unsweetened");

/** 키는 normalize()를 거친 모양(띄어쓰기 없음) */
export const ALIASES: Record<string, AliasTarget[]> = {
  // 밥·떡·빵·면
  밥: ["쌀밥", "현미밥", "잡곡밥"],
  떡: ["가래떡", "시루떡", "찹쌀떡"],
  빵: ["식빵", "모닝빵"],
  파스타: ["스파게티"],
  돈까스: ["돈가스"],
  죽: ["흰죽", "채소죽"],
  흰쌀밥: ["쌀밥"],
  공기밥: ["쌀밥"],
  쌀: ["멥쌀_백미_생것", "멥쌀_현미_생것"],
  현미: ["멥쌀_현미_생것"],
  카레: ["카레라이스"],
  밀가루: ["밀_중력밀가루_분말화한것"],
  크루아상: [us("크루아상", "Croissant")],
  크로와상: [us("크루아상", "Croissant")],
  와플: [us("와플", "Waffle, plain")],
  초밥: ["초밥_모듬"],
  // 김치·반찬·장
  김치: ["배추김치", "깍두기", "총각김치", "파김치", "백김치"],
  김: ["김구이_조미김"],
  미역: [jp("미역(생것)", "わかめ　原藻　生")],
  무: ["무_조선무_뿌리_생것"],
  고추: ["고추_풋고추_생것", "고추_빨간색_생것"],
  호박: ["호박_애호박_생것", "호박_단호박_찐것"],
  버섯: ["버섯구이", "느타리버섯_생것"],
  숙주: ["숙주나물"],
  식용유: ["콩기름"],
  마늘: ["마늘_구근_생것"],
  양파: ["양파_생것"],
  // 고기·달걀
  계란: ["달걀_생것"],
  달걀: ["달걀_생것"],
  특란: ["달걀_생것"],
  삶은계란: ["달걀_삶은것"],
  삶은달걀: ["달걀_삶은것"],
  닭고기: ["닭고기_구운것", "닭고기_가슴(껍질 제거)_삶은것"],
  닭가슴살: ["닭고기_가슴(껍질 제거)_구운것(팬)"], // 음식 분석의 기본값과 같게
  삶은닭가슴살: ["닭고기_가슴(껍질 제거)_삶은것"],
  치킨: ["닭튀김"],
  돼지고기: ["돼지고기_등심_구운것(팬)", "돼지고기_뒷다리_구운것(팬)", "삼겹살구이"],
  삼겹살: ["삼겹살구이"],
  보쌈: ["제육(돼지고기 수육)"],
  수육: ["제육(돼지고기 수육)"],
  소고기: ["소고기_한우_등심_구운것(팬)", "소고기_한우_양지_삶은것"],
  쇠고기: ["소고기_한우_등심_구운것(팬)", "소고기_한우_양지_삶은것"],
  곱창: ["소곱창 구이", "곱창볶음_돼지고기"],
  불고기: ["소불고기", "돼지불고기_간장"],
  갈비: ["갈비구이_소고기", "돼지갈비구이"],
  계란프라이: ["달걀후라이"],
  계란후라이: ["달걀후라이"],
  육포: [us("소고기 육포", "Beef jerky")],
  햄: [us("햄", "Ham")],
  소시지: [us("소시지", "Sausage, NFS")],
  // 생선·해물
  갈치: ["갈치구이"],
  조기: ["조기구이"],
  꽃게: ["꽃게찜"],
  조개: ["바지락_육_생것_대표_평균"],
  바지락: ["바지락_육_생것_대표_평균"],
  연어: ["연어구이", "연어류_연어_육_훈제_대표_평균"],
  고등어: ["고등어구이", "고등어조림"],
  참치: ["참치구이", cannedTuna],
  참치캔: [cannedTuna],
  참치통조림: [cannedTuna],
  새우: ["새우구이", "새우튀김"],
  어묵: ["어묵볶음", "어묵탕"],
  오뎅: ["어묵볶음", "어묵탕"],
  // 콩·유제품
  두부: [tofu, softTofu],
  연두부: [softTofu],
  순두부: [softTofu],
  두유: [soyMilk, plainSoyMilk],
  치즈: [cheddar, mozzarella],
  체다치즈: [cheddar],
  모짜렐라치즈: [mozzarella],
  모차렐라치즈: [mozzarella],
  요거트: [yogurt, greekYogurt],
  요구르트: [yogurt, greekYogurt],
  그릭요거트: [greekYogurt],
  버터: [us("버터", "Butter, NFS")],
  마요네즈: [us("마요네즈", "Mayonnaise, regular")],
  케첩: [us("케첩", "Ketchup")],
  // 과일
  귤: ["귤_온주밀감_생것"],
  포도: ["포도_캠벨얼리_생것"],
  감: ["감_단감_생것", "감_연시_생것"],
  오렌지: ["오렌지_생것"],
  // 간식
  과자: [chips, cookie],
  감자칩: [chips],
  사탕: [us("사탕", "Candy, non chocolate, other, NFS")],
  부리토: [us("부리토", "Burrito, NFS")],
  푸딩: [us("푸딩", "Pudding, flavors other than chocolate, NFS")],
  티라미수: [us("티라미수", "Tiramisu")],
  땅콩버터: [us("땅콩버터", "Peanut butter")],
  쿠키: [cookie],
  팝콘: [us("팝콘", "Popcorn, NFS")],
  초콜릿: [milkChocolate, darkChocolate],
  초콜렛: [milkChocolate, darkChocolate],
  다크초콜릿: [darkChocolate],
  오트밀: [oatmeal],
  귀리: ["귀리밥"],
  단백질바: [nutritionBar],
  프로틴바: [nutritionBar],
  // 음료·술
  커피: ["커피_아메리카노", "커피_카페라떼", "커피_카페모카"],
  콜라: [cola, dietCola],
  코카콜라: [cola, dietCola],
  코크: [cola, dietCola],
  펩시: [cola, dietCola],
  펩시콜라: [cola, dietCola],
  제로콜라: [dietCola],
  콜라제로: [dietCola],
  코카콜라제로: [dietCola],
  제로코크: [dietCola],
  펩시제로: [dietCola],
  다이어트콜라: [dietCola],
  // 일본 사이다 자료에는 당류 값이 없어, 당류가 있는 비슷한 음료를 제 이름으로 함께 보여 줌
  사이다: [cider, fruitSoda],
  칠성사이다: [cider, fruitSoda],
  스프라이트: [cider, fruitSoda],
  환타: [fruitSoda],
  탄산음료: [cola, cider, fruitSoda],
  주스: ["과ㆍ채주스", orangeJuice, appleJuice],
  쥬스: ["과ㆍ채주스", orangeJuice, appleJuice],
  오렌지주스: [orangeJuice],
  사과주스: [appleJuice],
  물: [water],
  생수: [water],
  탄산수: [us("탄산수", "Water, carbonated, plain")],
  아몬드우유: [us("아몬드 음료", "Almond milk, NFS")],
  핫초코: [us("핫초코", "Hot chocolate / cocoa, NFS")],
  버블티: ["밀크티_흑당", "밀크티_타로"],
  스무디: [us("과일 스무디", "Fruit smoothie, NFS")],
  이온음료: [sports],
  스포츠음료: [sports],
  포카리스웨트: [sports],
  게토레이: [sports],
  에너지드링크: [energy],
  에너지음료: [energy],
  단백질음료: [proteinShake],
  단백질쉐이크: [proteinShake],
  프로틴쉐이크: [proteinShake],
  맥주: [can(355, "US", "맥주", "Beer")],
  와인: [redWine, whiteWine],
  레드와인: [redWine],
  화이트와인: [whiteWine],
};
