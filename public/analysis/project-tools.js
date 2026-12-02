import {datasetColumns,datasetRange,datasetRowCount,legacyPreview} from './dataset-model.js';
import {summarizeAggregate,validateAggregatePlan} from './dataset-query.js';
import {analysisFields} from '../projects/analysis.js';

const bounded=(value,max=120)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
function keys(value,allowed) {
  if(!plain(value)||Object.keys(value).some(key=>!allowed.includes(key))) throw new Error('도구에 허용되지 않은 입력입니다.');
}
function progressResult(result) {
  return {total:result.total,matched:result.matched,filtered:result.filtered};
}
export function projectToolSources(sources) {
  return sources.filter(source=>!legacyPreview(source)&&source.dataset?.kind!=='sample');
}
export function describeToolSource(source) {
  return {id:source.id,name:source.name,columns:datasetColumns(source),rowCount:datasetRowCount(source),
    range:datasetRange(source),version:source.version||1,originalVersion:source.dataset?.originalVersion||source.cloudRef?.sha256||null,
    asOf:source.asOf||source.api?.lastSuccess||null};
}
function needColumn(source,value) {
  if(!bounded(value,170)||!datasetColumns(source).includes(value)) throw new Error('연결된 데이터셋에 없는 열입니다.');
  return value;
}
function aggregateInput(args,scope) {
  const value=validateAggregatePlan({tool:'aggregate_dataset',...args},scope);
  if(args.filter) keys(args.filter,['column','operator','value']);
  return value.options;
}
const one=(label,allowed,validate,execute,cost=1)=>({label,allowed,validate,execute,cost});
export const projectTools=Object.freeze({
  list_datasets:one('연결 데이터셋 목록',[],()=>({}),(step,ctx)=>ctx.sources.slice(0,20).map(describeToolSource),0),
  describe_dataset:one('스키마·기준일 확인',['datasetId'],()=>({}),(step,ctx)=>describeToolSource(ctx.get(step.datasetId)),0),
  profile_dataset:one('데이터 품질 프로파일',['datasetId'],()=>({}),async(step,ctx)=>{
    const result=await ctx.access.profile(step.datasetId,{},ctx.control);
    return {headers:result.headers,rows:result.rows.slice(0,40),totalColumns:result.rows.length,note:result.note};
  }),
  preview_dataset:one('선택 열 미리보기',['datasetId','columns'],(args,{get})=>{
    if(!Array.isArray(args.columns)||args.columns.length<1||args.columns.length>6) throw new Error('미리보기 열은 1~6개를 선택하세요.');
    return {columns:[...new Set(args.columns.map(column=>needColumn(get(args.datasetId),column)))]};
  },async(step,ctx)=>{
    const result=await ctx.access.preview(step.datasetId,{columns:step.options.columns,pageSize:5},ctx.control);
    return {columns:result.columns,previewRows:result.previewRows.map(row=>Object.fromEntries(result.columns.map(name=>[name,String(row[name]??'').slice(0,200)]))),...progressResult(result)};
  }),
  aggregate_dataset:one('행 수·합계·평균',['datasetId','value','group','filter'],(args,ctx)=>aggregateInput(args,ctx.sources),
    async(step,ctx)=>summarizeAggregate(await ctx.access.aggregate(step.datasetId,step.options,ctx.control))),
  filter_dataset:one('조건 일치 범위',['datasetId','filter'],(args,ctx)=>{
    if(!args.filter) throw new Error('필터 조건을 지정하세요.');
    return aggregateInput(args,ctx.sources);
  },async(step,ctx)=>progressResult(await ctx.access.aggregate(step.datasetId,step.options,ctx.control))),
  compare_periods:one('두 기간 비교',['datasetId','period','before','after','value'],(args,{get})=>{
    if(!bounded(args.before,40)||!bounded(args.after,40)||args.before===args.after) throw new Error('서로 다른 두 기간값을 지정하세요.');
    const source=get(args.datasetId);
    return {period:needColumn(source,args.period),value:needColumn(source,args.value),before:args.before,after:args.after};
  },async(step,ctx)=>{
    const {period,value,before,after}=step.options,results=[];
    for(const term of [before,after]) results.push(summarizeAggregate(await ctx.access.aggregate(step.datasetId,{
      columns:[period,value],value,filter:{column:period,operator:'eq',value:term}},ctx.control)));
    const [base,next]=results;
    return {value,before,after,base,next,change:base.sum!=null&&next.sum!=null?next.sum-base.sum:null};
  },2),
  calculate_indicator:one('합계 비율 계산',['datasetId','numerator','denominator'],(args,{get})=>{
    const source=get(args.datasetId);
    return {numerator:needColumn(source,args.numerator),denominator:needColumn(source,args.denominator)};
  },async(step,ctx)=>{
    const {numerator,denominator}=step.options,results=[];
    for(const value of [numerator,denominator]) results.push(summarizeAggregate(await ctx.access.aggregate(step.datasetId,{columns:[value],value},ctx.control)));
    const [a,b]=results;
    return {numerator:a.sum,denominator:b.sum,percent:a.sum!=null&&b.sum>0?a.sum/b.sum*100:null,formula:'분자 합계 ÷ 분모 합계 × 100',scope:a.matched};
  },2),
  rank_groups:one('그룹 순위',['datasetId','value','group','filter'],(args,ctx)=>{
    if(!args.group) throw new Error('순위의 그룹 열을 선택하세요.');
    return aggregateInput(args,ctx.sources);
  },async(step,ctx)=>{
    const result=await ctx.access.aggregate(step.datasetId,step.options,ctx.control);
    result.groups=result.groups.filter(group=>!step.options.value||group.numeric)
      .sort((a,b)=>step.options.value?b.sum-a.sum:b.count-a.count);
    return {...summarizeAggregate(result),order:step.options.value?'수치 합계 내림차순':'행 수 내림차순'};
  }),
  inspect_join:one('결합 키 검사',['datasetId','rightId','leftKey','rightKey','keyMode'],(args,{get})=>{
    if(args.datasetId===args.rightId||!['','text','month',undefined].includes(args.keyMode)) throw new Error('서로 다른 자료와 지원되는 키 비교 방식을 선택하세요.');
    return {rightId:get(args.rightId).id,leftKey:needColumn(get(args.datasetId),args.leftKey),
      rightKey:needColumn(get(args.rightId),args.rightKey),keyMode:args.keyMode||''};
  },async(step,ctx)=>{
    const {rightId,leftKey,rightKey,keyMode}=step.options;
    const result=await ctx.worker({task:'analyze',left:await ctx.access.descriptor(step.datasetId),right:await ctx.access.descriptor(rightId),
      settings:{},rightSettings:{},options:{columns:[leftKey],leftKey,rightKey,keyMode,innerJoin:true,allowMany:true,pageSize:1}},ctx.control);
    return {leftRows:result.total,expectedInnerRows:result.matched,...result.join};
  }),
  run_specialist_analysis:one('프로젝트 전문 분석',['datasetId','section','mapping'],(args,{get,sections})=>{
    const fields=analysisFields(args.section);
    if(!sections.includes(args.section)||!fields.length) throw new Error('현재 프로젝트가 허용한 전문 분석 화면을 선택하세요.');
    keys(args.mapping,fields);
    const source=get(args.datasetId);
    const mapping=Object.fromEntries(fields.filter(field=>!(field==='senior'&&args.section==='population'&&!args.mapping[field]))
      .map(field=>[field,needColumn(source,args.mapping[field])]));
    return {section:args.section,mapping};
  },async(step,ctx)=>{
    const result=await ctx.worker({task:'specialist',left:await ctx.access.descriptor(step.datasetId),settings:{},
      section:step.options.section,mapping:{source:step.datasetId,...step.options.mapping},options:{}},ctx.control);
    return {headers:result.headers,rows:result.rows.slice(0,25),resultRows:result.rows.length,inputRows:result.inputRows??result.used,note:result.note};
  }),
  create_chart:one('집계 차트 만들기',['from'],(args,{previous,dependencies})=>{
    if(!dependencies.includes(args.from)||!['aggregate_dataset','rank_groups'].includes(previous.get(args.from)?.tool))
      throw new Error('차트는 완료된 선행 그룹 집계를 선택하세요.');
    return {from:args.from};
  },(step,ctx)=>{
    const rows=ctx.results[step.options.from]?.data?.groups||[];
    if(!rows.length) throw new Error('차트를 만들 그룹 집계가 없습니다.');
    return {series:rows.map(group=>({label:group.key,value:group.sum??group.count})).filter(point=>Number.isFinite(point.value))};
  },0)
});

