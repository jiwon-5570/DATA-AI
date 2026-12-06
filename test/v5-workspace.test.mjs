import test from 'node:test';
import assert from 'node:assert/strict';
import {executeProjectPlan,proposeProjectPlan,executionKey} from '../public/analysis/project-execution.js';
import {validateProjectPlan} from '../public/analysis/project-tools.js';
import {buildBlock,buildRequirement,editBlocks,projectDraft,projectLineage,readinessOf,requirementStatus,saveWorkflowStep,statusOfStep} from '../public/workspace/problem-model.js';
import {catalogPanel,workflowWorkspace} from '../public/workspace/problem-view.js';
import {collectWorkspaceRecords,prepareRestore} from '../public/storage/workspace-records.js';
import worker from '../worker/index.js';

const sales={id:'sales',name:'판매',profileId:'p',version:1,rows:[{상권:'가',기간:'2026-01',업종:'소매',매출:4,유동인구:2}]};
const executionPlan={purpose:'판매 비교',steps:[
  {id:'describe',title:'판매 열 확인',tool:'describe_dataset',args:{datasetId:'sales'}},
  {id:'group',title:'상권별 합계',tool:'rank_groups',args:{datasetId:'sales',value:'매출',group:'상권'},dependsOn:['describe']},
  {id:'chart',title:'결과 표시',tool:'create_chart',args:{from:'group'},dependsOn:['group']}
]};
const scope={sources:[sales],sections:['commerce']};

test('목표와 실제 등록 스키마를 프로젝트 및 데이터 요구 초안에 반영한다',()=>{
  assert.equal(projectDraft('청년 인구 감소 원인',{}).template,'population-policy');
  assert.equal(projectDraft('우리 회사의 매출을 비교',{}).template,'general-business');
  assert.equal(projectDraft('자료 검토',{missing:['월별 비교 자료']},[sales]).template,'local-commerce');
  const drafted=projectDraft('자료 검토',{missing:['월별 비교 자료'],questions:['어느 상권인가?']},[sales]);
  assert.equal(drafted.status,'일부 데이터 확보 후 실행 가능');
  assert.equal(drafted.required[0].name,'월별 비교 자료');
  assert.deepEqual(drafted.questions,['어느 상권인가?']);
  assert.deepEqual(drafted.sourceIds,['sales']);
});

test('준비도는 수동 확인된 필수 Dataset과 버전을 추적한다',()=>{
  const verified=buildRequirement({name:'매출',required:true,status:'분석 가능'},{id:'required',source:sales});
  const missing=buildRequirement({name:'연령',required:true,status:'미확보'},{id:'other'});
  assert.deepEqual(readinessOf([verified,missing],[sales]),{verified:1,required:2,percent:50});
  assert.equal(requirementStatus(verified,[{...sales,version:2}]),'갱신 필요');
  assert.equal(requirementStatus(verified,[sales],()=>true),'갱신 필요');
  assert.throws(()=>buildRequirement({name:'미확정',status:'분석 가능'},{id:'invalid'}),/연결/);
});

test('계획은 연결 자료와 승인 도구만 사용하고 앞선 단계만 참조한다',()=>{
  assert.equal(validateProjectPlan(executionPlan,scope).cost,1);
  assert.throws(()=>validateProjectPlan({...executionPlan,steps:[{...executionPlan.steps[0],args:{datasetId:'other-project'}}]},scope),/연결된/);
  assert.throws(()=>validateProjectPlan({...executionPlan,steps:[{...executionPlan.steps[0],tool:'delete_file'}]},scope),/도구/);
  assert.throws(()=>validateProjectPlan({...executionPlan,steps:[{...executionPlan.steps[0],args:{datasetId:'sales',code:'return'}}]},scope),/허용/);
  assert.throws(()=>validateProjectPlan({...executionPlan,steps:[{...executionPlan.steps[0],dependsOn:['describe']}]},scope),/선행/);
  assert.throws(()=>validateProjectPlan({...executionPlan,steps:[{...executionPlan.steps[1],dependsOn:[],args:{datasetId:'sales',group:'위조'}}]},scope),/없는 열/);
});

