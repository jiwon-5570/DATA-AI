const worldBankIndicators=[
  ['SP.POP.TOTL','총인구','인구 population demographics'],
  ['SP.POP.GROW','인구 증가율','인구 감소 증가 growth population demographics'],
  ['SP.POP.65UP.TO.ZS','고령인구 비율','고령 노인 돌봄 aging elderly welfare 복지 인구'],
  ['SL.UEM.1524.ZS','청년 실업률','청년 고용 실업 youth employment'],
  ['SP.URB.TOTL.IN.ZS','도시 인구 비율','도시 지역 도시화 urban population'],
  ['NY.GDP.MKTP.CD','국내총생산','경제 시장 규모 gdp economy market'],
  ['NE.CON.PRVT.CD','가계 소비 지출','소비 소비자 시장 상품 제품 매출 지출 consumption market sales'],
  ['FP.CPI.TOTL.ZG','소비자물가 상승률','물가 인플레이션 소비 inflation cpi'],
  ['SE.TER.ENRR','고등교육 취학률','교육 대학 학생 교육비 education research'],
  ['SH.XPD.CHEX.GD.ZS','경상의료비 비율','의료 복지 보건 예산 health welfare budget'],
  ['GC.XPN.TOTL.GD.ZS','정부 지출 비율','정부 예산 재정 정책 지출 budget finance'],
  ['EN.ATM.PM25.MC.M3','초미세먼지 노출','대기 환경 초미세먼지 climate air 환경오염'],
  ['EG.ELC.RNEW.ZS','재생에너지 발전 비율','에너지 탄소 기후 재생 renewable energy climate'],
  ['IT.NET.USER.ZS','인터넷 이용률','인터넷 디지털 기술 서비스 internet digital'],
  ['IS.ROD.PAVE.ZS','포장 도로 비율','도로 교통 운송 road transport']
];
const indicatorCache=new Map(),kosisCache=new Map(),dataPortalCache=new Map(),discoverRate=new Map();
const discoveryReply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const catalogTerm=text=>text.toLowerCase().normalize('NFKC');

async function readDiscoveryJson(response) {
  const reader=response.body?.getReader(),decoder=new TextDecoder();
  if(!reader) throw new Error('제공 기관의 응답 본문이 없습니다.');
  let size=0,text='';
  try {
    for(;;) {
      const {value,done}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>128*1024) throw new Error('제공 기관 응답 크기 한도 초과');
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
}

async function findWorldBankIndicator(code,label) {
  const previous=indicatorCache.get(code);
  if(previous&&Date.now()-previous.at<15*60*1000) return previous.result;
  const api='https://api.worldbank.org/v2/indicator/'+code+'?format=json&source=2';
  const response=await fetch(api,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(9000)});
  if(!response.ok) throw new Error('World Bank 응답 오류');
  const input=await readDiscoveryJson(response);
  const record=Array.isArray(input?.[1])?input[1].find(item=>item.id===code&&String(item.source?.id)==='2'):null;
  if(!record||typeof record.name!=='string'||!record.name.trim()) throw new Error('공식 지표를 확인할 수 없습니다.');
  const result={id:'world-bank:'+code,providerId:'world-bank',sourceId:code,checkedAt:new Date().toISOString(),authRequired:false,kind:'api',
    title:record.name.slice(0,200),label,provider:'World Bank · World Development Indicators',
    organization:typeof record.sourceOrganization==='string'?record.sourceOrganization.slice(0,400):'',
    description:typeof record.sourceNote==='string'?record.sourceNote.slice(0,600):'',
    unit:typeof record.unit==='string'?record.unit.slice(0,80):'',
    detail:'https://data.worldbank.org/indicator/'+code,
    api:'https://api.worldbank.org/v2/country/KOR/indicator/'+code+'?format=json&source=2&per_page=100',
    format:'JSON API',region:'국가·지역 단위 지표 · 지표별 제공 범위 확인 필요',
    coverage:'확인 필요',frequency:'확인 필요',modified:'확인 필요',terms:'https://www.worldbank.org/en/about/legal/terms-of-use-for-datasets'};
  indicatorCache.set(code,{at:Date.now(),result});
  return result;
}

