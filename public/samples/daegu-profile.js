import {projectTemplates, sampleTypes} from '../workspace/project-templates.js';
import {demoSourceByType} from './specialist-data.js';
const now = '2026-01-01T00:00:00.000Z';
const templateVersion=3;

export const sampleProfileTemplate = Object.freeze({
  id:'sample-daegu-namgu', name:'대구광역시 남구', workspaceName:'CITY TWIN AI',
  type:'sample', ownerScope:'guest', purpose:'분석하고 의사결정을 내리고 싶어요',
  roles:['공공기관·지자체'], interests:['도시·공공','사회·문화','환경·에너지'],
  details:['복지·돌봄','인구·가구','지역 정책','재난·안전','지역 커뮤니티'],
  custom:'', goal:'지역문제를 발견하고 데이터 기반 정책 의사결정을 지원하는 것',
  experience:'시연 워크스페이스', materials:['대구 남구 13개 행정동 시연 자료'],
  workflow:['데이터 탐색','정책 분석','시뮬레이션','보고서'], region:'대구광역시 남구',
  createdAt:now, updatedAt:now
});

const project = (id,title,description,objective,domain,sourceIds=[],enabledModules=[]) => Object.freeze({
  id, profileId:sampleProfileTemplate.id, title, description, objective, domain,
  instructions:'시연 자료와 실제 등록 자료를 구분하고, 근거가 없는 수치를 생성하지 않습니다.',
  status:'active', sourceIds, workflowIds:[], analysisIds:[], chatIds:[], dashboardConfig:{widgets:[]},
  enabledModules, favorite:id==='sample-welfare-blindspots', archived:false, createdAt:now, updatedAt:now
});

export const sampleProjectTemplates = Object.freeze([
  project('sample-population-response','지역 인구 감소 대응','지역별·연령별 인구 변화를 살피고 청년 유출 대응에 필요한 자료와 정책을 검토합니다.','인구 감소의 양상과 원인을 확인하고 검증 가능한 대응 과제를 설계합니다.','public-policy',['sample-pop'],['dashboard','data','workflow','map','reports']),
  project('sample-welfare-blindspots','고령층 복지 사각지대 분석','고령인구, 돌봄 공백, 복지시설 접근성과 폭염 쉼터 취약지역을 함께 검토합니다.','복지·돌봄 복합 취약지역을 찾고 시설 확충 대안을 시뮬레이션합니다.','public-policy',['sample-pop','sample-heat','sample-care'],['dashboard','data','workflow','map','simulation','reports']),
  project('sample-budget-simulation','정책 예산 시뮬레이션','가용 예산과 정책 우선순위를 바탕으로 분야별 배분안과 정책 시나리오를 비교합니다.','제한된 예산 안에서 실행 가능한 정책 조합과 우선 배분안을 검토합니다.','public-policy',['sample-pop','sample-heat','sample-care'],['dashboard','data','workflow','map','simulation','budget','reports']),
  project('sample-local-commerce','골목상권 활성화','상권·유동인구·소비·매출 데이터의 확보 계획부터 시작하는 프로젝트입니다.','검증 가능한 상권 데이터를 확보해 지역경제 활성화 방안을 검토합니다.','business',[],['dashboard','data','workflow','reports']),
  project('sample-urban-safety','도시 안전 위험지역 분석','재난·안전 데이터의 확보 계획과 위험지역 분석 워크플로우를 제공합니다.','공간 안전 데이터를 확보해 예방 및 대응 정책의 근거를 만듭니다.','public-policy',[],['dashboard','data','workflow','map','simulation','reports'])
]);

export function createSampleWorkspaceInstance(instanceId='guest') {
  const id=`${sampleProfileTemplate.id}-${instanceId}`;
  const createdAt=new Date().toISOString();
  const profile={...sampleProfileTemplate,id,ownerScope:`guest:${instanceId}`,templateId:sampleProfileTemplate.id,createdAt,updatedAt:createdAt};
  const projects=sampleProjectTemplates.map(item=>{
    const projectType=sampleTypes[item.id];
    return {...item,id:`${item.id}-${instanceId}`,profileId:id,templateId:item.id,templateVersion,projectType,workflowTemplateId:projectType,
      sourceIds:demoSourceByType[projectType]?[...item.sourceIds,demoSourceByType[projectType]]:item.sourceIds,
      enabledModules:[...new Set([...item.enabledModules,...projectTemplates[projectType].modules])],createdAt,updatedAt:createdAt};
  });
  return {profile,projects};
}

export function syncSampleProjects(workspace) {
  let projects=[...workspace.projects],changed=false;
  for (const profile of workspace.profiles.filter(item=>item.type==='sample'&&(item.templateId===sampleProfileTemplate.id||item.id.startsWith(`${sampleProfileTemplate.id}-`)||item.workspaceName==='CITY TWIN AI'))) {
    const instanceId=String(profile.ownerScope||'').replace(/^guest:/,'')||profile.id.replace(`${sampleProfileTemplate.id}-`,'');
    for (const template of createSampleWorkspaceInstance(instanceId).projects) {
      const existingIndex=projects.findIndex(item=>item.profileId===profile.id&&(item.templateId===template.templateId||item.id===template.id||item.id.startsWith(`${template.templateId}-`)));
      if (existingIndex>=0) {
        const existing=projects[existingIndex];
        if (!existing.templateVersion) {
          const disabled=existing.moduleConfig?.disabled||[];
          const enabledModules=[...new Set([...(existing.enabledModules||[]),...template.enabledModules])].filter(id=>!disabled.includes(id));
          const demoSource=demoSourceByType[template.projectType];
          const sourceIds=demoSource?[...new Set([...(existing.sourceIds||[]),demoSource])]:existing.sourceIds;
          projects[existingIndex]={...existing,sourceIds,enabledModules,templateId:template.templateId,templateVersion,projectType:template.projectType,workflowTemplateId:template.workflowTemplateId};changed=true;
        }
        continue;
      }
      projects.push({...template,profileId:profile.id});changed=true;
    }
  }
  return changed?{...workspace,projects}:workspace;
}
