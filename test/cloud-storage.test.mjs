import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker/index.js';
import {createGoogleDriveProvider,resumableUpload} from '../public/storage/google-drive-provider.js';
import {hashBytes} from '../public/storage/storage-provider.js';
import {createSyncManager} from '../public/storage/sync-manager.js';
import {createWorkspaceStorage} from '../public/core/storage.js';
import {openAccountCache} from '../public/storage/account-cache.js';

const hashText=text=>hashBytes(new TextEncoder().encode(text));
const origin='https://studio.example.test', google='https://www.googleapis.com';
const owner=id=>'account:'+id;

test('OAuth state binds to the issuing session and Drive CRUD enforces version and account ownership',async()=>{
  const sqlite=new DatabaseSync(':memory:');
  for(const name of ['auth-schema','cloud-schema']) sqlite.exec(readFileSync(new URL('../worker/'+name+'.sql',import.meta.url),'utf8'));
  const AUTH_DB={prepare(sql){return {bind(...args){return {first:()=>sqlite.prepare(sql).get(...args),run:()=>sqlite.prepare(sql).run(...args),all:()=>({results:sqlite.prepare(sql).all(...args)})};}};}};
  const env={AUTH_DB,APP_BASE_URL:origin,GOOGLE_CLIENT_ID:'mock-client',GOOGLE_CLIENT_SECRET:'mock-secret',TOKEN_ENCRYPTION_KEY:'12'.repeat(32),
    GOOGLE_PICKER_API_KEY:'public-fixture-key',GOOGLE_PICKER_APP_ID:'123456'};
  const userTokens={alice:'a'.repeat(64),bob:'b'.repeat(64)};
  for(const [id,token] of Object.entries(userTokens)) {
    sqlite.prepare('INSERT INTO auth_users VALUES(?,?,?,?,?)').run(id,id+'@example.test',id,'salt','fakehash');
    sqlite.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(await hashText(token),id,Date.now()+600000);
  }
  const second='c'.repeat(64);
  sqlite.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(await hashText(second),'alice',Date.now()+600000);
  const realFetch=globalThis.fetch, files=new Map(),pending=new Map();
  let nextId=0,refreshes=0,revoked=false,codeVerifier;
  const googleFetch=async(input,options={})=>{
    const url=new URL(input),id=url.pathname.split('/').at(-1),method=options.method||'GET';
    if(url.hostname==='oauth2.googleapis.com') {
      if(id==='revoke') {revoked=true;return Response.json({});}
      if(options.body.get('grant_type')==='refresh_token') {refreshes++;return Response.json({access_token:'temporary',expires_in:3600});}
      codeVerifier=options.body.get('code_verifier');
      return Response.json({access_token:'temporary',refresh_token:'test-refresh-value',scope:'https://www.googleapis.com/auth/drive.file'});
    }
    assert.equal(url.origin,google);
    if(method==='PUT') {
      const file=pending.get(url.searchParams.get('upload_id'));
      const blob=options.body;
      files.set(file.id,{...file,size:String(blob.size),sha256Checksum:await hashBytes(await blob.arrayBuffer()),body:blob});
      return Response.json({id:file.id});
    }
    if(id==='about') return Response.json({user:{permissionId:'google-account',emailAddress:'drive@example.test'},storageQuota:{limit:'1000',usage:'100'}});
    if(id==='generateIds') return Response.json({ids:['drive-'+(++nextId)]});
    if(method==='POST'&&id==='files') {
      const file=JSON.parse(options.body);
      if(url.searchParams.has('uploadType')) {
        pending.set(file.id,file);
        return new Response(null,{headers:{Location:google+'/upload/drive/v3/files?upload_id='+file.id}});
      }
      if(files.has(file.id)) return Response.json({}, {status:409});
      files.set(file.id,file);return Response.json({id:file.id});
    }
    const file=files.get(id);
    if(!file) return Response.json({}, {status:404});
    if(method==='PATCH') Object.assign(file,JSON.parse(options.body));
    if(url.searchParams.get('alt')==='media') return new Response(file.body);
    const {body,...metadata}=file;
    return Response.json(metadata);
  };
  globalThis.fetch=googleFetch;
  const send=(path,user,options={},cookie=userTokens[user],expected=user)=>{
    const headers=new Headers(options.headers);
    headers.set('X-Workspace-Account',expected||'');
    if(cookie) headers.set('Cookie','data_ai_session='+cookie);
    if(options.method==='POST') headers.set('Origin',headers.get('Origin')||origin);
    return worker.fetch(new Request(origin+path,{...options,headers}),env);
  };
  function providerFor(user) {
    return createGoogleDriveProvider((path,opts)=>path.startsWith('https:')?googleFetch(path,opts):send(path,user,opts),{accountId:user});
  }
  const authenticate=async user=>{
    const p=providerFor(user), {url}=await p.connect();
    const oauth=new URL(url),state=oauth.searchParams.get('state'),callback='/api/cloud/callback?state='+state+'&code=fixture';
    if(user==='alice') {
      assert.match((await send(callback,'bob')).headers.get('Location'),/invalid_state/);
      assert.match((await send(callback,'alice',{},second)).headers.get('Location'),/invalid_state/);
    }
    assert.match((await send(callback,user)).headers.get('Location'),/connected/);
    assert.match((await send(callback,user)).headers.get('Location'),/invalid_state/);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(codeVerifier));
    assert.equal(oauth.searchParams.get('code_challenge'),Buffer.from(digest).toString('base64url'));
    return p;
  };
  try {
    const {url:expiredUrl}=await providerFor('alice').connect();
    const expiredState=new URL(expiredUrl).searchParams.get('state');
    sqlite.prepare('UPDATE cloud_oauth_states SET expires=0').run();
    assert.match((await send('/api/cloud/callback?state='+expiredState+'&code=fixture','alice')).headers.get('Location'),/invalid_state/);
    const alice=await authenticate('alice'),bob=await authenticate('bob');
    assert.equal((await alice.getConnectionStatus()).connected,true);
    assert.equal(refreshes,1);
    assert.notEqual(sqlite.prepare("SELECT token FROM cloud_connections WHERE user_id='alice'").get().token,'test-refresh-value');
    assert.equal((await send('/api/cloud/list','bob',{},undefined,'alice')).status,401);
    assert.equal((await send('/api/cloud/connect','alice',{method:'POST',headers:{Origin:'https://elsewhere.test'}})).status,403);
    const key='profiles/p/projects/p1/files/fileA',file=new Blob(['col\n1']);
    const first=await alice.uploadFile(key,'test.csv',file,{labels:{profile:'Workspace',project:'Project'}});
    assert.equal(first.revision,1);
    assert.equal(await (await alice.downloadFile(key)).text(),'col\n1');
    const picker=await alice.picker();
    assert.deepEqual(picker,{accessToken:'temporary',developerKey:'public-fixture-key',appId:'123456'});
    assert.equal((await alice.getConnectionStatus()).picker,true);
    const {file:reference}=await alice.getFileMetadata(key);
    const picked=await alice.importMetadata(reference.id);
    assert.deepEqual({name:picked.name,type:picked.type,size:picked.size},{name:'test.csv',type:'text/csv',size:5});
    assert.equal(await (await alice.importFile(reference.id,picked.sha256)).text(),'col\n1');
    await assert.rejects(()=>alice.importFile(reference.id,'0'.repeat(64)),{code:'changed'});
    await assert.rejects(()=>bob.downloadFile(key),{code:'missing'});
    const secondRev=await alice.updateFile(key,'test.csv',new Blob(['col\n2']),{base:1});
    assert.equal(secondRev.revision,2);
    assert.equal((await send('/api/cloud/download?'+new URLSearchParams({key,sha256:first.sha256}),'alice')).status,409);
    assert.equal([...files.values()].filter(f=>f.mimeType==='application/vnd.google-apps.folder'&&f.name==='Project').length,1);
    await assert.rejects(()=>alice.updateFile(key,'test.csv',new Blob(['col\n3']),{base:1}),{code:'conflict'});
    const pointer=sqlite.prepare('SELECT drive_id,sha256 FROM cloud_heads WHERE object_key=?').get(key);
    files.get(pointer.drive_id).sha256Checksum='0'.repeat(64);
    await assert.rejects(()=>alice.getFileMetadata(key),{code:'conflict'});
    files.get(pointer.drive_id).sha256Checksum=pointer.sha256;
    const renamed=await alice.renameFile(key,2,'renamed.csv');
    assert.equal(renamed.head.name,'renamed.csv');
    assert.equal((await alice.versions(key)).versions.length,2);
    await alice.deleteFile(key,3);
    await assert.rejects(()=>alice.downloadFile(key),{code:'missing'});
    await alice.disconnect();
    assert.ok(revoked);
    assert.equal((await alice.getConnectionStatus()).connected,false);
  } finally {globalThis.fetch=realFetch;sqlite.close();}
});