test('선택 단계, 중단, 실패 후 재시도와 차트 출처를 기록한다',async()=>{
  let calls=0,fail=true;
  const ctx={...scope,stillAllowed:()=>true,access:{aggregate:async(_id,_options,{signal})=>{
    signal.throwIfAborted();calls++;
    if(fail) throw new Error('시험 오류');
    return {total:120000,matched:120000,filtered:0,sum:700,numeric:1,groups:[{key:'가',sum:700,count:1,numeric:1}]};
  }}};
  const partial=await executeProjectPlan(executionPlan,['chart'],ctx);
  assert.equal(partial.chart.status,'대기');assert.equal(calls,0);
  const failed=await executeProjectPlan(executionPlan,['describe','group','chart'],ctx);
  assert.equal(failed.group.status,'실패');assert.equal(failed.chart.status,'대기');
  fail=false;
  const retried=await executeProjectPlan(executionPlan,['group','chart'],ctx,{previous:failed});
  assert.equal(retried.chart.data.series[0].value,700);
  assert.equal(retried.chart.provenance[0].id,'sales');
  const cancel=new AbortController();
  const cancelled=await executeProjectPlan(executionPlan,['describe','group','chart'],ctx,{signal:cancel.signal,
    onUpdate:states=>{if(states.describe?.status==='완료') cancel.abort();}});
  assert.equal(cancelled.group.status,'취소');
});

test('모델은 계획 후보만 만들고 승인 전 Worker를 실행하지 않는다',async()=>{
  const calls=[];
  const result=await proposeProjectPlan('합계', {...scope,project:{objective:'검토'},fetcher:async(_url,init)=>{
    calls.push(JSON.parse(init.body));
    return Response.json({answer:'\x60\x60\x60json\n'+JSON.stringify(executionPlan)+'\n\x60\x60\x60',model:'fixture'});
  }});
  assert.equal(result.plan.steps.length,3);assert.equal(calls.length,1);
  assert.equal(calls[0].context.projectPlanning.datasets[0].rowCount,1);
  assert.doesNotMatch(JSON.stringify(calls),/"rows":/);
});

test('AI 단계 이름을 정규화하고 지원하지 않는 단계와 후속 단계만 제외한다',async()=>{
  const ask=steps=>proposeProjectPlan('합계',{...scope,project:{},fetcher:async()=>Response.json({
    answer:JSON.stringify({purpose:'판매 검토',steps})
  })});
  const [describe,group,chart]=executionPlan.steps;
  const invalid={id:'unsupported',title:'시설 시뮬레이션',tool:'simulate_facilities',args:{}};
  const result=await ask([{...describe,id:'단계 1'},{...group,dependsOn:['단계 1']},chart,invalid,
    {...describe,id:'later',dependsOn:['unsupported']}]);
  assert.equal(result.plan.steps.length,3);
  assert.deepEqual(result.plan.steps[1].dependsOn,['s1']);
  assert.equal(result.plan.steps[2].args.from,'s2');
  assert.match(result.notice,/2개 단계/);
  assert.doesNotThrow(()=>validateProjectPlan(result.plan,scope));
  const fallback=await ask([invalid]);
  assert.equal(fallback.plan.steps[0].tool,'list_datasets');
  assert.match(fallback.notice,/기본 자료 점검/);
});

test('단계 선행 관계와 자료 부족을 검증하고 문서 블록을 수정한다',()=>{
  const first={id:'a',title:'문제 정의',status:'완료',note:'기존 메모'};
  const second={id:'b',title:'자료 확인',status:'시작 전',depends:'a'};
  assert.throws(()=>saveWorkflowStep([first,second],{...first,dependsOn:['b']},0),/순환/);
  const needs=buildRequirement({name:'자료',required:true,status:'미확보'},{id:'required'});
  const next=saveWorkflowStep([first,second],{...second,requirementIds:[needs.id]},1);
  assert.equal(statusOfStep(next[1],next,[needs],[],()=>false).blocked,true);
  const block=buildBlock({type:'dataset',ref:'sales'},{id:'block',sources:[sales],refs:{}});
  const text=buildBlock({type:'note',text:'검증 근거'},{id:'note',sources:[],refs:{}});
  assert.deepEqual(editBlocks([block,text],'up',text).map(item=>item.id),['note','block']);
  assert.throws(()=>buildBlock({type:'link',text:'javascript:alert(1)'},{id:'fake',sources:[],refs:{}}),/HTTPS/);
  assert.match(workflowWorkspace(next,{view:'board',requirements:[needs],sources:[],stale:()=>false,href:()=>'',refs:{modules:[]}}),/차단 · 1/);
  assert.equal(next[0].note,'기존 메모');
});

