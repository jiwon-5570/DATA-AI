import {decodeTable,parseRows} from '../data.js';

export const apiAuthModes=['service','header','bearer','none'];
const apiResponseFormats=['auto','JSON','CSV','TSV','GeoJSON','XML'];
const resultErrors={
  '20':'API 이용 권한이 없습니다. 제공처에서 활용 신청이 승인됐는지 확인하세요.',
  '22':'API의 일일 호출 한도를 초과했습니다.',
  '23':'API의 초당 호출 한도를 초과했습니다. 잠시 후 다시 시도하세요.',
  '30':'API 키가 등록되어 있지 않습니다. 키와 활용 신청 상태를 확인하세요.',
  '31':'API 키 또는 서비스 이용 기간이 만료되었습니다.'
};

function apiRequest(form) {
  let url;
  try {url=new URL(form.get('endpoint'));} catch {throw new Error('올바른 HTTPS 요청 주소를 입력해 주세요.');}
  if(url.protocol!=='https:'||url.username||url.password) throw new Error('사용자 정보가 포함되지 않은 HTTPS 주소를 입력해 주세요.');
  const auth=form.get('auth'),secret=String(form.get('secret')||'').trim(),headers=new Headers();
  if(!apiAuthModes.includes(auth)) throw new Error('인증 방식을 선택해 주세요.');
  if(auth!=='none'&&!secret) throw new Error('API 키 또는 토큰을 입력해 주세요.');
  if(auth==='service') {
    const param=String(form.get('param')||'serviceKey').trim();
    if(!param) throw new Error('API 문서에 표시된 키 매개변수 이름을 입력해 주세요.');
    let value=secret;
    if(url.hostname==='api.odcloud.kr'||url.hostname.endsWith('.data.go.kr')) {
      try {value=decodeURIComponent(secret);} catch { /* A decoded key can contain a literal percent sign. */ }
    }
    url.searchParams.set(param,value);
  }
  if(auth==='bearer'||auth==='header') {
    const name=auth==='bearer'?'Authorization':String(form.get('headerName')||'X-API-Key').trim();
    const value=auth==='bearer'?'Bearer '+secret:secret;
    if(!/^[A-Za-z][A-Za-z0-9-]{0,49}$/.test(name)||/^(?:sec-|proxy-|cookie$|host$|origin$|referer$|connection$|content-length$)/i.test(name)||
      !/^[\x20-\x7e]+$/.test(value)) throw new Error('API 문서의 헤더 이름과 키 형식을 확인해 주세요.');
    headers.set(name,value);
  }
  return {url,headers};
}

async function readApiText(response) {
  const reader=response.body?.getReader();
  if(!reader) throw new Error('API에서 응답 본문을 받지 못했습니다.');
  let bytes=0,finished=false;
  const chunks=[];
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done) {finished=true;break;}
      bytes+=value.byteLength;
      if(bytes>2_000_000) throw new Error('응답이 2 MB를 넘습니다. 요청 주소의 페이지 크기나 조회 기간을 줄여 주세요.');
      chunks.push(value);
    }
  } finally {
    if(!finished) await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  return decodeTable(await new Blob(chunks).arrayBuffer());
}

function apiFormat(raw,requested,contentType) {
  if(!raw) throw new Error('API가 빈 응답을 반환했습니다. 요청 조건을 확인해 주세요.');
  if(/^<(?:!doctype\s+html|html)\b/i.test(raw)) throw new Error('API 대신 웹페이지가 응답했습니다. 제공처 문서의 실제 호출 주소를 입력해 주세요.');
  if(requested!=='auto') return requested;
  if(/^[\[{]/.test(raw)) return 'JSON';
  if(raw.startsWith('<')) return 'XML';
  return contentType?.includes('tab-separated')||raw.split(/\r?\n/,1)[0].includes('\t')?'TSV':'CSV';
}

export async function fetchApiRows(form) {
  const {url,headers}=apiRequest(form);
  const requested=String(form.get('format')||'auto');
  if(!apiResponseFormats.includes(requested)) throw new Error('지원하는 응답 형식을 선택해 주세요.');
  const signal=AbortSignal.timeout(15000);
  let response;
  try {
    response=await fetch(url,{headers,signal,referrerPolicy:'no-referrer',credentials:'omit',redirect:'error'});
  } catch {
    if(signal.aborted) throw new Error('API 응답 시간이 초과되었습니다. 조회 범위를 줄이거나 다시 시도해 주세요.');
    throw new Error('브라우저에서 API에 연결하지 못했습니다. HTTPS 호출 주소와 제공처의 CORS 허용 여부를 확인해 주세요.');
  }
  if([401,403].includes(response.status)) throw new Error('API 인증에 실패했습니다. 키, 인증 방식과 제공처의 이용 권한을 확인해 주세요.');
  if(response.status===429) throw new Error('API 호출 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.');
  if(!response.ok) throw new Error('API가 HTTP '+response.status+' 응답을 반환했습니다. 호출 주소와 필수 매개변수를 확인해 주세요.');
  let raw;
  try {raw=await readApiText(response);}
  catch(error) {
    if(signal.aborted) throw new Error('API 응답을 읽는 시간이 초과되었습니다. 조회 범위를 줄여 주세요.');
    throw error;
  }
  const trimmed=raw.trim();
  const format=apiFormat(trimmed,requested,response.headers.get('content-type'));
  if(/^[\[{]/.test(trimmed)) {
    const json=JSON.parse(trimmed);
    const code=json?.response?.header?.resultCode??json?.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode;
    if(code!=null&&!/^0+$/.test(String(code))) throw new Error(resultErrors[code]||'API가 오류를 반환했습니다. 제공처 문서의 요청 조건을 확인해 주세요.');
    if((url.hostname==='kosis.kr'||url.hostname.endsWith('.kosis.kr'))&&(json?.err??json?.[0]?.err)!=null)
      throw new Error('KOSIS가 오류를 반환했습니다. 인증키 또는 조회 조건을 확인해 주세요.');
  }
  if(trimmed.startsWith('<')) {
    const code=trimmed.match(/<(?:returnReasonCode|resultCode)>\s*(\d+)\s*<\//i)?.[1];
    if(code&&!/^0+$/.test(code)) throw new Error(resultErrors[code]||'API가 오류를 반환했습니다. 제공처 문서의 요청 조건을 확인해 주세요.');
  }
  const path=format==='JSON'||format==='GeoJSON'?String(form.get('path')||'').trim():'';
  return {rows:parseRows(raw,format,path),raw,format,path,origin:url.origin,authMode:form.get('auth')};
}