test('resumable upload probes the accepted offset after interruption and retries without replaying accepted chunks',async()=>{
  const size=5*1024*1024,blob=new Blob([new Uint8Array(size)]),ranges=[];
  await resumableUpload(google+'/upload/drive/v3/files?upload_id=fixture',blob,async(_url,options)=>{
    ranges.push(options.headers['Content-Range']);
    if(ranges.length===1) throw new Error('network reset after Google accepted data');
    if(ranges.length===2) return new Response(null,{status:308,headers:{Range:'bytes=0-4194303'}});
    assert.equal(options.body.size,1024*1024);return new Response(null,{status:201});
  },()=>{},async()=>{});
  assert.deepEqual(ranges,['bytes 0-4194303/5242880','bytes */5242880','bytes 4194304-5242879/5242880']);
});

function memoryBrowser() {
  const data=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    get length(){return data.size;},key:i=>[...data.keys()][i],getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)
  }});
}
const profile={id:'profile-1',type:'personal',name:'내 프로필',ownerScope:owner('alice')};
const project={id:'project-1',profileId:profile.id,title:'연구',sourceIds:['original-1']};
const demo={id:'sample-1',type:'sample',name:'샘플',ownerScope:'guest'};

test('legacy browser data is preserved while OAuth working sets and local storage are private to each account',async()=>{
  memoryBrowser();
  const old=createWorkspaceStorage();
  old.writeWorkspace({version:2,profiles:[profile,demo],projects:[project],activeProfileId:profile.id});
  old.writeProject(project.id,'workflow',[{id:'step'}]);
  await old.updateSources([],()=>[{id:'original-1',name:'sample CSV',rows:[{x:1}]}],profile.id);
  const alice=await openAccountCache({id:'alice'}),bob=await openAccountCache({id:'bob'}),guest=await openAccountCache(null);
  assert.deepEqual(alice.readWorkspace().profiles.map(p=>p.id),[profile.id]);
  assert.deepEqual(alice.readProject(project.id,'workflow',null),[{id:'step'}]);
  assert.equal((await alice.loadSources(profile.id)).length,1);
  assert.equal(bob.readWorkspace().profiles.length,0);
  assert.deepEqual(await bob.loadSources(profile.id),[]);
  assert.deepEqual(guest.readWorkspace().profiles.map(p=>p.id),[demo.id]);
  assert.equal(old.readWorkspace().profiles.length,2);
});

