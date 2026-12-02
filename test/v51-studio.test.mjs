import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceDocx} from '../public/core/docx.js';
import {calculatePolicy,defaultVariables} from '../public/simulation.js';
import {buildAlternative,buildCriterion,evaluateAlternatives,newReport,reportSections,reportSnapshot,sensitivityEvaluation,snapshotDecision,updateReportSection} from '../public/workspace/studio-model.js';
import {acquisitionOf,buildRequirement,readinessOf,requirementStatus} from '../public/workspace/problem-model.js';
import {catalogPanel} from '../public/workspace/problem-view.js';
import {collectWorkspaceRecords,prepareRestore} from '../public/storage/workspace-records.js';
import worker from '../worker/index.js';

test('KOSIS 인증 누락, 할당량, 오류, 공식 응답의 키 및 외부 URL 제거',async()=>{
  const original=globalThis.fetch,env={KOSIS_API_KEY:'fixture-secret-never-return'};
  const lookup=(term,settings=env)=>worker.fetch(new Request('https://studio.example/api/dataset-search?'+new URLSearchParams({provider:'kosis',q:term}),
    {headers:{'cf-connecting-ip':'mock-kosis'}}),settings);
  let calls=0,reply;
  try {
    globalThis.fetch=async (url,options)=>{
      const target=new URL(url);calls++;
      assert.equal(target.origin,'https://kosis.kr');
      assert.equal(target.pathname,'/openapi/statisticsSearch.do');
      assert.equal(target.searchParams.get('apiKey'),env.KOSIS_API_KEY);
      assert.equal(options.redirect,'error');
      return reply();
    };
    assert.equal((await (await lookup('인구',{})).json()).providers.kosis,'missing-key');
    assert.equal(calls,0);
    reply=()=>Response.json({}, {status:429});
    assert.equal((await (await lookup('한도 초과')).json()).providers.kosis,'quota');
    reply=()=>Response.json([{err:'11',errMsg:env.KOSIS_API_KEY}]);
    const denied=await (await lookup('잘못된 키')).text();
    assert.equal(JSON.parse(denied).providers.kosis,'denied');
    assert.doesNotMatch(denied,/fixture-secret/);
    reply=()=>{throw new Error('https://private.example/?key='+env.KOSIS_API_KEY);};
    assert.equal((await (await lookup('상류 오류')).json()).providers.kosis,'upstream');
    reply=()=>Response.json([
      {ORG_ID:'101',TBL_ID:'DT_A',TBL_NM:'<b>주민등록인구</b>',ORG_NM:'공식 기관',CONTENTS:'인구 집계',STRT_PRD_DE:'2014',END_PRD_DE:'2024',
        LINK_URL:'http://kosis.kr/statHtml/statHtml.do?orgId=101&tblId=DT_A&apiKey='+env.KOSIS_API_KEY},
      {ORG_ID:'102',TBL_ID:'DT_B',TBL_NM:'별도 표',LINK_URL:'https://kosis.kr.example.com/hidden'},
      {ORG_ID:'../',TBL_ID:'BAD',TBL_NM:'제외'}
    ]);
    const result=await (await lookup('대구 남구 인구')).json();
    assert.equal(result.providers.kosis,'ready');
    assert.equal(result.records.length,2);
    const [record,other]=result.records;
    assert.equal(record.title,'주민등록인구');
    assert.equal(record.detail,'https://kosis.kr/statHtml/statHtml.do?orgId=101&tblId=DT_A');
    assert.equal(other.detail,'https://kosis.kr/');
    assert.equal(record.api,null);
    assert.equal(record.download,null);
    assert.doesNotMatch(JSON.stringify(result),/fixture-secret/);
    assert.match(catalogPanel({records:[record]},true),/내려받은 파일 등록/);
    const requirement=buildRequirement({name:record.title,source:record.detail,status:'후보 발견',required:true},{id:'need'});
    assert.equal(requirementStatus(requirement,[]),'후보 발견');
    assert.throws(()=>buildRequirement({...requirement,status:'분석 가능'},{id:'need'}),/연결/);
  } finally {globalThis.fetch=original;}
});

