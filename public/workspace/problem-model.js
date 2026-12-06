import {compatibleAnalyses} from '../projects/analysis.js';
import {canUseInline,datasetColumns,datasetRange,datasetRowCount,legacyPreview} from '../analysis/dataset-model.js';
import {profileRows} from '../analysis/profiling.js';
import {projectTemplates,recommendTemplate} from './project-templates.js';
import {projectModules} from './module-registry.js';

const trimmed=(value,max)=>String(value??'').trim().slice(0,max);
export const requirementStates=['미확보','검색 중','후보 발견','수집 필요','등록 완료','검증 필요','분석 가능','갱신 필요'];
export const workflowStates=['시작 전','진행 중','완료','보류','검토 필요'];
export const reviewTopics=['추가 조사','데이터 분석','가설 설정','원인 검토','해결방안 비교','정책 결정','인수인계'];

export function investigationStages(draft) {
  if(!draft) return [];
  const steps=[
    ['추가 조사 및 자료 확보',(draft.required||[]).map(item=>item.name).join(' · ')],
    ['데이터 분석',draft.method],
    ['가설 설정',[...(draft.questions||[]),...(draft.assumptions||[])].join('\n')],
    ['원인과 대체 설명 검토',draft.validation],
    ['해결방안 비교 및 정책과제 구체화',draft.output]
  ];
  return steps.map(([title,description],i)=>({id:'investigation-'+(i+1),title,description:description||'',
    status:'시작 전',section:i<2?'data':'',dependsOn:i?['investigation-'+i]:[]}));
}
export const blockTypes={heading:'제목',text:'텍스트',note:'메모',checklist:'체크리스트',table:'표',dataset:'데이터셋',
  link:'외부 출처',analysis:'전문 분석',chart:'AI 차트',assistant:'AI 해석',map:'지도',simulation:'시뮬레이션',file:'파일 참조',decision:'의사결정',investigate:'추가 조사'};

export function projectDraft(goal,plan={},sources=[]) {
  const available=sources.filter(source=>!legacyPreview(source)&&datasetRowCount(source)>0);
  const keyword=/회사|기업|제품|신제품/.test(goal)&&!/상권|점포|입지/.test(goal)?'general-business':recommendTemplate(goal);
  const bySchema=[
    ['population-policy',['population','migration','projection']],['welfare-accessibility',['welfare']],
    ['local-commerce',['commerce','vacancy']],['urban-safety',['safety']]
  ].find(([,ids])=>available.some(source=>compatibleAnalyses(source,ids).length))?.[0];
  const template=Object.hasOwn(projectTemplates,plan.projectType)?plan.projectType:keyword!=='custom'?keyword:
    bySchema||(available.length?'general-research':'custom');
  const questions=Array.isArray(plan.questions)?plan.questions.map(value=>trimmed(value,180)).filter(Boolean).slice(0,5):[];
  const assumptions=Array.isArray(plan.assumptions)?plan.assumptions.map(value=>trimmed(value,180)).filter(Boolean).slice(0,5):[];
  const missing=Array.isArray(plan.missing)?plan.missing.map(value=>trimmed(value,120)).filter(Boolean).slice(0,8):[];
  const required=missing.map(name=>({name,reason:trimmed(plan.why||goal,240),analysis:trimmed(plan.how,240)}));
  const status=available.length&&missing.length?'일부 데이터 확보 후 실행 가능':
    !available.length?'신규 데이터 확보 필요':bySchema&&plan.sourceIds?.length?'현재 보유 데이터로 실행 가능':'분석 방법 검토 필요';
  return {title:trimmed(plan.title||goal,100),goal:trimmed(goal||plan.what||plan.title,500),template,
    questions:questions.length?questions:['어떤 지표, 기간과 비교 대상에서 문제가 나타나는가?'],
    assumptions:assumptions.length?assumptions:['비교할 관측값의 기준 시점과 단위가 같은지 확인합니다.'],
    method:trimmed(plan.how,500),output:trimmed(plan.output,240),validation:trimmed(plan.validation||plan.scope,240),
    sourceIds:available.map(source=>source.id),sourceRefs:available.map(source=>({id:source.id,name:source.name,provider:source.provider||'',
      version:source.version||1,sample:Boolean(source.sample),columns:datasetColumns(source)})),required,status};
}

