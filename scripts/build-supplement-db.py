"""식약처 건강기능식품 DB 엑셀 → data/supplements.tsv.gz

받는 곳: https://various.foodsafetykorea.go.kr/nutrient/ (영양성분 DB 내려받기 → 건강기능식품 DB)
실행: python3 -I scripts/build-supplement-db.py <건강기능식품DB.xlsx> data/supplements.tsv.gz   (openpyxl 필요)

모든 값을 1회분(1정·2캡슐·1포) 기준으로 맞춥니다. 원자료의 '영양성분제공단위량'은 제품마다 뜻이 다릅니다.
  - 1회분 중량과 같음 → 1회분 값
  - 100000mg(100g) → 자리만 채운 표기이고 실제로는 1회분 값 (1.3g 캡슐에 지방 1.3g)
  - 그 밖 → 하루치(1회분 × 횟수) 값이라 1회분으로 나눔
"""
import collections, gzip, re, statistics, sys

import openpyxl

SRC, OUT = sys.argv[1:3]
MAIN = ["에너지(kcal)", "단백질(g)", "지방(g)", "탄수화물(g)", "당류(g)", "식이섬유(g)", "나트륨(mg)"]
RENAME = {"티아민": "비타민 B1", "리보플라빈": "비타민 B2", "EPA와 DHA의 합": "EPA+DHA"}


def text(x):
    s = re.sub(r"[\s\u200b\ufeff]+", " ", str(x or "")).strip()
    return "" if s in {"", "해당없음", "-", "None"} else s


def num(x):
    try:
        return float(str(x).replace(",", ""))
    except ValueError:
        return None


def grams(x):
    m = re.fullmatch(r"([\d.,]+)\s*(mg|g|ml|㎖)", text(x), re.I)
    return float(m[1].replace(",", "")) * (0.001 if m[2].lower() == "mg" else 1) if m else None


def maker(x):
    s = re.sub(r"\((주|유|합|재)\)|㈜|주식\s*회사|유한\s*회사|농업\s*회사\s*법인", " ", text(x))
    s = re.sub(r"\([^)]*\)", " ", s)
    words = s.split()
    return " ".join([w for w in words if not re.search(r"(공장|지점|사업장)$", w) or len(words) == 1])[:24]


norm = lambda s: re.sub(r"[\s_ㆍ·,()\[\]{}'\"`\-]", "", s.lower())
fmt = lambda x: "" if x is None else f"{x:.6g}"

it = openpyxl.load_workbook(SRC, read_only=True).worksheets[0].iter_rows(values_only=True)
head = list(next(it))
# 비타민·무기질 등 나머지 성분 열: '비타민 A(μg RAE)' → ('비타민 A', 'μg RAE')
first, last = head.index("칼슘(mg)"), head.index("출처코드")
extra = []
for c in head[first:last]:
    if c in MAIN or c.startswith(("니코틴산", "니코틴아마이드")):
        continue
    m = re.fullmatch(r"(.*)\(([^()]*)\)", c)
    name = re.split(r"\s*/\s*|\(", m[1])[0].strip()
    extra.append((c, RENAME.get(name, name), m[2]))

drop, groups = collections.Counter(), collections.defaultdict(list)
total = 0
for r in it:
    total += 1
    d = dict(zip(head, r))
    unit, serving, count = grams(d["영양성분제공단위량"]), grams(d["1회분량중량/부피"]), re.fullmatch(r"([\d.]+)\s*(\D+)", text(d["1회분량"]))
    name = re.sub(r"\s+", " ", text(d["식품명"]).replace("？", " ").replace("?", " ")).strip(" .,_-*")
    v = [num(d[c]) for c in MAIN]
    if not (unit and serving and count and float(count[1]) > 0 and name) or v[0] is None:
        drop["1회분·열량 없음"] += 1
        continue
    mass = sum(x or 0 for x in v[1:4])
    scale = 1.0
    if abs(unit - 100) < 0.01:
        pass
    elif abs(unit - serving) > 0.02 * serving:
        scale = serving / unit
        if scale > 1.02 or scale < 1 / 12:
            drop["1회분 기준을 알 수 없음"] += 1
            continue
    elif mass > serving * 1.15 + 0.5:
        # 1회분 무게보다 성분이 많음: 스쿱 제품은 무게 자릿수 실수(47g → 4700mg), 나머지는 100g당 값을 적은 것
        if "스쿱" in count[2] and mass <= serving * 10:
            serving *= 10
        elif mass <= 105:
            scale = serving / 100
        else:
            drop["무게와 성분이 안 맞음"] += 1
            continue
    e = 4 * (v[1] or 0) + 9 * (v[2] or 0) + 4 * (v[3] or 0)
    if v[0] * scale > 9.3 * serving + 5 or v[0] > e * 1.6 + 30:
        drop["무게·탄단지와 열량이 안 맞음"] += 1
        continue
    mul = lambda x: None if x is None else x * scale
    ex = {n: (mul(num(d[c])), u) for c, n, u in extra if num(d[c])}
    if "EPA+DHA" in ex:
        ex.pop("EPA", None), ex.pop("DHA", None)
    mk = maker(d["유통업체명"]) or maker(d["제조사명"]) or maker(d["수입업체명"])
    groups[(norm(name), norm(mk)[:4], count[0])].append(
        [text(d["식품코드"]), name, mk, text(d["대표식품명"]), "g", [mul(x) for x in v], serving, count[0], ex])

out = []
for g in groups.values():
    g.sort(key=lambda r: r[0], reverse=True)  # 최근 신고한 것의 이름·성분
    f = g[0]
    med = [(lambda xs: statistics.median(xs) if xs else None)([r[5][i] for r in g if r[5][i] is not None]) for i in range(7)]
    nutrients = "|".join(f"{n} {fmt(x)}{u}" for n, (x, u) in f[8].items())
    # 가공식품 파일과 같은 칸 순서 + 1회분 표기, 비타민·무기질
    out.append([f[0], f[1], f[2], f[3], f[4], *map(fmt, med), "", fmt(f[6]), str(len(g)), f[7], nutrients])
out.sort(key=lambda r: r[0])
with open(OUT, "wb") as fh, gzip.GzipFile(filename="", mode="wb", fileobj=fh, mtime=0, compresslevel=9) as z:
    z.write("\n".join("\t".join(r) for r in out).encode())
print("원본", total, "제품", len(out), "제외", dict(drop), "비타민·무기질 있음", sum(bool(r[16]) for r in out))