test('공공데이터포털은 제목과 키워드를 검색하고 공식 파일·오픈API 목록을 중복 없이 표시한다',async()=>{
  const original=globalThis.fetch,calls=[],key='fixture+secret=';
  const lookup=(term,env={DATA_GO_KR_API_KEY:encodeURIComponent(key)})=>worker.fetch(
    new Request('https://studio.example/api/dataset-search?'+new URLSearchParams({provider:'data-go-kr',q:term}),
      {headers:{'cf-connecting-ip':'mock-data-portal'}}),env);
  const file={id:'15001234',title:'<b>지역 인구</b>',org_nm:'제공기관',page_url:'https://www.data.go.kr/data/15001234/fileData.do?ignored=yes'};
  const api={id:'15005678',title:'인구 조회',page_url:'https://www.data.go.kr/data/15005678/openapi.do'};
  let status=200;
  try {
    globalThis.fetch=async (url,options)=>{
      const target=new URL(url),field=[...target.searchParams.keys()].find(key=>key.startsWith('cond['));
      calls.push(field);
      assert.equal(target.origin,'https://api.odcloud.kr');
      assert.equal(target.pathname,'/api/15077093/v1/dataset');
      assert.equal(target.searchParams.get('serviceKey'),null);
      assert.equal(options.headers.Authorization,'Infuser '+key);
      assert.equal(options.redirect,'error');
      if(status!==200) return Response.json({}, {status});
      return Response.json({data:field==='cond[title::LIKE]'?[file,
        {...api,id:'15009999',page_url:'https://not.data.go.kr/data/15009999/openapi.do'},
        {...api,id:'15009998'}, {...api,is_deleted:'Y'}]:[file,api]});
    };
    const missing=await (await lookup('인구',{})).json();
    assert.equal(missing.providers.dataPortal,'missing-key');
    assert.equal(calls.length,0);
    assert.match(catalogPanel({provider:'data-go-kr',query:'인구',done:true,providers:missing.providers},true),/공공데이터포털에서 이 검색어로 찾기/);
    const response=await lookup('지역 인구'),body=await response.text(),result=JSON.parse(body);
    assert.equal(result.providers.dataPortal,'ready');
    assert.equal(result.providers.worldBank,null);
    assert.deepEqual(calls.sort(),['cond[keywords::LIKE]','cond[title::LIKE]']);
    assert.deepEqual(result.records.map(record=>[record.title,record.kind,record.detail]),[
      ['지역 인구','file','https://www.data.go.kr/data/15001234/fileData.do'],
      ['인구 조회','api','https://www.data.go.kr/data/15005678/openapi.do']
    ]);
    assert.doesNotMatch(body,/fixture|ignored=yes/);
    assert.match(catalogPanel({records:[result.records[0]]},true),/내려받은 파일 등록/);
    assert.doesNotMatch(catalogPanel({records:[result.records[1]]},true),/내려받은 파일 등록/);
    assert.match(catalogPanel({provider:'data-go-kr'},true),/value="data-go-kr" selected>공공데이터포털/);
    await lookup('지역 인구');
    assert.equal(calls.length,2);
    status=401;
    assert.equal((await (await lookup('인증 오류')).json()).providers.dataPortal,'denied');
    status=429;
    assert.equal((await (await lookup('할당량 초과')).json()).providers.dataPortal,'quota');
  } finally {globalThis.fetch=original;}
});

