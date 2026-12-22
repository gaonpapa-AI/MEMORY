# 전극제조 레시피 자동화

연료전지 전극(PtNi/C + Nafion) 2 Step Process 제조 레시피 계산기.

## 파일
- `전극제조_레시피.xlsx`: 레시피 계산 시트. 파란 글씨·노란 칸(입력값)만 바꾸면 1차 분산, 1차 건조, 2차 분산, 코팅 투입량이 자동으로 계산됩니다.
- `build_recipe.py`: 위 엑셀을 다시 만드는 스크립트 (`python build_recipe.py`).

## 계산 로직 (기존 수기 시트와 동일)
| 항목 | 계산식 |
|---|---|
| 촉매 고형분 | 촉매 투입량 × Purity |
| Nafion 고형분 | 촉매 고형분 × Nafion% ÷ (1 − Nafion%) |
| Nafion 용액 | Nafion 고형분 ÷ 20% (D2021) |
| 제조량 | 촉매 고형분 + Nafion 고형분 |
| 1차 용액 Total | 제조량 ÷ 1차 농도 (고형분/용액) |
| EtOH | 용매 × EtOH비 − Nafion 용액 속 EtOH |
| H2O | 용매 × H2O비 − Nafion 용액 속 물 − 촉매 수분 |
| 2차 NPA | 전극량 ÷ 2차 농도 (고형분/용매) |
| Bead | 전극량 × 35 |
| Target 전극 무게 | Pt loading × 면적 ÷ 1000 ÷ Pt 담지량 ÷ (1 − Nafion%) |

기본값(촉매 2.000 g, Nafion 24%, 1차 7%, 2차 11%, 0.25 mg/cm², 25 cm²)으로 계산하면 기존 시트 값과 일치합니다.