test('sync restores a second device, uploads only changed records and blocks divergent edits',async()=>{
  memoryBrowser();
  const files=new Map(),writeLog=[];
  const provider={
    getConnectionStatus:async()=>({connected:true,space:'account-cloud'}),
    listFiles:async()=>({space:'account-cloud',heads:[...files.values()].map(v=>v.head)}),
    downloadFile:async key=>files.get(key).blob,
    uploadFile:async(key,name,blob,{base,sha256})=>{
      if((files.get(key)?.head.revision||0)!==base) throw Object.assign(new Error('conflict'),{code:'conflict'});
      const head={key,name,sha256,size:blob.size,revision:base+1};files.set(key,{head,blob});writeLog.push(key);return head;
    }
  };
  const a=createWorkspaceStorage({prefix:'device-a:'}),b=createWorkspaceStorage({prefix:'device-b:'});
  a.writeWorkspace({version:2,profiles:[profile,demo],projects:[project],activeProfileId:profile.id});
  await a.updateSources([],()=>[{id:'original-1',name:'data',rows:[{value:5}]}],profile.id);
  a.writeProject(project.id,'workflow',[{id:'task',title:'baseline'}]);
  const start=async storage=>{
    const manager=createSyncManager({storage,userId:'alice',provider});
    manager.configure({mode:'drive',automatic:false});await manager.refresh();return manager;
  };
  const first=await start(a),second=await start(b);
  await first.sync({initial:true});
  assert.equal(writeLog.at(-1),'workspace');
  assert.ok(!writeLog.some(key=>key.includes(demo.id)));
  await second.sync();
  assert.equal((await b.loadSources(profile.id))[0].rows[0].value,5);
  assert.equal(b.readProject(project.id,'workflow',[])[0].title,'baseline');
  const writes=writeLog.length;
  a.writeProject(project.id,'workflow',[{id:'task',title:'from A'}]);
  b.writeProject(project.id,'workflow',[{id:'task',title:'from B'}]);
  await first.sync();
  assert.equal(writeLog.length,writes+1);
  await assert.rejects(()=>second.sync(),{code:'conflict'});
  assert.equal(b.readProject(project.id,'workflow',[])[0].title,'from B');
});

test('partial migration can be retried without uploading accepted records again',async()=>{
  memoryBrowser();
  const storage=createWorkspaceStorage({prefix:'retry:'});
  storage.writeWorkspace({version:2,profiles:[profile],projects:[project],activeProfileId:profile.id});
  const records=new Map(),attempts=[];
  let fail=true;
  const provider={
    getConnectionStatus:async()=>({connected:true,space:'retry-drive'}),
    listFiles:async()=>({space:'retry-drive',heads:[...records.values()]}),
    uploadFile:async(key,name,blob,options)=>{
      attempts.push({key,operation:options.operation});
      if(key.includes('/projects/')&&fail) throw Object.assign(new Error('quota'),{code:'quota'});
      const head={key,name,sha256:options.sha256,size:blob.size,revision:1};
      records.set(key,head);return head;
    }
  };
  const sync=createSyncManager({storage,userId:'alice',provider});
  sync.configure({mode:'drive',automatic:false,bootstrap:true});await sync.refresh();
  await assert.rejects(()=>sync.sync({initial:true}),{code:'quota'});
  assert.ok(!records.has('workspace'));
  assert.equal(storage.readWorkspace().projects[0].title,'연구');
  fail=false;
  await sync.sync();
  assert.equal(attempts.filter(call=>call.key==='profiles/profile-1').length,1);
  const projectCalls=attempts.filter(call=>call.key.includes('/projects/'));
  assert.equal(projectCalls[0].operation,projectCalls[1].operation);
  assert.ok(records.has('workspace'));
});