test('독립 계산값으로 가중합, 동일 값, 누락, 목표 방향, 민감도 및 선정 이력을 검증한다',()=>{
  const criteria=[
    buildCriterion({name:'예산',direction:'cost',kind:'cost',unit:'원',weight:'40'},'cost'),
    buildCriterion({name:'수혜',direction:'benefit',kind:'effect',unit:'명',weight:'35'},'effect'),
    buildCriterion({name:'기간',direction:'target',target:'2',weight:'15'},'time'),
    buildCriterion({name:'최소 운영 인력',direction:'cost',weight:'10'},'staff')
  ];
  const alternative=(id,raw)=>({id,title:id,values:Object.fromEntries(criteria.map(({id},index)=>[id,{value:raw[index],source:'사용자 검토'}]))});
  const alternatives=[alternative('A',[100,10,2,3]),alternative('B',[200,40,3,3]),alternative('C',[300,20,6,3]),alternative('미완성',[500,999,null,7])];
  const result=evaluateAlternatives(criteria,alternatives);
  assert.deepEqual(result.rows.map(row=>row.id),['B','A','C','미완성']);
  const [b,a,c,unknown]=result.rows;
  assert.equal(a.score,65);
  assert.ok(Math.abs(b.score-76.25)<1e-9);
  assert.ok(Math.abs(c.score-(10+35/3))<1e-9);
  assert.equal(a.efficiency,10);
  assert.equal(unknown.score,null);
  assert.match(evaluateAlternatives(criteria.slice(1),alternatives).error,/100/);
  assert.equal(sensitivityEvaluation(criteria,alternatives,'effect',70).rows[0].id,'B');
  const snapshot=snapshotDecision({criteria,alternatives},'A','사업비와 실행 기간을 우선합니다.');
  alternatives[0].title='새 제목';
  assert.equal(snapshot.alternatives[0].title,'A');
});

test('복지 시연 시나리오 세 가지를 실제 정책 산식으로 연결하고 단위가 다른 지표를 거부한다',()=>{
  const criteria=[buildCriterion({name:'사업비',direction:'cost',kind:'cost',unit:'원',weight:'60'},'cost'),
    buildCriterion({name:'수혜자',direction:'benefit',kind:'effect',unit:'명',weight:'40'},'effect')];
  const scenarios=[['운영 확대',2,0,12_000_000,100],['신규 거점',3,45_000_000,8_000_000,120],['방문 돌봄',10,0,4_000_000,32]]
    .map(([title,units,installCost,operatingCost,capacity],index)=>{
      const variables={...defaultVariables('welfare'),units,installCost,operatingCost,capacity};
      const actual=calculatePolicy('welfare',variables);
      return {id:'s'+index,title,version:'fixture-v1',metrics:[{id:'cost',unit:'원',value:actual.total,label:'총 사업비'},
        {id:'benefits',unit:'명',value:actual.beneficiaries,label:'가정 기반 수혜'}]};
    });
  const alternatives=scenarios.map(item=>buildAlternative({title:item.title,simulation:item.id,'metric-cost':'cost','metric-effect':'benefits'},criteria,[],scenarios));
  assert.deepEqual(alternatives.map(item=>item.values.cost.value),[72_000_000,207_000_000,120_000_000]);
  assert.deepEqual(alternatives.map(item=>item.values.effect.value),[200,360,320]);
  assert.equal(evaluateAlternatives(criteria,alternatives).rows[0].title,'방문 돌봄');
  assert.throws(()=>buildAlternative({title:'오류',simulation:'s0','metric-cost':'benefits'},criteria,[],scenarios),/단위/);
});

