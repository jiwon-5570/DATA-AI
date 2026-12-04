export const sampleTypes = {
  'sample-budget-simulation':'budget-planning',
  'sample-population-response':'population-policy',
  'sample-welfare-blindspots':'welfare-accessibility',
  'sample-local-commerce':'local-commerce',
  'sample-urban-safety':'urban-safety'
};

function workflowTemplate(label,domain,stages) {
  const modules=[...new Set(stages.map(([section])=>section).filter(section=>section!=='data'))];
  return {label,domain,modules,stages:stages.map(([section,title])=>({section,title}))};
}

export const projectTemplates = {
  custom:{label:'빈 프로젝트',domain:'general',modules:[]},
  ideation:workflowTemplate('아이디어 구체화','general',[['data','해결할 문제와 대상 정의'],['data','사용자 인터뷰에서 불편 수집'],['decision','해결 아이디어 비교 및 선택'],['reports','아이디어 한 장 기획서 작성']]),
  commercialization:workflowTemplate('사업화 검증','business',[['data','목표 고객과 경쟁 대안 조사'],['decision','가치 제안과 수익 모델 설계'],['statistics','시제품 실험 결과 분석'],['decision','출시 여부와 가격 결정'],['reports','사업화 계획서 작성']]),
  product:workflowTemplate('제품·서비스 기획','business',[['data','사용자 요구사항 정리'],['decision','핵심 기능과 우선순위 결정'],['data','프로토타입 피드백 수집'],['reports','출시 범위와 일정 작성']]),
  experiment:workflowTemplate('연구·실험 설계','research',[['data','연구 질문과 가설 정의'],['data','실험 조건과 측정 방법 설계'],['statistics','관측 결과와 한계 분석'],['reports','연구 결과 정리']]),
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
    [/사업화|창업|수익 모델|스타트업/,'commercialization'],[/아이디어|구체화/,'ideation'],
    [/제품 기획|서비스 기획|프로토타입/,'product'],[/실험 설계/,'experiment'],
    [/예산|재정|budget/i,'budget-planning'], [/인구|전입|전출/,'population-policy'],
    [/복지|접근성|돌봄/,'welfare-accessibility'], [/상권|매출|점포/,'local-commerce'],
    [/안전|재난|시설 점검/,'urban-safety'], [/연구|실험|통계/,'general-research'],
    [/고객|사업|상품/,'general-business']
  ].find(([pattern])=>pattern.test(goal))?.[1] || 'custom';
}
