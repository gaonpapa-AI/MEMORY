"""연료전지 전극제조 레시피 계산기(.xlsx) 생성 스크립트.

입력값(파란 글씨·노란 칸)만 바꾸면 1차 분산 / 1차 건조 / 2차 분산 / 코팅 레시피가
엑셀 수식으로 자동 계산된다.

    python build_recipe.py            # -> 전극제조_레시피.xlsx
"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

OUT = Path(__file__).with_name("전극제조_레시피.xlsx")

FONT = "맑은 고딕"
BLUE = "0000FF"
F_IN = PatternFill("solid", fgColor="FFFF99")      # 입력 칸
F_SEC = PatternFill("solid", fgColor="FFFF00")     # 공정 단계 띠
F_HEAD = PatternFill("solid", fgColor="D9E1F2")    # 표 머리
F_KEY = PatternFill("solid", fgColor="E2EFDA")     # 핵심 결과
thin = Side(style="thin", color="808080")
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
LEFT = Alignment(horizontal="left", vertical="center", wrap_text=True)

wb = Workbook()
ws = wb.active
ws.title = "레시피"
for col, w in zip("ABCDEFGH", [24, 16, 16, 12, 14, 14, 14, 30]):
    ws.column_dimensions[col].width = w


def put(ref, value, *, bold=False, color=None, fill=None, fmt=None, align=CENTER,
        border=True, size=10, note=None):
    c = ws[ref]
    c.value = value
    c.font = Font(name=FONT, bold=bold, color=color, size=size)
    c.alignment = align
    if fill:
        c.fill = fill
    if fmt:
        c.number_format = fmt
    if border:
        c.border = BOX
    if note:
        c.comment = Comment(note, "레시피")
    return c


def band(row, text, fill=F_SEC):
    ws.merge_cells(f"A{row}:H{row}")
    put(f"A{row}", text, bold=True, fill=fill)
    for col in "BCDEFGH":
        ws[f"{col}{row}"].border = BOX


def title(row, text):
    put(f"A{row}", text, bold=True, size=13, align=LEFT, border=False)


def header(row, labels):
    for col, text in zip("ABCDEFGH", labels):
        if text is not None:
            put(f"{col}{row}", text, bold=True, fill=F_HEAD)


# ---------------------------------------------------------------- 제목
ws.merge_cells("A1:H1")
put("A1", "연료전지 전극제조 레시피 (2 Step Process)", bold=True, size=15, border=False)
put("A2", "파란 글씨·노란 칸 = 입력값 / 검은 글씨 = 자동 계산", align=LEFT, border=False,
    color="595959", size=9)

# ---------------------------------------------------------------- 0. 입력값
title(4, "0. 입력값 (Input)")
header(5, ["항목", "값", "단위", None, "항목", "값", "단위", None])

IN = {}  # 이름 -> 셀 주소


def inp(name, ref, label, value, unit, fmt=None, note=None, formula=False):
    lab_col = chr(ord(ref[0]) - 1)
    unit_col = chr(ord(ref[0]) + 1)
    row = ref[1:]
    put(f"{lab_col}{row}", label, bold=True, align=LEFT)
    put(ref, value, color=None if formula else BLUE, fill=None if formula else F_IN,
        fmt=fmt, note=note)
    put(f"{unit_col}{row}", unit)
    IN[name] = ref


L, R = "B", "F"
r = 6
inp("cat", f"B{r}", "촉매 종류", "PtNi/C", "")
inp("prodno", f"F{r}", "제조번호", "", "")
r += 1
inp("cat_type", f"B{r}", "촉매 TYPE", "FE-Cathode", "")
inp("loading", f"F{r}", "Loading Pt wt", 0.25, "mg/cm²", "0.00")
r += 1
inp("cat_g", f"B{r}", "촉매 투입량", 2.0, "g", "0.000", note="1차 분산에 넣을 촉매 무게(배치 크기). 전체 레시피가 이 값에 비례한다.")
inp("area", f"F{r}", "MEA Target Area", 25, "cm²", "0.0")
r += 1
inp("cat_pur", f"B{r}", "촉매 Purity", 0.97, "", "0.00%", note="나머지(1-Purity)는 수분으로 보고 1차 H2O 투입량에서 뺀다 (원본 시트와 동일).")
inp("pt_ratio", f"F{r}", "촉매 Pt 담지량", 0.4726, "", "0.00%")
r += 1
inp("naf_pct", f"B{r}", "Nafion 함량", 0.24, "고형분 대비", "0%", note="전극 고형분(촉매+Nafion) 중 Nafion 고형분 비율. 촉매(Pt/C) 비율 = 1 - 이 값.")
inp("bar", f"F{r}", "Bar thickness", None, "um", "0")
r += 1
inp("naf_type", f"B{r}", "Nafion TYPE", "D2021", "")
inp("press_p", f"F{r}", "Hot press 압력", None, "")
r += 1
inp("naf_pur", f"B{r}", "Nafion 고형분", 0.20, "용액 중", "0.0%")
inp("press_t", f"F{r}", "Hot press 온도", None, "℃")
r += 1
inp("naf_w", f"B{r}", "Nafion 용매 중 Water", 0.40, "용액 중", "0%")
inp("press_s", f"F{r}", "Hot press 시간", None, "")
r += 1
inp("naf_e", f"B{r}", "Nafion 용매 중 EtOH", 0.40, "용액 중", "0%")
inp("blade", f"F{r}", "Doctor blade speed", None, "")
r += 1
inp("h2o_ratio", f"B{r}", "1차 용매비 H2O", 0.80, "", "0%")
inp("paper", f"F{r}", "Coating 용지", None, "")
r += 1
inp("etoh_ratio", f"B{r}", "1차 용매비 EtOH", None, "", "0%", formula=True)
inp("t_hs1", f"F{r}", "1차 Homo+Sonic", "30min", "")
r += 1
inp("conc1", f"B{r}", "1차 농도", 0.07, "고형분/용액", "0.0%", note="1차: 고형분 ÷ 용액 Total (원본 시트 정의).")
inp("t_mix", f"F{r}", "1차 Mixing", "20min", "")
r += 1
inp("dry", f"B{r}", "1차 건조 조건", "70℃ X 12hr", "")
inp("dry_sp", f"F{r}", "Hot Plate Set Point", "100℃", "")
r += 1
inp("solv2", f"B{r}", "2차 용매", "NPA", "")
inp("t_mill", f"F{r}", "2차 Milling", "30min", "")
r += 1
inp("solv2_pur", f"B{r}", "2차 용매 Purity", 1.0, "", "0.0%")
inp("t_hs2", f"F{r}", "2차 Homo+Sonic", "30min", "")
r += 1
inp("conc2", f"B{r}", "2차 농도", 0.11, "고형분/용매", "0.0%", note="2차: 고형분 ÷ 용매 Total (원본 시트 정의. 1차와 기준이 다름에 주의).")
inp("bead_size", f"F{r}", "Bead 크기", "3mm", "")
r += 1
inp("dry_meas", f"B{r}", "1차 건조 후 실측 전극량", None, "g", "0.000", note="비워 두면 이론 제조량을 2차 분산에 사용. 건조 후 무게를 재서 넣으면 그 값으로 2차를 계산.")
inp("bead_ratio", f"F{r}", "Bead 비율", 35, "배 (고형분 대비)", "0.0", note="Bead 무게 = 2차 투입 전극량 × 이 값 (원본: 2.553 × 35 = 89.34 g).")
r += 1
inp("sample", f"B{r}", "선 샘플 물량", 0, "g", "0.000")

# 용매비 EtOH = 1 - H2O
ws[IN["etoh_ratio"]].value = f"=1-{IN['h2o_ratio']}"

I = {k: f"${v[0]}${v[1:]}" for k, v in IN.items()}  # 절대참조

# ---------------------------------------------------------------- 1. 1차 분산 조성
r += 2
title(r, "1. 1차 분산 조성")
r += 1
header(r, ["구분", "Pt/C", "Nafion", "Total", "구분", "H2O", "EtOH", "Total"])
r += 1
put(f"A{r}", "고형분 조성", bold=True)
put(f"B{r}", f"=1-{I['naf_pct']}", fmt="0.00%")
put(f"C{r}", f"={I['naf_pct']}", fmt="0.00%")
put(f"D{r}", f"=B{r}+C{r}", fmt="0%")
put(f"E{r}", "용매 비율", bold=True)
put(f"F{r}", f"={I['h2o_ratio']}", fmt="0.00%")
put(f"G{r}", f"={I['etoh_ratio']}", fmt="0.00%")
put(f"H{r}", f"=F{r}+G{r}", fmt="0%")

r += 2
put(f"A{r}", "▶ 투입원료 (Material)", bold=True, align=LEFT, border=False)
r += 1
header(r, ["원료명", "TYPE", "Purity", "고형분(g)", "투입량(g)", None, None, None])
put(f"F{r}", "합계", bold=True, fill=F_HEAD)
ws.merge_cells(f"F{r}:G{r}")
put(f"H{r}", "비고", bold=True, fill=F_HEAD)
m0 = r + 1
R1 = {}
rows = [
    ("cat", f"={I['cat']}", f"={I['cat_type']}", f"={I['cat_pur']}"),
    ("naf", "Nafion", f"={I['naf_type']}", f"={I['naf_pur']}"),
    ("h2o", "H2O", "", 1.0),
    ("etoh", "EtOH", "", 1.0),
]
for i, (key, name, typ, pur) in enumerate(rows):
    rr = m0 + i
    R1[key] = rr
    put(f"A{rr}", name, bold=True)
    put(f"B{rr}", typ)
    put(f"C{rr}", pur, fmt="0.0%")

cat, naf, h2o, etoh = (R1[k] for k in ("cat", "naf", "h2o", "etoh"))
# 고형분
put(f"D{cat}", f"={I['cat_g']}*C{cat}", fmt="0.000")
put(f"D{naf}", f"=D{cat}*{I['naf_pct']}/(1-{I['naf_pct']})", fmt="0.000")
put(f"D{h2o}", None)
put(f"D{etoh}", None)
# 투입량 (위 2줄 계산 후 용매)
put(f"E{cat}", f"={I['cat_g']}", fmt="0.000", bold=True, color="C00000")
put(f"E{naf}", f"=D{naf}/C{naf}", fmt="0.000", bold=True, color="C00000")

# 합계 블록 (F:G 병합, H 값)
tot = {}
for i, (key, label) in enumerate([("solid", "제조량(고형분)"), ("total", "용액 Total"),
                                  ("solvent", "용매 Total")]):
    rr = m0 + i
    ws.merge_cells(f"F{rr}:G{rr}")
    put(f"F{rr}", label, bold=True)
    tot[key] = rr
put(f"H{tot['solid']}", f"=D{cat}+D{naf}", fmt="0.000", bold=True, fill=F_KEY)
put(f"H{tot['total']}", f"=H{tot['solid']}/{I['conc1']}", fmt="0.000", bold=True, color="C00000")
put(f"H{tot['solvent']}", f"=H{tot['total']}-H{tot['solid']}", fmt="0.000", bold=True, color="C00000")
ws.merge_cells(f"F{m0+3}:G{m0+3}")
put(f"F{m0+3}", "투입 합계 검산", bold=True)
put(f"H{m0+3}", f'=IF(ABS(SUM(E{cat}:E{etoh})-H{tot["total"]})<0.0005,"OK","확인 필요")',
    bold=True)

SOLID1 = f"$H${tot['solid']}"
SOLV1 = f"$H${tot['solvent']}"
put(f"E{etoh}", f"={SOLV1}*{I['etoh_ratio']}-E{naf}*{I['naf_e']}", fmt="0.000",
    bold=True, color=BLUE,
    note="용매 Total × EtOH 비율 - Nafion 용액에 들어 있는 EtOH")
put(f"E{h2o}", f"={SOLV1}*{I['h2o_ratio']}-E{naf}*{I['naf_w']}-(E{cat}-D{cat})",
    fmt="0.000", bold=True, color=BLUE,
    note="용매 Total × H2O 비율 - Nafion 용액에 들어 있는 물 - 촉매 수분(투입량-고형분)")

# 작업순서
r = m0 + 5
put(f"A{r}", "▶ 작업순서", bold=True, align=LEFT, border=False)
r += 1
header(r, ["원료", "계산식량(g)", "실제투입량(g)", "RPM", "온도", "시각", "특기 사항", None])
ws.merge_cells(f"G{r}:H{r}")
r += 1
band(r, "1차 분산")
steps1 = [
    ("촉매 (" + "PtNi/C" + ")", f"=E{cat}", "0.0000"),
    ("H2O", f"=E{h2o}", "0.0000"),
    ("EtOH", f"=E{etoh}", "0.0000"),
    ("Homo+Sonic", f"={I['t_hs1']}", None),
    ("Nafion", f"=E{naf}", "0.0000"),
    ("Mixing", f"={I['t_mix']}", None),
]
for name, val, fmt in steps1:
    r += 1
    put(f"A{r}", f'="촉매 ("&{I["cat"]}&")"' if name.startswith("촉매") else name, bold=True)
    put(f"B{r}", val, fmt=fmt)
    for col in "CDEF":
        put(f"{col}{r}", None, fill=F_IN if col == "C" else None, fmt="0.0000" if col == "C" else None)
    ws.merge_cells(f"G{r}:H{r}")
    put(f"G{r}", None)
    ws[f"H{r}"].border = BOX
first_step = r - len(steps1) + 1
ws[f"G{first_step}"].value = f'="선 샘플 물량: "&TEXT({I["sample"]},"0.000")&" g"'
r += 1
band(r, "1차 건조")
r += 1
put(f"A{r}", "Drying", bold=True)
put(f"B{r}", f"={I['dry']}")
for col in "CDEF":
    put(f"{col}{r}", None)
ws.merge_cells(f"G{r}:H{r}")
put(f"G{r}", f'="Hot Plate Set Point "&{I["dry_sp"]}')
ws[f"H{r}"].border = BOX

# ---------------------------------------------------------------- 2. 2차 분산
r += 3
title(r, "2. 2차 분산 조성")
r += 1
header(r, ["원료명", "TYPE", "Purity", "기준량(g)", "투입량(g)", None, None, None])
ws.merge_cells(f"F{r}:G{r}")
put(f"F{r}", "합계", bold=True, fill=F_HEAD)
put(f"H{r}", "비고", bold=True, fill=F_HEAD)
e2 = r + 1
n2 = r + 2
put(f"A{e2}", "1차 분산 전극", bold=True)
put(f"B{e2}", "1차 건조 전극")
put(f"C{e2}", 1.0, fmt="0.0%")
put(f"D{e2}", f'=IF({I["dry_meas"]}="",{SOLID1},{I["dry_meas"]})', fmt="0.000",
    note="실측 전극량을 입력하면 그 값, 아니면 1차 이론 제조량")
put(f"E{e2}", f"=D{e2}", fmt="0.000", bold=True, color="C00000")
put(f"A{n2}", f"={I['solv2']}", bold=True)
put(f"B{n2}", f"={I['solv2']}")
put(f"C{n2}", f"={I['solv2_pur']}", fmt="0.0%")
put(f"D{n2}", f"=E{e2}/{I['conc2']}", fmt="0.000", note="용매 Total = 전극량 ÷ 2차 농도")
put(f"E{n2}", f"=D{n2}/C{n2}", fmt="0.000", bold=True, color="C00000")
for i, (label, f) in enumerate([("용매 Total", f"=D{n2}"), ("용액 Total", f"=E{e2}+E{n2}")]):
    rr = e2 + i
    ws.merge_cells(f"F{rr}:G{rr}")
    put(f"F{rr}", label, bold=True)
    put(f"H{rr}", f, fmt="0.000", bold=True, color="C00000")

r = n2 + 2
put(f"A{r}", "▶ 작업순서", bold=True, align=LEFT, border=False)
r += 1
header(r, ["원료", "계산식량(g)", "실제투입량(g)", "RPM", "온도", "시각", "특기 사항", None])
ws.merge_cells(f"G{r}:H{r}")
r += 1
band(r, "2차 분산")
steps2 = [
    ("1차 분산 전극", f"=E{e2}", "0.000"),
    (None, f"=E{n2}", "0.000"),
    (None, f"=E{e2}*{I['bead_ratio']}", "0.00"),
    ("Milling", f"={I['t_mill']}", None),
    ("용액 분리", None, None),
    ("Homo + Sonic", f"={I['t_hs2']}", None),
]
names2 = [None, f"={I['solv2']}", f'={I["bead_size"]}&" Bead"', None, None, None]
for (name, val, fmt), nm in zip(steps2, names2):
    r += 1
    put(f"A{r}", nm if nm else name, bold=True)
    put(f"B{r}", val, fmt=fmt)
    for col in "CDEF":
        put(f"{col}{r}", None, fill=F_IN if col == "C" else None, fmt="0.000" if col == "C" else None)
    ws.merge_cells(f"G{r}:H{r}")
    put(f"G{r}", None)
    ws[f"H{r}"].border = BOX

# ---------------------------------------------------------------- 3. 코팅
r += 3
title(r, "3. 전극 Coating")
r += 1
band(r, "Coating 조건")
r += 1
cond = [("Bar thickness (um)", I["bar"], "MEA Target size (cm²)", I["area"]),
        ("Hot press 압력", I["press_p"], "Hot press 온도 / 시간",
         f'IF(AND({I["press_t"]}="",{I["press_s"]}=""),"",{I["press_t"]}&" ℃ / "&{I["press_s"]})'),
        ("Doctor blade speed", I["blade"], "Coating 용지", I["paper"])]
for a, av, b, bv in cond:
    put(f"A{r}", a, bold=True)
    ws.merge_cells(f"B{r}:C{r}")
    put(f"B{r}", f'=IF({av}="","",{av})')
    ws[f"C{r}"].border = BOX
    ws.merge_cells(f"D{r}:E{r}")
    put(f"D{r}", b, bold=True)
    ws[f"E{r}"].border = BOX
    ws.merge_cells(f"F{r}:H{r}")
    put(f"F{r}", f"={bv}" if bv.startswith("IF(")  else f'=IF({bv}="","",{bv})')
    for col in "GH":
        ws[f"{col}{r}"].border = BOX
    r += 1

band(r, "Coating 결과")
r += 1
put(f"A{r}", "Target 전극 무게 (g)", bold=True)
target = f"$B${r}"
put(f"B{r}", f"={I['loading']}*{I['area']}/1000/{I['pt_ratio']}/(1-{I['naf_pct']})",
    fmt="0.0000", bold=True, fill=F_KEY,
    note="Pt Loading × 면적 ÷ 1000 ÷ Pt 담지량 ÷ 촉매 비율(1-Nafion 함량)")
put(f"C{r}", "※ Pt loading × 면적 ÷ Pt 담지량 ÷ (1 - Nafion 함량)", align=LEFT, border=False,
    color="595959", size=9)
r += 1
header(r, ["MEA 제조번호", "촉매층+필름 (g)", "필름 (g)", "촉매층 무게 (g)", "Target - 실제 (g)",
           "실제 Pt Loading (mg/cm²)", "달성률", "Remark"])
for _ in range(6):
    r += 1
    put(f"A{r}", None, fill=F_IN)
    put(f"B{r}", None, fill=F_IN, fmt="0.0000")
    put(f"C{r}", None, fill=F_IN, fmt="0.0000")
    put(f"D{r}", f'=IF(OR(B{r}="",C{r}=""),"",B{r}-C{r})', fmt="0.0000")
    put(f"E{r}", f'=IF(D{r}="","",{target}-D{r})', fmt="0.0000")
    put(f"F{r}", f'=IF(D{r}="","",D{r}*1000*(1-{I["naf_pct"]})*{I["pt_ratio"]}/{I["area"]})',
        fmt="0.000")
    put(f"G{r}", f'=IF(D{r}="","",F{r}/{I["loading"]})', fmt="0.0%")
    put(f"H{r}", None, align=LEFT)

ws.freeze_panes = "A4"
ws.sheet_view.zoomScale = 90
ws.print_options.horizontalCentered = True
ws.page_setup.orientation = "portrait"
ws.page_setup.fitToWidth = 1
ws.page_setup.fitToHeight = 0
ws.sheet_properties.pageSetUpPr.fitToPage = True

# ---------------------------------------------------------------- 계산식 설명 시트
doc = wb.create_sheet("계산식")
doc.column_dimensions["A"].width = 26
doc.column_dimensions["B"].width = 70
lines = [
    ("항목", "계산식"),
    ("촉매 고형분", "촉매 투입량 × 촉매 Purity"),
    ("Nafion 고형분", "촉매 고형분 × Nafion 함량 ÷ (1 - Nafion 함량)"),
    ("Nafion 용액 투입량", "Nafion 고형분 ÷ Nafion 고형분 비율(예: D2021 20%)"),
    ("제조량(고형분)", "촉매 고형분 + Nafion 고형분"),
    ("1차 용액 Total", "제조량 ÷ 1차 농도   (1차 농도 = 고형분 / 용액 전체)"),
    ("1차 용매 Total", "1차 용액 Total - 제조량"),
    ("EtOH 투입량", "용매 Total × EtOH 비율 - Nafion 용액 × Nafion 용매 중 EtOH 비율"),
    ("H2O 투입량", "용매 Total × H2O 비율 - Nafion 용액 × Nafion 용매 중 Water 비율 - 촉매 수분(투입량 - 고형분)"),
    ("2차 전극량", "1차 건조 후 실측값(입력 시) 또는 제조량"),
    ("2차 용매(NPA) 투입량", "2차 전극량 ÷ 2차 농도 ÷ 용매 Purity   (2차 농도 = 고형분 / 용매)"),
    ("Bead 무게", "2차 전극량 × Bead 비율(기본 35배)"),
    ("Target 전극 무게", "Pt Loading(mg/cm²) × 면적(cm²) ÷ 1000 ÷ Pt 담지량 ÷ (1 - Nafion 함량)"),
    ("실제 Pt Loading", "촉매층 무게 × 1000 × (1 - Nafion 함량) × Pt 담지량 ÷ 면적"),
    ("", ""),
    ("주의", "1차 농도는 '고형분/용액', 2차 농도는 '고형분/용매' 기준으로 원본 시트와 동일하게 계산합니다. 기준을 통일하려면 2차 용매 수식을 바꾸면 됩니다."),
]
for i, (a, b) in enumerate(lines, start=1):
    ca, cb = doc.cell(i, 1, a), doc.cell(i, 2, b)
    for c in (ca, cb):
        c.font = Font(name=FONT, bold=(i == 1 or a == "주의"), size=10)
        c.alignment = LEFT
        if a:
            c.border = BOX
        if i == 1:
            c.fill = F_HEAD

wb.save(OUT)
print(f"saved {OUT}")