test('프로젝트 동기화 및 이전 자료 복원에서 블록·요구사항·실행 이력을 보존한다',async()=>{
  const profile={id:'p',type:'personal',ownerScope:'account:u',name:'내 프로필'};
  const project={id:'q',profileId:'p',title:'프로젝트',sourceIds:['sales'],dataRequirements:[{id:'n',name:'판매'}]};
  const stage=[{id:'a',title:'분석',blocks:[{id:'d',type:'dataset',ref:'sales'}]}];
  const reviews=[{topic:'원인 검토',text:'기간별 구성을 확인한다',actor:'담당자',at:'2026-01-01',evidence:[{id:'data:sales',version:1}]}];
  const execution={runId:'run',plan:executionPlan,states:{describe:{status:'완료'}}};
  const storage={readWorkspace:()=>({profiles:[profile],projects:[project]}),loadSources:async()=>[sales],read:(_key,fallback)=>fallback,
    readProject:(_id,key,fallback)=>key==='workflow'?stage:key==='investigation-reviews'?reviews:key===executionKey?execution:fallback};
  const records=await collectWorkspaceRecords(storage,'u');
  const result=prepareRestore(new Map([...records].map(([key,value])=>[key,value.data])),'u');
  assert.deepEqual(result.projects[0].dataRequirements,project.dataRequirements);
  assert.deepEqual(result.states.find(item=>item.key==='workflow').value,stage);
  assert.deepEqual(result.states.find(item=>item.key==='investigation-reviews').value,reviews);
  assert.deepEqual(result.states.find(item=>item.key===executionKey).value,execution);
});

test('계보는 원본 연결을 표시하고 버전이 달라진 확정 결과를 갱신 대상으로 표시한다',()=>{
  const updated={...sales,version:2,dataset:{originalRef:{name:'월별 매출.csv'},originalVersion:'hash-v2'}};
  const graph=projectLineage({sources:[updated],
    analyses:{commerce:{at:'2026-01-01',result:{provenance:[{id:sales.id,name:sales.name,version:1}]}}},
    executions:[{plan:executionPlan,states:{group:{status:'완료',provenance:[sales]}}}]});
  assert.deepEqual(graph[0].parents,['월별 매출.csv']);
  assert.equal(graph[0].version,'hash-v2');
  assert.equal(graph[1].label,'매출·유동인구·업종');
  assert.equal(graph[1].status,'갱신 필요');
  assert.equal(graph[2].status,'갱신 필요');
});

test('공식 데이터 검색은 고정 출처로만 요청하고 미확인 필드를 구분한다',async()=>{
  const fetcher=globalThis.fetch,urls=[];
  try {
    globalThis.fetch=async(url,options)=>{
      urls.push(url);assert.equal(options.redirect,'error');
      const code=new URL(url).pathname.split('/').at(-1);
      return Response.json([{},[{id:code,name:'<Official fixture>',source:{id:'2'},sourceNote:'공식 메타데이터'}]]);
    };
    const response=await worker.fetch(new Request('https://studio.example/api/dataset-search?q='+encodeURIComponent('도로')),{}),value=await response.json();
    assert.equal(response.status,200);assert.equal(value.records[0].coverage,'확인 필요');
    assert.ok(urls.every(url=>url.startsWith('https://api.worldbank.org/v2/indicator/')));
    assert.doesNotMatch(catalogPanel({records:value.records},true),/<Official fixture>/);
    assert.match(catalogPanel({records:value.records},true),/공식 출처 열기/);
    assert.equal((await worker.fetch(new Request('https://studio.example/api/dataset-search?q=도로&url=http://127.0.0.1/'),{})).status,400);
    assert.equal((await worker.fetch(new Request('https://studio.example/api/dataset-search?q=도로',{headers:{'Sec-Fetch-Site':'cross-site'}}),{})).status,403);
  } finally {globalThis.fetch=fetcher;}
});
