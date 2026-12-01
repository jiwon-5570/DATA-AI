import {createProfile, createProject, createWorkspaceState} from '../workspace/models.js';

export function migrateLegacyWorkspace({workspace,profile,savedPlans=[]}={}) {
  if (workspace?.version===2) return createWorkspaceState(workspace);
  if (!profile&&!savedPlans.length) return createWorkspaceState();
  const migratedProfile=createProfile({...profile,id:profile?.id||'legacy-workspace',name:profile?.name||'기존 작업공간',workspaceName:profile?.workspaceName||'기존 작업공간'});
  const projects=savedPlans.map(plan=>createProject(migratedProfile.id,{id:`legacy-${plan.id}`,title:plan.title,description:plan.description||'',objective:plan.question||plan.goal||'',domain:'legacy',sourceIds:plan.sourceIds||plan.ids||[],status:'active'}));
  if (!projects.length) projects.push(createProject(migratedProfile.id,{id:'legacy-recovered-project',title:'복구된 프로젝트',description:'개편 이전 브라우저 저장 자료를 보존하는 프로젝트입니다.',status:'active'}));
  return createWorkspaceState({profiles:[migratedProfile],projects,activeProfileId:migratedProfile.id,migratedAt:new Date().toISOString()});
}