const kosisGuide='https://kosis.kr/openapi/devGuide/devGuide_0701List.do';
const providerText=(value,max)=>typeof value==='string'?value.replace(/<[^>]*>/g,'').trim().slice(0,max):'';
function kosisLink(record) {
  for(const value of [record.LINK_URL,record.TBL_VIEW_URL]) {
    try {
      const url=new URL(value,'https://kosis.kr');
      if(['http:','https:'].includes(url.protocol)&&['kosis.kr','www.kosis.kr'].includes(url.hostname)&&
        !url.port&&!url.username&&!url.password&&['/statHtml/statHtml.do','/statisticsList/statisticsListIndex.do'].includes(url.pathname)) {
        const safe=new URL(url.pathname,'https://kosis.kr');
        for(const key of ['orgId','tblId','vw_cd','list_id','conn_path'])
          if(/^[\w.-]{1,120}$/.test(url.searchParams.get(key)||'')) safe.searchParams.set(key,url.searchParams.get(key));
        if(safe.searchParams.size) return safe.href;
      }
    } catch { /* Use the official portal when the result has no approved URL. */ }
  }
  return null;
}

async function searchKosis(query,key) {
  if(!key?.trim()) return {state:'missing-key',records:[]};
  const cached=kosisCache.get(query);
  if(cached&&Date.now()-cached.at<10*60*1000) return cached.result;
  const params=new URLSearchParams({method:'getList',apiKey:key.trim(),searchNm:query,format:'json',content:'json',resultCount:'20',startCount:'1'});
  const response=await fetch('https://kosis.kr/openapi/statisticsSearch.do?'+params,{
    headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(9000)
  });
  if(response.status===429) return {state:'quota',records:[]};
  if(response.status===401||response.status===403) return {state:'denied',records:[]};
  if(!response.ok) throw new Error('KOSIS upstream');
  const payload=await readDiscoveryJson(response);
  const error=payload?.err??payload?.[0]?.err;
  if(error!=null) {
    const code=String(error);
    if(code==='30') return {state:'ready',records:[]};
    if(['31','40','41','42'].includes(code)) return {state:'quota',records:[]};
    return {state:['10','11'].includes(code)?'denied':'upstream',records:[]};
  }
  if(!Array.isArray(payload)) throw new Error('KOSIS format');
  const records=[];
  for(const row of payload.slice(0,20)) {
    if(!row||!/^\w{1,40}$/.test(row.ORG_ID||'')||!/^\w{1,40}$/.test(row.TBL_ID||'')) continue;
    const title=providerText(row.TBL_NM,300),sourceId=row.ORG_ID+':'+row.TBL_ID,id='kosis:'+sourceId;
    if(!title||records.some(item=>item.id===id)) continue;
    const start=/^\d{4,8}$/.test(row.STRT_PRD_DE||'')?String(row.STRT_PRD_DE):null;
    const end=/^\d{4,8}$/.test(row.END_PRD_DE||'')?String(row.END_PRD_DE):null;
    records.push({id,providerId:'kosis',sourceId,title,label:title,provider:'KOSIS 국가통계포털',
      organization:providerText(row.ORG_NM,300),description:providerText(row.CONTENTS,600)||providerText(row.STAT_NM,400),
      region:null,coverage:[start,end].filter(Boolean).join(' ~ ')||null,start,end,unit:null,format:null,kind:null,
      detail:kosisLink(row),download:null,api:null,apiGuide:kosisGuide,authRequired:true,
      terms:'https://kosis.kr/openapi/introduce/introduce_02List.do',frequency:null,modified:null,checkedAt:new Date().toISOString()});
  }
  const result={state:'ready',records};
  if(kosisCache.size>=200) kosisCache.delete(kosisCache.keys().next().value);
  kosisCache.set(query,{at:Date.now(),result});
  return result;
}