test('보고서 순서 및 과거 근거를 보존하고 한국어 편집 문서의 패키지와 표를 읽는다',async()=>{
  const report=newReport('복지 근거 보고서','policy');
  assert.equal(report.sections.length,8);
  const second=report.sections[1];
  const revised=updateReportSection(report,second.id,'up');
  assert.equal(revised.sections[0].id,second.id);
  second.body='복지 수요 & 공급 조건\n- 증거 확인\n1. 지표 재계산';
  second.evidence=[{id:'analysis:welfare',title:'복지 분석',version:'at-1',
    provenance:[{id:'dataset',name:'인구',version:1,rowCount:120000}],rows:[['지역','추정 인원'],['대명동',34]]}];
  const snapshot=reportSnapshot(revised);
  second.evidence[0].provenance[0].version=2;
  assert.equal(snapshot.sections[0].evidence[0].provenance[0].version,1);
  assert.equal(updateReportSection(revised,second.id,'delete').sections.length,7);
  const blob=createWorkspaceDocx(snapshot.title,reportSections(snapshot),{subtitle:'합성 시연 자료',date:'2026-12-02'});
  const bytes=new Uint8Array(await blob.arrayBuffer()),zipView=new DataView(bytes.buffer);
  const parts=new Map(),decoder=new TextDecoder();
  for(let offset=0;zipView.getUint32(offset,true)===0x04034b50;) {
    const size=zipView.getUint32(offset+18,true),length=zipView.getUint16(offset+26,true),start=offset+30+length;
    parts.set(decoder.decode(bytes.subarray(offset+30,start)),decoder.decode(bytes.subarray(start,start+size)));
    offset=start+size;
  }
  assert.match(parts.get('word/document.xml'),/복지 수요 &amp; 공급 조건[\s\S]*인구 · v1 · 120000행[\s\S]*<w:tbl>[\s\S]*대명동/);
  assert.match(parts.get('word/styles.xml'),/w:styleId="Heading2"/);
  assert.match(parts.get('word/_rels/document.xml.rels'),/Target="styles.xml"/);
  assert.match(parts.get('word/document.xml'),/<w:numId w:val="1"[\s\S]*<w:numId w:val="2"/);
  assert.match(parts.get('word/numbering.xml'),/<w:numFmt w:val="decimal"/);
});

test('등록과 품질 검토율을 분리하고 이전 자료 버전이 갱신되면 검토를 다시 요청한다',()=>{
  const source={id:'welfare',version:2,type:'CSV',rows:[{지역:'대명동',시설:'3'},{지역:'대명동',시설:'3'},{지역:'봉덕동',시설:''}]};
  const requested={name:'복지 시설 수',columns:'지역, 시설',joinKey:'지역',required:true};
  const linked=buildRequirement({...requested,status:'등록 완료'},{source,id:'need'});
  assert.equal(acquisitionOf([linked],[source]).percent,100);
  assert.equal(readinessOf([linked],[source]).percent,0);
  assert.equal(linked.quality.nulls,1);
  assert.equal(linked.quality.duplicateRows,1);
  assert.equal(linked.quality.joinKeyInSchema,true);
  assert.throws(()=>buildRequirement({...requested,columns:'지역, 수혜',status:'분석 가능'},{source,id:'need'}),/수혜/);
  const reviewed=buildRequirement({...requested,status:'분석 가능'},{source,id:'need'});
  assert.equal(readinessOf([reviewed],[source]).percent,100);
  assert.equal(requirementStatus(reviewed,[{...source,version:3}]),'갱신 필요');
});

test('새 의사결정·보고서 상태와 검색 근거를 계정 범위의 프로젝트 이동에 포함한다',async()=>{
  const profile={id:'p',type:'personal',ownerScope:'account:owner',name:'개인 프로필'},project={id:'q',profileId:'p',title:'지역 복지 연구',sourceIds:['source']};
  const source={id:'source',name:'사용자 등록',rows:[{지역:'대명동'}],provenance:{catalogId:'kosis:101:DT_SAMPLE',officialDetail:'https://kosis.kr/'}};
  const report=newReport('복지 검토','research');
  report.versions.push(reportSnapshot(report));
  const records=new Map([['decision-studio',{criteria:[],alternatives:[],history:[{id:'decision-v1'}]}],['report-studio',[report]]]);
  const storage={readWorkspace:()=>({profiles:[profile],projects:[project]}),read:(_key,fallback)=>fallback,
    loadSources:async ()=>[source],readProject:(_id,key,fallback)=>records.get(key)??fallback};
  const selection={kind:'project',profileId:'p',projectId:'q'};
  const pack=await collectWorkspaceRecords(storage,'owner',selection),wrong=await collectWorkspaceRecords(storage,'other',selection);
  assert.equal(wrong.size,1);
  const restored=prepareRestore(new Map([...pack].map(([key,value])=>[key,value.data])),'owner');
  assert.equal(restored.states.find(item=>item.key==='report-studio').value[0].versions.length,1);
  assert.equal(restored.states.find(item=>item.key==='decision-studio').value.history[0].id,'decision-v1');
  assert.equal(restored.sources.get('p')[0].provenance.catalogId,source.provenance.catalogId);
});
