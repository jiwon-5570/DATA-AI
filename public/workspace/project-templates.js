export const sampleTypes = {
  'sample-budget-simulation':'budget-planning',
  'sample-population-response':'population-policy',
  'sample-welfare-blindspots':'welfare-accessibility',
  'sample-local-commerce':'local-commerce',
  'sample-urban-safety':'urban-safety'
};

export const projectTemplates = {
  custom:{label:'빈 프로젝트',domain:'general',modules:[]},
  'budget-planning':{label:'정책 예산 편성',domain:'public-policy',modules:['finance','programs','allocation','simulation','scenarios','optimization','regional-impact','review','reports'],steps:['finance','programs','allocation','simulation','scenarios','optimization','regional-impact','review','reports']},
  'population-policy':{label:'인구 변화 분석',domain:'public-policy',modules:['population','migration','projection','map','reports'],steps:['data','population','migration','projection','reports']},
  'welfare-accessibility':{label:'복지 접근성 분석',domain:'public-policy',modules:['welfare','accessibility','map','simulation','reports'],steps:['data','welfare','accessibility','simulation','reports']},
  'local-commerce':{label:'상권 분석',domain:'business',modules:['commerce','vacancy','reports'],steps:['data','commerce','vacancy','reports']},
  'urban-safety':{label:'도시 안전 분석',domain:'public-policy',modules:['safety','map','simulation','reports'],steps:['data','safety','geography','simulation','reports']},
  'general-research':{label:'일반 연구',domain:'research',modules:['statistics','reports'],steps:['data','statistics','reports']},
  'general-business':{label:'일반 사업',domain:'business',modules:['statistics','decision','reports'],steps:['data','statistics','decision','reports']}
};

export function recommendTemplate(goal) {
  return [
    [/예산|재정|budget/i,'budget-planning'], [/인구|전입|전출/,'population-policy'],
    [/복지|접근성|돌봄/,'welfare-accessibility'], [/상권|매출|점포/,'local-commerce'],
    [/안전|재난|시설 점검/,'urban-safety'], [/연구|실험|통계/,'general-research'],
    [/고객|사업|상품/,'general-business']
  ].find(([pattern])=>pattern.test(goal))?.[1] || 'custom';
}