export function requirementsOf(project) {
  return (project.dataRequirements||[]).map((item,index)=>typeof item==='string'?{id:'legacy-'+index,name:item,required:true,status:'미확보'}:item).filter(item=>item?.id&&item.name);
}
export function buildRequirement(fields,{id,source}) {
  const name=trimmed(fields.name,120);
  if(!name) throw new Error('필요한 데이터명을 입력하세요.');
  if(['분석 가능','등록 완료','검증 필요'].includes(fields.status)&&!source) throw new Error('검증할 프로젝트 데이터셋을 연결하세요.');
  const status=requirementStates.includes(fields.status)?fields.status:'미확보';
  const text=Object.fromEntries(['reason','analysis','period','region','columns','unit','joinKey','source'].map(key=>[key,trimmed(fields[key],300)]));
  const quality=source?requirementQuality(text,source):null;
  if(status==='분석 가능'&&(quality.missingColumns.length||!quality.rows))
    throw new Error(quality.rows?'필요 열을 확인하세요 · '+quality.missingColumns.join(', '):'행이 있는 데이터셋을 연결하세요.');
  return {id,name,...text,required:Boolean(fields.required),status,datasetId:source?.id||'',...(quality?{quality}:{}),
    ...(status==='분석 가능'?{verifiedVersion:source.version||1,verifiedSchema:datasetColumns(source),verifiedAt:new Date().toISOString()}:{})};
}
export function requirementQuality(item,source) {
  const schema=datasetColumns(source),normalize=value=>value.trim().normalize('NFKC').toLowerCase();
  const names=new Set(schema.map(normalize)),required=item.columns?.split(/[,\n]/).map(normalize).filter(Boolean)||[];
  const inline=!source.dataset?.qualityProfile&&canUseInline(source)&&datasetRowCount(source)<=10000?profileRows(source.rows):null;
  const quality=source.dataset?.qualityProfile;
  return {at:new Date().toISOString(),version:source.version||1,range:datasetRange(source),originalVersion:source.dataset?.originalVersion||source.cloudRef?.sha256||null,
    rows:datasetRowCount(source),type:source.originalFormat||source.type||null,
    missingColumns:required.filter(name=>!names.has(name)),nulls:inline?.missing??quality?.missing??null,
    duplicateRows:inline?.duplicates??quality?.duplicateCount??null,
    joinKeyInSchema:item.joinKey?names.has(normalize(item.joinKey)):null};
}
export function requirementStatus(item,sources,stale=()=>false) {
  const source=sources.find(entry=>entry.id===item.datasetId&&!legacyPreview(entry));
  if(item.verifiedVersion&&(!source||(source.version||1)!==item.verifiedVersion||stale(source)||
    JSON.stringify(item.verifiedSchema)!==JSON.stringify(datasetColumns(source)))) return '갱신 필요';
  if(item.verifiedVersion&&source) return '분석 가능';
  if(source&&(stale(source)||item.status==='갱신 필요')) return '갱신 필요';
  if(item.datasetId&&!source) return '갱신 필요';
  if(source&&item.status!=='등록 완료') return '검증 필요';
  return item.status==='분석 가능'?'검증 필요':item.status||'미확보';
}
export function readinessOf(requirements,sources,stale) {
  const required=requirements.filter(item=>item.required);
  const verified=required.filter(item=>requirementStatus(item,sources,stale)==='분석 가능').length;
  return {verified,required:required.length,percent:required.length?Math.round(100*verified/required.length):null};
}
export function acquisitionOf(requirements,sources,stale=()=>false) {
  const required=requirements.filter(item=>item.required),linked=new Map(sources.filter(source=>!legacyPreview(source)&&datasetRowCount(source)>0).map(source=>[source.id,source]));
  const acquired=required.filter(item=>linked.has(item.datasetId)&&!stale(linked.get(item.datasetId))).length;
  return {required:required.length,acquired,percent:required.length?Math.round(100*acquired/required.length):null};
}
export const predecessorIds=node=>Array.isArray(node.dependsOn)?node.dependsOn:[node.depends].filter(Boolean);
export function statusOfStep(node,nodes,requirements,sources,stale) {
  const pending=[node],seen=new Set();
  while(pending.length) {
    const current=pending.shift();
    if(seen.has(current.id)) continue;
    seen.add(current.id);
    const parents=predecessorIds(current).map(id=>nodes.find(item=>item.id===id));
    const waiting=parents.filter(parent=>parent?.status!=='완료');
    if(waiting.length) return {blocked:true,label:'선행 작업 미완료',reason:waiting.map(parent=>parent?.title||'선행 단계 없음').join(', ')};
    const missing=(current.requirementIds||[]).map(id=>requirements.find(item=>item.id===id))
      .filter(item=>!item||requirementStatus(item,sources,stale)!=='분석 가능');
    if(missing.length) return {blocked:true,label:'데이터 부족·검토 필요',reason:missing.map(item=>item?.name||'연결이 사라진 요구사항').join(', ')};
    pending.push(...parents);
  }
  return {blocked:false,label:node.status||'시작 전',reason:''};
}
export function saveWorkflowStep(nodes,record,position) {
  const next=nodes.filter(node=>node.id!==record.id);
  if(!record.title?.trim()) throw new Error('단계 이름을 입력하세요.');
  const visited=new Set();
  function visit(id,path) {
    if(path.has(id)) throw new Error('선행 단계가 순환합니다.');
    if(visited.has(id)) return;
    const parent=next.find(node=>node.id===id);
    if(!parent) throw new Error('선행 단계가 없습니다.');
    const branch=new Set(path).add(id);
    for(const ref of predecessorIds(parent)) visit(ref,branch);
    visited.add(id);
  }
  for(const id of predecessorIds(record)) visit(id,new Set([record.id]));
  if(next.length>=50) throw new Error('업무 단계는 최대 50개를 지원합니다.');
  next.splice(Math.max(0,Math.min(next.length,Number(position)||0)),0,record);
  return next;
}
export function checkedLink(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';
  } catch {return '';}
}
export function buildBlock(fields,{id,sources,refs}) {
  const {type}=fields;
  if(!Object.hasOwn(blockTypes,type)) throw new Error('블록 유형을 확인하세요.');
  const text=trimmed(fields.text,1600),ref=trimmed(fields.ref,120);
  if(type==='link'&&!checkedLink(text)) throw new Error('HTTPS 출처 주소를 입력하세요.');
  if(type==='dataset'&&!sources.some(source=>source.id===ref&&!legacyPreview(source))) throw new Error('프로젝트 연결 자료를 선택하세요.');
  if((type==='analysis'||type==='chart'||type==='file'||type==='assistant')&&!refs[type]?.some(item=>item.id===ref)) throw new Error('프로젝트에 저장된 결과를 선택하세요.');
  if(!['dataset','analysis','chart','map','simulation','file','assistant'].includes(type)&&!text) throw new Error('블록 내용을 입력하세요.');
  return {id,type,text,ref};
}
export function editBlocks(blocks,operation,entry) {
  const next=[...blocks],index=next.findIndex(block=>block.id===entry.id);
  if(operation==='save') {
    if(index<0&&next.length>=40) throw new Error('한 단계의 블록은 최대 40개입니다.');
    if(index>=0) next[index]=entry;else next.push(entry);
  } else if(index>=0) {
    if(operation==='delete') next.splice(index,1);
    else {
      const destination=index+(operation==='up'?-1:operation==='down'?1:0);
      if(destination>=0&&destination<next.length) [next[index],next[destination]]=[next[destination],next[index]];
    }
  }
  return next;
}

