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
const indicatorCache=new Map(),discoverRate=new Map();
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
  const result={id:'world-bank:'+code,title:record.name.slice(0,200),label,provider:'World Bank · World Development Indicators',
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

async function datasetSearch(request) {
  if(request.method!=='GET') return discoveryReply({error:'GET 요청만 지원합니다.'},405);
  if(request.headers.get('sec-fetch-site')==='cross-site') return discoveryReply({error:'동일 사이트에서 요청해 주세요.'},403);
  const fields=new URL(request.url).searchParams;
  if([...fields.keys()].some(key=>key!=='q')) return discoveryReply({error:'검색어만 입력할 수 있습니다.'},400);
  const q=fields.get('q')?.trim()||'';
  if(q.length<2||q.length>100) return discoveryReply({error:'검색어를 2~100자로 입력하세요.'},400);
  const client=request.headers.get('cf-connecting-ip')||'local',now=Date.now(),recent=discoverRate.get(client);
  if(recent&&now-recent.at<60000&&recent.count>=8) return discoveryReply({error:'검색 요청 한도에 도달했습니다.'},429);
  if(discoverRate.size>=500&&!discoverRate.has(client)) discoverRate.delete(discoverRate.keys().next().value);
  discoverRate.set(client,recent&&now-recent.at<60000?{at:recent.at,count:recent.count+1}:{at:now,count:1});
  const normalized=catalogTerm(q);
  const matches=worldBankIndicators.map(item=>({item,score:catalogTerm(item.join(' ')).split(/\s+/).reduce((sum,term)=>
    sum+(term.length>=2&&normalized.includes(term)?term.length:0),0)})).filter(item=>item.score).sort((a,b)=>b.score-a.score).slice(0,5);
  const checked=await Promise.allSettled(matches.map(({item:[code,label]})=>findWorldBankIndicator(code,label)));
  const records=checked.flatMap(item=>item.status==='fulfilled'?[item.value]:[]);
  if(checked.length&&!records.length) return discoveryReply({error:'World Bank 공식 지표를 조회하지 못했습니다. 잠시 후 다시 시도하세요.'},502);
  return discoveryReply({provider:'world-bank-wdi',coverage:'연결된 주요 WDI 지표의 공식 메타데이터',records,
    partial:checked.some(item=>item.status==='rejected')});
}

export {datasetSearch};
