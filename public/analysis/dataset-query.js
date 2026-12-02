import {datasetColumns,legacyPreview} from './dataset-model.js';

export function validateAggregatePlan(plan,sources) {
  if(!plan||plan.tool!=='aggregate_dataset'||Object.keys(plan).some(key=>!['tool','datasetId','value','group','filter'].includes(key))) throw new Error('데이터 집계에 사용할 수 있는 계획이 없습니다.');
  const source=sources.find(item=>item.id===plan.datasetId&&!legacyPreview(item));
  if(!source) throw new Error('현재 프로젝트에 연결된 데이터셋만 질의할 수 있습니다.');
  const schema=datasetColumns(source);
  const column=(value,optional=true)=>{
    if((value==null||value==='')&&optional) return '';
    if(typeof value!=='string'||!schema.includes(value)) throw new Error('데이터셋에 없는 열을 요청했습니다.');
    return value;
  };
  let filter;
  if(plan.filter!=null) {
    if(!['eq','contains','gte','lte','blank'].includes(plan.filter.operator)||typeof plan.filter.value!=='string'||plan.filter.value.length>512)
      throw new Error('지원하지 않는 필터입니다.');
    filter={column:column(plan.filter.column,false),operator:plan.filter.operator,value:plan.filter.value};
  }
  const value=column(plan.value),group=column(plan.group);
  return {source,options:{columns:[...new Set([value,group,filter?.column].filter(Boolean))],value,group,filter}};
}

export function summarizeAggregate(result) {
  return {total:result.total,matched:result.matched,filtered:result.filtered,sum:result.numeric?result.sum:null,
    average:result.numeric?result.sum/result.numeric:null,numeric:result.numeric,
    groups:result.groups.slice(0,20).map(({key,count,sum,numeric})=>({key:key.slice(0,160),count,sum:numeric?sum:null,average:numeric?sum/numeric:null})),
    groupCount:result.groups.length};
}

export async function queryWithClaude(question,sources,access,{stillAllowed,fetcher=fetch,onUsage=()=>{}}) {
  const ask=async context=>{
    const response=await fetcher('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({question,context}),signal:AbortSignal.timeout(28000)});
    const answer=await response.json();
    onUsage(answer.usage);
    if(!response.ok||!answer.answer) throw new Error(answer.error||'AI 데이터 질의 응답을 받지 못했습니다.');
    return answer;
  };
  const catalog=sources.filter(source=>!legacyPreview(source)&&source.dataset?.kind!=='sample').slice(0,12).map(source=>({
    id:source.id,name:source.name.slice(0,120),columns:datasetColumns(source).slice(0,30).map(name=>name.slice(0,160))
  }));
  if(!catalog.length) throw new Error('먼저 프로젝트에 분석할 데이터셋을 연결하세요.');
  while(JSON.stringify(catalog).length>11000) catalog.pop();
  const proposed=await ask({datasetPlanning:catalog});
  let plan;
  try {plan=JSON.parse(proposed.answer.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));}
  catch {throw new Error('AI가 처리 가능한 분석 계획을 반환하지 않았습니다. 행 수, 합계 또는 평균을 요청해 주세요.');}
  if(!stillAllowed()) throw new Error('작업공간이 변경되었습니다.');
  const {source,options}=validateAggregatePlan(plan,sources.filter(item=>catalog.some(entry=>entry.id===item.id)));
  const calculated=summarizeAggregate(await access.aggregate(source.id,options));
  if(!stillAllowed()) throw new Error('작업공간이 변경되었습니다.');
  const provenance={datasetId:source.id,name:source.name,version:source.version||1,originalVersion:source.dataset?.originalVersion,
    sample:Boolean(source.sample||source.dataset?.kind==='sample'),columns:options.columns,options,model:proposed.model};
  const summary='집계 근거: '+source.name+' v'+provenance.version+' · 입력 '+calculated.total+'행 · 조건 일치 '+calculated.matched+'행'+
    (calculated.sum==null?'':' · 합계 '+calculated.sum+' · 평균 '+calculated.average)+
    (provenance.sample?' · 표본/시연 범위':'')+(proposed.model?' · 모델 '+proposed.model:'');
  try {
    const interpreted=await ask({work:{description:'수치는 브라우저 엔진에서 계산됨. work 내 집계 외 수치를 만들지 마세요.',
      name:source.name,sample:provenance.sample,calculated}});
    return {answer:summary+'\n\n'+interpreted.answer,calculated,provenance:{...provenance,interpretationModel:interpreted.model}};
  } catch {
    return {answer:summary+'\n\n계산 결과는 저장했습니다. AI 해석을 불러오지 못했습니다.',calculated,provenance};
  }
}
