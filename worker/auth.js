const encoder=new TextEncoder();
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const randomHex=size=>hex(crypto.getRandomValues(new Uint8Array(size)));
const tokenHash=async token=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(token))));
const sessionSeconds=604800;
const readToken=request=>request.headers.get('Cookie')?.match(/(?:^|;\s*)data_ai_session=([a-f0-9]{64})(?:;|$)/)?.[1];
const query=(db,sql,...args)=>db.prepare(sql).bind(...args);
const authJson=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
function cookie(request,value,age) {
  return `data_ai_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${new URL(request.url).protocol==='https:'?'; Secure':''}`;
}
async function passwordHash(password,salt) {
  const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:600000},key,256)));
}
function matches(a,b) {
  let diff=a.length^b.length;
  for (let i=0;i<a.length;i++) diff|=a.charCodeAt(i)^(b.charCodeAt(i)||0);
  return diff===0;
}
async function sessionUser(request,db) {
  const token=readToken(request);
  if (!db||!token) return null;
  return await query(db,'SELECT u.id,u.name,u.email FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?',await tokenHash(token),Date.now()).first()||null;
}
async function revokeSession(request,db) {
  const token=readToken(request);
  if (db&&token) await query(db,'DELETE FROM auth_sessions WHERE token_hash=?',await tokenHash(token)).run();
}
async function handleAuth(request,db,path) {
  try {
    if (path==='/api/auth/session'&&request.method==='GET') return authJson({user:await sessionUser(request,db),available:!!db});
    if (!['/api/auth/login','/api/auth/signup','/api/auth/logout'].includes(path)) return authJson({error:'계정 API를 찾을 수 없습니다.'},404);
    if (request.method!=='POST') return authJson({error:'POST만 지원합니다.'},405);
    const origin=request.headers.get('Origin');
    if ((origin&&origin!==new URL(request.url).origin)||request.headers.get('Sec-Fetch-Site')==='cross-site') return authJson({error:'동일 사이트에서 요청해 주세요.'},403);
    if (path.endsWith('/logout')) {
      await revokeSession(request,db);
      return authJson({user:null},200,{'Set-Cookie':cookie(request,'',0)});
    }
    if (!db) return authJson({error:'이 서버에 계정 데이터베이스가 연결되지 않았습니다.'},503);
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) return authJson({error:'요청 형식을 확인해 주세요.'},415);
    const reader=request.body?.getReader();
    if (!reader) return authJson({error:'계정 입력이 필요합니다.'},400);
    const decoder=new TextDecoder();let raw='', bytes=0;
    for (;;) {
      const {value,done}=await reader.read();
      if (done) break;
      bytes+=value.byteLength;
      if (bytes>4096) {await reader.cancel();return authJson({error:'요청이 너무 큽니다.'},413);}
      raw+=decoder.decode(value,{stream:true});
    }
    let input;
    try {input=JSON.parse(raw+decoder.decode());} catch {return authJson({error:'입력 형식을 확인해 주세요.'},400);}
    const email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
    const password=typeof input?.password==='string'?input.password:'';
    const name=typeof input?.name==='string'?input.name.trim():'';
    const signup=path.endsWith('/signup');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||password.length<8||password.length>128||(signup&&(name.length<2||name.length>50)))
      return authJson({error:'이메일, 이름과 비밀번호 입력을 확인해 주세요.'},400);
    const bucket=Math.floor(Date.now()/600000);
    const increment=scope=>query(db,'INSERT INTO auth_limits (scope, window_id, count) VALUES (?, ?, 1) ON CONFLICT(scope) DO UPDATE SET count=CASE WHEN window_id=excluded.window_id THEN MIN(count+1,100) ELSE 1 END, window_id=excluded.window_id RETURNING count',scope,bucket).first();
    const source=await increment('ip:'+(request.headers.get('CF-Connecting-IP')||'local'));
    if (source.count>30) return authJson({error:'시도 횟수가 많습니다. 잠시 후 다시 시도하세요.'},429);
    const identity=await increment('email:'+await tokenHash(email));
    if (identity.count>10) return authJson({error:'시도 횟수가 많습니다. 잠시 후 다시 시도하세요.'},429);
    await query(db,'DELETE FROM auth_limits WHERE window_id<?',bucket-12).run();
    let user;
    if (signup) {
      const salt=randomHex(16);
      user=await query(db,'INSERT INTO auth_users (id,email,name,salt,password_hash) VALUES (?,?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id,email,name',crypto.randomUUID(),email,name,salt,await passwordHash(password,salt)).first();
      if (!user) return authJson({error:'이미 가입된 이메일입니다.'},409);
    } else {
      const record=await query(db,'SELECT id,email,name,salt,password_hash FROM auth_users WHERE email=?',email).first();
      const computed=await passwordHash(password,record?.salt||'00000000000000000000000000000000');
      if (!record||!matches(computed,record.password_hash)) return authJson({error:'이메일 또는 비밀번호가 일치하지 않습니다.'},401);
      user={id:record.id,email:record.email,name:record.name};
    }
    const token=randomHex(32);
    await revokeSession(request,db);
    await query(db,'DELETE FROM auth_sessions WHERE expires<=?',Date.now()).run();
    await query(db,'INSERT INTO auth_sessions (token_hash,user_id,expires) VALUES (?,?,?)',await tokenHash(token),user.id,Date.now()+sessionSeconds*1000).run();
    return authJson({user},signup?201:200,{'Set-Cookie':cookie(request,token,sessionSeconds)});
  } catch {
    return authJson({error:'계정 처리에 실패했습니다. 서버 설정을 확인해 주세요.'},503);
  }
}
const authSessionBinding=async request=>{
  const token=readToken(request);
  return token?tokenHash(token):null;
};
export {handleAuth,sessionUser,authSessionBinding};
