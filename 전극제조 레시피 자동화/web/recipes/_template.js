/*
 * 새 레시피 템플릿
 * 1) 이 파일을 복사해 recipes/<레시피-id>.js 로 저장
 * 2) id, name, inputs, calc 를 채움
 * 3) index.html 의 레시피 목록에 <script src="recipes/<레시피-id>.js"></script> 추가
 *
 * inputs 항목
 *   group   입력 폼의 묶음 이름
 *   id      calc(v) 에서 v.<id> 로 쓰는 이름 (레시피 안에서 고유)
 *   type    'num'(숫자) | 'pct'(%로 입력, calc에는 소수로 전달) | 'text'
 *   def     기본값,  unit 단위,  note 설명,  optional true면 비워 둘 수 있음(null 전달)
 *
 * calc(v) 가 돌려줄 것
 *   summary  [{label, value, unit, digits}]            상단 핵심 수치
 *   stages   [{name, note, materials, totals, steps}]  공정 단계
 *            materials [{name, type, purity, solid, amount}]
 *            steps     [{name, amount(g) | text, note, digits}]
 *   coating  {target, loading, toLoading(g), conditions:[[이름, 값]]}  (선택)
 *   checks   [{label, ok}]                              검산 (선택)
 */
(window.RECIPES = window.RECIPES || []).push({
  id: 'new-recipe',
  name: '새 레시피',
  category: '분류',
  description: '공정 요약',
  inputs: [
    { group: '원료', id: 'cat_g', label: '촉매 투입량', type: 'num', def: 1, unit: 'g' },
    { group: '원료', id: 'conc', label: '농도', type: 'pct', def: 10 }
  ],
  calc(v) {
    const total = v.cat_g / v.conc;
    return {
      summary: [{ label: '용액 Total', value: total, unit: 'g' }],
      stages: [{
        name: '분산',
        steps: [
          { name: '촉매', amount: v.cat_g },
          { name: '용매', amount: total - v.cat_g }
        ]
      }]
    };
  }
});
