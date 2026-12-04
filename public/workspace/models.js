const iso = () => new Date().toISOString();
const stableId = (prefix='item') => `${prefix}-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
const list = value => Array.isArray(value)?value.filter(Boolean):[];

export function createProfile(input={}) {
  const createdAt=input.createdAt||iso();
  return {id:input.id||stableId('profile'),templates:input.templates||{},name:String(input.name||'나의 프로필'),workspaceName:String(input.workspaceName||'나의 AI 데이터 스튜디오'),
    type:input.type==='sample'?'sample':'personal',templateId:input.templateId||'',ownerScope:input.ownerScope||'browser',purpose:input.purpose||'',roles:list(input.roles),interests:list(input.interests),details:list(input.details),custom:input.custom||'',goal:input.goal||'',experience:input.experience||'',materials:list(input.materials),workflow:list(input.workflow),region:input.region||'',createdAt,updatedAt:input.updatedAt||createdAt};
}

export function createProject(profileId,input={}) {
  if (!profileId) throw new Error('프로젝트에는 프로필 ID가 필요합니다.');
  const createdAt=input.createdAt||iso();
  const settings=Object.fromEntries(['moduleConfig','menuConfig','analysisConfig','reviewConfig','reportConfig'].map(key=>[key,input[key]||{}]));
  return {id:input.id||stableId('project'),profileId,title:String(input.title||'새 프로젝트'),description:input.description||'',objective:input.objective||'',domain:input.domain||'general',instructions:input.instructions||'',status:input.status||'planning',sourceIds:list(input.sourceIds),workflowIds:list(input.workflowIds),analysisIds:list(input.analysisIds),chatIds:list(input.chatIds),dashboardConfig:input.dashboardConfig||{widgets:[]},enabledModules:list(input.enabledModules),favorite:Boolean(input.favorite),archived:Boolean(input.archived),createdAt,updatedAt:input.updatedAt||createdAt,
    projectType:input.projectType||'custom',templateId:input.templateId||'',templateVersion:input.templateVersion||0,workflowTemplateId:input.workflowTemplateId||'',dataRequirements:list(input.dataRequirements),
    cloudFileKeys:list(input.cloudFileKeys),...settings};
}

export function createWorkspaceState(input={}) {
  const profiles=list(input.profiles).map(createProfile);
  const profileIds=new Set(profiles.map(item=>item.id));
  const projects=list(input.projects).filter(item=>profileIds.has(item.profileId)).map(item=>createProject(item.profileId,item));
  const activeProfileId=profileIds.has(input.activeProfileId)?input.activeProfileId:profiles[0]?.id||null;
  const activeProjectId=projects.some(item=>item.id===input.activeProjectId&&item.profileId===activeProfileId)?input.activeProjectId:null;
  return {version:2,profiles,projects,activeProfileId,activeProjectId,migratedAt:input.migratedAt||iso()};
}

export const projectsFor = (workspace,profileId,{archived=false}={}) => workspace.projects.filter(item=>item.profileId===profileId&&item.archived===archived);
export const sourcesForProject = (sources,project) => project?sources.filter(item=>project.sourceIds.includes(item.id)):sources;

export function addProfile(workspace,profile) {
  const normalized=createProfile(profile);
  return {...workspace,profiles:[...workspace.profiles.filter(item=>item.id!==normalized.id),normalized],activeProfileId:normalized.id,activeProjectId:null};
}
export function addProject(workspace,project) {
  const normalized=createProject(project.profileId,project);
  if (!workspace.profiles.some(item=>item.id===normalized.profileId)) throw new Error('존재하지 않는 프로필입니다.');
  return {...workspace,projects:[...workspace.projects.filter(item=>item.id!==normalized.id),normalized],activeProfileId:normalized.profileId,activeProjectId:normalized.id};
}
export function updateProject(workspace,projectId,update) {
  return {...workspace,projects:workspace.projects.map(item=>item.id===projectId?{...item,...update,id:item.id,profileId:item.profileId,updatedAt:iso()}:item)};
}
export function removeProject(workspace,projectId) {
  const projects=workspace.projects.filter(item=>item.id!==projectId);
  return {...workspace,projects,activeProjectId:workspace.activeProjectId===projectId?null:workspace.activeProjectId};
}