function dataPortalRecord(row) {
  if(!row||row.is_deleted==='Y'||!/^\d{1,20}$/.test(String(row.id??''))) return null;
  const sourceId=String(row.id),title=providerText(row.title,300);
  if(!title) return null;
  let url;
  try {url=new URL(row.page_url);} catch {return null;}
  const path=url.pathname.match(/^\/data\/(\d{1,20})\/(fileData|openapi|linkedData|standardData)\.do$/);
  if(url.protocol!=='https:'||!['www.data.go.kr','data.go.kr'].includes(url.hostname)||
    url.port||url.username||url.password||path?.[1]!==sourceId) return null;
  const kind={fileData:'file',openapi:'api',linkedData:'link',standardData:'file'}[path[2]];
  return {id:'data-go-kr:'+sourceId,providerId:'data-go-kr',sourceId,title,label:title,provider:'공공데이터포털',kind,
    organization:providerText(row.org_nm,300),description:providerText(row.desc,600),category:providerText(row.new_category_nm||row.category_nm,100),
    detail:'https://www.data.go.kr'+url.pathname,format:null,region:null,coverage:null,unit:null,frequency:null,
    modified:/^\d{4}-\d{2}-\d{2}/.test(row.updated_at||'')?String(row.updated_at).slice(0,10):null,
    terms:null,download:null,api:null,authRequired:kind==='api'?true:null,checkedAt:new Date().toISOString()};
}

async function queryDataPortal(query,field,key) {
  const params=new URLSearchParams({page:'1',perPage:'10',returnType:'JSON',['cond['+field+'::LIKE]']:query});
  const response=await fetch('https://api.odcloud.kr/api/15077093/v1/dataset?'+params,{
    headers:{Accept:'application/json',Authorization:'Infuser '+key},redirect:'error',signal:AbortSignal.timeout(9000)
  });
  if(response.status===429) return {state:'quota',records:[]};
  if(response.status===401||response.status===403) return {state:'denied',records:[]};
  if(!response.ok) return {state:'upstream',records:[]};
  const payload=await readDiscoveryJson(response);
  if(!Array.isArray(payload?.data)) return {state:'upstream',records:[]};
  return {state:'ready',records:payload.data.slice(0,10).map(dataPortalRecord).filter(Boolean)};
}

async function searchDataPortal(query,credential) {
  const configured=credential?.trim();
  if(!configured||configured==='data-portal-test-key') return {state:'missing-key',records:[]};
  const cached=dataPortalCache.get(query);
  if(cached&&Date.now()-cached.at<10*60*1000) return cached.result;
  let key=configured;
  try {key=decodeURIComponent(key);} catch { /* Allow a plain key containing a percent sign. */ }
  if(!/^[\x21-\x7e]{1,250}$/.test(key)||key==='data-portal-test-key') return {state:'denied',records:[]};
  const results=await Promise.all(['title','keywords'].map(field=>queryDataPortal(query,field,key).catch(()=>({state:'upstream',records:[]}))));
  const ready=results.filter(item=>item.state==='ready');
  const records=[...new Map(ready.flatMap(item=>item.records).map(record=>[record.id,record])).values()];
  const state=ready.length===2?'ready':ready.length?'partial':
    ['quota','denied','upstream'].find(value=>results.some(item=>item.state===value));
  const result={state,records};
  if(state==='ready') {
    if(dataPortalCache.size>=200) dataPortalCache.delete(dataPortalCache.keys().next().value);
    dataPortalCache.set(query,{at:Date.now(),result});
  }
  return result;
}

