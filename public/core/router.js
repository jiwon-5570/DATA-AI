import {hasSection} from '../workspace/module-registry.js';
const legacySections={dashboard:'dashboard',data:'data',geography:'geography',simulation:'simulation',research:'workflow',ai:'chat',reports:'reports',budget:'optimization'};
const safeDecode = value=>{try {return decodeURIComponent(value);} catch {return '';}};

export function parseRoute(hash='') {
  const value=hash.replace(/^#/,'');
  const parts=value.split('/').filter(Boolean);
  if (parts[0]!=='workspace') return {kind:'legacy',page:value||'home'};
  const profileId=safeDecode(parts[1]||'');
  if (!profileId) return {kind:'invalid'};
  if (parts[2]==='project') {
    const projectId=safeDecode(parts[3]||''),section=parts[4]||'overview';
    return projectId&&hasSection(section)&&parts.length<=5?{kind:'project',profileId,projectId,section}:{kind:'invalid',profileId};
  }
  const section=parts[2]||'home';
  return ['home','data','discover','assistant'].includes(section)?{kind:'workspace',profileId,section}:{kind:'invalid',profileId};
}
export const workspaceRoute = (profileId,section='home') => `workspace/${encodeURIComponent(profileId)}/${section}`;
export const projectRoute = (profileId,projectId,section='overview') => `workspace/${encodeURIComponent(profileId)}/project/${encodeURIComponent(projectId)}/${section}`;
export function legacyProjectRoute(page,profileId,projectId) { return projectRoute(profileId,projectId,legacySections[page]||'overview'); }
