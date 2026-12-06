const stateKeys=['scenarios','simulation-studio','workflow','chats','dashboard','recommendations','analyses','budget-model','analysis-results','report-snapshots','map-settings','settings','analysis-execution-v5','decision-studio','report-studio','investigation-reviews','deep-analysis'];
const profileKey=id=>'profiles/'+id;
const projectKey=(profile,id)=>profileKey(profile)+'/projects/'+id;
const remoteAccount=id=>'account:'+id;
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
const hasText=value=>typeof value==='string'&&value.trim().length>0;
const displayName=(name,id)=>String(name||id).replace(/[\\/\u0000-\u001f\u007f]/g,' ').trim().slice(0,160)||id;
function mapChats(input,scope,id) {
  const value=input[scope+':'+id]??(scope==='profile'?input[id]:null);
  return Array.isArray(value)?value:null;
}
function plainSource(source) {
  const {id,profileId,visibility,origin,provenance,version,createdAt,updatedAt,name,type,category,provider,rows,raw,originalFormat,originalName,mapping,aggregation,indicator,asOf,cloudRef,size,api}=source;
  return {id,profileId,visibility,origin,version,createdAt,updatedAt,name,type,category,provider,rows,raw,originalFormat,originalName,mapping,aggregation,indicator,asOf,cloudRef,size,dataset:source.dataset,
    provenance:provenance?{provider:provenance.provider,registeredAt:provenance.registeredAt,analysis:provenance.analysis,
      catalogId:provenance.catalogId,officialDetail:provenance.officialDetail,officialCheckedAt:provenance.officialCheckedAt}:undefined,
    api:api?{origin:api.origin,method:'GET',format:api.format,path:api.path,authMode:api.authMode,lastSuccess:api.lastSuccess}:undefined};
}
export const managedKey=key=>key==='workspace'||(/^profiles\//.test(key)&&!(/\/(files|reports)\//.test(key)));

export async function collectWorkspaceRecords(storage,userId,selection={kind:'all'}) {
  const workspace=storage.readWorkspace()||{profiles:[],projects:[]};
  const profiles=workspace.profiles.filter(p=>p.type==='personal'&&p.ownerScope===(userId?remoteAccount(userId):'browser')&&validId(p.id)&&
    (selection.kind==='all'||p.id===selection.profileId));
  const ids=new Set(profiles.map(p=>p.id));
  const projects=workspace.projects.filter(p=>ids.has(p.profileId)&&validId(p.id)&&(selection.kind!=='project'||p.id===selection.projectId));
  const chats=storage.read('assistant-conversations',{});
  const plans=storage.read('discovery-plans',[]);
  const records=new Map();
  const add=(key,name,data,labels)=>records.set(key,{key,name,data,labels});
  add('workspace','workspace.json',{schema:1,selection,profileIds:profiles.map(p=>p.id),projects:projects.map(p=>({id:p.id,profileId:p.profileId}))});
  for(const profile of profiles) {
    const labels={profile:displayName(profile.name,profile.id)};
    const wanted=selection.kind==='project'?new Set(projects.flatMap(p=>p.sourceIds)):null;
    const available=(await storage.loadSources(profile.id)||[]).filter(s=>s&&!s.sample&&validId(s.id));
    if(wanted) {
      const byId=new Map(available.map(source=>[source.id,source]));
      for(const id of wanted) {
        const meta=byId.get(id)?.dataset;
        for(const ref of [meta?.originalRef,meta?.processingDefinition?.rightRef]) if(ref?.kind==='dataset'&&byId.has(ref.id)) wanted.add(ref.id);
      }
    }
    const sources=available.filter(source=>!wanted||wanted.has(source.id));
    add(profileKey(profile.id),'profile.json',{profile,sourceIds:sources.map(s=>s.id),
      chat:selection.kind==='project'?null:mapChats(chats,'profile',profile.id),
      research:selection.kind==='project'?[]:plans.filter(plan=>plan.profileId===profile.id&&!plan.projectId)},labels);
    for(const source of sources) add(profileKey(profile.id)+'/sources/'+source.id,source.id+'.json',plainSource(source),labels);
  }
  for(const project of projects) {
    const profile=profiles.find(p=>p.id===project.profileId);
    const labels={profile:displayName(profile.name,profile.id),project:displayName(project.title,project.id)};
    const root=projectKey(project.profileId,project.id);
    add(root,'project.json',project,labels);
    const chat=mapChats(chats,'project',project.id);
    if(chat) add(root+'/state/chat-history','chat-history.json',chat,labels);
    const research=plans.filter(plan=>plan.projectId===project.id&&plan.profileId===project.profileId);
    if(research.length) add(root+'/state/research','research.json',research,labels);
    for(const part of stateKeys) {
      const data=storage.readProject(project.id,part,null);
      if(data!==null) add(root+'/state/'+part,part+'.json',data,labels);
    }
  }
  return records;
}

export function prepareRestore(records,userId) {
  const index=records.get('workspace');
  if(!index||index.schema!==1||!Array.isArray(index.profileIds)||!Array.isArray(index.projects)||
    index.profileIds.length>500||index.projects.length>2000||new Set(index.profileIds).size!==index.profileIds.length||
    new Set(index.projects.map(p=>p?.id)).size!==index.projects.length) throw new Error('작업공간 파일 구조를 확인할 수 없습니다.');
  const profiles=[],projects=[],sources=new Map(),states=[],chats={},research=[];
  const selection=index.selection||{kind:'all'};
  if(!['all','profile','project'].includes(selection.kind)||(selection.kind!=='all'&&!index.profileIds.includes(selection.profileId))||
    (selection.kind==='project'&&!index.projects.some(p=>p?.id===selection.projectId&&p.profileId===selection.profileId)))
    throw new Error('동기화 범위를 확인할 수 없습니다.');
  for(const id of index.profileIds) {
    if(!validId(id)) throw new Error('프로필 식별자가 올바르지 않습니다.');
    const data=records.get(profileKey(id));
    if(!data||data.profile?.id!==id||data.profile.type!=='personal'||!hasText(data.profile.name)||
      !Array.isArray(data.sourceIds)||new Set(data.sourceIds).size!==data.sourceIds.length||data.sourceIds.length>5000) throw new Error('프로필 파일 또는 연결 자료 목록을 확인할 수 없습니다.');
    profiles.push({...data.profile,ownerScope:remoteAccount(userId)});
    const linked=data.sourceIds.map(sourceId=>{
      const source=validId(sourceId)&&records.get(profileKey(id)+'/sources/'+sourceId);
      if(!source||source.id!==sourceId||source.sample||!hasText(source.name)||!Array.isArray(source.rows)||source.rows.length>10000)
        throw new Error('원본 데이터가 없거나 분석 한도를 초과했습니다.');
      const meta=source.dataset;
      if(meta&&(meta.schemaVersion!==1||!['virtual','aggregate','sample','materialized'].includes(meta.kind)||
        !Array.isArray(meta.schema)||meta.schema.length>273||!meta.schema.every(column=>typeof column==='string'&&column.length<=170)||
        !Number.isSafeInteger(meta.rowCount)||meta.rowCount<0||!Array.isArray(meta.previewRows)||meta.previewRows.length>8||
        !meta.processingDefinition||!meta.lineage||(['virtual','materialized'].includes(meta.kind)&&source.rows.length)||
        (meta.kind==='virtual'&&(!meta.originalRef||!meta.queryDefinition))||(meta.kind==='materialized'&&!meta.materializedRef)))
        throw new Error('데이터셋의 스키마 또는 분석 범위를 확인할 수 없습니다.');
      return {...plainSource(source),profileId:id,sample:false};
    });
    sources.set(id,linked);
    if(Array.isArray(data.chat)) chats['profile:'+id]=data.chat;
    if(Array.isArray(data.research)) research.push(...data.research.filter(plan=>validId(plan?.id)&&plan.profileId===id&&!plan.projectId));
  }
  for(const entry of index.projects) {
    if(!validId(entry?.id)||!profiles.some(p=>p.id===entry.profileId)) throw new Error('프로젝트 참조를 확인할 수 없습니다.');
    const root=projectKey(entry.profileId,entry.id),project=records.get(root);
    if(!project||project.id!==entry.id||project.profileId!==entry.profileId||!hasText(project.title)||!Array.isArray(project.sourceIds))
      throw new Error('프로젝트 설정 파일을 확인할 수 없습니다.');
    projects.push(project);
    for(const key of stateKeys) if(records.has(root+'/state/'+key)) states.push({id:entry.id,key,value:records.get(root+'/state/'+key)});
    const chat=records.get(root+'/state/chat-history');
    if(Array.isArray(chat)) chats['project:'+entry.id]=chat;
    const plans=records.get(root+'/state/research');
    if(Array.isArray(plans)) research.push(...plans.filter(plan=>validId(plan?.id)&&plan.projectId===entry.id&&plan.profileId===entry.profileId));
  }
  return {profiles,projects,sources,states,chats,research,selection};
}

export async function restoreWorkspaceRecords(storage,restore,{selection={kind:'all'},mergeSources=false}={}) {
  const current=storage.readWorkspace()||{version:2,profiles:[],projects:[]};
  const profiles=new Map(current.profiles.map(p=>[p.id,p])),projects=new Map(current.projects.map(p=>[p.id,p]));
  for(const profile of restore.profiles) profiles.set(profile.id,profile);
  for(const project of restore.projects) projects.set(project.id,project);
  for(const [profileId,items] of restore.sources) {
    if(!mergeSources&&selection.kind!=='project') await storage.updateSources([],()=>items,profileId);
    else await storage.updateSources(await storage.loadSources(profileId)||[],current=>[...current.filter(s=>!items.some(item=>item.id===s.id)),...items],profileId);
  }
  for(const {id,key,value} of restore.states) if(!storage.writeProject(id,key,value)) throw new Error('프로젝트 로컬 캐시를 저장하지 못했습니다.');
  if(!storage.write('assistant-conversations',{...storage.read('assistant-conversations',{}),...restore.chats})) throw new Error('대화 기록을 저장하지 못했습니다.');
  const plans=new Map(storage.read('discovery-plans',[]).map(plan=>[plan.id,plan]));
  for(const plan of restore.research) plans.set(plan.id,plan);
  if(!storage.write('discovery-plans',[...plans.values()])) throw new Error('조사 기록을 저장하지 못했습니다.');
  const active=current.activeProfileId&&profiles.has(current.activeProfileId)?current.activeProfileId:restore.profiles[0]?.id||null;
  const next={...current,profiles:[...profiles.values()],projects:[...projects.values()],activeProfileId:active};
  if(!storage.writeWorkspace(next)) throw new Error('작업공간 로컬 캐시를 저장하지 못했습니다.');
  return next;
}
