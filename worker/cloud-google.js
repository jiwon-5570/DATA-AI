const driveBase='https://www.googleapis.com/drive/v3';
const driveUpload='https://www.googleapis.com/upload/drive/v3';
const googleScope='https://www.googleapis.com/auth/drive.file';
const folderMime='application/vnd.google-apps.folder';
const cloudEncoder=new TextEncoder();
const cloudDecoder=new TextDecoder();
const cloudHex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const cloudRandom=()=>cloudHex(crypto.getRandomValues(new Uint8Array(32)));
const cloudSha=async input=>cloudHex(await crypto.subtle.digest('SHA-256',typeof input==='string'?cloudEncoder.encode(input):input));
const cloudQuery=(db,sql,...args)=>db.prepare(sql).bind(...args);
const cloudProblem=(status,code,message)=>Object.assign(new Error(message),{status,code});
const cloudJson=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
const objectFields='id,name,mimeType,size,sha256Checksum,trashed,parents,appProperties,webViewLink,modifiedTime,version';
const googleId=/^[A-Za-z0-9_-]{1,160}$/;

function cloudConfig(env,request) {
  if (!env.AUTH_DB||!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET||!env.TOKEN_ENCRYPTION_KEY) return null;
  if (!/^[a-f\d]{64}$/i.test(env.TOKEN_ENCRYPTION_KEY)) return null;
  const origin=new URL(request.url).origin;
  try {
    const base=new URL(env.APP_BASE_URL||origin);
    const redirect=new URL(env.GOOGLE_REDIRECT_URI||base.origin+'/api/cloud/callback');
    const local=base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname);
    if ((!local&&base.protocol!=='https:')||base.origin!==origin||redirect.href!==base.origin+'/api/cloud/callback') return null;
    return {db:env.AUTH_DB,env,redirect:redirect.href,origin};
  } catch {return null;}
}

async function cloudCrypt(config,userId,token,decrypt=false) {
  const raw=Uint8Array.from(config.env.TOKEN_ENCRYPTION_KEY.match(/../g),part=>parseInt(part,16));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,[decrypt?'decrypt':'encrypt']);
  let iv=crypto.getRandomValues(new Uint8Array(12));
  const additionalData=cloudEncoder.encode('data-ai-drive:'+userId);
  if (decrypt) {
    const [ivHex,cipher]=token.split('.');
    const unpack=s=>Uint8Array.from(s.match(/../g),part=>parseInt(part,16));
    iv=unpack(ivHex);
    return cloudDecoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData},key,unpack(cipher)));
  }
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,cloudEncoder.encode(token));
  return cloudHex(iv)+'.'+cloudHex(cipher);
}

async function googleOAuth(config,params) {
  const response=await fetch('https://oauth2.googleapis.com/token',{
    method:'POST',body:new URLSearchParams({...params,client_id:config.env.GOOGLE_CLIENT_ID,client_secret:config.env.GOOGLE_CLIENT_SECRET}),
    signal:AbortSignal.timeout(12000),redirect:'error'
  });
  const body=await response.json().catch(()=>({}));
  if (!response.ok||!body.access_token) {
    if (body.error==='invalid_grant') throw cloudProblem(401,'reauthorize','Google Drive 권한이 만료되었습니다. 다시 연결해 주세요.');
    throw cloudProblem(503,'oauth_unavailable','Google 인증 요청을 처리하지 못했습니다.');
  }
  return body;
}

const driveTokens=new Map();
async function accessFor(config,connection,userId,force=false) {
  const cached=driveTokens.get(connection.token);
  if (!force&&cached?.until>Date.now()) return cached.token;
  const refresh=await cloudCrypt(config,userId,connection.token,true);
  const result=await googleOAuth(config,{grant_type:'refresh_token',refresh_token:refresh});
  if(driveTokens.size>=128) driveTokens.delete(driveTokens.keys().next().value);
  driveTokens.set(connection.token,{token:result.access_token,until:Date.now()+Math.min(Math.max(0,(Number(result.expires_in)||0)-60),300)*1000});
  return result.access_token;
}

