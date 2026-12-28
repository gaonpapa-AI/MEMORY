/*
 * 레시피: PtNi/C 캐소드 전극 · 2 Step Process
 * 원본: 수기 엑셀 시트 (촉매 2.000 g, Nafion 24%, 1차 7%, 2차 11%, 0.25 mg/cm², 25 cm²)
 *
 * 새 레시피를 추가할 때는 이 파일을 복사해 id·이름·inputs·calc만 바꾸고,
 * index.html 에 <script src="recipes/새파일.js"></script> 한 줄을 넣으면 된다.
 * 'pct' 입력은 화면에서는 % 숫자(24)로 받고, calc(v)에는 소수(0.24)로 들어온다.
 */
(window.RECIPES = window.RECIPES || []).push({
  id: 'ptni-c-2step',
  name: 'PtNi/C 캐소드 · 2 Step',
  category: '연료전지 전극',
  description: '1차 분산(H2O/EtOH + Nafion) → 건조 → 2차 분산(NPA, Bead milling) → Bar 코팅',

  inputs: [
    { group: '촉매', id: 'cat', label: '촉매 종류', type: 'text', def: 'PtNi/C' },
    { group: '촉매', id: 'cat_type', label: '촉매 TYPE', type: 'text', def: 'FE-Cathode' },
    { group: '촉매', id: 'cat_g', label: '촉매 투입량', type: 'num', def: 2.0, unit: 'g', note: '배치 크기. 모든 투입량이 이 값에 비례합니다.' },
    { group: '촉매', id: 'cat_pur', label: '촉매 Purity', type: 'pct', def: 97, note: '나머지는 수분으로 보고 H2O 투입량에서 뺍니다.' },
    { group: '촉매', id: 'pt_ratio', label: '촉매 Pt 담지량', type: 'pct', def: 47.26 },

    { group: 'Nafion 이오노머', id: 'naf_pct', label: 'Nafion 함량', type: 'pct', def: 24, note: '전극 고형분 중 Nafion 고형분 비율' },
    { group: 'Nafion 이오노머', id: 'naf_type', label: 'Nafion TYPE', type: 'text', def: 'D2021' },
    { group: 'Nafion 이오노머', id: 'naf_pur', label: 'Nafion 고형분', type: 'pct', def: 20 },
    { group: 'Nafion 이오노머', id: 'naf_w', label: '용액 중 Water', type: 'pct', def: 40 },
    { group: 'Nafion 이오노머', id: 'naf_e', label: '용액 중 EtOH', type: 'pct', def: 40 },

    { group: '1차 분산', id: 'h2o_ratio', label: '용매비 H2O', type: 'pct', def: 80, note: 'EtOH = 100 − H2O' },
    { group: '1차 분산', id: 'conc1', label: '1차 농도', type: 'pct', def: 7, note: '고형분 ÷ 용액 전체' },
    { group: '1차 분산', id: 't_hs1', label: 'Homo+Sonic', type: 'text', def: '30min' },
    { group: '1차 분산', id: 't_mix', label: 'Mixing', type: 'text', def: '20min' },
    { group: '1차 분산', id: 'sample', label: '선 샘플 물량', type: 'num', def: 0, unit: 'g' },

    { group: '1차 건조', id: 'dry', label: '건조 조건', type: 'text', def: '70℃ X 12hr' },
    { group: '1차 건조', id: 'dry_sp', label: 'Hot Plate Set Point', type: 'text', def: '100℃' },
    { group: '1차 건조', id: 'dry_meas', label: '건조 후 실측 전극량', type: 'num', def: '', unit: 'g', optional: true, note: '입력하면 2차 분산을 이 값으로 계산합니다.' },

    { group: '2차 분산', id: 'solv2', label: '2차 용매', type: 'text', def: 'NPA' },
    { group: '2차 분산', id: 'solv2_pur', label: '용매 Purity', type: 'pct', def: 100 },
    { group: '2차 분산', id: 'conc2', label: '2차 농도', type: 'pct', def: 11, note: '고형분 ÷ 용매 (원본 시트 기준)' },
    { group: '2차 분산', id: 'bead_size', label: 'Bead 크기', type: 'text', def: '3mm' },
    { group: '2차 분산', id: 'bead_ratio', label: 'Bead 비율', type: 'num', def: 35, unit: '배', note: '전극량 대비 무게' },
    { group: '2차 분산', id: 't_mill', label: 'Milling', type: 'text', def: '30min' },
    { group: '2차 분산', id: 't_hs2', label: 'Homo+Sonic', type: 'text', def: '30min' },

    { group: '코팅 · MEA', id: 'loading', label: 'Pt Loading', type: 'num', def: 0.25, unit: 'mg/cm²' },
    { group: '코팅 · MEA', id: 'area', label: 'MEA Target Area', type: 'num', def: 25, unit: 'cm²' },
    { group: '코팅 · MEA', id: 'bar', label: 'Bar thickness', type: 'text', def: '', unit: 'um' },
    { group: '코팅 · MEA', id: 'press', label: 'Hot press 압력/온도/시간', type: 'text', def: '' },
    { group: '코팅 · MEA', id: 'blade', label: 'Doctor blade speed', type: 'text', def: '' },
    { group: '코팅 · MEA', id: 'paper', label: 'Coating 용지', type: 'text', def: '' }
  ],

  calc(v) {
    // 1차 분산
    const catSolid = v.cat_g * v.cat_pur;
    const nafSolid = catSolid * v.naf_pct / (1 - v.naf_pct);
    const nafSol = nafSolid / v.naf_pur;
    const solid = catSolid + nafSolid;
    const total1 = solid / v.conc1;
    const solv1 = total1 - solid;
    const etohRatio = 1 - v.h2o_ratio;
    const etoh = solv1 * etohRatio - nafSol * v.naf_e;
    const h2o = solv1 * v.h2o_ratio - nafSol * v.naf_w - (v.cat_g - catSolid);

    // 2차 분산
    const e2 = v.dry_meas ?? solid;
    const solv2 = e2 / v.conc2;
    const npa = solv2 / v.solv2_pur;
    const total2 = e2 + npa;
    const bead = e2 * v.bead_ratio;

    // 코팅
    const target = v.loading * v.area / 1000 / v.pt_ratio / (1 - v.naf_pct);

    return {
      summary: [
        { label: '제조량 (고형분)', value: solid, unit: 'g' },
        { label: '1차 용액 Total', value: total1, unit: 'g' },
        { label: '2차 용액 Total', value: total2, unit: 'g' },
        { label: 'Target 전극 무게', value: target, unit: 'g', digits: 4 }
      ],
      stages: [
        {
          name: '1차 분산',
          note: `고형분 조성 Pt/C ${pc(1 - v.naf_pct)} : Nafion ${pc(v.naf_pct)} · 용매 H2O ${pc(v.h2o_ratio)} : EtOH ${pc(etohRatio)} · 농도 ${pc(v.conc1)} (고형분/용액)`,
          materials: [
            { name: v.cat, type: v.cat_type, purity: v.cat_pur, solid: catSolid, amount: v.cat_g },
            { name: 'Nafion', type: v.naf_type, purity: v.naf_pur, solid: nafSolid, amount: nafSol },
            { name: 'H2O', purity: 1, amount: h2o },
            { name: 'EtOH', purity: 1, amount: etoh }
          ],
          totals: [
            { label: '용매 Total', value: solv1 },
            { label: '용액 Total', value: total1 }
          ],
          steps: [
            { name: v.cat, amount: v.cat_g, note: v.sample ? `선 샘플 물량 ${v.sample} g` : '' },
            { name: 'H2O', amount: h2o },
            { name: 'EtOH', amount: etoh },
            { name: 'Homo+Sonic', text: v.t_hs1 },
            { name: 'Nafion', amount: nafSol },
            { name: 'Mixing', text: v.t_mix }
          ]
        },
        {
          name: '1차 건조',
          steps: [{ name: 'Drying', text: v.dry, note: `Hot Plate Set Point ${v.dry_sp}` }]
        },
        {
          name: '2차 분산',
          note: `기준 전극량 ${v.dry_meas == null ? '이론 제조량' : '건조 후 실측값'} · 농도 ${pc(v.conc2)} (고형분/용매)`,
          materials: [
            { name: '1차 분산 전극', type: '1차 건조 전극', purity: 1, solid: e2, amount: e2 },
            { name: v.solv2, type: v.solv2, purity: v.solv2_pur, amount: npa }
          ],
          totals: [
            { label: '용매 Total', value: solv2 },
            { label: '용액 Total', value: total2 }
          ],
          steps: [
            { name: '1차 분산 전극', amount: e2 },
            { name: v.solv2, amount: npa },
            { name: `${v.bead_size} Bead`, amount: bead, digits: 2 },
            { name: 'Milling', text: v.t_mill },
            { name: '용액 분리', text: '' },
            { name: 'Homo + Sonic', text: v.t_hs2 }
          ]
        }
      ],
      coating: {
        target,
        loading: v.loading,
        toLoading: g => g * 1000 * (1 - v.naf_pct) * v.pt_ratio / v.area,
        conditions: [
          ['Bar thickness', v.bar && `${v.bar} um`],
          ['MEA Target size', `${v.area} cm²`],
          ['Hot press', v.press],
          ['Doctor blade', v.blade],
          ['Coating 용지', v.paper]
        ]
      },
      checks: [
        { label: '1차 투입 합계 = 용액 Total', ok: Math.abs(v.cat_g + nafSol + h2o + etoh - total1) < 1e-6 },
        { label: 'H2O 투입량이 0 이상', ok: h2o >= 0 },
        { label: 'EtOH 투입량이 0 이상', ok: etoh >= 0 }
      ]
    };

    function pc(x) { return `${+(x * 100).toFixed(2)}%`; }
  }
});
