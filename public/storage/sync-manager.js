import {StorageError,hashBytes} from './storage-provider.js';
import {collectWorkspaceRecords,prepareRestore,restoreWorkspaceRecords,managedKey} from './workspace-records.js';

const cloudMeta='cloud-sync-v1';
const binaryIn=(heads,key)=>heads.find(head=>head.key===key&&!head.deleted);
const indexedSize=heads=>heads.reduce((sum,head)=>sum+(head.deleted?0:head.size),0);
const payloadFor=record=>new Blob([JSON.stringify(record.data)],{type:'application/json'});
const retryCodes=new Set(['network','unavailable','drive_error','rate_limit','changed']);
const fault=(code,message)=>new StorageError(code,message);

export function createSyncManager({storage,userId,provider,onStatus=()=>{},onRestore=()=>{},onApplying=()=>{}}) {
  let connection=null, timer, running=null, generation=0, failures=0, applying=false, paused=false, conflict=false, retryPending=false;
  let view={status:'local',connection:null,heads:[],lastSync:storage.read(cloudMeta,{}).at||null};
  const settings=()=>storage.read('cloud-settings',{mode:'auto',selection:{kind:'all'},automatic:true});
  function publish(status,extra={}) {
    view={...view,status,...extra,connection};onStatus(view);
  }
  async function refresh() {
    try {
      const next=await provider.getConnectionStatus();
      if(!next.connected) conflict=false;
      const sameSpace=connection?.space===next.space;
      connection=next;
      publish(next.connected?'ready':'local',{error:null,heads:next.connected&&sameSpace?view.heads:[],indexedBytes:null});
      if(next.connected) {
        const listing=await provider.listFiles();
        if(listing.space!==next.space) throw fault('conflict','Google Drive 계정이 변경되었습니다.');
        publish('ready',{heads:listing.heads,indexedBytes:indexedSize(listing.heads)});
      }
      return next;
    } catch(error) {publish(error.code||'offline',{error:error.message});return null;}
  }
  function configure(value) {
    if(!storage.write('cloud-settings',{...settings(),...value})) throw fault('local_quota','저장소 설정을 저장하지 못했습니다.');
    conflict=false;
  }
  function notify(key) {
    if(applying||!(/^(workspace-v2$|sources:|project:|assistant-conversations$|discovery-plans$)/.test(key))) return;
    generation++;
    if(!conflict&&connection?.connected&&settings().mode==='drive'&&settings().automatic) schedule(1100);
  }
  function schedule(ms) {
    clearTimeout(timer);
    if(!paused) timer=setTimeout(()=>void sync().catch(()=>{}),ms);
  }
  function stop() {paused=true;clearTimeout(timer);}
  function resume() {paused=false;if(connection?.connected&&settings().automatic) schedule(1000);}
  async function flush() {if(running) await running.catch(()=>{});}
  function assertEpoch(epoch) {
    if(paused||generation!==epoch) throw fault('changed','편집 내용을 감지해 다음 동기화에서 다시 확인합니다.');
  }
  async function restoreRecords(values,selection,epoch) {
    const restore=prepareRestore(values,userId);
    assertEpoch(epoch);
    const local=await collectWorkspaceRecords(storage,userId,selection);
    assertEpoch(epoch);
    const backup={at:Date.now(),records:[...local].map(([key,record])=>[key,record.data])};
    try {await storage.updateSources([],()=>[backup],'__cloud_backup__');}
    catch {throw fault('local_quota','복구용 로컬 사본을 저장하지 못했습니다. 기존 작업공간은 유지했습니다.');}
    assertEpoch(epoch);
    applying=true;
    onApplying(true);
    try {
      const workspace=await restoreWorkspaceRecords(storage,restore,{selection:restore.selection});
      onRestore(workspace);
      return restore.selection;
    } finally {applying=false;onApplying(false);}
  }
  async function execute({initial=false,check=false}={}) {
    if(paused||!connection?.connected) return;
    if(settings().mode!=='drive'&&!initial) return;
    const selection=settings().selection||{kind:'all'}, epoch=generation;
    publish('syncing',{error:null});
    const local=await collectWorkspaceRecords(storage,userId,selection);
    const listing=await provider.listFiles();
    if(listing.space!==connection.space) throw fault('conflict','연결 계정이 변경되어 작업을 멈췄습니다.');
    const remote=new Map(listing.heads.filter(h=>managedKey(h.key)&&!h.deleted).map(h=>[h.key,h]));
    const old=storage.read(cloudMeta,{});
    const baseline=old.space===listing.space?old.entries||{}:{};
    const entries={...baseline}, localHasWork=local.get('workspace').data.profileIds.length>0;
    if(localHasWork&&remote.has('workspace')&&!baseline.workspace) throw fault('conflict','로컬과 Drive에 모두 작업공간이 있습니다. 두 사본을 보존했습니다.');
    if(localHasWork&&!remote.has('workspace')&&!baseline.workspace&&!initial&&!settings().bootstrap) throw fault('setup_required','기존 데이터를 Drive에 복사할 범위를 선택해 주세요.');
    const complete=new Map([...local].map(([key,record])=>[key,record.data]));
    const pushes=[],pulls=[];
    for(const [key,record] of local) {
      const blob=payloadFor(record);
      if(blob.size>24*1024*1024) throw fault('too_large','작업 상태 파일 하나가 24 MiB를 초과했습니다.');
      const sha=await hashBytes(await blob.arrayBuffer()),back=baseline[key],head=remote.get(key);
      if(head?.sha256===sha) {entries[key]={sha,revision:head.revision};continue;}
      if(head) {
        if((back&&sha===back.sha)||(!back&&key==='workspace'&&!localHasWork)) pulls.push(head);
        else if(!back||head.sha256!==back.sha) throw fault('conflict','서로 다른 변경을 발견했습니다. 양쪽 사본을 유지했습니다.');
        else pushes.push({record,blob,sha,base:head.revision});
      } else if(back) throw fault('missing','동기화된 원본이 Drive에서 사라졌습니다. 로컬 사본을 유지했습니다.');
      else if(localHasWork) pushes.push({record,blob,sha,base:0});
    }
    for(const [key,head] of remote) {
      if(local.has(key)) continue;
      if(!baseline[key]||baseline[key].sha!==head.sha256) pulls.push(head);
    }
    if(pulls.reduce((total,head)=>total+head.size,0)>100*1024*1024) throw fault('too_large','한 번에 복원할 작업 상태가 100 MiB를 넘습니다.');
    let count=0,total=pulls.length+pushes.length;
    for(const head of pulls) {
      const file=await provider.downloadFile(head.key);
      if(file.size!==head.size||file.size>24*1024*1024||await hashBytes(await file.arrayBuffer())!==head.sha256) throw fault('integrity','Drive 파일의 무결성을 확인하지 못했습니다.');
      complete.set(head.key,JSON.parse(await file.text()));
      entries[head.key]={sha:head.sha256,revision:head.revision};
      publish('syncing',{progress:[++count,total]});
    }
    // Restore only after every referenced record has been read and verified.
    if(pulls.length&&complete.has('workspace')) {
      const restoredSelection=await restoreRecords(complete,selection,epoch);
      if(!localHasWork&&JSON.stringify(restoredSelection)!==JSON.stringify(selection)) configure({selection:restoredSelection});
    }
    assertEpoch(epoch);
    if(check) for(const head of listing.heads.filter(h=>!h.deleted)) await provider.getFileMetadata(head.key);
    if(pulls.length&&!storage.write(cloudMeta,{space:listing.space,entries,at:old.at})) throw fault('local_quota','복원 정보를 저장하지 못했습니다.');
    // Publish the catalogue after its child records to make interrupted first-time migrations retryable.
    pushes.sort((a,b)=>Number(a.record.key==='workspace')-Number(b.record.key==='workspace'));
    const heads=new Map(listing.heads.map(head=>[head.key,head]));
    for(const item of pushes) {
      assertEpoch(epoch);
      const prior=storage.read('cloud-pending-operations',{});
      const resumed=prior[item.record.key];
      const operation=resumed?.space===listing.space&&resumed.sha===item.sha&&resumed.base===item.base?resumed.id:crypto.randomUUID();
      if(!storage.write('cloud-pending-operations',{...prior,[item.record.key]:{space:listing.space,sha:item.sha,base:item.base,id:operation}}))
        throw fault('local_quota','재시도 정보를 저장하지 못했습니다.');
      const head=await provider.uploadFile(item.record.key,item.record.name,item.blob,{base:item.base,labels:item.record.labels,operation,sha256:item.sha});
      entries[item.record.key]={sha:item.sha,revision:head.revision};heads.set(head.key,head);
      delete prior[item.record.key];storage.write('cloud-pending-operations',prior);
      if(!storage.write(cloudMeta,{space:listing.space,entries,at:old.at})) throw fault('local_quota','동기화 정보를 저장하지 못했습니다.');
      publish('syncing',{progress:[++count,total]});
    }
    const at=Date.now();
    if(!storage.write(cloudMeta,{space:listing.space,entries,at})) throw fault('local_quota','동기화 정보를 저장하지 못했습니다.');
    if(settings().bootstrap) configure({bootstrap:false});
    failures=0;conflict=false;
    const latest=[...heads.values()];
    publish('synced',{heads:latest,indexedBytes:indexedSize(latest),lastSync:at,progress:null});
  }
  function sync(options={}) {
    if(running) {retryPending=true;return running;}
    clearTimeout(timer);
    running=execute(options).catch(error=>{
      const code=error.code||'unavailable';
      conflict=['conflict','missing','integrity'].includes(code);
      publish(code,{error:error.message,progress:null});
      if(settings().automatic&&retryCodes.has(code)&&failures<5) schedule(1000*2**failures++);
      throw error;
    }).finally(()=>{
      running=null;
      if(retryPending&&!conflict) schedule(1500);
      retryPending=false;
    });
    return running;
  }
  async function restoreBackup() {
    const backup=(await storage.loadSources('__cloud_backup__'))?.[0]||null;
    if(!backup||running) throw fault('missing','복원할 로컬 사본이 없거나 동기화 중입니다.');
    applying=true;
    onApplying(true);
    try {onRestore(await restoreWorkspaceRecords(storage,prepareRestore(new Map(backup.records),userId),{mergeSources:true}));}
    finally {applying=false;onApplying(false);}
    configure({mode:'local'});
    publish('local');
  }
  async function restoreRemote() {
    if(running||!connection?.connected) throw fault('not_connected','연결과 동기화 상태를 확인하세요.');
    const epoch=generation,listing=await provider.listFiles(),values=new Map(),entries={};
    if(listing.space!==connection.space) throw fault('conflict','Drive 계정이 변경되었습니다.');
    const heads=listing.heads.filter(h=>managedKey(h.key)&&!h.deleted);
    if(heads.reduce((total,head)=>total+head.size,0)>100*1024*1024) throw fault('too_large','한 번에 복원할 작업 상태가 100 MiB를 넘습니다.');
    for(const head of heads) {
      const blob=await provider.downloadFile(head.key);
      if(blob.size!==head.size||blob.size>24*1024*1024||await hashBytes(await blob.arrayBuffer())!==head.sha256) throw fault('integrity','Drive 원본 무결성을 확인하지 못했습니다.');
      values.set(head.key,JSON.parse(await blob.text()));
      entries[head.key]={sha:head.sha256,revision:head.revision};
    }
    const selection=await restoreRecords(values,{kind:'all'},epoch);
    const at=Date.now();
    if(!storage.write(cloudMeta,{space:listing.space,entries,at})) throw fault('local_quota','동기화 정보를 저장하지 못했습니다.');
    configure({mode:'local',bootstrap:false,selection});
    publish('synced',{heads:listing.heads,indexedBytes:indexedSize(listing.heads),lastSync:at,error:null});
  }
  const head=key=>binaryIn(view.heads,key);
  return {refresh,notify,sync,configure,settings,stop,resume,flush,restoreBackup,restoreRemote,head,view:()=>view,
    connect:()=>provider.connect(),disconnect:async()=>{await flush();await provider.disconnect();configure({mode:'local'});return refresh();}};
}