async function datasetSearch(request,env={}) {
  if(request.method!=='GET') return discoveryReply({error:'GET 요청만 지원합니다.'},405);
  if(request.headers.get('sec-fetch-site')==='cross-site') return discoveryReply({error:'동일 사이트에서 요청해 주세요.'},403);
  const fields=new URL(request.url).searchParams;
  const provider=fields.get('provider')||'all';
  if([...fields.keys()].some(key=>!['q','provider'].includes(key))||!['all','world-bank','kosis','data-go-kr'].includes(provider))
    return discoveryReply({error:'검색 조건을 확인해 주세요.'},400);
  const q=fields.get('q')?.trim()||'';
  if(q.length<2||q.length>100) return discoveryReply({error:'검색어를 2~100자로 입력하세요.'},400);
  const client=request.headers.get('cf-connecting-ip')||'local',now=Date.now(),recent=discoverRate.get(client);
  if(recent&&now-recent.at<60000&&recent.count>=8) return discoveryReply({error:'검색 요청 한도에 도달했습니다.'},429);
  if(discoverRate.size>=500&&!discoverRate.has(client)) discoverRate.delete(discoverRate.keys().next().value);
  discoverRate.set(client,recent&&now-recent.at<60000?{at:recent.at,count:recent.count+1}:{at:now,count:1});
  const normalized=catalogTerm(q);
  const matches=worldBankIndicators.map(item=>({item,score:catalogTerm(item.join(' ')).split(/\s+/).reduce((sum,term)=>
    sum+(term.length>=2&&normalized.includes(term)?term.length:0),0)})).filter(item=>item.score).sort((a,b)=>b.score-a.score).slice(0,5);
  const includes=id=>provider==='all'||provider===id;
  const [checked,kosis,dataPortal]=await Promise.all([
    Promise.allSettled(includes('world-bank')?matches.map(({item:[code,label]})=>findWorldBankIndicator(code,label)):[]),
    includes('kosis')?searchKosis(q,env.KOSIS_API_KEY).catch(()=>({state:'upstream',records:[]})):null,
    includes('data-go-kr')?searchDataPortal(q,env.DATA_GO_KR_API_KEY).catch(()=>({state:'upstream',records:[]})):null
  ]);
  const records=checked.flatMap(item=>item.status==='fulfilled'?[item.value]:[]);
  const partial=checked.some(item=>item.status==='rejected');
  if(provider==='world-bank'&&checked.length&&!records.length)
    return discoveryReply({error:'World Bank 공식 지표를 조회하지 못했습니다. 잠시 후 다시 시도하세요.'},502);
  return discoveryReply({provider,records:[...(dataPortal?.records||[]),...(kosis?.records||[]),...records],partial,
    providers:{dataPortal:dataPortal?.state||null,kosis:kosis?.state||null,worldBank:includes('world-bank')?partial?'partial':'ready':null}});
}

async function indicatorPreview(request) {
  if(request.method!=='GET'||request.headers.get('sec-fetch-site')==='cross-site')return discoveryReply({error:'허용되지 않는 요청'},403);
  const q=new URL(request.url).searchParams,code=q.get('indicator'),country=q.get('country')||'KOR';
  const start=q.get('start'),end=q.get('end');
  if(!worldBankIndicators.some(([id])=>id===code)||!/^[A-Z]{3}$/.test(country)||!/^\d{4}$/.test(start)||!/^\d{4}$/.test(end)||Number(start)>Number(end)||Number(end)-Number(start)>99)return discoveryReply({error:'국가와 기간을 확인하세요.'},400);
  const api='https://api.worldbank.org/v2/country/'+country+'/indicator/'+code+'?'+new URLSearchParams({format:'json',source:'2',date:start+':'+end,per_page:'100'});
  try{
    const response=await fetch(api,{redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error();
    const data=await readDiscoveryJson(response);
    if(!Array.isArray(data?.[1]))return discoveryReply({error:'해당 국가·기간의 원본 행이 없습니다.'},404);
    const rows=data[1].filter(r=>r.indicator?.id===code&&r.countryiso3code===country).map(r=>({국가:r.country.value,국가코드:r.countryiso3code,연도:r.date,지표:r.indicator.value,값:r.value,단위:r.unit||null}));
    if(!rows.length)return discoveryReply({error:'원본 행이 없습니다.'},404);
    return discoveryReply({rows,api,checkedAt:new Date().toISOString()});
  }catch{return discoveryReply({error:'World Bank 원본 조회 실패'},502);}
}
export {datasetSearch,indicatorPreview};
