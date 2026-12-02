import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {analyzeTable,csvRows,scanTable} from '../public/analysis/tabular-engine.js';
import {analyzeDatasetStream,summarizeDistricts,writeMaterializedCsv} from '../public/analysis/dataset-analysis.js';
import {buildDataset,legacyPreview,canUseInline} from '../public/analysis/dataset-model.js';
import {createDatasetAccess} from '../public/analysis/dataset-access.js';
import {queryWithClaude,validateAggregatePlan} from '../public/analysis/dataset-query.js';
import {analyzeRows} from '../public/projects/analysis.js';
import {getSourceData} from '../public/data.js';
import {collectWorkspaceRecords,prepareRestore} from '../public/storage/workspace-records.js';
import {calculatePolicy,defaultVariables,policyTargetEvidence} from '../public/simulation.js';

const input=text=>csvRows(new Blob([text]).stream());
const execution=options=>({options,settings:{encoding:'utf-8'},rightSettings:{}});

test('120,000행의 전문 상권 집계와 50행 미리보기 및 명시적 표본을 분리한다',async()=>{
  const rowCount=120000,parts=['area,period,category,sales,visits,active\n'];
  for(let block=0;block<rowCount;block+=1000) {
    let chunk='';
    for(let i=block;i<block+1000;i++) chunk+='A,2026-01,retail,'+(i+1)+',3,'+(i%2)+'\n';
    parts.push(chunk);
  }
  const blob=new Blob(parts);
  const options={columns:['area','period','category','sales','visits'],filter:{column:'active',operator:'eq',value:'1'}};
  const preview=await analyzeTable(csvRows(blob.stream()),options);
  assert.equal(preview.previewRows.length,50);
  assert.equal(preview.total,rowCount);assert.equal(preview.matched,60000);
  const make=kind=>buildDataset({kind,result:preview,execution:execution(options),originalRef:{kind:'local',id:'test'},at:'2026-01-01'});
  assert.equal(make('virtual').rows.length,0);
  assert.equal(make('virtual').dataset.rowCount,60000);
  assert.equal(make('sample').dataset.rowCount,50);
  assert.equal(make('sample').dataset.lineage.sample.page,1);
  const mapping={source:'local',area:'area',period:'period',category:'category',sales:'sales',visits:'visits'};
  const full=await analyzeDatasetStream('commerce',scanTable(csvRows(blob.stream()),options),null,mapping);
  assert.equal(full.rows[0][3],60000*60001);
  assert.equal(full.rows[0][4],180000);
  assert.equal(full.used,60000);
  const sample=analyzeRows('commerce',[{id:'local',rows:make('sample').rows}],mapping);
  assert.equal(sample.rows[0][3],50*51);
  assert.notEqual(sample.rows[0][3],full.rows[0][3]);
});

test('기존 페이지 등록본을 변경하지 않고 분석 및 원본 접근을 막는다',async()=>{
  const legacy={id:'old',origin:'analysis',rows:[{동명:'테스트',인구수:22}],provenance:{analysis:{page:1}}};
  assert.equal(legacyPreview(legacy),true);
  assert.equal(canUseInline(legacy),false);
  assert.deepEqual(getSourceData(legacy).rows,[]);
  assert.throws(()=>analyzeRows('statistics',[legacy],{source:'old'}),/미리보기/);
  assert.equal(legacy.rows[0].인구수,22);
  await assert.rejects(createDatasetAccess({sources:[legacy]}).descriptor(legacy.id),/미리보기/);
});

test('등록 데이터셋 참조는 프로필, 자료 버전, Drive 해시를 확인한다',async()=>{
  const sources=[
    {id:'foreign',profileId:'other',rows:[{x:1}]},
    {id:'inline',profileId:'p',version:2,rows:[{x:4}]},
    {id:'virtual',profileId:'p',rows:[],dataset:{schema:['x'],originalRef:{kind:'dataset',id:'inline',version:2},queryDefinition:{options:{columns:['x']}}}},
    {id:'drive',profileId:'p',rows:[],dataset:{schema:['x'],originalRef:{kind:'drive',key:'profiles/p/files/demo',sha256:'old'},queryDefinition:{options:{columns:['x']}}}}
  ];
  const access=createDatasetAccess({sources,profileId:'p',accountId:'u',getHead:()=>({sha256:'new'})});
  await assert.rejects(access.descriptor('foreign'),/작업공간/);
  assert.equal((await access.descriptor('virtual')).left.rows[0].x,4);
  sources[1].version=3;
  await assert.rejects(access.descriptor('virtual'),/버전/);
  await assert.rejects(access.descriptor('drive'),/Drive 원본이 변경/);
});

test('등록 자료 결합은 키 정규화, 다대다 표시, 결과 건수 및 처리 CSV를 검증한다',async()=>{
  const left='key,value\nＡ,1\n a,2\nb,3\n',right='id,name\na,first\nA,second\n';
  const options={columns:['key','value'],leftKey:'key',rightKey:'id',rightColumns:['name'],allowMany:true,keyMode:'text',innerJoin:true,
    rename:{value:'total'},trim:true,value:'value'};
  const result=await analyzeTable(input(left),options,input(right));
  assert.equal(result.matched,4);assert.equal(result.join.relationship,'다대다');
  assert.equal(result.sum,6);
  assert.equal(result.join.rightDuplicateRows,1);assert.equal(result.join.leftUnmatched,1);
  const csv=await writeMaterializedCsv(scanTable(input(left),options,input(right)));
  assert.equal(csv.rowCount,4);assert.match(await csv.blob.text(),/"key","total","결합 · name"/);
  const invalid=left+'a,4\n'.repeat(501);
  const duplicateRight='id,name\n'+'a,repeat\n'.repeat(200);
  await assert.rejects(analyzeTable(input(invalid),options,input(duplicateRight)),/100,000행/);
});

