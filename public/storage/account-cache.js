import {createWorkspaceStorage} from '../core/storage.js';
import {createWorkspaceState} from '../workspace/models.js';

export async function openAccountCache(user,options={}) {
  const scope=user?'account:'+user.id:'guest';
  const storage=createWorkspaceStorage({...options,prefix:'data-ai:'+scope+':'});
  if(storage.read('scope-v1',false)) return storage;
  const legacy=createWorkspaceStorage();
  const old=legacy.readWorkspace();
  const owner=profile=>user?profile.type==='personal'&&profile.ownerScope===scope:!profile.ownerScope?.startsWith('account:');
  const profiles=(old?.profiles||[]).filter(owner),ids=new Set(profiles.map(p=>p.id));
  const projects=(old?.projects||[]).filter(p=>ids.has(p.profileId));
  const projectIds=new Set(projects.map(p=>p.id));
  const matches=scopeId=>ids.has(scopeId)||projectIds.has(scopeId)||ids.has(scopeId.replace(/^workspace-/,''));
  if(!user) {
    const fallback=legacy.read('profile',null);
    if(fallback&&owner(fallback)) storage.write('profile',fallback);
    if(!old&&!legacy.read('workspace-v2',null)) storage.write('discovery-plans',legacy.read('discovery-plans',[]));
    for(const key of ['collapsed','sidebar-sections','sample-instance-id','input-mode','assistant-preferences']) {
      const value=legacy.read(key,null);
      if(value!==null) storage.write(key,value);
    }
  }
  let copied=true;
  if(old&&!storage.readWorkspace()) copied=storage.writeWorkspace(createWorkspaceState({...old,profiles,projects}));
  for(const key of legacy.keys('project:')) {
    if(matches(key.split(':')[1])&&storage.read(key,null)===null) copied=storage.write(key,legacy.read(key,null))&&copied;
  }
  for(const profile of profiles) {
    try {
      const source=await legacy.loadSources(profile.id);
      if(source?.length&&!(await storage.loadSources(profile.id))?.length) await storage.updateSources([],()=>source,profile.id);
    } catch {copied=false;}
  }
  const conversations=legacy.read('assistant-conversations',{});
  const privateChats=Object.fromEntries(Object.entries(conversations).filter(([key])=>matches(key.replace(/^(profile|project):/,''))));
  if(Object.keys(privateChats).length) copied=storage.write('assistant-conversations',{...privateChats,...storage.read('assistant-conversations',{})})&&copied;
  if(!user) {
    try {
      const sources=await legacy.loadSources('legacy');
      if(sources?.length) await storage.updateSources([],()=>sources,'legacy');
    } catch {copied=false;}
  }
  if(copied) storage.write('scope-v1',true);
  return storage;
}