export function projectLineage({sources,analyses,executions,stale=()=>false}) {
  const nodes=[];
  for(const source of sources) {
    const entry=source.dataset;
    const parents=[entry?.originalRef,entry?.processingDefinition?.rightRef].filter(Boolean).map(ref=>ref.name||ref.id);
    const version=entry?.originalVersion||source.cloudRef?.sha256||source.version||1;
    nodes.push({label:source.name,kind:entry?.sourceType==='join'?'결합 데이터셋':entry?.sourceType==='processed'?'전처리 데이터셋':entry?'데이터셋':source.type==='API'?'API 자료':'원본 자료',version,parents,section:'data',
      status:stale(source)?'갱신 필요':'등록'});
  }
  const resultStatus=refs=>refs.some(ref=>{
    const current=sources.find(item=>item.id===(ref.id||ref.datasetId));
    return !current||(current.version||1)!==(ref.version||1)||stale(current);
  })?'갱신 필요':'저장';
  for(const [id,record] of Object.entries(analyses)) if(record.result) {
    const refs=record.result.provenance||[];
    nodes.push({label:projectModules[id]?.label||id,kind:'전문 분석',at:record.at,parents:refs.map(ref=>ref.name),section:id,status:resultStatus(refs)});
  }
  for(const run of executions) for(const [id,item] of Object.entries(run.states||{})) if(item.status==='완료') {
    const step=run.plan?.steps?.find(step=>step.id===id);
    const refs=item.provenance||[];
    nodes.push({label:step?.title||id,kind:item.data?.series?'차트':'AI 계획 실행 결과',at:item.at,
      parents:refs.map(ref=>ref.name),section:'workflow',status:resultStatus(refs)});
  }
  return nodes;
}
