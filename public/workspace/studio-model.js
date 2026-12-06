import {formatAnalysisValue} from '../projects/analysis.js';

const number=value=>value===null||value===undefined||String(value).trim()===''?null:Number(value);
const clean=(value,max=300)=>String(value??'').trim().slice(0,max);
const time=()=>new Date().toISOString();

export function buildCriterion(fields,id=crypto.randomUUID()) {
  const {direction,kind}=fields;
  const name=clean(fields.name,80), weight=number(fields.weight),target=number(fields.target);
  if(!name||!['benefit','cost','target'].includes(direction)||!Number.isFinite(weight)||weight<=0||weight>100||
    (direction==='target'&&!Number.isFinite(target))) throw new Error('기준명, 0 초과 100 이하의 가중치, 목표값을 확인하세요.');
  return {id,name,direction,weight,target:direction==='target'?target:null,unit:clean(fields.unit,40),
    kind:['cost','effect'].includes(kind)?kind:''};
}

export function evaluateAlternatives(criteria,alternatives) {
  const total=criteria.reduce((sum,item)=>sum+item.weight,0);
  if(!criteria.length||!Number.isFinite(total)||Math.abs(total-100)>1e-7||
    criteria.some(item=>!Number.isFinite(item.weight)||item.weight<=0))
    return {error:'양수 가중치의 합을 100%로 맞추세요.',rows:[]};
  const cells=alternative=>criteria.map(item=>{
    const cell=alternative.values?.[item.id], value=number(cell?.value);
    return Number.isFinite(value)&&clean(cell?.source)?value:null;
  });
  const inputs=alternatives.map(alternative=>({id:alternative.id,title:alternative.title,values:cells(alternative)}));
  const eligible=inputs.filter(item=>item.values.every(value=>value!==null));
  const bounds=criteria.map((item,index)=>{
    const values=eligible.map(row=>row.values[index]);
    const scale=Math.max(1,...values.map(Math.abs),item.direction==='target'?Math.abs(item.target):0);
    const comparable=values.map(value=>item.direction==='target'?Math.abs(value/scale-item.target/scale):value/scale);
    return {low:Math.min(...comparable),high:Math.max(...comparable),scale};
  });
  const rows=inputs.map(row=>{
    if(!row.values.every(value=>value!==null)) return {...row,score:null,normalized:[],contributions:[]};
    const normalized=criteria.map((criterion,index)=>{
      const {low,high,scale}=bounds[index],value=row.values[index]/scale;
      if(low===high) return 1;
      const distance=criterion.direction==='target'?Math.abs(value-criterion.target/scale):value;
      return criterion.direction==='benefit'?(distance-low)/(high-low):(high-distance)/(high-low);
    });
    const contributions=normalized.map((value,index)=>value*criteria[index].weight);
    return {...row,normalized,contributions,score:contributions.reduce((sum,value)=>sum+value,0)};
  });
  rows.sort((a,b)=>(b.score??-1)-(a.score??-1));
  const cost=criteria.findIndex(item=>item.kind==='cost'&&item.unit),effect=criteria.findIndex(item=>item.kind==='effect'&&item.unit);
  for(const row of rows) {
    const amount=row.values[cost],benefit=row.values[effect];
    const ratio=amount/benefit;
    row.efficiency=amount>=0&&benefit>0&&Number.isFinite(ratio)?ratio:null;
  }
  return {error:'',rows,eligible:eligible.length,comparisonUnit:cost>=0&&effect>=0?criteria[cost].unit+' / '+criteria[effect].unit:''};
}

export function sensitivityEvaluation(criteria,alternatives,id,weight) {
  const chosen=criteria.find(item=>item.id===id),other=100-(chosen?.weight??0);
  if(!chosen||other<=0||!Number.isFinite(weight)||weight<=0||weight>=100)
    return {error:'민감도를 계산하려면 두 기준 이상과 0~100 사이의 가중치가 필요합니다.',rows:[]};
  return evaluateAlternatives(criteria.map(item=>({...item,weight:item.id===id?weight:item.weight*(100-weight)/other})),alternatives);
}

