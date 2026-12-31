"""식약처 가공식품 DB 엑셀 → data/foods-processed.tsv.gz

받는 곳: https://various.foodsafetykorea.go.kr/nutrient/ (자료실 → 가공식품 DB 엑셀)
실행: python3 -I scripts/build-processed-food-db.py <가공식품DB.xlsx> data/foods-processed.tsv.gz   (openpyxl 필요)

- 이름과 업체가 같은 제품(공장·용량만 다름)은 하나로 합쳐 중앙값을 씁니다.
- 원자료의 입력 실수(한 병 열량을 100ml당 칸에 적은 것 등)는 아래 규칙으로 뺍니다.
"""
import collections, gzip, math, re, statistics, sys

import openpyxl

SRC, OUT = sys.argv[1:3]
NUT = ["에너지(kcal)", "단백질(g)", "지방(g)", "탄수화물(g)", "당류(g)", "식이섬유(g)", "나트륨(mg)"]
COLS = ["식품코드", "식품명", "대표식품명", "영양성분함량기준량", *NUT, "1회 섭취참고량", "식품중량", "제조사명", "유통업체명", "수입업체명"]
NONE = {"", "해당없음", "-", "None"}


def num(x):
    try:
        return float(str(x).replace(",", ""))
    except ValueError:
        return None


def text(x):
    s = re.sub(r"[\s\u200b\ufeff]+", " ", str(x or "")).strip()
    return "" if s in NONE else s


def product_name(x):
    s = text(x).replace("？", " ").replace("?", " ").replace("\t", " ")
    return re.sub(r"\s+", " ", s).strip(" .,_-*")


def maker(x):
    """'농업회사법인(주)담양한과', '씨제이제일제당(주) 진천공장' → 공장·법인 표기를 뺀 업체 이름"""
    s = re.sub(r"\((주|유|합|합자|사|재)\)|㈜|주식\s*회사|유한\s*회사|농업\s*회사\s*법인|영농\s*조합\s*법인|농업법인|유한책임회사", " ", text(x))
    s = re.sub(r"\([^)]*\)", " ", s).strip()
    words0 = s.split()
    words = [w for w in s.split() if not re.search(r"(공장|지점|사업장)$", w) or len(words0) == 1]
    return re.sub(r"제?\d*[가-힣]{0,2}공장$", "", " ".join(words or words0))[:24].strip()


norm = lambda s: re.sub(r"[\s_ㆍ·,()\[\]{}'\"`\-]", "", s.lower())
grams = lambda x: (lambda m: float(m[1].replace(",", "")) if m else None)(re.fullmatch(r"([\d.,]+)\s*(?:g|ml)", text(x), re.I))

ws = openpyxl.load_workbook(SRC, read_only=True)
it = ws[ws.sheetnames[0]].iter_rows(values_only=True)
head = list(next(it))
ix = {c: head.index(c) for c in COLS}
drop = collections.Counter()
rows = []
for r in it:
    g = lambda c: r[ix[c]]
    base = text(g("영양성분함량기준량")).lower()
    v = [num(g(c)) for c in NUT]
    k, p, f, c = v[:4]
    n = product_name(g("식품명"))
    group = text(g("대표식품명"))
    if base not in ("100g", "100ml") or not n:
        drop["기준량·이름 없음"] += 1
        continue
    if None in (k, p, f, c) or min(x for x in v if x is not None) < 0:
        drop["열량·탄단지 없음"] += 1
        continue
    # 액체는 100ml가 100g보다 조금 무거울 수 있음
    if k > 910 or p + f + c > 115:
        drop["100g에 들어갈 수 없는 값"] += 1
        continue
    # 탄단지로 계산한 열량과 크게 다름. 열량이 낮은 쪽은 당알코올·식이섬유로 그럴 수 있어 넓게 두고, 술은 알코올 열량이 있어 제외
    e = 4 * p + 9 * f + 4 * c
    alcohol = re.search(r"주$|막걸리|맥주|와인|위스키|리큐르|리큐어|브랜디|기타 주류|보드카", group)
    if (k > e * 1.35 + 30 and not alcohol) or k < e * 0.4 - 30:
        drop["열량과 탄단지가 안 맞음"] += 1
        continue
    mk = maker(g("제조사명")) or maker(g("유통업체명")) or maker(g("수입업체명"))
    rows.append([text(g("식품코드")), n, mk, group, "ml" if base == "100ml" else "g", v, grams(g("식품중량")), grams(g("1회 섭취참고량"))])

# 음료 한 병 열량을 100ml당 칸에 적은 경우 (칠성사이다 215kcal/100ml ← 500ml 한 병 값).
# 바로 마시는 음료만 봅니다. 올리브유·건조 국처럼 같은 종류 안에서 원래 값이 크게 다른 것은 건드리지 않습니다.
DRINKS = {"탄산음료", "과·채음료", "과·채주스", "우유", "가공우유", "두유", "액상커피", "발효유", "농후발효유", "맥주"}
by_group = collections.defaultdict(list)
for r in rows:
    if r[5][0] > 0 and r[3] in DRINKS and r[4] == "ml":
        by_group[(r[3], r[4])].append(r[5][0])
fence = {}
for key, ks in by_group.items():
    if len(ks) >= 20:
        q1, _, q3 = statistics.quantiles(ks, n=4)
        fence[key] = q3 + 3 * (q3 - q1)
kept = []
for r in rows:
    if r[5][0] > fence.get((r[3], r[4]), math.inf):
        drop["음료 한 병 값을 100ml 칸에 적음"] += 1
    else:
        kept.append(r)

same = collections.defaultdict(list)
for r in kept:
    same[(norm(r[1]), norm(r[2])[:4], r[4])].append(r)
fmt = lambda x: "" if x is None else f"{round(x, 2):g}"
out = []
for g in same.values():
    # 용량을 곱한 값이 섞여 있으면 낮은 쪽(100ml당)만 남김
    low = min(r[5][0] for r in g)
    g = [r for r in g if not (r[6] and r[6] >= 150 and low > 0 and abs(r[5][0] / low - r[6] / 100) < 0.12 * r[6] / 100)] or g
    med = [(lambda xs: statistics.median(xs) if xs else None)([r[5][i] for r in g if r[5][i] is not None]) for i in range(7)]
    packs = collections.Counter(r[6] for r in g if r[6] and 1 <= r[6] <= 5000)
    serving = next((r[7] for r in g if r[7]), None)
    first = min(g, key=lambda r: r[0])
    out.append([first[0], first[1], first[2], first[3], first[4], *map(fmt, med),
                ",".join(fmt(p) for p, _ in packs.most_common(6)), fmt(serving), str(len(g))])
out.sort(key=lambda r: r[0])
body = "\n".join("\t".join(r) for r in out).encode()
with open(OUT, "wb") as fh, gzip.GzipFile(filename="", mode="wb", fileobj=fh, mtime=0, compresslevel=9) as z:
    z.write(body)
print("원본", len(rows) + sum(v for k, v in drop.items() if "한 병" not in k), "제품", len(out), "제외", dict(drop), f"{len(body)/1e6:.1f}MB")
