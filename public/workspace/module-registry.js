const entries = [
  ['dashboard','종합 대시보드','dashboard','종합',null],
  ['data','데이터 및 근거자료','database','자료 및 기초 분석',null],
  ['deep-analysis','AI 심층 분석','ai','자료 및 기초 분석',null],
  ['finance','재정 현황 분석','chart','예산 기초','finance',['회계연도','재원','확정·의무 지출']],
  ['programs','정책사업 관리','layers','예산 기초','programs',['사업별 예산 요구·산출 근거']],
  ['population','인구 현황 및 변화','chart','전문 분석','population',['지역','연도','인구']],
  ['migration','인구 유입·유출','chart','전문 분석','migration',['지역','연도','전입','전출']],
  ['projection','인구 전망','sim','전문 분석','projection',['지역','연도','인구']],
  ['welfare','복지 수요와 시설 공급','chart','전문 분석','welfare',['지역','고령인구','시설 또는 정원']],
  ['accessibility','서비스 접근성 및 후보지','map','전문 분석','accessibility',['수요와 시설의 위도·경도']],
  ['commerce','매출·유동인구·업종','chart','전문 분석','commerce',['기간','업종','매출','유동인구']],
  ['vacancy','공실 및 폐업','chart','전문 분석','vacancy',['지역','점포 상태']],
  ['safety','위험요인 및 우선지역','chart','전문 분석','safety',['지역','위험요인 수치']],
  ['statistics','기초 통계와 품질','chart','전문 분석','statistics',['등록 자료']],
  ['allocation','예산 배분 설계','chart','예산 편성','allocation'],
  ['simulation','정책 시뮬레이션','sim','예산 편성','simulation'],
  ['scenarios','시나리오 비교','layers','예산 편성','scenarios'],
  ['optimization','예산 최적화','chart','예산 편성','optimization'],
  ['regional-impact','지역별 정책 효과','map','효과 및 검증','regional-impact'],
  ['geography','지도 분석','map','전문 분석','map'],
  ['review','타당성 및 위험 검토','check','효과 및 검증','review'],
  ['workflow','업무 진행 및 검토','layers','의사결정 및 보고',null],
  ['decision','해결안 및 의사결정','check','의사결정 및 보고','decision'],
  ['reports','보고서 및 결과물','report','의사결정 및 보고','reports']
];
export const projectModules = Object.fromEntries(entries.map(([id,label,icon,group,requiredModule,requiredData=[]],order)=>
  [id,{id,label,icon,group,route:id,requiredModule,requiredData,order}]));
export const legacyProjectSections = {overview:'dashboard',evidence:'data',budget:'optimization'};
export const resolveSection = section=>Object.hasOwn(legacyProjectSections,section)?legacyProjectSections[section]:section;
export const hasSection = section=>Object.hasOwn(projectModules,resolveSection(section))||section==='chat';
export const projectMenu = project=>Object.values(projectModules).filter(item=>!item.requiredModule||project.enabledModules.includes(item.requiredModule)||
  (item.id==='decision'&&project.projectType==='budget-planning'&&!project.moduleConfig?.disabled?.includes('decision')));