export function buildAlternative(fields,criteria,evidence,simulations,previous) {
  const title=clean(fields.title,100);
  if(!title) throw new Error('대안 이름을 입력하세요.');
  const simulation=simulations.find(ref=>ref.id===fields.simulation);
  const values=Object.fromEntries(criteria.map(item=>{
    const metricId=fields['metric-'+item.id];
    if(metricId) {
      const metric=simulation?.metrics?.find(metric=>metric.id===metricId&&metric.unit===item.unit);
      if(!metric||!Number.isFinite(metric.value)) throw new Error(item.name+'에 연결할 시뮬레이션과 단위를 확인하세요.');
      return [item.id,{value:metric.value,source:simulation.title+' · '+metric.label+' · '+simulation.version,metricId}];
    }
    const value=number(fields['value-'+item.id]),source=clean(fields['source-'+item.id]);
    if(value!==null&&(!Number.isFinite(value)||!source)) throw new Error(item.name+'의 유한한 수치와 근거·계산 방법을 입력하세요.');
    return [item.id,{value,source}];
  }));
  return {id:previous?.id??crypto.randomUUID(),title,description:clean(fields.description,1500),
    assumptions:clean(fields.assumptions,800),constraints:clean(fields.constraints,800),risks:clean(fields.risks,800),
    validationStatus:fields.validationStatus==='reviewed'?'reviewed':'draft',
    evidenceRefs:evidence.filter(ref=>(fields.evidence||[]).includes(ref.id)).map(ref=>structuredClone(ref)),
    simulationRefs:simulation?[structuredClone(simulation)]:[],values,
    createdAt:previous?.createdAt??time(),updatedAt:time()};
}

export function snapshotDecision(state,id,reason) {
  const result=evaluateAlternatives(state.criteria,state.alternatives);
  if(result.error) throw new Error(result.error);
  if(result.eligible<2||!result.rows.some(row=>row.id===id&&row.score!==null))
    throw new Error('근거와 평가값이 완성된 대안을 두 개 이상 준비하세요.');
  if(!clean(reason,1200)) throw new Error('선정 이유를 입력하세요.');
  return {id:crypto.randomUUID(),selected:id,reason:clean(reason,1200),at:time(),
    criteria:structuredClone(state.criteria),alternatives:structuredClone(state.alternatives),...result};
}

export const reportTemplates={
  general:['일반 데이터 분석',['분석 목적','데이터 및 출처','분석 방법','분석 결과','결론','후속 과제']],
  policy:['정책 및 행정',['사업 배경','지역 현황','문제 정의','정책 대안','예산 및 시뮬레이션','타당성 검토','기대효과','추진 방안']],
  research:['연구',['연구 배경','연구 질문','자료 및 연구 방법','분석 결과','결과 해석','한계','결론 및 참고자료']],
  business:['기업 의사결정',['현황 및 핵심 문제','데이터 분석','대안 비교','비용 및 효과','주요 위험','실행 전략','최종 의사결정']]
};

export function newReport(title,type) {
  if(!Object.hasOwn(reportTemplates,type)||!clean(title,120)) throw new Error('보고서 제목과 유형을 확인하세요.');
  return {id:crypto.randomUUID(),title:clean(title,120),type,subtitle:'',sections:reportTemplates[type][1].map(title=>newReportSection(title)),versions:[]};
}
export function newReportSection(title='새 섹션') {
  return {id:crypto.randomUUID(),title,body:'',references:'',evidence:[],author:'user'};
}
export function updateReportSection(report,id,command) {
  const sections=[...report.sections],index=sections.findIndex(item=>item.id===id);
  if(index<0) return report;
  if(command==='delete') sections.splice(index,1);
  if(command==='up'||command==='down') {
    const to=index+(command==='up'?-1:1);
    if(to>=0&&to<sections.length) [sections[index],sections[to]]=[sections[to],sections[index]];
  }
  return {...report,sections};
}
export function reportSnapshot(report) {
  if(!report.sections.length||!clean(report.title,120)) throw new Error('보고서 제목과 섹션을 입력하세요.');
  return {...structuredClone({title:report.title,subtitle:report.subtitle,type:report.type,sections:report.sections}),
    version:report.versions.length+1,at:time()};
}
export function reportSections(snapshot) {
  return snapshot.sections.flatMap(section=>[
    {heading:section.title,lines:[...(section.aiAt?['AI 초안 생성 '+section.aiAt+' · 사용자 편집 및 저장']:[]),...section.body.split(/\r?\n/).filter(Boolean)]},
    ...section.evidence.map(ref=>({heading:ref.title,level:2,lines:[...(ref.lines||[]),...(ref.provenance||[]).map(item=>
      [item.name||item.sourceId,'v'+(item.version??'?'),item.originalVersion,item.rowCount==null?'':item.rowCount+'행',item.range].filter(Boolean).join(' · '))],
      rows:ref.id?.startsWith('analysis:')&&ref.rows?.length
        ?[ref.rows[0],...ref.rows.slice(1).map(row=>row.map(formatAnalysisValue))]
        :ref.rows})),
    ...(section.references?[{heading:'출처 및 참고자료',level:2,lines:section.references.split(/\r?\n/).filter(Boolean)}]:[])
  ]);
}