export function validateProjectPlan(proposed,{sources,sections=[]}) {
  keys(proposed,['purpose','steps']);
  if(!bounded(proposed.purpose,300)||!Array.isArray(proposed.steps)||!proposed.steps.length||proposed.steps.length>5) throw new Error('실행 계획은 1~5단계여야 합니다.');
  const eligible=projectToolSources(sources),previous=new Map();
  const get=id=>{
    const source=eligible.find(item=>item.id===id);
    if(!source) throw new Error('현재 프로젝트에 연결된 자료만 사용할 수 있습니다.');
    return source;
  };
  let cost=0;
  const steps=proposed.steps.map(step=>{
    keys(step,['id','tool','title','args','dependsOn']);
    if(typeof step.id!=='string'||!/^[a-z][a-z0-9_-]{0,24}$/.test(step.id)||previous.has(step.id)||
      !bounded(step.title,100)||typeof step.tool!=='string'||!Object.hasOwn(projectTools,step.tool)) throw new Error('단계 ID, 이름, 도구를 확인하세요.');
    const dependsOn=step.dependsOn||[];
    if(!Array.isArray(dependsOn)||new Set(dependsOn).size!==dependsOn.length||dependsOn.some(id=>!previous.has(id))) throw new Error('이미 나열된 단계만 선행 단계로 지정하세요.');
    const tool=projectTools[step.tool],args=step.args??{};
    keys(args,tool.allowed);
    if(tool.allowed.includes('datasetId')) get(args.datasetId);
    const options=tool.validate(args,{get,sources:eligible,sections,previous,dependencies:dependsOn});
    if((cost+=tool.cost)>6) throw new Error('한 계획에서 자료 조회는 최대 6회입니다.');
    const value={id:step.id,tool:step.tool,title:step.title.trim(),dependsOn,args,options,datasetId:args.datasetId};
    previous.set(step.id,value);
    return value;
  });
  return {purpose:proposed.purpose.trim(),steps,cost};
}
