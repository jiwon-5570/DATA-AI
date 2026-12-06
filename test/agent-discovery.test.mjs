import test from 'node:test';
import assert from 'node:assert/strict';
import {webEvidence,officialDetail,agentDiscovery} from '../worker/agent-discovery.js';
import {indicatorPreview} from '../worker/discovery-api.js';

const detail='https://www.data.go.kr/data/123/fileData.do';
test('웹 검색 제목과 원문 조회 이력을 구분하고 키가 포함된 링크를 제외한다',()=>{
  const {pages,events}=webEvidence([
    {type:'web_search_tool_result',tool_use_id:'search',content:[{url:detail,title:'검색 제목'},{url:detail+'?serviceKey=test'}]},
    {type:'web_fetch_tool_result',tool_use_id:'fetch',content:{type:'web_fetch_result',url:detail,content:{title:'문서 제목'}}},
    {type:'web_fetch_tool_result',content:{error_code:'url_not_allowed'}}
  ]);
  assert.equal(pages.length,1);
  assert.deepEqual([pages[0].title,pages[0].searchId,pages[0].fetchId],['문서 제목','search','fetch']);
  assert.equal(events[0].error,'url_not_allowed');
});

test('공식 상세의 데이터 식별자와 URL이 일치할 때만 원본 이름과 열을 채택한다',async t=>{
  const record={'@type':'Dataset',identifier:'123',url:detail,name:'통계',alternateName:'통계_2025',creator:{name:'자료 제공기관'},variableMeasured:[{name:'연도'}]};
  t.mock.method(globalThis,'fetch',async()=>new Response('<script type="application/ld+json">'+JSON.stringify(record)+'</script>'));
  const read=()=>officialDetail({url:detail},new AbortController().signal);
  const result=await read();
  assert.deepEqual([result.title,result.organization,result.sourceId,...result.metadataColumns],['통계_2025','자료 제공기관','123','연도']);
  record.identifier='124';assert.equal(await read(),null);
});

test('World Bank 미리보기는 지정한 국가·지표의 실제 행을 보존한다',async t=>{
  const code='SP.POP.TOTL',row={indicator:{id:code,value:'Population, total'},country:{value:'Korea, Rep.'},countryiso3code:'KOR',date:'2022',value:123};
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>Response.json([{},[row,{...row,countryiso3code:'USA'}]]));
  const req=new Request('https://studio.test/api/indicator-preview?country=KOR&start=2020&end=2022&indicator='+code);
  const preview=await (await indicatorPreview(req)).json();
  assert.equal(preview.rows.length,1);assert.equal(preview.rows[0].값,123);
  assert.match(preview.api,/date=2020%3A2022/);
  const invalid=await indicatorPreview(new Request(req.url.replace('KOR','112')));
  assert.equal(invalid.status,400);assert.equal(fetchMock.mock.callCount(),1);
});

test('스트리밍 탐색도 키 누락 원인을 전달하고 임의 후보를 만들지 않는다',async()=>{
  const result=await agentDiscovery(new Request('https://studio.test/api/agent-discovery',{method:'POST',headers:{accept:'application/x-ndjson'}}),{});
  const event=JSON.parse(await result.text());
  assert.equal(event.status,503);assert.equal(event.result.records,undefined);
});

test('빈 카탈로그에서 재검색은 한 번으로 끝나고 AI가 만든 식별자는 후보가 되지 않는다',async t=>{
  const queries=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.anthropic.com/v1/messages');
    const body=JSON.parse(options.body),tool=body.tool_choice.name;
    if(!tool)return Response.json({content:[{type:'server_tool_use',name:'web_search',id:'search'}]});
    queries.push(tool);
    const input=tool==='search_catalog'?{needs:['설문 원자료'],queries:['미확보기록가','미확보기록나']}:
      {matches:[{id:'invented',status:'fit',reason:'설명'}],missing:[],retry:'미확보기록다'};
    return Response.json({content:[{type:'tool_use',name:tool,input}]});
  });
  const request=new Request('https://studio.test/api/agent-discovery',{method:'POST',body:JSON.stringify({goal:'연구 조사'})});
  const result=await (await agentDiscovery(request,{ANTHROPIC_API_KEY:'fixture'})).json();
  assert.deepEqual(queries,['search_catalog','evaluate_fit','evaluate_fit']);
  assert.equal(result.searches.length,3);
  assert.deepEqual(result.records,[]);assert.deepEqual(result.missing,['설문 원자료']);
});

test('제공처 키와 웹 원문 도구 응답 없이 공개 목록에서 공식 표준데이터를 검증한다',async t=>{
  const path='/data/123/standard.do',detail='https://www.data.go.kr'+path;
  const schema={'@type':'Dataset',identifier:'123',url:detail,name:'공식 사고 표준데이터',creator:{name:'소관 부처'}};
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const target=new URL(url);
    if(target.hostname==='www.data.go.kr'){
      assert.equal(options.headers,undefined);
      if(target.pathname===path)return new Response('<script type="application/ld+json">'+JSON.stringify(schema)+'</script><strong class="key">제공기관</strong><div class="value">자료 기관</div>');
      assert.equal(target.searchParams.get('keyword'),'사고');
      return new Response('<a href="'+path+'">검색 표시명</a>');
    }
    const tool=JSON.parse(options.body).tool_choice.name;
    if(!tool)return Response.json({content:[]});
    const input=tool==='search_catalog'?{needs:['사고 이력'],queries:[],publicQuery:'사고'}:
      {matches:[{id:'data-go-kr:123',status:'fit',reason:'사고 이력'}],missing:[],retry:''};
    return Response.json({content:[{type:'tool_use',name:tool,input}]});
  });
  const request=new Request('https://studio.test/api/agent-discovery',{method:'POST',body:JSON.stringify({goal:'사고 이력 분석'})});
  const result=await (await agentDiscovery(request,{ANTHROPIC_API_KEY:'fixture'},'public-test')).json();
  assert.deepEqual(result.records.map(r=>[r.title,r.organization,r.detail]),[['공식 사고 표준데이터','자료 기관',detail]]);
  assert.equal(result.evidence.pages[0].recordId,'data-go-kr:123');
});