test('원본 순회에서 지역 기준일과 중복 처리 규칙이 유지된다',async()=>{
  const csv='동명,인구수,65세이상,기준일\n대명1동,20,10,2023\n대명1동,30,12,2024\n대명1동,32,14,2024\n';
  const geographic=await summarizeDistricts(input(csv),{aggregation:'average'});
  assert.equal(geographic.inputRows,3);
  assert.equal(geographic.rows[0].population,31);
  assert.equal(geographic.rows[0].senior,13);
  assert.equal(geographic.rows[0].dates.population,'2024');
});

test('작업자가 등록 원본의 전처리 정의를 다시 실행해 전문 모듈과 정책 대상에 연결한다',async()=>{
  const module=new URL('../public/analysis/tabular-worker.js',import.meta.url).href;
  const worker=new Worker(`import {parentPort} from 'node:worker_threads';
    globalThis.self={postMessage:value=>parentPort.postMessage(value)};
    await import(${JSON.stringify(module)});
    parentPort.on('message',data=>self.onmessage({data}));`,{eval:true});
  try {
    const primary={kind:'query',left:{name:'population.csv',size:65,kind:'local'},
      options:{columns:['지역','고령','공급','측정일'],transform:{column:'측정일',type:'date'},trim:true,
        calculated:{name:'정원차',left:'고령',right:'공급',operator:'subtract'}},settings:{}};
    primary.left.blob=new Blob(['지역,고령,공급,측정일\n A ,100,15,2026/1/2\n B,20,5,2026/2/3\n']);
    primary.left.size=primary.left.blob.size;
    const result=await new Promise((resolve,reject)=>{
      worker.on('error',reject);
      worker.on('message',message=>{if(message.error) reject(new Error(message.error));else if(message.result) resolve(message.result);});
      worker.postMessage({task:'specialist',left:primary,settings:{},options:{},section:'welfare',
        mapping:{source:'q',region:'지역',senior:'고령',supply:'공급'}});
    });
    assert.deepEqual(result.rows,[['A',100,15,150],['B',20,5,250]]);
    const selected=policyTargetEvidence({result:{...result,scope:{inputRows:2},provenance:[]},at:'2026-01-01'},0);
    assert.equal(selected.value,100);
    assert.equal(calculatePolicy('welfare',{...defaultVariables('welfare'),target:selected.value}).beneficiaries,100);
  } finally {await worker.terminate();}
});

test('AI 집계는 승인된 자료와 열만 사용하며 Claude에는 행 대신 집계값을 보낸다',async()=>{
  const sources=[{id:'count',name:'카운트',version:1,rows:[{value:2}]}];
  const plan={tool:'aggregate_dataset',datasetId:'count',value:'value'};
  assert.throws(()=>validateAggregatePlan({...plan,datasetId:'other'},sources),/연결된/);
  assert.throws(()=>validateAggregatePlan({...plan,value:'위조'},sources),/없는 열/);
  assert.throws(()=>validateAggregatePlan({...plan,script:'x'},sources),/계획/);
  const calls=[];
  const result=await queryWithClaude('합계는?',sources,{aggregate:async(id,options)=>{
    assert.equal(id,'count');assert.deepEqual(options.columns,['value']);
    return {total:1,matched:1,filtered:0,sum:2,numeric:1,groups:[],previewRows:[{secret:'private'}]};
  }},{stillAllowed:()=>true,fetcher:async(_route,request)=>{
    calls.push(JSON.parse(request.body).context);
    return Response.json({answer:calls.length===1?JSON.stringify(plan):'합계는 2입니다.',model:'test-model'});
  }});
  assert.equal(result.calculated.sum,2);
  assert.doesNotMatch(JSON.stringify(calls),/private/);
  assert.equal(result.provenance.model,'test-model');
});

test('프로젝트 내보내기·복원 시 연결한 데이터셋의 원본 참조가 유지된다',async()=>{
  const profile={id:'p',type:'personal',ownerScope:'account:u',name:'내 프로필'};
  const project={id:'q',profileId:'p',title:'프로젝트',sourceIds:['linked']};
  const base={id:'base',name:'원본',rows:[{x:1}]};
  const result=await analyzeTable(input('x\n1\n2'));
  const linked={id:'linked',name:'가상',...buildDataset({kind:'virtual',result,execution:execution({}),
    originalRef:{kind:'dataset',id:'base',version:1},at:'2026-01-01'})};
  const storage={readWorkspace:()=>({profiles:[profile],projects:[project]}),loadSources:async()=>[base,linked],
    read:(_key,fallback)=>fallback,readProject:(_id,_key,fallback)=>fallback};
  const pack=await collectWorkspaceRecords(storage,'u',{kind:'project',profileId:'p',projectId:'q'});
  assert.ok(pack.has('profiles/p/sources/base'));
  const restored=prepareRestore(new Map([...pack].map(([key,value])=>[key,value.data])),'u');
  assert.equal(restored.sources.get('p').find(item=>item.id==='linked').dataset.rowCount,2);
  assert.equal(restored.sources.get('p').find(item=>item.id==='linked').rows.length,0);
});