async function googleCall(token,url,options={}) {
  return fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(20000)});
}
async function googleError(response) {
  if(response.status===401) return cloudProblem(401,'reauthorize','Google 계정을 다시 연결해 주세요.');
  if(response.status===404) return cloudProblem(404,'missing','Google Drive 원본을 찾을 수 없습니다.');
  const body=await response.json().catch(()=>({}));
  const reasons=(body.error?.errors||[]).map(item=>item.reason);
  if(reasons.includes('storageQuotaExceeded')) return cloudProblem(507,'quota','Google Drive 저장 공간이 부족합니다.');
  if(response.status===429||reasons.some(item=>/rateLimit/i.test(item))) return cloudProblem(429,'rate_limit','Google Drive 요청 한도에 도달했습니다.');
  if(response.status===403) return cloudProblem(403,'drive_permission','Google Drive 파일 접근 권한을 확인해 주세요.');
  return cloudProblem(502,'drive_error','Google Drive 요청을 완료하지 못했습니다.');
}
async function driveJSON(token,url,options) {
  const response=await googleCall(token,url,options);
  if(!response.ok) throw await googleError(response);
  return response.json();
}
const aboutURL=driveBase+'/about?fields=user(displayName,emailAddress,permissionId),storageQuota(limit,usage,usageInDrive)';
async function reserveDriveId(token) {
  const result=await driveJSON(token,driveBase+'/files/generateIds?count=1&space=drive');
  if(!googleId.test(result.ids?.[0])) throw cloudProblem(502,'drive_error','Google Drive 식별자를 만들 수 없습니다.');
  return result.ids[0];
}

const folderNames={
  sources:'Raw Data',state:'03. AI Analysis',reports:'05. Reports',files:'01. Raw Data',versions:'10. Versions'
};
async function ensureCloudFolder(config,space,token,path,name,parent='root') {
  let row=await cloudQuery(config.db,'SELECT drive_id FROM cloud_folders WHERE space_id=? AND path=?',space,path).first();
  if(!row) {
    const id=await reserveDriveId(token);
    await cloudQuery(config.db,'INSERT INTO cloud_folders VALUES(?,?,?) ON CONFLICT(space_id,path) DO NOTHING',space,path,id).run();
    row=await cloudQuery(config.db,'SELECT drive_id FROM cloud_folders WHERE space_id=? AND path=?',space,path).first();
  }
  const target=driveBase+'/files/'+row.drive_id+'?fields=id,trashed,mimeType';
  const found=await googleCall(token,target);
  if(found.ok) {
    const metadata=await found.json();
    if(metadata.trashed||metadata.mimeType!==folderMime) throw cloudProblem(409,'folder_missing','저장 폴더가 휴지통에 있습니다. Drive에서 복구해 주세요.');
    return row.drive_id;
  }
  if(found.status!==404) throw await googleError(found);
  const created=await googleCall(token,driveBase+'/files?fields=id',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:row.drive_id,name,mimeType:folderMime,parents:[parent]})
  });
  if(!created.ok&&created.status!==409) throw await googleError(created);
  if(created.status===409) {
    const existing=await driveJSON(token,target);
    if(existing.trashed||existing.mimeType!==folderMime) throw cloudProblem(409,'folder_missing','기존 폴더를 복구해 주세요.');
  }
  return row.drive_id;
}

async function driveParent(config,space,token,key,labels) {
  const root=await ensureCloudFolder(config,space,token,'root','AI Data Studio');
  const [,profileId,kind,projectId,group]=key.split('/');
  if(!profileId) return root;
  const profiles=await ensureCloudFolder(config,space,token,'profiles','Profiles',root);
  const profile=await ensureCloudFolder(config,space,token,'profiles/'+profileId,safeDriveName(labels?.profile||profileId),profiles);
  if(!kind) return profile;
  if(kind==='sources'||kind==='files') {
    const shared=await ensureCloudFolder(config,space,token,'profiles/'+profileId+'/shared','Shared Data',profile);
    return ensureCloudFolder(config,space,token,'profiles/'+profileId+'/sources',folderNames.sources,shared);
  }
  const projects=await ensureCloudFolder(config,space,token,'profiles/'+profileId+'/projects','Projects',profile);
  const project=await ensureCloudFolder(config,space,token,'profiles/'+profileId+'/projects/'+projectId,safeDriveName(labels?.project||projectId),projects);
  if(!group) return project;
  return ensureCloudFolder(config,space,token,'profiles/'+profileId+'/projects/'+projectId+'/'+group,folderNames[group]||group,project);
}
function safeDriveName(name) {
  const clean=String(name??'').trim();
  if(!clean||clean.length>180||/[\\/\u0000-\u001f\u007f]/.test(clean)||clean==='.'||clean==='..') throw cloudProblem(400,'invalid','파일 또는 폴더 이름을 확인해 주세요.');
  return clean;
}

export {cloudConfig,cloudCrypt,cloudJson,cloudProblem,cloudQuery,cloudRandom,cloudSha,googleOAuth,accessFor,driveTokens,googleCall,googleError,driveJSON,aboutURL,ensureCloudFolder,driveParent,reserveDriveId,driveBase,driveUpload,objectFields,googleId,googleScope,safeDriveName};
