import {StorageError,hashBytes,maxFileBytes} from './storage-provider.js';

const prefix='/api/cloud/';
const resumableChunk=4*1024*1024;
const transient=status=>status===408||status===429||status>=500;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function api(route,payload,fetcher,accountId) {
  let response;
  try {
    response=await fetcher(prefix+route,{credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',
      headers:{...(accountId?{'X-Workspace-Account':accountId}:{}),...(payload===undefined?{}:{'Content-Type':'application/json'})},
      ...(payload===undefined?{}:{method:'POST',body:JSON.stringify(payload)}),
      signal:AbortSignal.timeout(30000)});
  } catch {throw new StorageError('network','저장소 네트워크에 연결할 수 없습니다.');}
  if(!response.ok) {
    const failure=await response.json().catch(()=>({}));
    throw new StorageError(failure.code||'unavailable',failure.error||'저장소 요청을 완료하지 못했습니다.',response.status);
  }
  return response;
}

export async function resumableUpload(url,blob,fetcher=fetch,onProgress=()=>{},pause=delay,{start=0,serverProbe}={}) {
  const target=new URL(url);
  if(target.origin!=='https://www.googleapis.com'||!target.pathname.startsWith('/upload/drive/')||target.username||target.password)
    throw new StorageError('invalid','업로드 주소를 확인할 수 없습니다.');
  const send=(range,body)=>fetcher(target.href,{method:'PUT',headers:{'Content-Range':range},body,credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
  const received=response=>{
    const value=response.headers.get('Range');
    if(!value) return 0;
    const match=/^bytes=0-(\d+)$/.exec(value);
    if(!match||Number(match[1])>=blob.size) throw new StorageError('integrity','업로드 재개 위치를 확인할 수 없습니다.');
    return Number(match[1])+1;
  };
  let offset=start,failures=0,probe=false;
  if(!Number.isSafeInteger(offset)||offset<0||offset>=blob.size) throw new StorageError('integrity','업로드 재개 위치를 확인할 수 없습니다.');
  while(offset<blob.size) {
    const stop=Math.min(offset+resumableChunk,blob.size);
    let response;
    try {response=probe?await send('bytes */'+blob.size):await send(`bytes ${offset}-${stop-1}/${blob.size}`,blob.slice(offset,stop));}
    catch {response=null;}
    if(response?.ok) {onProgress(blob.size,blob.size);return;}
    if(response?.status===308||(!response&&probe&&serverProbe)) {
      let next=response?received(response):0;
      if(!next&&serverProbe) {
        const progress=await serverProbe();
        if(progress.complete) {onProgress(blob.size,blob.size);return;}
        if(progress.expired) throw new StorageError('expired_upload','Drive 업로드 세션을 다시 시작해 주세요.');
        next=progress.offset;
        if(!Number.isSafeInteger(next)||next<0||next>=blob.size) throw new StorageError('integrity','업로드 재개 위치를 확인할 수 없습니다.');
      }
      if(next>offset) {offset=next;failures=0;onProgress(offset,blob.size);}
      else if(!probe&&++failures>4) throw new StorageError('network','업로드가 진행되지 않았습니다.');
      probe=false;
      continue;
    }
    if(response&&!transient(response.status)) {
      const detail=await response.json().catch(()=>({}));
      const reasons=(detail.error?.errors||[]).map(item=>item.reason);
      if(response.status===507||reasons.includes('storageQuotaExceeded')) throw new StorageError('quota','Google Drive 저장 공간이 부족합니다.',response.status);
      if(reasons.some(reason=>/rateLimit/i.test(reason))) throw new StorageError('rate_limit','Google Drive 요청 한도에 도달했습니다.',response.status);
      throw new StorageError([404,410].includes(response.status)?'expired_upload':'upload','Drive 업로드를 완료하지 못했습니다.',response.status);
    }
    if(++failures>4) throw new StorageError(response?.status===429?'rate_limit':'network','Drive 업로드가 중단되었습니다. 다시 동기화해 주세요.');
    probe=true;
    await pause(350*2**(failures-1));
  }
}

export function createGoogleDriveProvider(fetcher=(...args)=>fetch(...args),{accountId}={}) {
  const request=(route,payload)=>api(route,payload,fetcher,accountId);
  const json=async(route,payload)=>(await request(route,payload)).json();
  const get=key=>new URLSearchParams({key});
  const downloadFile=async(key,version,sha256)=>{
    const params=get(key);
    if(version) params.set('version',version);
    if(sha256) params.set('sha256',sha256);
    return (await request('download?'+params)).blob();
  };
  const uploadFile=async(key,name,blob,{base=0,labels,onProgress,operation=crypto.randomUUID(),sha256}={})=>{
    if(!blob.size||blob.size>maxFileBytes) throw new StorageError('too_large','파일은 1바이트~100 MiB 범위로 저장할 수 있습니다.');
    const hash=sha256||await hashBytes(await blob.arrayBuffer());
    const start=await json('begin',{key,name,base,labels,operation,sha256:hash,size:blob.size});
    if(start.head) return start.head;
    if(!start.commit) await resumableUpload(start.uploadUrl,blob,fetcher,onProgress,delay,{start:start.offset||0,serverProbe:()=>json('probe',{operation})});
    const {head}=await json('commit',{operation});
    return head;
  };
  const listFiles=async()=>{
    let next=null,space=null;
    const heads=[];
    do {
      const result=await json('list'+(next?'?'+new URLSearchParams({after:next}):''));
      if(space&&space!==result.space) throw new StorageError('conflict','조회 중 저장 계정이 변경되었습니다.');
      space=result.space;heads.push(...result.heads);next=result.next;
      if(heads.length>10000) throw new StorageError('too_large','등록 파일 10,000개 한도를 초과했습니다.');
    } while(next);
    return {space,heads};
  };
  const getConnectionStatus=()=>json('status');
  return {
    connect:()=>json('connect',{}),disconnect:()=>json('disconnect',{}),getConnectionStatus,
    getStorageQuota:async()=>(await getConnectionStatus()).quota,
    listFiles,detectChanges:listFiles,uploadFile,updateFile:uploadFile,downloadFile,
    readFile:async(key)=>JSON.parse(await (await downloadFile(key)).text()),
    getFileMetadata:key=>json('metadata?'+get(key)),
    renameFile:(key,base,name)=>json('rename',{key,base,name}),
    deleteFile:(key,base)=>json('trash',{key,base}),
    versions:key=>json('versions?'+get(key)),picker:()=>json('picker',{}),
    importMetadata:id=>json('import-metadata',{id}),
    importFile:async (id,expectedHash)=>{
      const response=await request('import',{id});
      const hash=response.headers.get('X-File-Hash');
      if(expectedHash&&hash!==expectedHash) {
        await response.body?.cancel();
        throw new StorageError('changed','선택한 파일이 변경되었습니다. Picker에서 다시 선택해 주세요.');
      }
      const blob=await response.blob();
      const name=decodeURIComponent(response.headers.get('X-File-Name')||'');
      if(blob.size>maxFileBytes||await hashBytes(await blob.arrayBuffer())!==hash) throw new StorageError('integrity','가져온 파일의 무결성을 확인할 수 없습니다.');
      return new File([blob],name);
    }
  };
}
