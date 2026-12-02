import {sessionUser,authSessionBinding} from './auth.js';
import {cloudConfig,cloudCrypt,cloudJson,cloudProblem,cloudQuery,cloudRandom,cloudSha,googleOAuth,accessFor,driveTokens,googleCall,googleError,driveJSON,aboutURL,ensureCloudFolder,driveParent,reserveDriveId,driveBase,driveUpload,objectFields,googleId,googleScope,safeDriveName} from './cloud-google.js';

const keyPart='[A-Za-z0-9_-]{1,100}';
const recordPattern=new RegExp('^(workspace|profiles/'+keyPart+'(?:/(?:sources|files)/'+keyPart+'|/projects/'+keyPart+'(?:/(?:state|reports|files)/'+keyPart+')?)?)$');
const validRecord=key=>typeof key==='string'&&recordPattern.test(key);
const shaPattern=/^[a-f0-9]{64}$/;
const operationPattern=/^[a-f0-9-]{36}$/;
const maxCloudFile=100*1024*1024;
const binaryRecord=key=>/\/(files|reports)\//.test(key);
const workspaceRecordLimit=24*1024*1024;
const fileTypes={csv:'text/csv',tsv:'text/tab-separated-values',json:'application/json',geojson:'application/geo+json',xml:'application/xml',txt:'text/plain',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
const cloudInvalid=()=>cloudProblem(400,'invalid','저장소 요청 내용을 확인해 주세요.');
const cloudConflict=()=>cloudProblem(409,'conflict','다른 기기에서 파일을 변경했습니다. 로컬 사본을 유지했습니다.');
const cloudRedirect=(origin,code)=>new Response(null,{status:303,headers:{Location:origin+'/?storage='+encodeURIComponent(code)+'#profile','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
const publicHead=({object_key,revision,sha256,size,name,mime,modified,deleted})=>({key:object_key,revision,sha256,size,name,mime,modified,deleted:!!deleted});
const pickerReady=env=>Boolean(env.GOOGLE_PICKER_API_KEY&&/^\d+$/.test(env.GOOGLE_PICKER_APP_ID||''));
const cloudWriteLimits=new Map();
function cloudLimit(user,route) {
  if(!['connect','begin','commit','probe','import','import-metadata','picker'].includes(route)) return;
  const minute=Math.floor(Date.now()/60000),previous=cloudWriteLimits.get(user);
  const count=previous?.minute===minute?previous.count+1:1;
  if(cloudWriteLimits.size>=2048&&!previous) cloudWriteLimits.delete(cloudWriteLimits.keys().next().value);
  if(count>180) throw cloudProblem(429,'rate_limit','파일 요청 한도에 도달했습니다. 잠시 뒤 다시 시도하세요.');
  cloudWriteLimits.set(user,{minute,count});
}

async function cloudBody(request) {
  if(!request.headers.get('Content-Type')?.startsWith('application/json')) throw cloudInvalid();
  const reader=request.body?.getReader();
  if(!reader) throw cloudInvalid();
  let bytes=0,raw='';
  const decoder=new TextDecoder();
  for(;;) {
    const {done,value}=await reader.read();
    if(done) break;
    bytes+=value.byteLength;
    if(bytes>8192) {await reader.cancel();throw cloudProblem(413,'too_large','메타데이터 요청 한도를 초과했습니다.');}
    raw+=decoder.decode(value,{stream:true});
  }
  try {
    const input=JSON.parse(raw+decoder.decode());
    if(input&&typeof input==='object'&&!Array.isArray(input)) return input;
  } catch { /* Report invalid JSON uniformly. */ }
  throw cloudInvalid();
}

const byUser=(db,user)=>cloudQuery(db,'SELECT * FROM cloud_connections WHERE user_id=?',user).first();
const byKey=(db,space,key)=>cloudQuery(db,'SELECT * FROM cloud_heads WHERE space_id=? AND object_key=?',space,key).first();
const byOperation=(db,space,op)=>cloudQuery(db,'SELECT * FROM cloud_uploads WHERE space_id=? AND operation=?',space,op).first();

async function cloudStart(config,user,request) {
  if(await byUser(config.db,user.id)) throw cloudProblem(409,'connected','계정을 변경하려면 현재 연결을 먼저 해제하세요.');
  const state=cloudRandom(),verifier=cloudRandom(),now=Date.now();
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
  const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  await cloudQuery(config.db,'DELETE FROM cloud_oauth_states WHERE expires<?',now).run();
  await cloudQuery(config.db,'INSERT INTO cloud_oauth_states VALUES(?,?,?,?,?)',await cloudSha(state),user.id,await authSessionBinding(request),verifier,now+600000).run();
  const query=new URLSearchParams({client_id:config.env.GOOGLE_CLIENT_ID,redirect_uri:config.redirect,response_type:'code',scope:googleScope,access_type:'offline',prompt:'consent select_account',state,code_challenge:challenge,code_challenge_method:'S256'});
  return cloudJson({url:'https://accounts.google.com/o/oauth2/v2/auth?'+query});
}

async function cloudCallback(config,user,request) {
  const url=new URL(request.url);
  const state=url.searchParams.get('state')||'',code=url.searchParams.get('code');
  if(!user||!shaPattern.test(state)) return cloudRedirect(config.origin,'invalid_state');
  const saved=await cloudQuery(config.db,'DELETE FROM cloud_oauth_states WHERE digest=? AND user_id=? AND session_id=? AND expires>? RETURNING verifier',
    await cloudSha(state),user.id,await authSessionBinding(request),Date.now()).first();
  if(!saved) return cloudRedirect(config.origin,'invalid_state');
  if(!code||code.length>4096||url.searchParams.has('error')) return cloudRedirect(config.origin,'cancelled');
  if(await byUser(config.db,user.id)) return cloudRedirect(config.origin,'connected');
  const tokens=await googleOAuth(config,{grant_type:'authorization_code',code,code_verifier:saved.verifier,redirect_uri:config.redirect});
  if(!tokens.refresh_token||!String(tokens.scope||'').split(' ').includes(googleScope)) return cloudRedirect(config.origin,'permission');
  const about=await driveJSON(tokens.access_token,aboutURL);
  if(!about.user?.permissionId) return cloudRedirect(config.origin,'permission');
  const space=await cloudSha(user.id+':'+about.user.permissionId);
  await ensureCloudFolder(config,space,tokens.access_token,'root','AI Data Studio');
  const token=await cloudCrypt(config,user.id,tokens.refresh_token);
  await cloudQuery(config.db,'INSERT INTO cloud_connections VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO NOTHING',
    user.id,space,about.user.emailAddress||about.user.displayName||'Google Drive',token,Date.now()).run();
  return cloudRedirect(config.origin,'connected');
}

async function cloudDisconnect(config,user,connection) {
  const token=await cloudCrypt(config,user.id,connection.token,true);
  const response=await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',body:new URLSearchParams({token}),redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!response.ok) {
    const result=await response.json().catch(()=>({}));
    if(result.error!=='invalid_token'&&result.error!=='invalid_grant') throw cloudProblem(502,'revoke_failed','Google 권한 철회를 완료하지 못했습니다. 다시 시도해 주세요.');
  }
  driveTokens.delete(connection.token);
  await cloudQuery(config.db,'DELETE FROM cloud_upload_sessions WHERE space_id=?',connection.space_id).run();
  await cloudQuery(config.db,'DELETE FROM cloud_connections WHERE user_id=? AND token=?',user.id,connection.token).run();
  return cloudJson({connected:false});
}

async function probeGoogleSession(uri,size) {
  const result=await fetch(uri,{method:'PUT',headers:{'Content-Range':'bytes */'+size},signal:AbortSignal.timeout(15000),redirect:'manual'});
  if(result.ok) return {complete:true};
  if(result.status===404||result.status===410) return {expired:true};
  if(result.status!==308) throw await googleError(result);
  const range=result.headers.get('Range');
  const match=range&&/^bytes=0-(\d+)$/.exec(range);
  const offset=match?Number(match[1])+1:0;
  if(!Number.isSafeInteger(offset)||offset<0||offset>=size) throw cloudProblem(422,'integrity','Drive 업로드 재개 위치가 올바르지 않습니다.');
  return {offset};
}

async function storedUploadSession(config,space,operation) {
  const record=await cloudQuery(config.db,'SELECT encrypted_uri FROM cloud_upload_sessions WHERE space_id=? AND operation=? AND expires>?',space,operation,Date.now()).first();
  return record?cloudCrypt(config,space+':'+operation,record.encrypted_uri,true):null;
}

async function cloudBegin(config,space,token,input) {
  const {key,operation,sha256,size,base}=input;
  if(!validRecord(key)||!operationPattern.test(String(operation))||!shaPattern.test(String(sha256))||
    !Number.isSafeInteger(base)||base<0||!Number.isSafeInteger(size)||size<1||size>(binaryRecord(key)?maxCloudFile:workspaceRecordLimit)) throw cloudInvalid();
  let op=await byOperation(config.db,space,operation);
  if(op&&(op.object_key!==key||op.sha256!==sha256||op.base!==base||op.size!==size)) throw cloudInvalid();
  const head=await byKey(config.db,space,key);
  if(head&&!head.deleted&&head.sha256===sha256) {
    const current=await driveJSON(token,driveBase+'/files/'+head.drive_id+'?fields=sha256Checksum,trashed');
    if(current.trashed||current.sha256Checksum!==sha256) throw cloudConflict();
    return cloudJson({head:publicHead(head)});
  }
  if((head?.revision||0)!==base) throw cloudConflict();
  if(head&&!head.deleted) {
    const response=await googleCall(token,driveBase+'/files/'+head.drive_id+'?fields=trashed,sha256Checksum');
    if(response.status===404) throw cloudProblem(409,'missing','Drive에서 원본이 제거되었습니다. 자동 덮어쓰기를 중단했습니다.');
    if(!response.ok) throw await googleError(response);
    const current=await response.json();
    if(current.trashed) throw cloudProblem(409,'missing','Drive 원본이 휴지통에 있습니다.');
    if(current.sha256Checksum!==head.sha256) throw cloudConflict();
  }
  if(!op) {
    const name=safeDriveName(input.name);
    const ext=name.split('.').at(-1).toLowerCase();
    const mime=binaryRecord(key)?(Object.hasOwn(fileTypes,ext)?fileTypes[ext]:null):'application/json';
    if(!mime||(!binaryRecord(key)&&ext!=='json')) throw cloudProblem(415,'unsupported','이 파일 형식은 지원하지 않습니다.');
    const parent=await driveParent(config,space,token,key,input.labels);
    const id=await reserveDriveId(token);
    await cloudQuery(config.db,'INSERT INTO cloud_uploads VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL) ON CONFLICT(space_id,operation) DO NOTHING',
      space,operation,key,id,parent,base,sha256,size,name,mime,Date.now()).run();
    op=await byOperation(config.db,space,operation);
    if(!op||op.object_key!==key||op.sha256!==sha256||op.base!==base||op.size!==size) throw cloudInvalid();
  }
  const already=await googleCall(token,driveBase+'/files/'+op.drive_id+'?fields=id,trashed');
  if(already.ok) return cloudJson({commit:true});
  if(already.status!==404) throw await googleError(already);
  const previous=await storedUploadSession(config,space,operation);
  if(previous) {
    const progress=await probeGoogleSession(previous,op.size);
    if(progress.complete) return cloudJson({commit:true});
    if(!progress.expired) return cloudJson({uploadUrl:previous,offset:progress.offset});
  }
  const response=await googleCall(token,driveUpload+'/files?uploadType=resumable&fields=id',{
    method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':op.mime,'X-Upload-Content-Length':String(op.size)},
    body:JSON.stringify({id:op.drive_id,name:op.name,mimeType:op.mime,parents:[op.parent_id],appProperties:{dataAiOperation:operation}})
  });
  if(response.status===409) return cloudJson({commit:true});
  if(!response.ok) throw await googleError(response);
  let upload;
  try {upload=new URL(response.headers.get('Location'));} catch {throw cloudProblem(502,'drive_error','Drive 업로드 세션이 발급되지 않았습니다.');}
  if(upload.origin!=='https://www.googleapis.com'||!upload.pathname.startsWith('/upload/drive/')||upload.username||upload.password) throw cloudProblem(502,'drive_error','Drive 업로드 주소를 확인할 수 없습니다.');
  await cloudQuery(config.db,'DELETE FROM cloud_upload_sessions WHERE expires<?',Date.now()).run();
  await cloudQuery(config.db,'INSERT INTO cloud_upload_sessions VALUES(?,?,?,?) ON CONFLICT(space_id,operation) DO UPDATE SET encrypted_uri=excluded.encrypted_uri,expires=excluded.expires',
    space,operation,await cloudCrypt(config,space+':'+operation,upload.href),Date.now()+6*86400000).run();
  return cloudJson({uploadUrl:upload.href});
}

async function cloudCommit(config,space,token,input) {
  if(!operationPattern.test(String(input.operation))) throw cloudInvalid();
  const op=await byOperation(config.db,space,input.operation);
  if(!op) throw cloudProblem(404,'missing','업로드 작업을 찾을 수 없습니다.');
  const metadata=await driveJSON(token,driveBase+'/files/'+op.drive_id+'?fields='+objectFields);
  if(metadata.trashed||!metadata.parents?.includes(op.parent_id)||metadata.appProperties?.dataAiOperation!==input.operation||
    metadata.sha256Checksum!==op.sha256||Number(metadata.size)!==op.size) throw cloudProblem(422,'integrity','Drive 파일의 크기 또는 무결성을 확인하지 못했습니다.');
  const head=await byKey(config.db,space,op.object_key);
  if(head?.drive_id===op.drive_id&&!head.deleted) {
    await cloudQuery(config.db,'UPDATE cloud_uploads SET committed=COALESCE(committed,?) WHERE space_id=? AND operation=?',Date.now(),space,input.operation).run();
    await cloudQuery(config.db,'DELETE FROM cloud_upload_sessions WHERE space_id=? AND operation=?',space,input.operation).run();
    return cloudJson({head:publicHead(head)});
  }
  if(op.committed||(head?.revision||0)!==op.base) throw cloudConflict();
  if(head&&!head.deleted) {
    const old=await driveJSON(token,driveBase+'/files/'+head.drive_id+'?fields=sha256Checksum,trashed');
    if(old.trashed||old.sha256Checksum!==head.sha256) throw cloudConflict();
  }
  const now=Date.now(),args=[space,op.object_key,op.base+1,op.drive_id,op.sha256,op.size,op.name,op.mime,now];
  const saved=await cloudQuery(config.db,`INSERT INTO cloud_heads(space_id,object_key,revision,drive_id,sha256,size,name,mime,modified)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(space_id,object_key) DO UPDATE SET revision=excluded.revision,drive_id=excluded.drive_id,sha256=excluded.sha256,size=excluded.size,name=excluded.name,mime=excluded.mime,modified=excluded.modified,deleted=0
    WHERE cloud_heads.revision=? RETURNING *`,...args,op.base).first();
  if(!saved) throw cloudConflict();
  await cloudQuery(config.db,'UPDATE cloud_uploads SET committed=? WHERE space_id=? AND operation=?',now,space,input.operation).run();
  await cloudQuery(config.db,'DELETE FROM cloud_upload_sessions WHERE space_id=? AND operation=?',space,input.operation).run();
  return cloudJson({head:publicHead(saved)});
}

async function cloudRead(config,space,token,url) {
  const key=url.searchParams.get('key'),id=url.searchParams.get('version');
  const expected=url.searchParams.get('sha256');
  if(!validRecord(key)||(id!==null&&!operationPattern.test(id))) throw cloudInvalid();
  const record=id?await byOperation(config.db,space,id):await byKey(config.db,space,key);
  if(!record||record.deleted||(id&&(!record.committed||record.object_key!==key))) throw cloudProblem(404,'missing','등록된 파일을 찾을 수 없습니다.');
  if(expected!==null&&expected!==record.sha256) throw cloudConflict();
  const metadata=await driveJSON(token,driveBase+'/files/'+record.drive_id+'?fields='+objectFields);
  if(metadata.trashed) throw cloudProblem(404,'missing','Drive에서 파일을 복구해 주세요.');
  if(metadata.sha256Checksum!==record.sha256||Number(metadata.size)!==record.size) throw cloudConflict();
  if(url.pathname.endsWith('/metadata')) return cloudJson({file:{id:record.drive_id,key,revision:record.revision,name:metadata.name,size:record.size,modified:metadata.modifiedTime,version:metadata.version,sha256:record.sha256,webViewLink:'https://drive.google.com/open?id='+record.drive_id}});
  const response=await googleCall(token,driveBase+'/files/'+record.drive_id+'?alt=media');
  if(!response.ok) throw await googleError(response);
  const filename=encodeURIComponent(record.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
  return new Response(response.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+filename,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
}

async function handleCloud(request,env) {
  const url=new URL(request.url),route=url.pathname.slice('/api/cloud/'.length);
  const config=cloudConfig(env,request);
  if(!config) return route==='status'?cloudJson({available:false,connected:false}):
    cloudJson({code:'unconfigured',error:'Google Drive 연결 환경이 설정되지 않았습니다.'},503);
  try {
    const user=await sessionUser(request,config.db);
    if(route==='callback'&&request.method==='GET') return await cloudCallback(config,user,request);
    if(!user) throw cloudProblem(401,'sign_in','AI 데이터 스튜디오에 로그인해 주세요.');
    if(request.headers.get('X-Workspace-Account')!==user.id) throw cloudProblem(401,'session_changed','이 창의 로그인 계정이 바뀌었습니다. 새로고침해 주세요.');
    const readOnly=['status','list','download','metadata','versions'];
    if(readOnly.includes(route)?request.method!=='GET':request.method!=='POST') throw cloudProblem(405,'method','요청 방식을 확인해 주세요.');
    if(!readOnly.includes(route)&&(request.headers.get('Origin')!==config.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')) throw cloudProblem(403,'origin','동일 사이트에서 요청해 주세요.');
    cloudLimit(user.id,route);
    if(route==='connect') return await cloudStart(config,user,request);
    const connection=await byUser(config.db,user.id);
    if(route==='status'&&!connection) return cloudJson({available:true,connected:false});
    if(!connection) throw cloudProblem(409,'not_connected','Google Drive를 먼저 연결해 주세요.');
    if(route==='disconnect') return await cloudDisconnect(config,user,connection);
    const space=connection.space_id;
    if(route==='list') {
      const after=url.searchParams.get('after')||'';
      const result=await cloudQuery(config.db,'SELECT * FROM cloud_heads WHERE space_id=? AND object_key>? ORDER BY object_key LIMIT 201',space,after).all();
      const heads=result.results.slice(0,200).map(publicHead);
      return cloudJson({heads,next:result.results.length>200?heads.at(-1).key:null,space});
    }
    if(route==='versions') {
      const key=url.searchParams.get('key');
      if(!validRecord(key)) throw cloudInvalid();
      const history=await cloudQuery(config.db,'SELECT operation, committed, sha256, size FROM cloud_uploads WHERE space_id=? AND object_key=? AND committed IS NOT NULL ORDER BY committed DESC LIMIT 50',space,key).all();
      return cloudJson({versions:history.results});
    }
    const token=await accessFor(config,connection,user.id);
    if(route==='status') {
      const about=await driveJSON(token,aboutURL);
      return cloudJson({available:true,connected:true,space,account:connection.account,quota:about.storageQuota||{},picker:pickerReady(config.env)});
    }
    if(route==='metadata'||route==='download') return await cloudRead(config,space,token,url);
    if(route==='begin') return await cloudBegin(config,space,token,await cloudBody(request));
    if(route==='commit') return await cloudCommit(config,space,token,await cloudBody(request));
    if(route==='probe') {
      const {operation}=await cloudBody(request);
      if(!operationPattern.test(String(operation))) throw cloudInvalid();
      const op=await byOperation(config.db,space,operation);
      const uri=op&&await storedUploadSession(config,space,operation);
      if(!uri) throw cloudProblem(404,'expired_upload','업로드 세션을 다시 시작해 주세요.');
      return cloudJson(await probeGoogleSession(uri,op.size));
    }
    if(route==='picker') {
      if(!pickerReady(config.env)) throw cloudProblem(503,'unconfigured','Google Picker API 키와 숫자로 된 Cloud 프로젝트 번호를 설정해 주세요.');
      return cloudJson({accessToken:token,developerKey:config.env.GOOGLE_PICKER_API_KEY,appId:config.env.GOOGLE_PICKER_APP_ID});
    }
    if(route==='import'||route==='import-metadata') {
      const {id}=await cloudBody(request);
      if(typeof id!=='string'||!googleId.test(id)) throw cloudInvalid();
      const file=await driveJSON(token,driveBase+'/files/'+id+'?fields='+objectFields);
      const ext=file.name?.split('.').at(-1).toLowerCase();
      const size=Number(file.size);
      if(file.trashed||!shaPattern.test(file.sha256Checksum||'')||!Object.hasOwn(fileTypes,ext)||!Number.isSafeInteger(size)||size<1||size>maxCloudFile)
        throw cloudProblem(415,'unsupported','이 파일은 가져올 수 없습니다. 지원 형식과 100 MiB 한도를 확인하세요.');
      if(route==='import-metadata') return cloudJson({id,name:file.name,type:file.mimeType||fileTypes[ext],size,modified:file.modifiedTime,version:file.version,sha256:file.sha256Checksum});
      const response=await googleCall(token,driveBase+'/files/'+id+'?alt=media');
      if(!response.ok) throw await googleError(response);
      return new Response(response.body,{headers:{'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-store','X-File-Name':encodeURIComponent(file.name),'X-File-Hash':file.sha256Checksum}});
    }
    if(route==='trash'||route==='rename') {
      const input=await cloudBody(request),{key,base}=input;
      if(!validRecord(key)||!binaryRecord(key)||!Number.isSafeInteger(base)) throw cloudInvalid();
      const record=await byKey(config.db,space,key);
      if(!record||record.deleted||record.revision!==base) throw cloudConflict();
      const trash=route==='trash',name=trash?record.name:safeDriveName(input.name);
      if(!trash&&name.split('.').at(-1).toLowerCase()!==record.name.split('.').at(-1).toLowerCase()) throw cloudInvalid();
      await driveJSON(token,driveBase+'/files/'+record.drive_id+'?fields=id',{
        method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(trash?{trashed:true}:{name})
      });
      const saved=await cloudQuery(config.db,'UPDATE cloud_heads SET revision=revision+1,deleted=?,name=?,modified=? WHERE space_id=? AND object_key=? AND revision=? RETURNING *',trash?1:0,name,Date.now(),space,key,base).first();
      if(!saved) throw cloudConflict();
      return cloudJson({head:publicHead(saved)});
    }
    throw cloudProblem(404,'missing','지원하지 않는 저장소 요청입니다.');
  } catch(error) {
    if(route==='callback') return cloudRedirect(config.origin,error.code||'connection_failed');
    return cloudJson({code:error.code||'unavailable',error:error.code?error.message:'저장소 요청을 완료하지 못했습니다.'},error.status||503);
  }
}
export {handleCloud,validRecord};
