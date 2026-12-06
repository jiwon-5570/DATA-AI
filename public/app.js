import {cityTwinProject, examples, landingPrompts, starterPlan, welcomeViews, welcomeTopics} from './welcome.js';
import {deepView,relationships,hypothesisStates,reviewSignature} from './projects/deep-analysis.js';
import {stages, solutionFields, researchState, joinEvidence, stageStatus, draftSolution, researchMarkdown} from './research.js';
import {topics, sampleSources, dataset, metric, formatNumber as fmt, parseRows, columns, csvQuote, fieldLabels, sourceMapping, numericColumns, getSourceData, decodeTable} from './data.js';
import {mountMap} from './map.js';
import {questions, describeSource, inspectJoins, suggestLocally, priorityDistricts} from './discovery.js';
import {icon, escapeHtml as escape, query as $} from './core/ui.js';
import {openAccountCache} from './storage/account-cache.js';
import {createGoogleDriveProvider} from './storage/google-drive-provider.js';
import {createSyncManager} from './storage/sync-manager.js';
import {collectWorkspaceRecords,prepareRestore,restoreWorkspaceRecords} from './storage/workspace-records.js';
import {storageSummary,cloudFilesView,pickDriveFile} from './storage/storage-view.js';
import {normalizedFileName,tabularDriveTypes,hashBytes} from './storage/storage-provider.js';
import {policyModules, defaultVariables, calculatePolicy, readiness, parsePolicyRequest,policyTargetEvidence} from './simulation.js';
import {createPolicyDocx,createWorkspaceDocx} from './core/docx.js';
import {projectMenu,projectModules,resolveSection} from './workspace/module-registry.js';
import {projectTemplates,recommendTemplate} from './workspace/project-templates.js';
import {blankBudget,sampleBudget,evaluateBudget} from './projects/budget.js';
import {budgetView,updateBudget,workCard,workTable} from './projects/budget-views.js';
import {analysisSections,analysisView,compatibleAnalyses,formatAnalysisValue} from './projects/analysis.js';
import {specialistDemoSources} from './samples/specialist-data.js';
import {migrateLegacyWorkspace} from './core/migration.js';
import {parseRoute, workspaceRoute, projectRoute} from './core/router.js';
import {addProfile, addProject, createProfile, createProject, projectsFor, updateProject} from './workspace/models.js';
import {createSampleWorkspaceInstance, syncSampleProjects} from './samples/daegu-profile.js';
import {profileRows} from './analysis/profiling.js';
import {openTabularDialog,supportsAnalysis} from './analysis/tabular-view.js';
import {buildDataset,canUseInline,datasetColumns,datasetRange,datasetRowCount,legacyPreview,usesReference} from './analysis/dataset-model.js';
import {createDatasetAccess,runTabularTask} from './analysis/dataset-access.js';
import {queryWithClaude} from './analysis/dataset-query.js';
import {apiAuthModes,fetchApiRows} from './analysis/api-source.js';
import {chartHtml,openExecutionDialog,executionKey} from './analysis/project-execution.js';
import {investigationStages,reviewTopics,requirementQuality} from './workspace/problem-model.js';
import {investigationPanel} from './workspace/problem-view.js';
import {projectToolSources,validateProjectPlan} from './analysis/project-tools.js';
import {acquisitionOf,buildBlock,buildRequirement,editBlocks,predecessorIds,projectDraft,projectLineage,readinessOf,requirementStatus,requirementsOf,saveWorkflowStep,statusOfStep,workflowStates} from './workspace/problem-model.js';
import {catalogPanel,lineagePanel,projectReadiness,requirementForm,requirementsPanel,stageDocument,workflowWorkspace} from './workspace/problem-view.js';
import {buildAlternative,buildCriterion,newReport,newReportSection,reportSections,reportSnapshot,snapshotDecision,updateReportSection} from './workspace/studio-model.js';
import {decisionView,drawDecisionRadar,reportStudioView} from './workspace/studio-view.js';
import {applyCreditUsage, createCreditWallet, creditLabel} from './core/credits.js';
const nav = {
  'workspace-home':['워크스페이스 홈','home'], 'project-overview':['프로젝트 개요','layers'], 'workspace-missing':['워크스페이스 오류','search'],
  dashboard:['통합 대시보드','dashboard'], data:['데이터 관리센터','database'],
  geography:['지역 AI 진단','map'], simulation:['정책 시뮬레이션','sim'], budget:['예산 최적화','chart'],
  blindspots:['행정 사각지대 탐지','search'], ai:['AI 정책 비서','ai'], comparison:['타 지자체 정책 분석','link'],
  reports:['행정 보고서 생성','report'], performance:['정책 성과 관리','check'], profile:['마이페이지','users'],
  discover:['AI 데이터 기반 문제 발굴','search'], research:['과제 조사','layers']
};

const welcomePages = ['home','account','setup','projects'];

const auth={mode:'login',busy:false,error:'',user:null};
let cloudSync,toastTimer;
try {
  const response=await fetch('/api/auth/session',{signal:AbortSignal.timeout(3000)});
  if(response.ok) auth.user=(await response.json()).user||null;
} catch { /* Do not expose an account cache without a verified session. */ }
const storage=await openAccountCache(auth.user,{onError:message=>toast(message),onChange:key=>cloudSync?.notify(key)});
const cloudProvider=auth.user?createGoogleDriveProvider(undefined,{accountId:auth.user.id}):null;
const {read,write}=storage;
let workspace=syncSampleProjects(migrateLegacyWorkspace({workspace:storage.readWorkspace(),profile:read('profile',null),savedPlans:read('discovery-plans',[])}));
storage.writeWorkspace(workspace);
const savedScenarios=read('scenarios',[]).map(item=>item?.budget>0&&item.budget<1000000?{
  ...item,budget:item.budget*1000000,spend:item.spend*1000000
}:item);
const savedStudio=read('simulation-studio',null);
const assistantPreferences=read('assistant-preferences',{enabled:true});
const assistantConversations=read('assistant-conversations',{});
const assistantWallet=createCreditWallet(read('assistant-wallet',{}));

const state = {
  page:'dashboard', collapsed: read('collapsed',false), sidebarSections:read('sidebar-sections',{common:true,projects:true,current:true}), sources:read('sources', []), scenarios:savedScenarios,
  topic:'aging', district:'대명10동', input:read('input-mode','sample'), filter:'all', search:'', detail:null,
  units:3, budget:180000000, unitCost:'', impact:'', result:null, question:'', answer:'', aiBusy:false,
  optimization:{budget:500000000,priority:'balanced',result:null},
  studio:savedStudio??{active:false,request:'',type:'welfare',variables:defaultVariables('welfare'),result:null,scenarios:[],scenarioName:'기준 시나리오',leftOpen:true,rightOpen:true,compareOpen:true},
  planContext:null, dashboardPlanId:read('dashboard-plan',null), dashboardDistrict:null, researchId:null, researchStage:'data', savedPlans:read('discovery-plans',[]),
  discovery:{mode:'problem',question:'',ids:new Set(),busy:false,plans:[],joins:[],error:'',fallback:false},
  config:{claudeReady:false,naverId:'',signedIn:false},
  workspace, activeProfileId:workspace.activeProfileId, activeProjectId:workspace.activeProjectId,
  profile:workspace.profiles.find(item=>item.id===workspace.activeProfileId)??read('profile',null), creatingProfile:false, setup:{step:0,draft:{}}, demo:{question:'',busy:false,result:null,engine:'',local:false},
  assistant:{open:false,busy:false,preferences:{enabled:assistantPreferences?.enabled!==false},conversations:assistantConversations&&typeof assistantConversations==='object'?assistantConversations:{},wallet:assistantWallet}
};
const activeProfile = () => state.workspace.profiles.find(item=>item.id===state.activeProfileId&&canOpen(item))??null;
const landingReducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
let landingHintTimer,landingHintIndex=0;
function syncLandingMotion() {
  clearTimeout(landingHintTimer);
  if(state.page!=='home') return;
  const landing=$('#main')?.querySelector('.welcome-landing');
  if(!landing) return;
  const paused=document.hidden||landingReducedMotion?.matches;
  landing.dataset.motion=paused?'paused':'running';
  const input=landing.querySelector('#welcome-question');
  if(paused||state.demo.busy||state.demo.typing||!input||input.value) return;
  input.placeholder=landingPrompts[landingHintIndex];
  landingHintTimer=setTimeout(()=>{
    landingHintIndex=(landingHintIndex+1)%landingPrompts.length;
    syncLandingMotion();
  },3800);
}
document.addEventListener('visibilitychange',syncLandingMotion);
landingReducedMotion?.addEventListener('change',syncLandingMotion);
const activeProject = () => activeProfile()?state.workspace.projects.find(item=>item.id===state.activeProjectId&&item.profileId===state.activeProfileId)??null:null;
let projectSection=null;
const budgetSections=new Set(['finance','programs','allocation','scenarios','optimization','regional-impact','review']);
const isBudget=()=>activeProject()?.projectType==='budget-planning'||activeProject()?.enabledModules.includes('allocation');
const projectHref=section=>'#'+projectRoute(activeProfile().id,activeProject().id,section);
const readBudget=()=>storage.readProject(activeProject().id,'budget-model',activeProject().templateId==='sample-budget-simulation'&&activeProfile().type==='sample'?sampleBudget():blankBudget());
const analysisRecord=()=>storage.readProject(activeProject().id,'analysis-results',{})[projectSection];
let analysisDraft=null;
let specialistJob=null;
let pendingDeepSearch=null;
let workflowView='list',activeStage=null,draftProject=null,catalogState={},catalogJob=null,executionOpen=false,pendingDatasetDetail=null;
let decisionEditor=null,decisionSensitivity=null,reportSelected=null,reportEditor=null,reportAiMarker=null,registrationCatalog=null,requirementCatalog=null;
const canOpen=profile=>profile&&(!profile.ownerScope?.startsWith('account:')||profile.ownerScope==='account:'+auth.user?.id);
function persistWorkspace(next=state.workspace) {
  state.workspace=next;
  state.activeProfileId=next.activeProfileId;
  state.activeProjectId=next.activeProjectId;
  state.profile=activeProfile();
  return storage.writeWorkspace(next);
}
function projectStorageKey() { return activeProject()?.id||`workspace-${state.activeProfileId||'legacy'}`; }
function loadProjectState() {
  const key=projectStorageKey();
  state.scenarios=storage.readProject(key,'scenarios',[]);
  state.studio=storage.readProject(key,'simulation-studio',null)??{active:false,request:'',type:'welfare',variables:defaultVariables('welfare'),result:null,scenarios:[],scenarioName:'기본 시나리오',leftOpen:true,rightOpen:true,compareOpen:true};
  const map=storage.readProject(key,'map-settings',null);
  if(map) {state.district=map.district;state.topic=map.topic;}
}
async function saveSources(update) {
  const scope=state.activeProfileId;
  const stored=await storage.updateSources(state.sources,update,scope||'legacy');
  if (state.activeProfileId===scope) state.sources=stored;
}
function saveStudio() { storage.writeProject(projectStorageKey(),'simulation-studio',state.studio); }
const sources = () => [...state.sources,...(activeProfile()?.type==='sample'?[...sampleSources,...specialistDemoSources]:[])];
const activePlan = () => ['geography','simulation','ai'].includes(state.page)?state.planContext:null;
const scopedSources = () => activePlan()?sources().filter(source=>activePlan().ids.includes(source.id)):
  activeProject()?sources().filter(source=>activeProject().sourceIds.includes(source.id)):sources();
const indexedHead=key=>cloudSync?.view().heads.find(item=>item.key===key);
const dataAccess=(items=scopedSources())=>createDatasetAccess({sources:items,storage,profileId:state.activeProfileId,
  accountId:auth.user?.id,getHead:indexedHead});
const geoCache=new WeakMap();
let geoJob=null;
const geoSources=()=>scopedSources().flatMap(source=>{
  if(legacyPreview(source)||source.dataset?.kind==='sample') return [];
  if(!usesReference(source)) return [source];
  const geoSummary=!staleDataset(source)&&geoCache.get(source);
  return geoSummary?[{...source,geoSummary}]:[];
});
const pendingGeoSources=()=>scopedSources().filter(source=>usesReference(source)&&!geoCache.has(source)&&!staleDataset(source));
async function prepareGeography(button) {
  if(geoJob) {geoJob.abort();return;}
  const items=pendingGeoSources(),access=dataAccess(sources()),controller=new AbortController();
  if(!items.length) return;
  geoJob=controller;
  button.textContent='집계 취소';
  try {
    for(const source of items) {
      const left=await access.descriptor(source.id);
      const result=await runTabularTask({task:'districts',left,settings:{},options:{
        mapping:source.mapping,aggregation:source.aggregation,indicator:source.indicator
      }},{signal:controller.signal});
      if(!controller.signal.aborted) geoCache.set(source,result);
    }
  } catch(error) {if(!controller.signal.aborted) toast(error.message);}
  finally {
    if(geoJob===controller) geoJob=null;
    if(button.isConnected) render();
  }
}
const customTopic = source => ({label:source.indicator.label,unit:source.indicator.unit,action:source.indicator.label+' 개선 모의',description:'등록 자료에서 설정한 수치 지표입니다.',color:'#219D92'});
const topicOptions = () => state.input==='sample'?topics:{...topics,...Object.fromEntries(scopedSources().filter(source=>source.indicator).map(source=>['custom-'+source.id,customTopic(source)]))};
const topicInfo = () => topicOptions()[state.topic]??topics.aging;
const rows = () => {
  const available=geoSources();
  const result=dataset(available,state.input,available.find(source=>source.indicator&&state.topic==='custom-'+source.id));
  if (state.input!=='sample'||!activeProject()) return result;
  const ids=new Set(available.filter(source=>source.sample).map(source=>source.id));
  if (!ids.size) return [];
  return result.map(row=>({...row,population:ids.has('sample-pop')?row.population:undefined,senior:ids.has('sample-pop')?row.senior:undefined,
    heat:ids.has('sample-heat')?row.heat:undefined,care:ids.has('sample-care')?row.care:undefined,facilities:ids.has('sample-care')?row.facilities:undefined}));
};
const ranked = () => rows().filter(row=>metric(row,state.topic)!==null).sort((a,b)=>metric(b,state.topic)-metric(a,state.topic));
const current = (list=rows()) => list.find(row=>row.name===state.district)??list.find(row=>metric(row,state.topic)!==null)??list[0];
const currentLabel = () => topicInfo().label;
const average = list => list.length?list.reduce((a,b)=>a+b,0)/list.length:null;
const badge = (value,kind='teal') => `<span class="badge ${kind}">${escape(value)}</span>`;
const action = (text,act,opts={}) => `<button type="button" class="btn ${opts.primary?'primary':''}" data-action="${act}">${opts.icon?icon(opts.icon,17):''}${escape(text)}</button>`;
const welcome = welcomeViews({escape, icon, action});
const section = (title,body,actions='',className='') => `<section class="card ${className}"><div class="card-head"><h2>${title}</h2>${actions}</div>${body}</section>`;
const empty = message => `<div class="empty">${message}</div>`;
const pill = o => `<span class="chip" title="${escape(o.description)}">${escape(o.label)}</span>`;
const num = (value,unit) => value==null?'—':fmt(value)+'<small>'+escape(unit)+'</small>';

function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>node.hidden=true,4500);
}

const assistantScope = () => activeProject()?'project:'+activeProject().id:'profile:'+(activeProfile()?.id||'guest');
const assistantMessages = (scope=assistantScope()) => {
  const value=state.assistant.conversations[scope]??(scope.startsWith('profile:')?state.assistant.conversations[scope.slice(8)]:null);
  return Array.isArray(value)?value:[];
};
function persistAssistantMessages(messages,scope=assistantScope()) {
  state.assistant.conversations={...state.assistant.conversations,[scope]:messages.slice(-40)};
  write('assistant-conversations',state.assistant.conversations);
}
function localAssistantReply(question) {
  const available=scopedSources(),project=activeProject(),names=available.map(source=>source.name);
  if (isBudget()&&/예산|배분|재원|위반|사업/.test(question)) {
    const model=readBudget(),result=evaluateBudget(model);
    return model.fiscal.funds.length?`${model.fiscal.year}년 ${model.sample?'시연 자료':'등록 자료'}에서 가용 ${fmt(result.available)}원, 배분 ${fmt(result.allocated)}원, 미배분 ${fmt(result.remaining)}원입니다. ${result.violations.slice(0,5).join(' ')||'입력된 제약 위반은 없습니다.'}`:'회계 재원과 정책사업을 등록한 다음 배분안을 계산할 수 있습니다.';
  }
  if (/통합|결합|연결|join/i.test(question)) {
    if (available.length<2) return `현재 범위에는 데이터가 ${available.length}개 있어 통합 후보를 비교하려면 데이터가 하나 더 필요합니다. 데이터 보관함에서 자료를 추가한 뒤 공통 식별 열, 기준 시점과 단위를 확인해 주세요.`;
    const joins=inspectJoins(available),best=joins.sort((a,b)=>b.count-a.count)[0];
    return best?`${available.length}개 데이터 중 「${available.find(item=>item.id===best.leftId)?.name||best.leftId}」와 「${available.find(item=>item.id===best.rightId)?.name||best.rightId}」에서 ${best.a} ↔ ${best.b} 결합 후보가 확인됩니다. 일치 범위 ${best.count}건을 먼저 검토하고, 중복 키·누락 값·기준 시점이 같은지 확인한 뒤 통합하는 것이 안전합니다.`:`${names.join(', ')} 자료가 연결돼 있습니다. 자동으로 확정할 공통 키는 아직 확인되지 않았습니다. 지역명·기관 ID·날짜처럼 의미가 같은 열을 매핑하고 중복과 누락을 점검해 주세요.`;
  }
  if (/데이터|자료|컬럼|열|품질/i.test(question)) return available.length?`현재 ${project?'「'+project.title+'」 프로젝트':'워크스페이스'} 범위에 ${available.length}개 데이터가 있습니다: ${names.join(', ')}. 다음 단계는 각 자료의 식별 열, 기준일, 단위, 결측값과 중복을 확인하는 것입니다.`:'현재 범위에 연결된 데이터가 없습니다. 데이터 보관함에서 파일·API·직접 입력 자료를 등록한 뒤 구조와 품질을 먼저 확인해 주세요.';
  if (/다음|작업|해야|순서|워크플로/i.test(question)) return project?`「${project.title}」의 다음 작업으로 ① 목표와 판단 지표 확인 ② 연결 데이터의 품질·결합 키 점검 ③ 분석 가설과 비교 기준 설정 ④ 결과 검증 및 보고서 정리를 권합니다.`:'먼저 해결할 목표를 한 문장으로 정리하고, 필요한 데이터와 보유 데이터를 비교한 뒤 새 프로젝트를 만들어 분석 워크플로우를 진행해 주세요.';
  return `${project?'현재 「'+project.title+'」 프로젝트와 연결 데이터 문맥으로 답변하고 있습니다.':'현재 워크스페이스 문맥으로 답변하고 있습니다.'} 데이터 현황, 데이터 통합 방법 또는 다음 작업을 구체적으로 질문해 주세요. 확인되지 않은 수치나 분석 결과는 만들어내지 않습니다.`;
}
function renderFloatingAssistant() {
  const host=$('#floating-assistant');
  if (!host) return;
  if (!state.assistant.preferences.enabled||welcomePages.includes(state.page)||!activeProfile()||state.page==='workspace-missing') {host.innerHTML='';return;}
  const messages=assistantMessages(),walletLabel=creditLabel(state.assistant.wallet),project=activeProject();
  const {open,busy}=state.assistant,disabled=busy?'disabled':'';
  const showTools=open&&project&&state.config.claudeReady&&scopedSources().some(source=>!legacyPreview(source));
  host.innerHTML=`${open?`<aside class="floating-chat" aria-label="AI Chat">
    <header><div><span class="floating-chat-mark">${icon('ai',21)}</span><div><strong>AI Chat</strong><small>${escape(project?.title||activeProfile().workspaceName)}</small></div></div>
      <button type="button" data-action="assistant-close" aria-label="AI Chat 닫기">×</button></header>
    <div class="floating-chat-credit"><span>AI 코인</span><strong>${escape(walletLabel)}</strong></div>
    <div class="floating-chat-messages" aria-live="polite">${messages.length?messages.map(message=>
      `<article class="${message.role}"><span>${message.role==='user'?'나':'AI'}</span><p>${escape(message.text)}</p></article>`).join(''):
      `<div class="floating-chat-empty">${icon('ai',24)}<strong>무엇을 도와드릴까요?</strong><p>데이터 현황, 통합 방법이나 다음 작업을 물어보세요.</p></div>`}
      ${busy?'<article class="assistant"><span>AI</span><p class="chat-thinking">답변을 준비하고 있어요…</p></article>':''}</div>
    <form id="floating-assistant-form">
      <div class="floating-chat-compose">
        <textarea name="question" rows="2" maxlength="1000" required aria-label="질문" placeholder="데이터나 작업에 대해 질문하세요" ${disabled}></textarea>
        <button class="floating-chat-send" type="submit" aria-label="질문 보내기" ${disabled}>${icon('chevron',18)}</button>
      </div>
      ${showTools?`<div class="floating-chat-tools" role="group" aria-label="분석 도구">
        <button class="btn" type="submit" name="mode" value="execution" ${disabled}>AI 실행 계획</button>
        <button class="btn" type="submit" name="mode" value="dataset" ${disabled}>빠른 집계</button>
      </div>`:''}
    </form>
    <footer>AI는 실수할 수 있어요. 중요한 결과는 데이터로 검증하세요.</footer>
  </aside>`:''}<button type="button" class="floating-chat-button" data-action="assistant-open" aria-label="AI Chat 열기" aria-expanded="${open}">${icon('ai',27)}<span class="floating-chat-status"></span></button>`;
  const list=host.querySelector('.floating-chat-messages');
  if (list) {
    for (const [index,message] of messages.entries()) {
      if (message.proposal?.type!=='add-workflow-step'||message.applied||!activeProject()) continue;
      const article=list.querySelectorAll('article')[index];
      if (!article) continue;
      const preview=document.createElement('button');
      preview.type='button';
      preview.className='btn';
      preview.dataset.assistantProposal=String(index);
      preview.textContent='업무 단계 추가 검토';
      article.append(preview);
    }
    list.scrollTop=list.scrollHeight;
  }
}
async function sendAssistantQuestion(question,datasetQuery=false,hub=false) {
  if(state.assistant.busy)return;
  const accountStorage=storage,controller=hub?new AbortController():null;
  if(hub)hubController=controller;
  const scope=assistantScope(), previous=assistantMessages(scope),userMessage={role:'user',text:question,at:new Date().toISOString()};
  let fallback=localAssistantReply(question),intent,projectId;
  let hubContext;
  if(hub){
    const projects=hubProjects(),draft=hubState(),tasks=hubTasksFor(activeProfile(),projects);
    intent=['reports','optimization','simulation','data','discover','deep-analysis'].find(id=>tasks.find(t=>t[0]===id)[4].test(question))||(/새 프로젝트/.test(question)?'create':/프로젝트/.test(question)?'dashboard':'answer');
    const eligible=projects.filter(p=>hubSection(p,intent));
    const selected=eligible.find(p=>p.id===draft.project)||eligible.find(p=>question.includes(p.title))||eligible[0];
    projectId=selected?.id;
    if(intent!=='answer')fallback=(selected?'「'+selected.title+'」에서 ':'')+(tasks.find(t=>t[0]===intent)?.[1]||'프로젝트')+' 업무를 시작할 수 있습니다.';
    hubContext={task:'hub',profile:{type:activeProfile().type,purpose:activeProfile().purpose,interests:activeProfile().interests},projects:projects.slice(0,24).map(p=>({id:p.id,title:p.title,objective:p.objective,status:p.status,sections:projectMenu(p).map(m=>m.id),dataCount:p.sourceIds.length})),selectedProject:draft.project,
      sources:scopedSources().filter(s=>!draft.source||s.id===draft.source).slice(0,12).map(s=>({name:s.name,columns:datasetColumns(s).slice(0,8)})),history:previous.slice(-4).map(({role,text})=>({role,text}))};
  }
  persistAssistantMessages([...previous,userMessage]);state.assistant.busy=true;renderFloatingAssistant();
  if(hub)render();
  let answer,usage={},proposal,datasetResult;
  if(datasetQuery) {
    try {
      const linked=scopedSources().filter(source=>!legacyPreview(source)),project=activeProject()?.id,accountStorage=storage;
      const stillAllowed=()=>project&&project===activeProject()?.id&&storage===accountStorage&&assistantScope()===scope&&
        linked.every(source=>scopedSources().some(current=>current.id===source.id&&current.version===source.version));
      datasetResult=await queryWithClaude(question,linked,dataAccess(sources()),{stillAllowed,onUsage:report=>{
        for(const key of ['input_tokens','output_tokens']) usage[key]=(usage[key]||0)+(Number(report?.[key])||0);
      }});
      answer=datasetResult.answer;
    } catch(error) {answer=error.message;}
  } else if (state.config.claudeReady) {
    try {
      const profile=activeProfile(),project=activeProject();
      const task=['data','workflow','decision','reports','simulation'].includes(state.page)?state.page:'chat';
      const context={task,profile:profile&&{type:profile.type,purpose:profile.purpose,interests:profile.interests},project:aiProjectContext(project),page:nav[state.page]?.[0]||state.page,sources:scopedSources().filter(source=>!legacyPreview(source)).slice(0,8).map(source=>({name:source.name,provider:source.provider,rows:datasetRowCount(source),range:datasetRange(source),columns:datasetColumns(source).slice(0,30)})),history:previous.slice(-8).map(({role,text})=>({role,text:text.slice(-1000)}))};
      context.page=projectModules[projectSection]?.label||context.page;
      if(state.page==='deep-analysis'&&project) {
        const d=deepRead(project);context.task='investigation';context.hypotheses=d.hypotheses?.map(({title,status})=>({title,status}));
        context.joins=relationships(scopedSources()).map(j=>({left:j.left,right:j.right,matched:j.overlap,duplicates:j.duplicates}));
        context.results=studioEvidence().filter(r=>!r.id.startsWith('data:')).map(r=>({title:r.title,version:r.version,metrics:r.metrics,aggregates:resultRanges(r)}));
      }
      if (context.project) {
        context.allowedActions=['add-workflow-step'];
        context.workflow=workflowNodes(project).slice(0,15).map(({title,status})=>({title,status}));
      }
      if(state.page==='data'&&project) context.dataNeeds=requirementsOf(project).slice(0,12).map(({name,period,region,columns,unit,joinKey})=>({name,period,region,columns,unit,joinKey}));
      if(state.page==='decision'||state.page==='reports') {
        const decision=readDecision();
        context.studio={criteria:decision.criteria.slice(0,12).map(({name,direction,unit,weight})=>({name,direction,unit,weight})),
          alternatives:decision.alternatives.slice(0,8).map(({title,validationStatus})=>({title,validationStatus})),
          evidence:studioEvidence().filter(ref=>!ref.id.startsWith('data:')).slice(0,12).map(({title,version})=>({title,version}))};
      }
      if (isBudget()) {
        const model=readBudget(), result=evaluateBudget(model);
        context.work={section:projectSection,sample:!!model.sample,year:model.fiscal.year,available:result.available,allocated:result.allocated,violations:result.violations.slice(0,12),programs:result.lines.slice(0,12),revision:model.revision};
      } else if (analysisSections.has(projectSection)) {
        const result=analysisRecord()?.result;
        if (result) context.work={section:projectSection,headers:result.headers,rows:result.rows.slice(0,12),note:result.note,
          provenance:result.provenance.map(({name,version,sample})=>({name,version,sample}))};
      }
      const response=await fetch('/api/analyze',{method:'POST',headers:{'content-type':'application/json'},body:chatPayload(question,hubContext||context),signal:controller?.signal});
      const output=await response.json();answer=response.ok&&output.answer?output.answer:(output.error||'AI 응답을 받지 못했습니다.');usage=output.usage||{};
      if(hub&&response.ok){intent=output.intent;projectId=hubContext.projects.some(p=>p.id===output.projectId)?output.projectId:null;}
      if(hub&&!response.ok)answer+='\n'+fallback;
      if (context.allowedActions?.includes(output.proposal?.type)&&typeof output.proposal.title==='string'&&output.proposal.title.trim()&&output.proposal.title.length<=120) proposal=output.proposal;
    } catch {answer='AI 연결이 지연되어 로컬 데이터 안내로 답변합니다.\n\n'+fallback;}
  } else answer=fallback;
  if(hubController===controller)hubController=null;
  if(accountStorage!==storage)return;
  if(controller?.signal.aborted){answer='요청을 취소했습니다.';intent=null;}
  state.assistant.wallet=applyCreditUsage(state.assistant.wallet,usage);write('assistant-wallet',state.assistant.wallet);
  persistAssistantMessages([...assistantMessages(scope),{role:'assistant',text:answer,at:new Date().toISOString(),usage,proposal,
    ...(hub?{intent,projectId}:{}),...(datasetResult?{calculated:datasetResult.calculated,provenance:datasetResult.provenance}:{})}],scope);state.assistant.busy=false;renderFloatingAssistant();
  if(isHubRoute())render();
}

function isHubRoute(){
  const route=parseRoute(location.hash);
  return route.kind==='workspace'&&route.section==='assistant'&&state.page==='ai';
}

function selectInput(input) {
  state.input=input;
  write('input-mode',input);
}

function route(page) {
  if (page==='data') state.detail=null;
  const section={data:'data',geography:'geography',simulation:'simulation',budget:'optimization',reports:'reports',research:'workflow',dashboard:'dashboard'}[page];
  if (section&&activeProject()&&projectSection) {location.hash=projectHref(section);return;}
  if (location.hash.slice(1)===page) render();
  else location.hash=page;
}
let sourceScopeNonce=0;
async function loadProfileSources(profileId) {
  const nonce=++sourceScopeNonce;
  try {
    const stored=await storage.loadSources(profileId||'legacy');
    if (nonce===sourceScopeNonce) {state.sources=Array.isArray(stored)?stored:[];render();}
  } catch { if (nonce===sourceScopeNonce) state.sources=[]; }
}
function syncRoute() {
  specialistJob?.abort();
  geoJob?.abort();
  catalogJob?.abort();catalogJob=null;
  catalogState={};workflowView='list';activeStage=null;
  decisionEditor=null;decisionSensitivity=null;reportSelected=null;reportEditor=null;reportAiMarker=null;requirementCatalog=null;
  if(executionOpen) $('#dialog')?.close();
  const parsed=parseRoute(location.hash);
  const autoSearch=pendingDeepSearch;pendingDeepSearch=null;
  projectSection=null;
  analysisDraft=null;
  if (parsed.kind==='invalid') {state.page='workspace-missing';render();return;}
  if (parsed.kind==='workspace'||parsed.kind==='project') {
    const profile=state.workspace.profiles.find(item=>item.id===parsed.profileId);
    const project=parsed.kind==='project'?state.workspace.projects.find(item=>item.id===parsed.projectId&&item.profileId===parsed.profileId):null;
    if (!canOpen(profile)||(parsed.kind==='project'&&!project)) {
      state.page='workspace-missing';render();return;
    }
    const scopeChanged=state.activeProfileId!==profile.id;
    state.activeProfileId=profile.id;state.activeProjectId=project?.id??null;state.profile=profile;
    persistWorkspace({...state.workspace,activeProfileId:profile.id,activeProjectId:project?.id??null});
    const workspacePages={home:'workspace-home',data:'data',discover:'discover',assistant:'ai'};
    projectSection=project?resolveSection(parsed.section):null;
    const projectPages={'deep-analysis':'deep-analysis',dashboard:'project-overview',data:'data',workflow:'research',geography:'geography',chat:'ai',simulation:'simulation',reports:'reports',decision:'decision'};
    state.page=project?projectPages[projectSection]||'project-specialist':workspacePages[parsed.section];
    if (project&&projectSection!=='chat'&&!projectMenu(project).some(entry=>entry.id===projectSection)&&!(parsed.section==='budget'&&project.enabledModules.includes('budget'))) state.page='module-disabled';
    if (scopeChanged) {state.sources=[];void loadProfileSources(profile.id);}
    if (scopeChanged||!project) selectInput(profile.type==='sample'?'sample':'custom');
    state.detail=state.page==='data'&&project?.sourceIds.includes(pendingDatasetDetail)?pendingDatasetDetail:null;
    if(state.page==='data'&&project){
      const agent=storage.readProject(project.id,'dashboard',{}).agentRuns?.at(-1);
      catalogState=agent?{goal:agent.goal,agent,records:agent.records,done:true}:{goal:project.objective};
    }
    const transfer=hubTransfer;hubTransfer=null;
    if(transfer?.profile===profile.id){
      if(state.page==='data')catalogState={goal:transfer.goal,sourceId:scopedSources().some(s=>s.id===transfer.source)?transfer.source:null};
      if(state.page==='discover'){state.discovery.question=transfer.goal;state.discovery.mode='problem';state.discovery.ids=new Set(sources().filter(s=>s.id===transfer.source).map(s=>s.id));}
    }
    pendingDeepSearch=null;pendingDatasetDetail=null;state.planContext=null;loadProjectState();render();
    if(state.page==='data'&&project&&autoSearch?.project===project.id)void runAgentDiscovery(autoSearch.query);
    if(transfer?.profile===profile.id&&state.page==='data')$('#agent-discovery textarea')?.focus();
    else window.scrollTo(0,0);return;
  }
  const [next,id,stage]=location.hash.slice(1).split('/');
  if (next==='research') {
    if (stages.some(item=>item.id===stage)) state.researchStage=stage;
    else if (state.researchId!==(id||null)||!id) state.researchStage='data';
  }
  state.researchId=next==='research'?(id||null):null;
  const previous=state.page;
  if(next==='account'&&id==='data'&&auth.user&&openWelcomeDataDiscovery()) return;
  state.page=Object.hasOwn(nav,next)||welcomePages.includes(next)?next:
    (next?'dashboard':'home');
  if (state.page==='setup'&&previous!=='setup') {
    let goal=state.demo.question;
    try {
      goal ||= sessionStorage.getItem('city-twin-demo-goal')??'';
      sessionStorage.removeItem('city-twin-demo-goal');
    } catch { /* The demo can still run without browser storage. */ }
    state.setup={step:0,draft:state.creatingProfile||activeProfile()?.type!=='personal'?{goal}:structuredClone(activeProfile())};
  }
  if (state.page!=='data') state.detail=null;
  if (!['geography','simulation','ai'].includes(state.page)) state.planContext=null;
  render();
  if (state.page!==previous) {
    window.scrollTo(0,0);
    if (welcomePages.includes(state.page)) $(`#${state.page}-title`)?.focus({preventScroll:true});
  }
}
window.addEventListener('hashchange',syncRoute);

function aiProjectContext(project) {
  if(!project) return null;
  const {id,title,objective,domain,projectType,instructions}=project;
  return {id,title,objective,domain,projectType,instructions:String(instructions||'').slice(0,500)};
}

function chatPayload(question,context) {
  const request={question,context};
  const full=JSON.stringify(request);
  if(full.length<=15000) return full;
  for(const count of [4,2,1]) {
    const compact=JSON.stringify(request,(key,value)=>{
      if(Array.isArray(value)) return key==='history'?value.slice(-count):value.slice(0,count);
      return typeof value==='string'&&key!=='question'?value.slice(0,240):value;
    });
    if(compact.length<=15000) return compact;
  }
  const {task,project,page,history}=context;
  return JSON.stringify({question,context:{task,project,page,history:history.slice(-1)}});
}

function renderShell() {
  document.body.classList.toggle('sidebar-small',state.collapsed);
  const profile=activeProfile(),project=activeProject(),profileProjects=profile?projectsFor(state.workspace,profile.id):[];
  const workspaceTitle=escape(profile?.workspaceName||'AI 데이터 스튜디오');
  const profileName=escape(profile?.name||'프로필을 선택해 주세요');
  const profileDetail=project?escape(project.title):'프로필 워크스페이스';
  const collapseLabel=state.collapsed?'사이드바 펼치기':'사이드바 접기';
  const common=profile?[
    ['홈',workspaceRoute(profile.id,'home'),'home','workspace-home'],['AI 어시스턴트',workspaceRoute(profile.id,'assistant'),'ai','ai'],
    ['데이터 보관함',workspaceRoute(profile.id,'data'),'database','data'],...(profile.type==='sample'&&!project?[[nav.discover[0],workspaceRoute(profile.id,'discover'),'search','discover']]:[])
  ]:[];
  const sideSection=(id,label,body,extra='')=>{
    const open=state.sidebarSections?.[id]!==false;
    return `<section class="side-section ${open?'is-open':''}" data-side-section="${id}"><div class="side-section-head"><button type="button" class="side-section-toggle" data-action="sidebar-section" data-section="${id}" aria-expanded="${open}" aria-controls="side-section-${id}"><span>${label}</span>${icon('chevron',13)}</button>${extra}</div><div class="side-section-body" id="side-section-${id}">${body}</div></section>`;
  };
  const commonNav=`<nav aria-label="공통 메뉴">${common.map(([label,href,glyph,page])=>`<a href="#${href}" ${state.page===page&&!project?'aria-current="page"':''}>${icon(glyph,19)}<span class="side-label">${label}</span></a>`).join('')}</nav>`;
  const projectsNav=`<nav class="side-projects" aria-label="프로젝트 목록">${profileProjects.map(item=>`<a href="#${projectRoute(profile.id,item.id,'overview')}" ${item.id===project?.id?'aria-current="page"':''}>${icon(item.favorite?'star':'layers',17)}<span class="side-label">${escape(item.title)}</span></a>`).join('')||'<span class="side-label side-empty">프로젝트가 없습니다.</span>'}</nav>`;
  const projectItems=project?projectMenu(project):[];
  const currentNav=[...Map.groupBy(projectItems,item=>item.group)].map(([group,items],i)=>sideSection('module-'+i,group,`<nav aria-label="${group}">${items.map(item=>`<a href="${projectHref(item.route)}" title="${item.label}" ${projectSection===item.id?'aria-current="page"':''}>${icon(item.icon,19)}<span class="side-label">${item.label}</span></a>`).join('')}</nav>`)).join('');
  const mobileLink=(href,label,glyph,current=false)=>`<a href="${href}" ${current?'aria-current="page"':''}>${icon(glyph,18)}<span>${escape(label)}</span></a>`;
  const shortcuts=project?[['dashboard','대시보드'],['data','자료'],['deep-analysis','심층 분석']].map(([id,label])=>
    mobileLink(projectHref(id),label,projectModules[id].icon,projectSection===id)):
    common.map(([label,href,glyph,page])=>mobileLink('#'+href,label,glyph,state.page===page)).slice(0,3);
  const mobileMenu=`<nav class="mobile-project-nav" aria-label="모바일 탐색">${shortcuts.join('')}
    <details class="mobile-project-menu"><summary>${icon('layers',18)}<span>전체 메뉴</span></summary>
      <div class="mobile-project-panel">
        ${project?'<p>'+profileDetail+'</p>'+projectItems.map(item=>mobileLink(projectHref(item.id),item.label,item.icon,projectSection===item.id)).join(''):''}
        <p>프로젝트</p>
        ${profileProjects.map(p=>mobileLink('#'+projectRoute(profile.id,p.id,'overview'),p.title,'layers',p.id===project?.id)).join('')}
        <p>작업공간</p>
        ${common.map(([label,href,glyph,page])=>mobileLink('#'+href,label,glyph,!project&&state.page===page)).join('')}
        ${mobileLink('#profile','마이페이지','users',state.page==='profile')}
        ${mobileLink('#home','첫 화면','home',state.page==='home')}
      </div></details></nav>`;
  $('#sidebar').innerHTML = `<a class="brand" href="#${profile?workspaceRoute(profile.id):'projects'}" aria-label="${workspaceTitle}"><div class="brand-icon">${icon('city',27)}</div><div class="side-label"><b>${workspaceTitle}</b><span>${profileName}${profile?.type==='sample'?' · 예시 프로필':''}</span></div></a>
    <div class="side-scroll">${project?sideSection('current',escape(project.title),currentNav):''}${sideSection('common','공통',commonNav)}${sideSection('projects','프로젝트',projectsNav,'<button type="button" class="side-project-add" data-action="project-new" aria-label="새 프로젝트 생성">＋</button>')}</div>
    <div class="side-footer">
      <div class="workspace-tag" title="${profileName} · ${profileDetail}">
        <div class="workspace-icon">${icon(profile?.type==='sample'?'city':'users',21)}</div>
        <div class="side-label"><strong>${profileName}</strong><span>${profileDetail}</span></div>
      </div>
      <div class="side-footer-actions">
        <a class="side-home-link" href="#home" aria-label="홈으로 돌아가기" title="홈으로 돌아가기">${icon('home',18)}<span class="side-label">홈으로 돌아가기</span></a>
        <button type="button" class="collapse" data-action="collapse" aria-label="${collapseLabel}" title="${collapseLabel}" aria-expanded="${!state.collapsed}">${icon('collapse',19)}</button>
      </div>
    </div>${mobileMenu}`;
  const divider=icon('chevron',13);
  const sectionTitle=projectModules[projectSection]?.label||(projectSection==='chat'?'AI 어시스턴트':nav[state.page]?.[0]);
  const workspaceCrumb=profile?(state.page==='workspace-home'&&!project
    ?`<span aria-current="page" title="${workspaceTitle}">${workspaceTitle}</span>`
    :`<a href="#${workspaceRoute(profile.id)}" title="${workspaceTitle}">${workspaceTitle}</a>`):'';
  const projectTitle=escape(project?.title);
  const dashboard=projectSection==='dashboard';
  const projectCrumb=project?(dashboard?`<span aria-current="page" title="${projectTitle}">${projectTitle}</span>`
    :`<a href="${projectHref('dashboard')}" title="${projectTitle}">${projectTitle}</a>`):'';
  const sectionCrumb=sectionTitle&&!dashboard&&(project||profile&&state.page!=='workspace-home')
    ?`${divider}<span aria-current="page" title="${escape(sectionTitle)}">${escape(sectionTitle)}</span>`:'';
  const mobileTitle=escape(dashboard?project?.title:sectionTitle||profile?.workspaceName||'AI 데이터 스튜디오');
  $('#topbar').innerHTML = `<span class="mobile-page-title" title="${mobileTitle}">${mobileTitle}</span><nav class="breadcrumb" aria-label="현재 위치"><a href="#projects" title="AI 데이터 스튜디오">AI 데이터 스튜디오</a>${workspaceCrumb?divider+workspaceCrumb:''}${projectCrumb?divider+projectCrumb:''}${sectionCrumb}</nav>
    <div class="top-actions">${profile?.type==='sample'?'<span class="region-pill">예시 프로필 · 시연 자료</span>':''}<a class="avatar" href="#profile" aria-label="마이페이지">${icon('users',17)}</a></div>`;
}

function heading(title,desc,actions='') {
  return `<div class="page-head"><div><h1>${title}</h1><p>${desc}</p></div><div class="page-actions">${actions}</div></div>`;
}

function sourcePicker() {
  return `<label class="inline-control"><span>분석 자료</span><select id="input-mode">${activeProfile()?.type!=='personal'? `<option value="sample" ${state.input==='sample'?'selected':''}>대구 남구 시연 데이터</option>`:''}<option value="custom" ${state.input==='custom'?'selected':''}>등록한 데이터</option></select></label>`;
}

function projectContext() {
  const project=activeProject();
  if (project) return `<section class="project-context" aria-label="현재 프로젝트 정보">
    <div class="project-context-mark">${icon('layers',21)}</div>
    <div><span>현재 프로젝트</span><strong>${escape(project.title)}</strong><p>${escape(project.objective||project.description||'프로젝트 데이터와 분석 기능을 한 범위에서 사용합니다.')}</p></div>
    ${badge(project.status==='active'?'진행 중':'계획 중',project.status==='active'?'teal':'blue')}
  </section>`;
  return `<section class="project-context" aria-label="프로젝트 정보">
    <div class="project-context-mark">${icon('city',21)}</div>
    <div><span>AI 데이터 스튜디오에서 만든 대구 남구 사례 프로젝트</span><strong>${cityTwinProject.title}</strong><p>${cityTwinProject.subtitle}</p></div>
    ${badge('정책 시행 전 효과 예측','blue')}
  </section>`;
}
function topicsPicker() {
  return `<div class="tabs topic-tabs" aria-label="분석 지표">${Object.entries(topicOptions()).map(([key,topic])=>`<button type="button" data-topic="${key}" aria-pressed="${key===state.topic}">${escape(topic.label)}</button>`).join('')}</div>`;
}

function mapping() {
  const selected = current(), value = metric(selected,state.topic);
  const list = ranked().slice(0,5), topic = topicInfo();
  return `<div class="split map-split">${section('지역·지점별 지표 지도',`<div class="map-controls">${topicsPicker()}</div><div id="map" class="map"></div>`,sourcePicker())}
    <div class="map-side">${section('선택 지역',`<div class="focus"><div><b>${escape(selected?.name??'선택 가능한 지역 없음')}</b><span>${escape(currentLabel())}</span></div><strong>${num(value,topic.unit)}</strong></div><p class="note">${escape(topic.description)}</p>`,icon('map',19),'focus-card')}
    ${section('우선 검토 지역',list.length?`<ol class="ranking">${list.map((row,i)=>`<li><button type="button" data-select-district="${escape(row.name)}" ${row.name===state.district?'class="chosen"':''}><span class="rank">${i+1}</span><span>${escape(row.name)}</span><strong>${fmt(metric(row,state.topic))}${escape(topic.unit)}</strong></button></li>`).join('')}</ol>`:empty('집계 가능한 행이 없습니다. 데이터 관리센터에서 지역 식별 열과 분석 지표 매핑을 확인하세요.'),`<span class="muted">상위 ${list.length}곳</span>`,'rank-card')}</div></div>`;
}

function dashboardPlan() {
  return state.savedPlans.find(plan=>plan.id===state.dashboardPlanId);
}

function selectDashboardPlan(id) {
  if (!state.savedPlans.some(plan=>plan.id===id)) return false;
  if (!write('dashboard-plan',id)) return false;
  state.dashboardPlanId=id;
  state.dashboardDistrict=null;
  return true;
}

function dashboardMetrics(plan,picked) {
  const ranks=priorityDistricts(picked,plan.topic);
  const custom=picked.find(source=>source.indicator&&plan.topic==='custom-'+source.id);
  const topic=topics[plan.topic]??(custom?customTopic(custom):null);
  const mode=picked[0]?.sample?'sample':'custom';
  const mapped=ranks.length?dataset(picked,mode,custom):[];
  const selected=ranks.some(row=>row.name===state.dashboardDistrict)?state.dashboardDistrict:ranks[0]?.name;
  return {ranks,topic,mode,mapped,selected};
}

function taskMetricPanel({ranks,topic,selected},picked) {
  if (!ranks.length) {
    const mixed=picked.some(source=>source.sample)&&picked.some(source=>!source.sample);
    return section('과제의 지역 지표',empty(mixed?'시연 자료와 등록 자료가 함께 연결되어 있습니다. 현재 과제는 조사 기록과 데이터 결합 결과를 확인할 수 있습니다.':'이 과제에서 바로 지도에 표시할 수 있는 지표가 없습니다. 연결한 자료와 추가 조사 항목을 확인하세요.'));
  }
  return `<div class="split task-metrics">
    ${section('과제 지도 · '+escape(topic.label),'<div id="task-map" class="map"></div>',action('지역 현황 분석','dashboard-map',{icon:'map'}))}
    ${section('우선 검토 지역',`<ol class="ranking">${ranks.slice(0,5).map((row,i)=>`<li><button type="button" data-dashboard-district="${escape(row.name)}" ${row.name===selected?'class="chosen" aria-current="true"':''}><span class="rank">${i+1}</span><span>${escape(row.name)}</span><strong>${fmt(row.value)}${escape(topic.unit)}</strong></button></li>`).join('')}</ol>`,`<span class="muted">${fmt(ranks.length)}곳 집계</span>`,'rank-card')}
  </div>`;
}

function dashboard(plan,metrics) {
  const select=state.savedPlans.length?`<label class="inline-control dashboard-picker"><span>대시보드에 표시할 과제</span><select id="dashboard-plan">
    <option value="" ${plan?'':'selected'} disabled>과제 선택</option>
    ${state.savedPlans.map(item=>`<option value="${escape(item.id)}" ${plan?.id===item.id?'selected':''}>${escape(item.title)}</option>`).join('')}
  </select></label>`:'';
  const head=heading('통합 대시보드',plan?'선택한 과제의 자료와 조사 진행 상황을 확인하세요.':'대구 남구의 지역 현황을 진단하고 정책 시행 전 예상 효과를 비교하세요.',
    `<a class="btn" href="#home">${icon('layers',17)} AI 데이터 스튜디오</a>`+action('과제 목록','go-research',{icon:'report'}));
  if (!plan) {
    const sampleRows=dataset(sampleSources,'sample');
    const totalPopulation=sampleRows.reduce((sum,row)=>sum+(row.population||0),0);
    const projectStats=[
      ['분석 공간',sampleRows.length+'개 행정동','map','blue','행정 수요 비교의 기본 단위'],
      ['연결 데이터',sampleSources.length+'개','database','teal','인구 · 폭염 · 돌봄 시연 자료'],
      ['정책 지표',Object.keys(topics).length+'개','sim','violet','현황 비교와 정책 모의 분석'],
      ['시연 인구',fmt(totalPopulation)+'명','users','orange','표본 자료 합계 · 공식 통계 아님']
    ];
    return `${head}${projectContext()}<div class="project-dashboard">
      <section class="card project-hero">
        <div class="project-hero-copy"><span>DAEGU NAM-GU CASE PROJECT</span><h2>${cityTwinProject.title}</h2><h3>${cityTwinProject.subtitle}</h3><p>공무원이 새로운 정책을 추진하기 전에 AI가 지역 데이터를 종합적으로 분석하고, 정책 시행에 따른 예상 효과와 잠재 문제를 시뮬레이션합니다.</p>
        <div class="project-domains" aria-label="종합 분석 데이터 분야"><span>인구</span><span>경제</span><span>교통</span><span>복지</span><span>안전</span><span>시설물</span></div>
        <div class="project-hero-actions"><a class="btn primary" href="#geography">${icon('map',17)} 지역 현황 분석</a><a class="btn" href="#simulation">${icon('sim',17)} 정책 시뮬레이션</a></div></div>
        <div class="project-model" aria-label="분석 해상도"><span>시군구<small>전국 비교</small></span>${icon('chevron',18)}<span class="active">행정동<small>정책 수요 분석</small></span>${icon('chevron',18)}<span>격자<small>정밀 입지 분석</small></span></div>
      </section>
      <div class="stats project-stats">${projectStats.map(([label,value,glyph,tone,help])=>`<article class="card stat"><div class="stat-top"><span>${label}</span><div class="tile ${tone}">${icon(glyph,20)}</div></div><strong>${escape(value)}</strong><p>${escape(help)}</p></article>`).join('')}</div>
      ${section('주요 기능',`<div class="feature-grid">
        ${[
          ['geography','map','지역 AI 진단','행정동별 문제점 및 정책 수요 분석'],
          ['simulation','sim','정책 시뮬레이션','정책 시행 전 예상 효과 비교'],
          ['budget','sim','예산 최적화','제한된 예산 내 사업 우선순위 제안'],
          ['blindspots','search','행정 사각지대 탐지','공공서비스가 부족한 지역 발견'],
          ['ai','ai','AI 정책 비서','조례, 기존 정책, 통계자료 기반 질의응답'],
          ['comparison','link','타 지자체 정책 분석','유사 지역의 성공·실패 사례 비교'],
          ['reports','report','행정 보고서 생성','분석 결과 및 정책 제안서 PDF 생성'],
          ['performance','check','정책 성과 관리','시행 이후 실제 성과와 예측 결과 비교']
        ].map(([href,glyph,title,detail])=>`<a href="#${href}" class="feature-item"><span class="tile blue">${icon(glyph,19)}</span><span><strong>${title}</strong><small>${detail}</small></span>${icon('chevron',15)}</a>`).join('')}
      </div>`)}
      ${section('현재 연결된 시연 데이터',`<div class="project-source-list">${sampleSources.map(source=>`<div><span class="tile ${source.id==='sample-pop'?'blue':source.id==='sample-heat'?'orange':'teal'}">${icon('database',17)}</span><p><strong>${escape(source.name)}</strong><small>${escape(source.category)} · ${source.rows.length}개 행정동 · 시연 자료</small></p>${badge('연결됨')}</div>`).join('')}</div>`,action('데이터 관리센터','go-data',{icon:'database'}))}
      <p class="project-disclaimer">현재 프로토타입은 13개 행정동의 인구·폭염·돌봄 자료로 핵심 흐름을 시연합니다. 실제 행정 의사결정에서는 경제·교통·복지·안전·시설물 데이터를 추가하고, 기준일·출처·공간 단위와 예측의 불확실성을 함께 검토해야 합니다.</p>
    </div>`;
  }

  const research=researchState(plan),picked=researchSources(plan);
  const evidence=pairEvidence(picked,investigatePair(plan,picked));
  const statuses=stageStatus(plan,picked,evidence);
  const solved=research.tasks.filter(task=>task.done).length;
  const progress=research.tasks.length?Math.round(100*solved/research.tasks.length):0;
  const next=stages[statuses.findIndex(item=>!item.complete)]??stages.at(-1);
  const scenarios=state.scenarios.filter(item=>item.planId===plan.id);
  const nextLabel=statuses[3].complete?'검토 결과 열기':'다음 단계 · '+next.label;
  const href=(stage='')=>'#research/'+escape(plan.id)+(stage?'/'+stage:'');
  const stats=[
    ['연결 자료',fmt(picked.length)+'개','database','blue',picked.length<(plan.sourceIds?.length??0)?'현재 열 수 있는 자료':'이 과제의 자료'],
    ['결합 일치 키',evidence?fmt(evidence.overlap)+'개':'—','link','teal',evidence?'왼쪽만 '+fmt(evidence.leftOnly)+'개 · 오른쪽만 '+fmt(evidence.rightOnly)+'개':'결합 열을 지정하면 표시'],
    ['조사 완료',solved+' / '+research.tasks.length,'check','violet','조사 항목 '+progress+'% 완료'],
    ['검토 상태',statuses[3].text,'report','orange',scenarios.length?'저장한 과제 시나리오 '+fmt(scenarios.length)+'건':'검증 기준과 검토 기록']
  ];
  return `${head}<div class="task-dashboard">
    <section class="card task-hero">
      <div class="task-hero-copy">${select}<h2>${escape(plan.title)}</h2><p>${escape(plan.what)}</p>
      <div class="task-context">${picked.some(source=>source.sample)?badge(picked.every(source=>source.sample)?'시연 자료':'등록 및 시연 자료','orange'):badge(picked.length?'사용자 등록 자료':'자료 연결 전','blue')}</div></div>
      <div class="task-hero-actions"><a class="btn primary" href="${href(statuses[3].complete?'verify':next.id)}">${icon('search',17)} ${nextLabel}</a>
      <a class="btn" href="${href()}">조사 페이지</a></div>
    </section>
    <div class="stats task-stats">${stats.map(([label,value,glyph,tone,help])=>`<article class="card stat"><div class="stat-top"><span>${label}</span><div class="tile ${tone}">${icon(glyph,20)}</div></div><strong>${escape(value)}</strong><p>${escape(help)}</p></article>`).join('')}</div>
    <div class="research-flow task-flow" aria-label="선택한 과제의 진행 단계">${stages.map(({id,label,detail},i)=>`<a class="research-step" href="${href(id)}" ${id===next.id?'aria-current="step"':''}><span class="step-icon">${icon(statuses[i].complete?'check':['database','search','sim','report'][i],19)}</span><strong>${label}</strong><span class="step-detail">${detail}</span><span class="step-status">${statuses[i].text}</span></a>`).join('')}</div>
    ${taskMetricPanel(metrics,picked)}
    <div class="split task-details">
      ${section('연결 자료',picked.length?`<div class="task-body"><ul>${picked.map(source=>`<li><button class="text-button" type="button" data-source="${escape(source.id)}">${escape(source.name)}</button><span>${source.sample?'시연 자료':escape(source.type)} · ${fmt(source.rows.length)}행</span></li>`).join('')}</ul></div>`:empty('조사 페이지에서 자료를 연결하세요.'),`<a class="btn" href="${href('data')}">자료 관리</a>`)}
      ${section('해결안과 검증 기준',`<dl class="details"><dt>실행할 조치</dt><dd>${escape(research.solution.proposal||research.draft?.proposed||'작성 중')}</dd><dt>성과 지표</dt><dd>${escape(research.solution.indicator||'미작성')}</dd><dt>판단 기준</dt><dd>${escape(research.solution.criteria||'미작성')}</dd></dl>`,
      `<a class="btn" href="${href('solve')}">해결안 편집</a>`)}
    </div>
    ${scenarios.length?section('저장한 과제 시나리오',`<div class="table-wrap"><table><thead><tr><th>대상</th><th>정책</th><th>기준 값</th><th>모의 결과</th><th>내보내기</th></tr></thead><tbody>${scenarios.slice(0,5).map(result=>`<tr><td>${escape(result.district)}</td><td>${escape(result.label)}</td><td>${fmt(result.baseline)}${escape(result.baselineUnit)}</td><td>${fmt(result.after)}${escape(result.unit)}</td><td><button class="text-button" type="button" data-report="${escape(result.id)}">CSV</button></td></tr>`).join('')}</tbody></table></div>`,action('보고서 관리','go-reports')):''}
  </div>`;
}

function planNotice() {
  const plan=activePlan();
  return plan?`<div class="notice discovery-context"><span>발굴 과제 · <strong>${escape(plan.title)}</strong> · 추천에 선택된 자료로 집계 중</span>${action('전체 자료로 전환','clear-discovery-context')}</div>`:'';
}

function geography() {
  const topic=topicInfo();
  const d=rows();
  return `${heading('지역 현황 분석','행정동별 지표를 조회하고 선택한 자료의 집계 범위를 확인하세요.',action('지표 CSV 다운로드','export',{icon:'download'}))}
    ${projectContext()}${planNotice()}${mapping()}
    <div class="dashboard-bottom">${section('지역·지점별 상세 데이터',`<div class="table-wrap"><table><thead><tr><th>지역·지점</th><th>전체 인구</th><th>65세 이상</th><th>시설 수</th><th>${escape(topic.label)}</th></tr></thead><tbody>${d.map(row=>`<tr><td>${escape(row.name)}</td><td>${fmt(row.population)}</td><td>${fmt(row.senior)}</td><td>${fmt(row.facilities)}</td><td>${metric(row,state.topic)===null?'자료 없음':fmt(metric(row,state.topic))+escape(topic.unit)}</td></tr>`).join('')}</tbody></table></div>`)}</div>`;
}

const fileSourceTypes=['CSV','TSV','XLSX','JSON','GeoJSON','XML'];
const sourceStorageLabel=source=>source.sample?'시연 자료':source.type==='API'?'API 연결':source.origin==='analysis'?'분석 결과':
  source.cloudRef?'Drive 원본':fileSourceTypes.includes(source.type)?'현재 기기 파일':'직접 입력';
function sourceTable(list,compact=false) {
  if (!list.length) return empty('조건에 맞는 데이터가 없습니다.');
  return `<div class="table-wrap"><table class="data-source-table"><thead><tr><th scope="col">데이터명</th><th scope="col">제공 기관</th><th scope="col">분야</th><th scope="col" class="source-row-count">행 수</th><th scope="col" class="source-mapping-col">매핑 상태</th>${compact?'':'<th scope="col" class="source-manage-col">관리</th>'}</tr></thead><tbody>${list.map(source=>{
    const count=Object.values(sourceMapping(source)).filter(Boolean).length;
    return `<tr><td><button type="button" class="text-button source-button" data-source="${escape(source.id)}">${escape(source.name)}</button><div class="source-row-meta">${badge(source.type,'blue')} <span>${escape(source.dataset||legacyPreview(source)?datasetRange(source):sourceStorageLabel(source))}</span>${staleDataset(source)?badge('갱신 필요','orange'):''}</div></td><td>${escape(source.provider)}</td><td>${escape(source.category)}</td><td class="source-row-count">${datasetRowCount(source).toLocaleString('ko-KR')}</td><td class="source-mapping-col">${badge(count?'매핑 '+count+'개':'확인 필요',count?'teal':'orange')}</td>${compact?'':`<td class="source-manage-col"><button type="button" class="text-button" data-source="${escape(source.id)}">상세 보기</button></td>`}</tr>`;
  }).join('')}</tbody></table></div>`;
}
function filteredSources() {
  return scopedSources().filter(source=>{
    const matches = state.filter==='all' || (state.filter==='api'&&source.type==='API') || (state.filter==='file'&&fileSourceTypes.includes(source.type)) || (state.filter==='manual'&&source.type==='직접 입력')||(state.filter==='dataset'&&source.dataset);
    return matches&&[source.name,source.provider,source.category].some(value=>value.toLowerCase().includes(state.search.toLowerCase()));
  });
}
function dataHub() {
  const visible=scopedSources(),selected=visible.find(source=>source.id===state.detail);
  if (selected) return sourceDetail(selected);
  const project=activeProject(),unlinked=project?sources().filter(source=>!project.sourceIds.includes(source.id)&&!source.sample):[];
  const requirements=project?[...new Set(projectMenu(project).flatMap(item=>item.requiredData))]:[];
  const suggestions=projectsFor(state.workspace,activeProfile()?.id).flatMap(item=>state.sources.flatMap(source=>{
    const options=compatibleAnalyses(source,projectMenu(item).map(menu=>menu.id));
    return options.length?[{project:item,source,options}]:[];
  })).slice(0,24);
  return `<div class="data-hub">${heading(project?'데이터 및 근거자료':'데이터 보관함','프로젝트에 사용할 자료를 등록하고 열 매핑을 확인하세요.',action('CSV·Excel 분석','tabular-analysis')+action('데이터 등록','register',{icon:'plus',primary:true}))}
  ${project?requirementsPanel(requirementsOf(project),visible,staleDataset):''}${catalogPanel(catalogState,Boolean(project),project?requirementsOf(project):[],Boolean(project&&state.config.claudeReady))}
  ${activeProfile()?.type==='sample'?'':workCard('파일 저장소','<div data-cloud-summary></div><div data-cloud-files></div>')}
  ${requirements.length?workCard('활성 기능에 필요한 자료',`<p>${requirements.map(escape).join(' · ')}</p>`):''}
  ${suggestions.length?workCard('등록 자료로 실행할 수 있는 분석',workTable(['원본','프로젝트','활용 후보'],suggestions.map(({project:item,source,options})=>[escape(source.name),escape(item.title),options.map(id=>`<button class="btn" data-recommend-project="${escape(item.id)}" data-recommend-source="${escape(source.id)}" data-recommend-section="${id}">${projectModules[id].label}</button>`).join(' ') ]))):''}
  ${unlinked.length?workCard('보관함에서 연결',`<form id="project-link-source" class="form"><label>자료<select name="id">${unlinked.map(source=>`<option value="${escape(source.id)}">${escape(source.name)}</option>`).join('')}</select></label><button class="btn">연결</button></form>`):''}
  <div class="stats data-stats">${[
    ['전체 데이터',visible.length,'database','blue'],['API 연동',visible.filter(source=>source.type==='API').length,'link','teal'],
    ['파일 데이터',visible.filter(source=>fileSourceTypes.includes(source.type)).length,'report','violet'],
    ['직접 입력',visible.filter(source=>source.type==='직접 입력').length,'layers','orange']
  ].map(([label,count,glyph,tone])=>`<article class="card stat data-stat"><span class="tile ${tone}">${icon(glyph,20)}</span><div><span class="data-stat-label">${label}</span><strong>${count}<small>개</small></strong></div></article>`).join('')}</div>
  ${section('등록 데이터',`<div class="data-controls"><div class="tabs">${[['all','전체'],['api','API'],['file','파일'],['dataset','데이터셋'],['manual','직접 입력']].map(([key,label])=>`<button type="button" data-filter="${key}" aria-pressed="${state.filter===key}">${label}</button>`).join('')}</div>
  <label class="search">${icon('search',17)}<input type="search" id="search" placeholder="데이터명, 제공 기관, 분야 검색" value="${escape(state.search)}" aria-label="데이터 검색"></label></div>
  <div id="source-list">${sourceTable(filteredSources())}</div>`,`<span class="muted" id="visible-count">${filteredSources().length}건</span>`)}</div>`;
}
function staleDataset(source,visited=new Set()) {
  if(legacyPreview(source)) return true;
  if(visited.has(source.id)||visited.size>=6) return true;
  const next=new Set([...visited,source.id]),meta=source.dataset;
  return [source.cloudRef,meta?.originalRef,meta?.processingDefinition?.rightRef,meta?.materializedRef].some(ref=>{
    if(ref?.kind==='dataset') {
      const dependency=sources().find(item=>item.id===ref.id);
      return !dependency||(dependency.version||1)!==ref.version||staleDataset(dependency,next);
    }
    const head=ref?.key&&indexedHead(ref.key);
    return head&&(head.deleted||head.sha256!==ref.sha256);
  });
}
function needsRefresh(result,linked=scopedSources()) {
  return Boolean(result?.provenance?.some(ref=>{
    const current=linked.find(source=>source.id===ref.id);
    return !current||(current.version||1)!==(ref.version||1)||staleDataset(current);
  }));
}

function datasetDetail(source) {
  const meta=source.dataset,history=meta.lineage,definition=meta.processingDefinition;
  const selected=meta.schema,shown=(meta.previewRows.length?meta.previewRows:source.rows).slice(0,8);
  const refName=ref=>escape(ref?.name||ref?.id||'—');
  const head=source.cloudRef&&indexedHead(source.cloudRef.key);
  return heading(escape(source.name),'데이터 관리센터 / 데이터셋',action('목록','go-data')+action('원본·데이터셋 다시 열기','reopen-dataset')+action('삭제','delete-source'))+
    workCard('분석 범위 및 계보',`<dl class="details"><dt>범위</dt><dd>${escape(datasetRange(source))}</dd><dt>결과 행</dt><dd>${fmt(meta.rowCount)}행</dd>
      <dt>원본 분석 범위</dt><dd>${fmt(history.rootRows)}행</dd><dt>조건 적용 결과</dt><dd>${fmt(history.matchedRows)}행</dd>
      <dt>제외</dt><dd>필터 ${fmt(history.filteredRows||0)}행 · 결합·정리 ${fmt(history.excludedRows||0)}행</dd>
      <dt>원본 → 데이터셋</dt><dd>${refName(meta.originalRef)}${definition.rightRef?' + '+refName(definition.rightRef):''} → ${escape(source.name)}</dd>
      <dt>원본 버전</dt><dd>${escape(meta.originalVersion||meta.originalRef?.version||'—')}</dd><dt>처리 시점</dt><dd>${escape(history.at)}</dd>
      <dt>처리 조건</dt><dd><pre class="storage-preview">${escape(JSON.stringify(definition.options,null,2))}</pre></dd></dl>
      ${staleDataset(source)?'<p class="form-error">연결한 원본이 변경되었습니다. 최신 원본에서 새 데이터셋을 만들어 주세요.</p>':''}
      ${head&&!head.deleted?`<button class="btn" data-storage-action="analyze-file" data-cloud-key="${escape(head.key)}">최신 Drive 원본 분석</button>`:''}
      ${activeProject()?action('이 프로젝트에서 연결 해제','unlink-project-source'):''}`)+
    workCard('데이터 미리보기 · '+shown.length+'행',workTable(selected.map(escape),shown.map(row=>selected.map(name=>escape(row[name])))))+
    workCard('지도·정책 지역 지표 매핑',`<form id="source-mapping" class="form work-form"><div class="form-grid">${Object.entries(fieldLabels).map(([field,label])=>`<label>${label}<select name="field-${field}"><option value="">선택</option>${selected.map(key=>`<option ${sourceMapping(source)[field]===key?'selected':''}>${escape(key)}</option>`).join('')}</select></label>`).join('')}
      <label>중복 지역·기준일 처리<select name="aggregation">${[['strict','같은 값 확인'],['sum','합계'],['average','평균']].map(([key,label])=>`<option value="${key}" ${source.aggregation===key?'selected':''}>${label}</option>`).join('')}</select></label></div><button class="btn">매핑 저장</button></form>`);
}

function sourceDetail(source) {
  if(source.dataset) return datasetDetail(source);
  const cols=columns(source.rows);
  const mapping=sourceMapping(source);
  const mapped=Object.entries(mapping).filter(([,key])=>key);
  const diagnostics=getSourceData(source);
  const generic=profileRows(source.rows);
  const reference=source.cloudRef,head=reference&&cloudSync?.view().heads.find(item=>item.key===reference.key);
  const changed=reference&&head&&(head.deleted||head.sha256!==reference.sha256);
  const audit=source.provenance?.analysis;
  const analysis=audit?.original&&audit.settings&&audit.options?.filter&&Array.isArray(audit.columns)?audit:null;
  const consumers=state.workspace.projects.filter(project=>project.profileId===activeProfile()?.id&&project.sourceIds.includes(source.id));
  const delivery=source.sample?'시연 자료':cloudSync?.head('profiles/'+activeProfile()?.id+'/sources/'+source.id)?'Google Drive와 기기':'기기 캐시';
  const official=source.provenance?.officialDetail?source.provenance:null;
  const info=`<dl class="details"><dt>저장 위치</dt><dd>${delivery}</dd><dt>파일 크기 및 버전</dt><dd>${source.size!=null?fmt(source.size)+'바이트':'확인 불가'} · v${fmt(source.version||1)}</dd><dt>최종 변경</dt><dd>${escape(source.updatedAt||'기록 없음')}</dd><dt>연결 프로젝트</dt><dd>${escape(consumers.map(project=>project.title).join(', ')||'없음')}</dd>${source.api?`<dt>API 호스트 · 방식</dt><dd>${escape(source.api.origin)} · GET</dd><dt>최근 성공</dt><dd>${escape(source.api.lastSuccess)}</dd>`:''}</dl>`;
  const aggregationOptions=(value)=>[['strict','최신 기준일의 같은 값만 사용'],['sum','최신 기준일 합계'],['average','최신 기준일 평균']].map(([id,label])=>`<option value="${id}" ${id===value?'selected':''}>${label}</option>`).join('');
  const manual=source.sample?'':section('열 매핑과 사용자 지표',`<form id="source-mapping" class="form">
    <div class="form-grid">${Object.entries(fieldLabels).map(([field,label])=>`<label>${label}<select name="field-${field}"><option value="">사용 안 함</option>${cols.filter(column=>column.key!=='__geometry').map(({key})=>`<option value="${escape(key)}" ${mapping[field]===key?'selected':''}>${escape(key)}</option>`).join('')}</select></label>`).join('')}</div>
    <label>표준 항목에 같은 지역이 여러 번 나타날 때<select name="aggregation">${aggregationOptions(source.aggregation)}</select></label>
    <div class="form-grid"><label>추가로 분석할 숫자 열<select name="indicator"><option value="">사용 안 함</option>${numericColumns(source).map(key=>`<option value="${escape(key)}" ${source.indicator?.key===key?'selected':''}>${escape(key)}</option>`).join('')}</select></label><label>사용자 지표 이름<input name="indicator-label" maxlength="60" value="${escape(source.indicator?.label)}"></label><label>단위<input name="indicator-unit" maxlength="20" placeholder="예: 건, 분, %" value="${escape(source.indicator?.unit)}"></label><label>사용자 지표 집계<select name="indicator-aggregation">${aggregationOptions(source.indicator?.aggregation)}</select></label></div>
    <p class="note">지역명·지역코드 또는 좌표로 행을 구분합니다. 지역별 수치가 여러 개라면 기준일 열이나 집계 방식을 지정하세요.</p>
    <div class="form-actions"><button class="btn primary">매핑 저장</button></div></form>`);
  return `${heading(escape(source.name),'데이터 관리센터 / 데이터 분석 결과',action('목록','go-data')+action(analysis&&!reference?'등록된 결과 다운로드':'원본 데이터 다운로드','download-source',{icon:'download'})+(source.type==='API'?action('API 데이터 갱신','refresh-api-source'):'')+(source.sample?'':action('삭제','delete-source')))}
    ${legacyPreview(source)?workCard('이전 미리보기 등록본',`<p>${fmt(source.rows.length)}행이 저장됐습니다. 전체 범위 분석에 사용하려면 원본으로 데이터셋을 새로 등록하세요.</p>${action('원본 다시 선택','tabular-analysis')}`):''}
    ${official?workCard('공식 출처',`<dl class="details"><dt>공식 데이터명</dt><dd>${escape(official.officialTitle)}</dd><dt>제공기관</dt><dd>${escape(official.officialProvider||'확인 필요')}</dd><dt>카탈로그 · ID</dt><dd>${escape(official.catalogName)} · ${escape(official.officialId)}</dd><dt>확인 시점</dt><dd>${escape(official.officialCheckedAt)}</dd><dt>검증 범위</dt><dd>${escape(official.verification||'메타데이터')}</dd></dl>${/^https:\/\//.test(official.officialDetail)?`<a class="btn" href="${escape(official.officialDetail)}" target="_blank" rel="noopener noreferrer">공식 상세 페이지</a>`:''}`):''}
    ${workCard('저장 위치 및 원본 정보',info+(changed?'<p class="form-error">Drive 원본이 변경되었거나 삭제되었습니다. 최신 원본으로 다시 분석해 주세요.</p>':'')+(head&&!head.deleted&&analysis?`<button class="btn" data-storage-action="analyze-file" data-cloud-key="${escape(head.key)}">원본 다시 분석</button>`:'')+(activeProject()&&!source.sample?action('이 프로젝트에서 연결 해제','unlink-project-source'):''))}
    ${analysis?workCard('분석 출처',`<dl class="details"><dt>원본과 버전</dt><dd>${escape(analysis.original.name)} · ${escape(analysis.original.version)}</dd><dt>시트 및 범위</dt><dd>${escape(analysis.settings.sheet||'—')} · ${escape(analysis.settings.range||'전체')}</dd><dt>분석 열</dt><dd>${escape(analysis.columns.join(', '))}</dd><dt>필터</dt><dd>${escape(analysis.options.filter.column?[analysis.options.filter.column,analysis.options.filter.operator,analysis.options.filter.value].join(' '):'전체')}</dd><dt>등록 범위</dt><dd>${fmt(analysis.matched)}개 결과 중 ${fmt(analysis.page)}페이지</dd><dt>집계</dt><dd>${escape(analysis.options.group||'전체')} · ${escape(analysis.options.value||'행 수')}${analysis.numeric?' · 합계 '+fmt(analysis.sum):''}</dd><dt>분석 시간</dt><dd>${escape(analysis.at)}</dd></dl>`):''}
    ${Array.isArray(analysis?.groups)&&analysis.groups.length?workCard('저장된 그룹 집계',workTable(['그룹','행','합계','평균'],
      analysis.groups.slice(0,200).map(group=>[escape(group.key),fmt(group.count),group.numeric?fmt(group.sum):'—',group.numeric?fmt(group.sum/group.numeric):'—']))+(analysis.groups.length>200?'<p class="note">처음 200개 그룹을 표시합니다.</p>':'')):''}
    <div class="split detail-split">
    ${section('데이터 식별 결과',`<dl class="details"><dt>데이터 분류</dt><dd>${escape(source.category)}</dd><dt>대상 범위</dt><dd>${source.sample?'대구광역시 남구':'등록 자료의 지역과 지점'}</dd><dt>제공 기관</dt><dd>${escape(source.provider)}</dd><dt>형식</dt><dd>${escape(source.type)}</dd><dt>데이터 행 수</dt><dd>${source.rows.length}개</dd><dt>매핑 열</dt><dd>${mapped.length} / ${cols.length}개</dd><dt>식별된 지역·지점</dt><dd>${diagnostics.rows.length}개</dd><dt>지역을 식별하지 못한 행</dt><dd>${diagnostics.unnamed}개</dd><dt>유효하지 않은 수치</dt><dd>${diagnostics.invalid}개</dd><dt>집계에서 제외된 중복 지표</dt><dd>${diagnostics.conflicts}개</dd></dl>`,source.sample?badge('시연용 샘플'):badge('등록 데이터','blue'))}
    ${section('데이터 항목 매핑',`<div class="table-wrap"><table><thead><tr><th>원본 항목</th><th>표준 항목</th><th>상태</th></tr></thead><tbody>${cols.map(column=>`<tr><td>${escape(column.key)}</td><td>${escape(mapped.filter(([,key])=>key===column.key).map(([field])=>fieldLabels[field]).join(', ')||'—')}</td><td>${mapped.some(([,key])=>key===column.key)?badge('매핑 완료'):badge('확인 필요','orange')}</td></tr>`).join('')}</tbody></table></div>`)}
    </div>${section('범용 데이터 프로파일',`<div class="stats compact-stats"><div><span>행</span><strong>${fmt(generic.rowCount)}</strong></div><div><span>열</span><strong>${fmt(generic.columnCount)}</strong></div><div><span>결측값</span><strong>${fmt(generic.missing)}</strong></div><div><span>중복 행</span><strong>${fmt(generic.duplicates)}</strong></div></div><div class="table-wrap"><table><thead><tr><th>열</th><th>유형</th><th>고유값</th><th>결측</th><th>범위/평균</th></tr></thead><tbody>${generic.columns.map(column=>`<tr><td>${escape(column.name)}</td><td>${escape(column.type)}</td><td>${fmt(column.unique)}</td><td>${fmt(column.missing)}</td><td>${column.type==='number'?`${fmt(column.min)} ~ ${fmt(column.max)} / 평균 ${fmt(Math.round(column.average*100)/100)}`:'—'}</td></tr>`).join('')}</tbody></table></div>`)}<div class="notice">${icon('layers',19)} 범용 프로파일과 행정 특화 매핑을 분리해 제공합니다. 분석 전에 식별 열, 기준일과 숫자 단위를 확인해 주세요.</div>${manual}
    <div class="dashboard-bottom">${section('데이터 미리보기',`<div class="table-wrap"><table><thead><tr>${cols.map(column=>`<th>${escape(column.key)}</th>`).join('')}</tr></thead><tbody>${source.rows.slice(0,8).map(row=>`<tr>${cols.map(column=>`<td>${escape(typeof row[column.key]==='object'?JSON.stringify(row[column.key]):row[column.key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,legacyPreview(source)?'':action('지역 현황 분석','analyze-source',{icon:'map'}))}</div>`;
}

function districtOptions() {
  const list=rows();
  const selected=current(list)?.name;
  return list.length?list.map(row=>`<option ${row.name===selected?'selected':''}>${escape(row.name)}</option>`).join(''):'<option value="">선택 가능한 지역 없음</option>';
}

function simulation() {
  if (isBudget()&&projectSection==='simulation') return specialistView()+`<details class="card work-card"><summary>독립 정책 시뮬레이션 스튜디오</summary>${simulationStudio()}</details>`;
  return simulationStudio();
}

function simulationStudio() {
  const studio=state.studio;
  if (!studio.active) return `${heading('Policy Simulation Studio','정책 목표를 입력하면 분석 분야, 필요 데이터와 정책 변수를 구성합니다.')}
    ${projectContext()}<section class="card simulation-start"><div class="tile blue">${icon('sim',25)}</div><span>새로운 정책 시뮬레이션</span><h2>어떤 정책을 실험하고 싶으신가요?</h2><p>자연어로 정책 대상, 지역, 목표와 예산을 입력하세요. AI는 수치를 생성하지 않고 분석 계획과 계산 모듈을 구성합니다.</p>
    <form id="simulation-start" class="form"><textarea name="request" rows="5" maxlength="1500" required placeholder="예: 대구광역시 남구의 고령층 복지서비스 사각지역을 분석하고 3억 원의 예산으로 복지시설을 효율적으로 확충하고 싶습니다.">${escape(studio.request)}</textarea>
    <div class="simulation-start-options"><button type="submit" name="startMode" value="new" class="btn primary">${icon('plus',17)} 새로운 정책 설계</button><button type="submit" name="startMode" value="current" class="btn">현재 시행 중인 정책 개선</button><button type="submit" name="startMode" value="compare" class="btn">여러 정책 대안 비교</button></div></form></section>`;
  const module=policyModules[studio.type],result=studio.result,ready=readiness(studio.type,geoSources());
  const welfare=studio.type==='welfare'&&activeProject()?storage.readProject(activeProject().id,'analysis-results',{}).welfare:null;
  const candidates=welfare&&!needsRefresh(welfare.result)?welfare.result.rows.slice(0,200).map((_,index)=>policyTargetEvidence(welfare,index)).filter(Boolean):[];
  const target=studio.targetEvidence;
  const evidence=candidates.length?`<label>대상 인구 근거<select name="targetEvidence"><option value="">직접 입력 가정</option>${candidates.map(item=>`<option value="${item.index}" ${target?.at===item.at&&target.index===item.index?'selected':''}>${escape(item.region)} · ${fmt(item.value)}명</option>`).join('')}</select></label>`:'';
  const variables=module.fields.map(([key,label,unit,min,max])=>`<label><span>${label}<small>${unit}</small></span><input type="number" name="${key}" min="${min}" max="${max}" step="1" value="${escape(studio.variables[key])}" required><input type="range" data-sync="${key}" min="${min}" max="${max}" step="${Math.max(1,Math.round((max-min)/100))}" value="${escape(studio.variables[key])}"></label>`).join('');
  const kpis=result?[
    ['총 가용 예산',fmt(studio.variables.budget)+'원','입력값'],['총 예상 사업비',fmt(result.total)+'원','설치비 + 운영비'],[module.unitLabel,fmt(studio.variables.units), '사용자 조건'],
    [module.beneficiaryLabel,fmt(result.beneficiaries)+'명','수량 × 단위 수용량'],['예상 접근률',result.after.toFixed(1)+'%','시나리오 추정'],['접근률 변화','+'+result.change.toFixed(1)+'%p','시행 전 대비'],
    ['수혜 단위당 사업비',result.perBeneficiary==null?'—':fmt(result.perBeneficiary)+'원','총사업비 ÷ 수혜량'],['잔여 예산',fmt(result.remaining)+'원',result.feasible?'예산 범위 내':'예산 초과']
  ]:[];
  const saved=studio.scenarios??[];
  return `<div class="studio-header"><div><span>${escape(activeProject()?.title||activeProfile()?.workspaceName||'정책 프로젝트')}</span><h1>Policy Simulation Studio</h1><p>${escape(studio.scenarioName)} · ${escape(module.title)}</p></div><div><span>${badge(result?(result.feasible?'분석 완료':'예산 초과'):ready.status,result?.feasible===false?'orange':'teal')}</span><small>마지막 분석 ${result?new Date(result.calculatedAt).toLocaleString('ko-KR'):'—'}</small><button class="btn" data-action="studio-new">새 정책 설계</button><button class="btn" data-action="studio-save">시나리오 저장</button><button class="btn primary" data-action="studio-docx">${icon('report',17)} Word 보고서</button></div></div>
    ${result?`<div class="studio-kpis">${kpis.map(([label,value,help],i)=>`<button type="button" class="card" data-kpi="${i}"><span>${label}</span><strong>${value}</strong><small>${help}</small></button>`).join('')}</div>`:`<div class="notice">${icon('database',18)} 변수를 검토한 후 시뮬레이션을 실행하세요. 현재 데이터 준비 상태: <strong>${ready.status}</strong></div>`}
    ${target?`<p class="notice">대상 인구 근거 · ${escape(target.region)} ${fmt(target.value)}명 · ${escape(target.at)}${welfare?.at!==target.at||needsRefresh({provenance:target.provenance})?' · 갱신 필요':''}</p>`:''}
    <div class="simulation-studio ${studio.leftOpen?'':'left-closed'} ${studio.rightOpen?'':'right-closed'}">
      <aside class="card studio-panel studio-left"><div class="card-head"><h2>정책 변수 설정</h2><button class="text-button" data-action="studio-left">${studio.leftOpen?'접기':'펼치기'}</button></div>${studio.leftOpen?`<form id="studio-variables" class="form"><label>정책 유형<select name="policyType">${Object.entries(policyModules).map(([id,item])=>`<option value="${id}" ${id===studio.type?'selected':''}>${item.label}</option>`).join('')}</select></label><label>시나리오명<input name="scenarioName" maxlength="80" value="${escape(studio.scenarioName)}"></label>${variables}${evidence}<label>정책 적용 지역<select name="district">${districtOptions()}</select></label><div class="form-actions"><button type="button" class="btn" data-action="studio-reset">초기화</button><button class="btn primary">${icon('sim',17)} 시뮬레이션 실행</button></div></form>`:''}</aside>
      <section class="card studio-map"><div class="card-head"><h2>정책 공간분석</h2><div class="tabs"><button type="button" aria-pressed="true">시행 전</button><button type="button" aria-pressed="${Boolean(result)}">시행 후 예상</button></div></div><div id="simulation-map" class="map"></div><div class="studio-map-note"><span>기존 자료 ${scopedSources().length}개</span><span>신규 후보지 0개 · 위치 데이터 추가 필요</span><span>서비스 반경 ${fmt(studio.variables.radius)}m · 직선거리 가정</span></div></section>
      <aside class="card studio-panel studio-right"><div class="card-head"><h2>AI 정책 분석관</h2><button class="text-button" data-action="studio-right">${studio.rightOpen?'접기':'펼치기'}</button></div>${studio.rightOpen?`<div class="studio-analysis">${result?`<h3>분석 요약</h3><p>${result.feasible?'설정한 예산 범위에서 실행 가능한 시나리오입니다.':'총사업비가 가용 예산을 초과합니다. 시설 수, 단가 또는 기간을 조정해야 합니다.'}</p><dl class="details"><dt>기대효과</dt><dd>${module.beneficiaryLabel} ${fmt(result.beneficiaries)} · 접근률 ${result.change.toFixed(1)}%p 증가 예상</dd><dt>비용 대비</dt><dd>${result.perBeneficiary==null?'산출 불가':fmt(result.perBeneficiary)+'원/수혜 단위'}</dd><dt>분석 방법</dt><dd>${result.method}</dd><dt>불확실성</dt><dd>시설 후보지와 도로망 접근성 자료가 없어 직선거리 및 사용자 입력값을 적용</dd></dl>`:`<p>시뮬레이션 실행 후 예상 효과, 비용, 제약조건과 불확실성을 표시합니다.</p>`}<h3>데이터 준비도</h3><ul>${ready.required.map(([label,ok])=>`<li>${ok?'✓':'△'} ${label}</li>`).join('')}</ul>${ready.limited?'<p class="note">이 분야의 공식 실적 데이터가 없어 제한적 분석만 가능합니다.</p>':''}<a class="btn" href="#data">데이터 추가</a><h3>결과에 질문하기</h3>${studio.aiAnswer?`<div class="studio-ai-answer">${escape(studio.aiAnswer)}</div>`:''}<form id="studio-ai"><textarea name="question" rows="3" maxlength="1000" placeholder="왜 이 결과가 나왔나요?">${escape(studio.aiQuestion||'')}</textarea><button class="btn" ${studio.aiBusy||!result?'disabled':''}>${studio.aiBusy?'분석 중…':'AI에 질문'}</button></form></div>`:''}</aside>
    </div>
    <section class="card studio-compare"><div class="card-head"><h2>정책 시나리오 비교</h2><button class="text-button" data-action="studio-compare">${studio.compareOpen?'접기':'펼치기'}</button></div>${studio.compareOpen?(saved.length?`<div class="table-wrap"><table><thead><tr><th>시나리오</th><th>정책</th><th>총 사업비</th><th>수혜량</th><th>접근률</th><th>예산 상태</th><th>작업</th></tr></thead><tbody>${saved.map(item=>`<tr><td><button class="text-button" data-studio-load="${item.id}">${escape(item.name)}</button></td><td>${escape(policyModules[item.type].label)}</td><td>${fmt(item.result.total)}원</td><td>${fmt(item.result.beneficiaries)}</td><td>${item.result.after.toFixed(1)}%</td><td>${item.result.feasible?'범위 내':'초과'}</td><td><button class="text-button" data-studio-clone="${item.id}">복제</button> · <button class="text-button" data-studio-delete="${item.id}">삭제</button></td></tr>`).join('')}</tbody></table></div>`:empty('시뮬레이션을 실행하고 시나리오를 저장하면 비교표가 만들어집니다.')):''}</section>`;
}
function scenarioView(item) {
  return `<div class="scenario"><div class="scenario-title"><h3>${escape(item.district)} · ${escape(item.label)}</h3>${badge(item.input==='sample'?'시연용 샘플':'등록 데이터',item.input==='sample'?'teal':'blue')}</div>
  <div class="scenario-metrics"><div><span>기준 지표</span><strong>${num(item.baseline,item.baselineUnit)}</strong></div><div><span>모의 정책 지표</span><strong>${num(item.after,item.unit)}</strong></div><div><span>설치 가능</span><strong>${num(item.affordable,'곳')}</strong></div></div>
  <dl class="details"><dt>요청 거점</dt><dd>${item.units}곳</dd><dt>추정 소요액</dt><dd>${fmt(item.spend)}원</dd><dt>잔여 예산</dt><dd>${fmt(item.budget-item.spend)}원</dd></dl>
  <p class="note">${escape(item.explanation)}</p><div class="form-actions">${action('보고서에 저장','save-scenario',{icon:'report',primary:true})}</div></div>`;
}

function makeScenario(unitCost,impact) {
  const selected=current(), value=metric(selected,state.topic);
  if (value===null || !Number.isFinite(unitCost) || unitCost<=0 || !Number.isFinite(impact) || impact<0) return null;
  const topic=topicInfo(), affordable=Math.min(state.units,Math.floor((state.budget+1e-8)/unitCost));
  const aging=state.topic==='aging';
  const limit=state.topic==='heat'||state.topic==='care'?0:-Infinity;
  const after=aging?affordable*impact:Math.max(limit,value-affordable*impact);
  return {
    id:crypto.randomUUID(), planId:activePlan()?.id??null, district:selected.name, input:state.input, label:topic.action,
    sources:scopedSources().filter(source=>Boolean(source.sample)===(state.input==='sample')).map(source=>source.name),
    baseline:Math.round(value*100)/100, baselineUnit:topic.unit, unit:aging?'명':topic.unit,
    after:Math.round(after*100)/100, units:state.units, budget:state.budget, affordable, spend:Math.round(affordable*unitCost),
    explanation:`거점당 ${fmt(unitCost)}원과 ${aging?'추가 수용 인원':'지표 감소 폭'} ${fmt(impact)}${aging?'명':topic.unit}을 적용한 가정 기반 결과입니다.`,
    date:new Date().toISOString()
  };
}

const hubTasks=[
  ['data','데이터 탐색','실제 외부 데이터 및 공식 출처 확보','search',/자료.*찾|데이터.*찾|탐색|출처/],
  ['discover','문제 발굴','데이터 결합을 통한 새로운 과제 발견','target',/발굴|과제 추천|기회/],
  ['deep-analysis','심층 분석','데이터 기반 원인 및 핵심 지표 분석','chart',/분석|가설|원인/],
  ['simulation','정책 시뮬레이션','정책 대안별 예상 효과 및 비용 비교','sim',/시뮬|시나리오/],
  ['optimization','예산 최적화','예산 배분 및 사업 효율성 검토','budget',/예산|비용|배분/],
  ['reports','보고서 작성','프로젝트 분석 결과 및 근거 문서화','report',/보고서|문서화/]
];
let hubDraft=null,hubController=null,hubTransfer=null,hubDestination=null;
function hubProjects(){return projectsFor(state.workspace,activeProfile().id).slice().sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));}
function hubState(){
  if(hubDraft?.scope!==assistantScope()||hubDraft?.store!==storage)hubDraft={scope:assistantScope(),store:storage,question:'',project:'',source:''};
  return hubDraft;
}
function hubTasksFor(profile,projects){
  if(profile.type==='sample')return hubTasks;
  const tags=[profile.purpose,profile.roles,profile.interests,profile.details,profile.goal,profile.workflow,profile.experience,...projects.map(p=>p.domain)].flat().join(' ');
  const business=/창업|기업|사업|business/.test(tags),research=/대학|연구|research/.test(tags);
  const labels=business?['시장 데이터 탐색','사업 기회 발굴','고객 및 시장 분석','사업 시나리오 비교','비용 분석','사업 보고서 작성']:research?['연구 데이터 탐색','연구 과제 발굴','데이터 심층 분석','시나리오 비교','연구 비용 검토','연구 보고서 작성']:['데이터 탐색','문제 발굴','심층 분석','시나리오 비교','비용 검토','보고서 작성'];
  return hubTasks.map(([id,,desc,mark,rule],i)=>[id,labels[i],i===3?'활성 시뮬레이션에서 조건별 결과 비교':i===4?'예산 모듈에서 배분 및 비용 검토':desc,mark,rule]);
}
function hubSection(p,id){
  const menu=projectMenu(p);
  if(menu.some(m=>m.id===id))return id;
  if(id==='deep-analysis')return menu.find(m=>m.group==='전문 분석')?.id;
}
function hubPage(){
  const profile=activeProfile(),projects=hubProjects(),tasks=hubTasksFor(profile,projects),draft=hubState(),messages=assistantMessages(),last=messages.at(-1);
  const recent=projects.slice(0,3),sample=profile.type==='sample';
  const options=(items,label)=>items.map(x=>`<option value="${escape(x.id)}" ${[draft.project,draft.source].includes(x.id)?'selected':''}>${escape(x[label])}</option>`).join('');
  const related=projects.find(p=>p.id===last?.projectId);
  return `<div class="assistant-hub"><section class="hub-hero"><i class="hub-spark" aria-hidden="true">${icon('ai',44)}</i><span>${sample?'CITY TWIN AI':'AI DATA STUDIO'} ASSISTANT</span><h1>오늘 어떤 업무를 도와드릴까요?</h1><p>${sample?'데이터 탐색부터 정책 분석, 의사결정까지 AI와 함께하세요.':'자료를 찾고 분석 방향을 정하거나 프로젝트 작업을 이어가세요.'}</p><form id="hub-question"><textarea name="question" required maxlength="1000" aria-label="업무 요청" placeholder="필요한 업무나 궁금한 내용을 자유롭게 입력하세요.">${escape(draft.question)}</textarea><div class="hub-compose"><details ${draft.project||draft.source?'open':''}><summary>데이터 및 프로젝트 참조</summary><label>프로젝트<select name="project"><option value="">선택 안 함</option>${options(projects,'title')}</select></label><label>데이터<select name="source"><option value="">선택 안 함</option>${options(scopedSources(),'name')}</select></label></details>${state.assistant.busy?(hubController?action('취소','hub-stop'):'<span>응답 중…</span>'):'<button class="btn primary" aria-label="업무 요청 보내기">↑</button>'}</div></form><small>${escape(profile.workspaceName)} · ${state.config.claudeReady?'Claude 설정됨':'로컬 업무 안내'}</small></section>
  ${messages.length?`<section class="card hub-block" aria-live="polite"><h2>업무 대화</h2>${messages.length>2?`<details><summary>이전 대화 보기</summary>${messages.slice(0,-2).map(m=>`<p><b>${m.role==='user'?'나':'어시스턴트'}</b> ${escape(m.text)}</p>`).join('')}</details>`:''}${messages.slice(-2).map(m=>`<p><b>${m.role==='user'?'나':'어시스턴트'}</b> ${escape(m.text)}</p>`).join('')}${related?`<p>관련 프로젝트 · ${escape(related.title)}</p>`:''}${last?.role==='assistant'&&[...tasks.map(t=>t[0]),'create','dashboard'].includes(last.intent)?`<button class="btn" data-hub-task="${escape(last.intent)}" data-hub-project="${escape(related?.id||'')}">${escape(tasks.find(t=>t[0]===last.intent)?.[1]||(last.intent==='create'?'새 프로젝트 만들기':'프로젝트 열기'))}</button>`:''}${state.assistant.preferences.enabled?action('AI Chat 이어가기','assistant-open'):''}</section>`:''}
  <section><h2>AI와 함께할 수 있는 업무</h2><div class="hub-grid">${tasks.map(([id,label,desc,mark])=>`<button type="button" class="hub-task" data-hub-task="${id}"><i>${icon(mark,22)}</i><span><strong>${label}</strong><small>${desc}</small></span><em>업무 시작하기 ›</em></button>`).join('')}</div></section>
  <section class="card hub-block"><header><h2>내 프로젝트에서 작업 이어가기</h2><button type="button" class="text-button" data-action="hub-all">전체 프로젝트 보기 ›</button></header><div class="hub-grid">${recent.map(p=>`<a class="hub-project" href="#${projectRoute(profile.id,p.id,'dashboard')}"><strong>${escape(p.title)}</strong><small>${escape(p.objective||p.description)}</small><small>${escape(({planning:'계획 중',active:'진행 중',completed:'완료'})[p.status]||p.status)} · 연결 자료 ${p.sourceIds.length}개 · ${escape(new Date(p.updatedAt).toLocaleString('ko-KR'))}</small></a>`).join('')||action('새 프로젝트 만들기','project-new')}</div></section><a href="#ai">고급 정책 분석 열기</a></div>`;
}
function openHubTask(id,preferred){
  if(![...hubTasks.map(task=>task[0]),'create','dashboard'].includes(id))return;
  const draft=hubState(),profile=activeProfile(),projects=hubProjects(),project=projects.find(p=>p.id===(preferred||draft.project));
  if(id==='create'){openProjectDialog();return;}
  const goal=draft.question.trim()||assistantMessages().findLast(m=>m.role==='user')?.text||'';
  if(['data','discover'].includes(id)){
    hubTransfer={profile:profile.id,goal,source:draft.source,task:id};
    location.hash=id==='data'&&project&&hubSection(project,'data')?projectRoute(profile.id,project.id,'data'):workspaceRoute(profile.id,id);
    return;
  }
  const eligible=projects.filter(p=>hubSection(p,id));
  const chosen=eligible.includes(project)?project:eligible.length===1?eligible[0]:null;
  if(chosen){
    const route=projectRoute(profile.id,chosen.id,hubSection(chosen,id));
    hubDestination={route,goal,store:storage};
    location.hash=route;return;
  }
  const dialog=$('#dialog');
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">작업할 프로젝트 선택</h2>${action('닫기','close')}</div><div class="hub-choice">${eligible.map(p=>`<button class="btn" data-hub-task="${escape(id)}" data-hub-project="${escape(p.id)}">${escape(p.title)} · ${escape(projectModules[hubSection(p,id)].label)}</button>`).join('')||'<p>현재 이 기능이 활성화된 프로젝트가 없습니다.</p>'+action('새 프로젝트 만들기','project-new')}</div>`;
  if(!dialog.open)dialog.showModal();
}
function aiWorkspace() {
  if(isHubRoute())return hubPage();
  const district=current(), value=metric(district,state.topic);
  return `${heading('AI 정책 분석','선택한 지역과 데이터를 바탕으로 정책의 예상 효과, 잠재 문제와 추가 확인 사항을 분석하세요.',badge(state.config.claudeReady?'Claude 설정됨':'기본 요약 사용',state.config.claudeReady?'teal':'orange'))}
    ${planNotice()}<div class="split ai-split">${section('분석 요청',`<form id="ask-ai" class="form">
      ${sourcePicker()}<label>대상 <select name="district">${districtOptions()}</select></label>
      <label>지표 <select name="topic">${Object.entries(topicOptions()).map(([id,item])=>`<option value="${id}" ${id===state.topic?'selected':''}>${escape(item.label)}</option>`).join('')}</select></label>
      <label>정책 분석 질문 <textarea name="question" maxlength="1000" rows="4" placeholder="예: 이 지역에 무더위쉼터를 추가하면 기대되는 효과와 잠재 문제는?" required>${escape(state.question)}</textarea></label>
      <p class="note">${state.config.claudeReady?'요청 시 질문과 선택한 지역의 집계값이 Claude로 전송됩니다.':'선택한 지역의 지표, 순위, 비교 평균을 계산합니다.'}</p>
      <div class="form-actions"><button class="btn primary" ${state.aiBusy?'disabled':''}>${icon('ai',18)} ${state.aiBusy?'분석 중…':state.config.claudeReady?'Claude에 요청':'데이터 요약'}</button></div>
    </form>`)}
    <div class="map-side">${section('선택한 분석 맥락',`<div class="focus"><div><b>${escape(district?.name??'선택 가능한 지역 없음')}</b><span>${escape(currentLabel())} · ${state.input==='sample'?'시연용 샘플':'등록 데이터'}</span></div><strong>${num(value,topicInfo().unit)}</strong></div>`)}
    ${section('분석 결과',state.answer?`<div class="answer" role="status">${escape(state.answer)}</div>`:empty(state.config.claudeReady?'분석 요청을 보내면 결과가 표시됩니다.':'데이터 요약을 실행하면 선택 지표의 수치와 비교 결과가 표시됩니다.'))}</div></div>`;
}

function discoveryPage() {
  const view=state.discovery;
  const sample=activeProfile()?.type==='sample';
  const selected=sources().filter(source=>view.ids.has(source.id)&&!legacyPreview(source));
  const options=(items,label)=>items.length?`<fieldset class="discovery-options"><legend>${label}</legend>${items.map(source=>`
    <label><input type="checkbox" name="data-source" value="${escape(source.id)}" ${view.ids.has(source.id)?'checked':''} ${view.busy?'disabled':''}>
    <span>${escape(source.name)}<small>${escape(source.type)} · ${fmt(datasetRowCount(source))}행</small></span></label>`).join('')}</fieldset>`:'';
  return `${heading(sample?nav.discover[0]:'AI 분석 계획','해결하고 싶은 상황이나 보유한 자료에서 분석 질문과 방법을 찾으세요.',
    action('데이터 등록','discover-register',{icon:'plus'})+action('저장한 과제','go-research',{icon:'report'}))}
    <div class="discovery-page-content"><div class="split discovery-split">
    ${section('추천 요청',`<form id="discover-form" class="form">
      <div class="tabs" aria-label="과제 발굴 방식">${[['problem','문제에서 시작'],['data','데이터에서 시작']].map(([id,label])=>`<button type="button" data-discover-mode="${id}" aria-pressed="${view.mode===id}" ${view.busy?'disabled':''}>${label}</button>`).join('')}</div>
      ${view.mode==='problem'?`<label>해결하고 싶은 상황 <textarea name="situation" maxlength="1000" rows="4" required ${view.busy?'disabled':''} placeholder="예: 남구에서 고령 주민이 버스정류장까지 가는 길을 개선하고 싶어요.">${escape(view.question)}</textarea></label>`:''}
      <div class="discovery-sources">${state.sources.length?options(state.sources.filter(source=>!legacyPreview(source)),'등록 데이터'):`<p class="note">데이터 관리센터에 파일이나 API를 등록하면 여기에서 선택할 수 있습니다.</p>`}
      ${sample?options(sampleSources,'시연용 샘플'):''}</div>
      <p class="note">${selected.length} / 8개 선택 · ${view.mode==='problem'?'자료 선택은 선택 사항입니다.':'자료를 한 개 이상 선택하세요.'}</p>
      <p class="note">${state.config.claudeReady?'Claude 요청에는 입력한 상황, 자료명, 열 이름, 행 수, 일치 건수가 전달됩니다.':'현재 기본 추천을 사용합니다. Claude가 연결되면 입력과 자료에 맞춰 과제를 생성합니다.'}</p>
      <div class="form-error" role="alert">${escape(view.error)}</div>
      <div class="form-actions"><button class="btn primary" ${view.busy?'disabled':''}>${icon('ai',18)} ${view.busy?'추천 중…':'과제 추천받기'}</button></div>
    </form>`)}
    <div class="discovery-results" aria-busy="${view.busy}">
    ${section('추천 결과',`<p class="discovery-result-status" role="status">${view.busy?'상황과 선택한 데이터의 분석 가능성을 확인하고 있습니다.':view.plans.length?`추천 과제 ${view.plans.length}개 · ${view.engine}${view.fallback?' · Claude 응답을 받지 못해 기본 추천을 표시합니다.':''}`:'입력과 자료를 바탕으로 추천 과제와 실행 방법을 표시합니다.'}</p>`)}
    ${view.plans.map((plan,index)=>discoveryCard(plan,index)).join('')}
    </div></div>${catalogPanel(catalogState,Boolean(activeProject()))}</div>`;
}

function discoveryCard(plan,index) {
  const chosen=sources().filter(source=>plan.sourceIds.includes(source.id));
  const indexed=new Map(chosen.map(source=>[source.id,source]));
  const joins=state.discovery.joins.filter(join=>indexed.has(join.leftId)&&indexed.has(join.rightId));
  const priority=priorityDistricts(chosen,plan.topic);
  const planTopic=topics[plan.topic]??(chosen.find(source=>source.indicator&&'custom-'+source.id===plan.topic)?.indicator);
  const method=Object.entries(questions).map(([key,label])=>`<dt>${label}</dt><dd>${escape(plan[key])}</dd>`).join('');
  const missing=plan.missing.length?`<h3>추가 자료 및 확인 항목</h3><ul>${plan.missing.map(value=>`<li>${escape(value)}</li>`).join('')}</ul>`:'';
  const mappedText=priority.length?`<h3>현재 자료에서 지표를 계산한 지역·지점</h3><p>${priority.length}곳 · ${priority.slice(0,3).map(row=>`${escape(row.name)} ${fmt(row.value)}${escape(planTopic?.unit??'')}`).join(' · ')}</p>`:'';
  const proposal=projectDraft(state.discovery.question||plan.what,plan,chosen);
  return section(`<button type="button" class="text-button research-title" data-research-open="${index}">${escape(plan.title)}</button>`,`<div class="discovery-evidence"><p>${escape(plan.what)}</p>
    <h3>사용할 데이터</h3>
    ${chosen.length?`<ul>${chosen.map(source=>`<li>${escape(source.name)} · ${source.sample?'시연용 샘플':'등록 데이터'}</li>`).join('')}</ul>`:'<p>추천에 연결된 자료가 없습니다.</p>'}
    <details class="discovery-preview"><summary>추천 근거와 육하원칙</summary><dl class="details">${method}</dl><div class="research-content">${joins.length?`<h3>자료에서 확인한 결합 기준</h3><ul>${joins.map(join=>`<li>${escape(indexed.get(join.leftId).name)} (${escape(join.a)}) + ${escape(indexed.get(join.rightId).name)} (${escape(join.b)}) · 일치 키 ${fmt(join.count)} / ${fmt(join.total)}개${join.duplicated?' · 중복 또는 빈 키 확인 필요':''}</li>`).join('')}</ul>`:''}
    ${missing}<h3>현재 확인 가능 범위</h3><p>${escape(plan.scope)}</p>${mappedText}
    <h3>핵심 질문과 검증 기준</h3><ul>${[...proposal.questions,...proposal.assumptions].map(text=>'<li>'+escape(text)+'</li>').join('')}</ul>
    <p>${escape(proposal.validation||plan.scope)} · 권장 프로젝트 ${escape(projectTemplates[proposal.template].label)}</p>
    <h3>만들 결과물</h3><p>${escape(plan.output)}</p><h3>검토할 개선안</h3><p>${escape(plan.action)}</p></div></details>
    <div class="form-actions">
      <button type="button" class="btn primary" data-research-open="${index}">${icon('search',17)} 정밀 조사 열기</button>
      ${priority.length?`<button type="button" class="btn primary" data-discover-map="${index}">${icon('map',17)} 지도에서 분석</button><button type="button" class="btn" data-discover-sim="${index}">${icon('sim',17)} 정책 시뮬레이션 열기</button>`:''}
      ${action('데이터 추가','discover-register',{icon:'plus'})}
      <button type="button" class="btn" data-discover-save="${index}">${icon('report',17)} 검토 목록에 저장</button>
      <button type="button" class="btn" data-proposal-project="${index}">프로젝트 초안 검토</button>
    </div></div>`,badge(proposal.status,priority.length?'blue':'orange'),'discovery-card');
}

async function discover() {
  const view=state.discovery;
  if (view.busy) return;
  const question=view.mode==='problem'?view.question.trim():'';
  const chosen=sources().filter(source=>view.ids.has(source.id)&&!legacyPreview(source));
  view.error=view.mode==='problem'&&!question?'해결하고 싶은 상황을 입력해 주세요.':
    view.mode==='data'&&!chosen.length?'추천에 사용할 자료를 선택해 주세요.':'';
  if (view.error) {render();return;}
  const joins=inspectJoins(chosen);
  const scope=state.activeProfileId;
  view.busy=true;
  view.plans=suggestLocally(view.mode,question,chosen,joins);
  view.engine='기본 추천';
  view.joins=joins;
  view.fallback=false;
  render();
  try {
    if (state.config.claudeReady) {
      const response=await fetch('/api/discover',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
        mode:view.mode,question,sources:chosen.map(describeSource),joins,profile:{id:activeProfile()?.id,type:activeProfile()?.type,roles:activeProfile()?.roles,purpose:activeProfile()?.purpose,interests:activeProfile()?.interests},project:activeProject()?{id:activeProject().id,title:activeProject().title,objective:activeProject().objective,domain:activeProject().domain}:null
      }),signal:AbortSignal.timeout(28000)});
      const result=await response.json();
      if (!response.ok || !result.plans?.length) throw new Error('추천 결과를 읽을 수 없습니다.');
      if(scope!==state.activeProfileId) return;
      view.plans=result.plans;
      view.engine='Claude 추천';
    }
  } catch {
    view.fallback=true;
  } finally {
    view.busy=false;
    if (state.page==='discover') render();
  }
}

function openDiscoveredAnalysis(index,page) {
  openPlanAnalysis(state.discovery.plans[index],page);
}

function openPlanAnalysis(plan,page) {
  if (!plan) return;
  const picked=sources().filter(source=>plan.sourceIds.includes(source.id));
  const priority=priorityDistricts(picked,plan.topic);
  if (!priority.length) {toast('현재 선택한 자료로 지도 지표를 계산할 수 없습니다.');return;}
  state.planContext={id:plan.id??null,title:plan.title,ids:picked.map(source=>source.id),input:picked[0].sample?'sample':'custom'};
  selectInput(state.planContext.input);
  state.topic=plan.topic;
  state.unitCost='';state.impact='';
  state.district=priority[0].name;
  state.result=null;
  route(page);
}

function savedResearch() {
  return state.savedPlans.find(plan=>plan.id===state.researchId);
}

function researchSources(plan) {
  return sources().filter(source=>plan.sourceIds?.includes(source.id));
}

function investigatePair(plan, picked) {
  if (picked.length<2) return null;
  const pair=researchState(plan).pair;
  if (pair&&pair.leftId!==pair.rightId&&[pair.leftId,pair.rightId].every(id=>picked.some(source=>source.id===id))) return pair;
  const detected=inspectJoins(picked).find(join=>join.count>0);
  const [first,second]=picked;
  return detected??{leftId:first.id,rightId:second.id,a:sourceMapping(first).name,b:sourceMapping(second).name};
}

function pairEvidence(picked,pair) {
  if (!pair?.a||!pair.b) return null;
  const left=picked.find(source=>source.id===pair.leftId),right=picked.find(source=>source.id===pair.rightId);
  if (!left||!right||left===right||!canUseInline(left)||!canUseInline(right)) return null;
  if (!columns(left.rows).some(column=>column.key===pair.a)||!columns(right.rows).some(column=>column.key===pair.b)) return null;
  return joinEvidence(left,right,pair.a,pair.b);
}

function updateResearch(id,update) {
  const all=read('discovery-plans',state.savedPlans);
  const index=all.findIndex(plan=>plan.id===id);
  if (index<0) {toast('이 과제를 찾을 수 없습니다.');return false;}
  const next=all.map((plan,i)=>i===index?update(plan,researchState(plan)):plan);
  if (!write('discovery-plans',next)) return false;
  state.savedPlans=next;
  return true;
}

function saveDiscovered(plan) {
  const all=read('discovery-plans',state.savedPlans);
  const match=all.find(item=>item.title===plan.title&&item.how===plan.how&&
    JSON.stringify([...(item.sourceIds??[])].sort())===JSON.stringify([...plan.sourceIds].sort()));
  if (match) {state.savedPlans=all;return match;}
  const data=researchSources(plan).map(source=>source.name);
  const saved={...plan,data,id:crypto.randomUUID(),date:new Date().toISOString(),profileId:activeProfile()?.id,projectId:activeProject()?.id||null};
  const next=[saved,...all];
  if (!write('discovery-plans',next)) return null;
  state.savedPlans=next;
  return saved;
}

function researchData(plan,picked,pair,evidence) {
  const sourceOptions=(selected,items=picked)=>items.map(source=>`<option value="${escape(source.id)}" ${source.id===selected?'selected':''}>${escape(source.name)}${source.sample?' (시연)':''}</option>`).join('');
  const columnOptions=(id,selected)=>columns(picked.find(source=>source.id===id)?.rows??[]).filter(({key})=>key!=='__geometry').map(({key})=>`<option value="${escape(key)}" ${key===selected?'selected':''}>${escape(key)}</option>`).join('');
  const total=evidence?evidence.overlap+evidence.leftOnly+evidence.rightOnly:0;
  const widths=evidence?[evidence.overlap,evidence.leftOnly,evidence.rightOnly].map(value=>total?100*value/total:0):[];
  const missingSources=Math.max(0,(plan.sourceIds?.length??0)-picked.length);
  const available=sources().filter(source=>!plan.sourceIds?.includes(source.id));
  return `<div class="research-stack">
    ${section('연결한 자료',`<div class="research-content">
      ${picked.length?`<ul class="research-sources">${picked.map(source=>`<li><span class="tile blue">${icon('database',17)}</span><div><strong>${escape(source.name)}</strong><span>${escape(source.type)} · ${fmt(source.rows.length)}행</span></div>${source.sample?badge('시연 자료','orange'):badge('등록 자료','blue')}</li>`).join('')}</ul>`:empty('자료를 연결하면 조사에 사용할 데이터와 결합 기준을 확인할 수 있습니다.')}
      ${missingSources?`<p class="note">이 브라우저에서 찾을 수 없는 기존 자료 ${missingSources}개가 있습니다.</p>`:''}
      <form id="research-attach" class="research-inline"><label>등록된 자료 추가<select name="source" required><option value="">자료 선택</option>${sourceOptions('',available)}</select></label><button class="btn" ${available.length?'':'disabled'}>연결</button></form>
    </div>`,action('새 데이터 등록','research-register',{icon:'plus'}))}
    ${section('결합 검증',pair?`<form id="research-pair" class="form"><div class="form-grid">
      <label>왼쪽 자료<select name="leftId">${sourceOptions(pair.leftId)}</select></label>
      <label>오른쪽 자료<select name="rightId">${sourceOptions(pair.rightId)}</select></label>
      <label>왼쪽 결합 열<select name="a" required><option value="">열 선택</option>${columnOptions(pair.leftId,pair.a)}</select></label>
      <label>오른쪽 결합 열<select name="b" required><option value="">열 선택</option>${columnOptions(pair.rightId,pair.b)}</select></label>
    </div><div class="form-actions"><button class="btn primary">결합 확인</button></div></form>
    ${evidence?`<div class="research-content research-evidence">
      <div class="research-bar" role="img" aria-label="일치 ${evidence.overlap}개, 왼쪽만 ${evidence.leftOnly}개, 오른쪽만 ${evidence.rightOnly}개">${widths.map((width,i)=>`<span class="part-${i}" style="width:${width}%"></span>`).join('')}</div>
      <ul class="research-legend">${[['일치',evidence.overlap],['왼쪽만',evidence.leftOnly],['오른쪽만',evidence.rightOnly]].map(([label,count],i)=>`<li><i class="part-${i}"></i>${label} <b>${fmt(count)}개</b></li>`).join('')}</ul>
      <p class="note">고유 키 기준 · 빈 키 왼쪽 ${fmt(evidence.leftBlank)}행 / 오른쪽 ${fmt(evidence.rightBlank)}행</p>
      ${picked.find(source=>source.id===pair.leftId).sample!==picked.find(source=>source.id===pair.rightId).sample?`<p class="notice">시연 자료와 등록 자료의 결합은 비교 시연에 사용하세요.</p>`:''}
      ${evidence.duplicates?`<p class="notice">일치 키 중 ${fmt(evidence.duplicates)}개는 한쪽에 여러 행이 있습니다. 그대로 합치면 ${fmt(evidence.pairs)}행이 되므로 지역별 집계 단위를 확인하세요.</p>`:''}
      ${evidence.preview.length?`<details><summary>일치 키 예시 ${evidence.preview.length}개</summary><div class="table-wrap"><table><thead><tr><th>공통 키</th><th>왼쪽 행 수</th><th>오른쪽 행 수</th></tr></thead><tbody>${evidence.preview.map(item=>`<tr><td>${escape(item.key.slice(0,200))}</td><td>${fmt(item.leftCount)}</td><td>${fmt(item.rightCount)}</td></tr>`).join('')}</tbody></table></div></details>`:''}
    </div>`:''}`:empty('자료를 두 개 이상 연결하면 서로 다른 열을 지정하고 실제 일치 건수를 확인할 수 있습니다.'))}
  </div>`;
}

function researchTasks(research) {
  return `<div class="research-stack">
  ${section('조사 체크리스트',`<form id="research-tasks" class="form"><div class="research-task-list">${research.tasks.map(task=>`<article class="research-task">
    <label><input type="checkbox" name="done-${escape(task.id)}" ${task.done?'checked':''}> <strong>${escape(task.title)}</strong></label>
    ${task.detail?`<p>${escape(task.detail)}</p>`:''}
    <label>조사 결과 <span class="sr-only">${escape(task.title)}</span><textarea name="note-${escape(task.id)}" rows="2" maxlength="1000" placeholder="관찰한 값, 자료 출처, 확인 날짜 또는 현장 결과">${escape(task.note)}</textarea></label>
  </article>`).join('')}</div><div class="form-actions"><button class="btn primary">조사 기록 저장</button></div></form>`)}
  ${section('조사 항목 추가',`<form id="research-task-add" class="form"><label>확인할 내용<input name="title" maxlength="120" required></label><label>확인 방법<textarea name="detail" maxlength="350" rows="2"></textarea></label><div class="form-actions"><button class="btn" ${research.tasks.length>=30?'disabled':''}>항목 추가</button></div></form>`)}
  </div>`;
}

function solutionView(research) {
  const draft=research.draft;
  const draftBox=draft?`<div class="research-content">
    <dl class="details"><dt>대상 범위</dt><dd>${escape(draft.target)}</dd><dt>초기 조치 후보</dt><dd>${escape(draft.proposed)}</dd></dl>
    ${research.draftStale?'<p class="notice">이후에 조사 기록이나 자료가 바뀌었습니다. 초안을 다시 만들면 최신 내용이 반영됩니다.</p>':''}
    ${draft.evidence?`<p>결합 확인 당시 일치 키 ${fmt(draft.evidence.overlap)}개 · 중복 일치 키 ${fmt(draft.evidence.duplicates)}개</p>`:''}
    <h3>작성한 조사 근거</h3>${draft.confirmed.length?`<ul>${draft.confirmed.map(item=>`<li><strong>${escape(item.title)}</strong> · ${escape(item.note)}</li>`).join('')}</ul>`:'<p>완료로 표시하고 결과를 기록한 조사 항목이 여기에 나타납니다.</p>'}
    <h3>남은 확인 항목</h3>${draft.open.length?`<ul>${draft.open.map(value=>`<li>${escape(value)}</li>`).join('')}</ul>`:'<p>모든 조사 항목을 완료로 표시했습니다.</p>'}
  </div>`:empty('완료한 조사 기록과 선택한 결합 검증을 모아 첫 해결안의 초안을 작성합니다.');
  return `<div class="research-stack">
    ${section('조사 결과를 반영한 초안',draftBox,action(draft?'초안 다시 만들기':'초안 만들기','research-draft',{icon:'ai'}))}
    ${section('해결안과 비교 기준',`<form id="research-solution" class="form">
      <div class="form-grid">${Object.entries(solutionFields).map(([key,label])=>`<label>${label}<textarea name="${key}" rows="3" maxlength="1200">${escape(research.solution[key])}</textarea></label>`).join('')}</div>
      <p class="note">실행할 조치와 비교할 대안을 각각 기록하고, 어떤 수치가 어느 수준까지 바뀌면 진행할지 정하세요.</p>
      <div class="form-actions"><button class="btn primary">해결안 저장</button></div></form>`)}
  </div>`;
}

function verificationView(research) {
  const ready=Boolean(research.solution.proposal?.trim()&&research.solution.indicator?.trim()&&research.solution.criteria?.trim());
  return section('검증 기준과 검토 상태',`<div class="research-content">
    <dl class="details">${['proposal','alternative','indicator','criteria','constraints'].map(key=>`<dt>${solutionFields[key]}</dt><dd>${escape(research.solution[key]||'미작성')}</dd>`).join('')}</dl>
    <p class="note">${ready?'작성한 기준과 조사 기록을 검토한 뒤 상태를 표시하세요.':'해결안 설계에서 실행할 조치, 성과 지표, 판단 기준을 작성하면 검토 완료로 표시할 수 있습니다.'}</p>
    <div class="form-actions"><button type="button" class="btn ${research.checked?'':'primary'}" data-action="research-verify" ${ready?'':'disabled'}>${research.checked?'검토 중으로 변경':'검토 완료로 표시'}</button>
    ${action('조사 기록 내려받기','research-export',{icon:'download'})}</div></div>`);
}

function researchPage() {
  if (!state.researchId) return `${heading('과제 조사 워크스페이스','저장한 행정과제에서 데이터 근거, 조사 기록, 해결안을 이어서 검토하세요.',action('과제 발굴','go-discover',{icon:'search'}))}
    ${section('조사할 과제',state.savedPlans.length?`<div class="research-index">${state.savedPlans.map(plan=>{
      const research=researchState(plan);
      return `<a class="research-index-item" href="#research/${escape(plan.id)}"><strong>${escape(plan.title)}</strong><span>${escape(plan.output)}</span><span>${research.tasks.filter(task=>task.done).length}/${research.tasks.length}개 조사 완료${research.checked?' · 검토 완료':''}</span></a>`;
    }).join('')}</div>`:empty('과제 발굴에서 추천을 선택하면 이곳에 조사 페이지가 생깁니다.'))}`;
  const plan=savedResearch();
  if (!plan) return `${heading('과제 조사 워크스페이스','현재 브라우저에 있는 과제를 열 수 있습니다.',action('과제 목록','go-research'))}${section('조사 페이지',empty('이 과제를 찾을 수 없습니다.'))}`;
  const research=researchState(plan), picked=researchSources(plan), pair=investigatePair(plan,picked), evidence=pairEvidence(picked,pair);
  const statuses=stageStatus(plan,picked,evidence);
  const index=stages.findIndex(stage=>stage.id===state.researchStage);
  const pane=state.researchStage==='data'?researchData(plan,picked,pair,evidence):
    state.researchStage==='investigate'?researchTasks(research):
    state.researchStage==='solve'?solutionView(research):verificationView(research);
  const hasMap=priorityDistricts(picked,plan.topic).length>0;
  return `${heading(escape(plan.title),escape(plan.what),action('과제 목록','go-research')+action(state.dashboardPlanId===plan.id?'대시보드 보기':'대시보드에 표시','research-dashboard',{icon:'dashboard',primary:true})+action('조사 기록 내려받기','research-export',{icon:'download'}))}
    <div class="research-flow" aria-label="과제 조사 단계">${stages.map(({id,label,detail},i)=>`<button type="button" class="research-step" data-research-stage="${id}" aria-pressed="${index===i}">
      <span class="step-icon">${icon(statuses[i].complete?'check':['database','search','sim','report'][i],19)}</span><strong>${label}</strong><span class="step-detail">${detail}</span><span class="step-status">${statuses[i].text}</span>
    </button>`).join('')}</div>
    <div class="split research-split"><div>${pane}</div>
    <aside class="research-stack">${section('과제 개요',`<div class="research-content"><strong>현재 확인 가능 범위</strong><p>${escape(plan.scope)}</p><strong>만들 결과물</strong><p>${escape(plan.output)}</p><details><summary>육하원칙 보기</summary><dl class="details">${Object.entries(questions).map(([key,label])=>`<dt>${label}</dt><dd>${escape(plan[key])}</dd>`).join('')}</dl></details>
      ${hasMap?`<div class="form-actions">${action('지도 보기','research-map',{icon:'map'})}${action('시뮬레이션','research-sim',{icon:'sim'})}</div>`:''}
      </div>`)}</aside></div>`;
}

function budgetPlan(total,priority) {
  const presets={
    balanced:[30,25,25,20], welfare:[45,15,20,20], youth:[20,40,20,20], safety:[20,15,45,20]
  };
  const labels=['복지 및 돌봄','청년 주거·일자리','도시 안전·환경','생활 인프라'];
  return labels.map((label,index)=>({label,ratio:presets[priority][index],amount:Math.round(total*presets[priority][index]/100)}));
}

function budgetOptimization() {
  const view=state.optimization;
  return `${heading('예산 최적화','제한된 예산과 정책 방향을 기준으로 사업 분야별 우선 배분안을 비교하세요.')}
    ${projectContext()}<div class="split simulation-split">
    ${section('최적화 조건',`<form id="budget-optimize" class="form"><label>가용 행정 예산 (원)<input type="number" name="budget" min="1" max="1000000000000" step="1" value="${view.budget}" required></label>
      <label>정책 추진 방향<select name="priority"><option value="balanced" ${view.priority==='balanced'?'selected':''}>균형 발전 중심</option><option value="welfare" ${view.priority==='welfare'?'selected':''}>고령층 및 취약계층 복지 중심</option><option value="youth" ${view.priority==='youth'?'selected':''}>청년 인구 유입 중심</option><option value="safety" ${view.priority==='safety'?'selected':''}>도시 안전 및 환경 개선 중심</option></select></label>
      <p class="note">분야별 비율은 정책 방향을 설명하기 위한 초기 가정입니다. 실제 최적화에는 사업별 비용·수혜 인구·성과지표·법정 의무지출 자료가 필요합니다.</p><div class="form-actions"><button class="btn primary">${icon('sim',17)} 배분안 계산</button></div></form>`)}
    ${section('예산 배분 제안',view.result?`<div class="allocation-list">${view.result.map(item=>`<div><p><strong>${item.label}</strong><span>${fmt(item.amount)}원 · ${item.ratio}%</span></p><progress max="100" value="${item.ratio}"></progress></div>`).join('')}</div><p class="note allocation-note">제안 비율은 시연 규칙으로 계산한 의사결정 초안이며 AI 최적화 결과나 확정 예산안이 아닙니다.</p>`:empty('예산과 정책 방향을 선택해 배분안을 계산하세요.'))}
    </div>`;
}

function blindspotPage() {
  const list=dataset(sampleSources,'sample').map(row=>({
    ...row, gap:Math.round(((row.heat??0)*.42+(row.care??0)*.42+Math.max(0,3-(row.facilities??0))*8)*10)/10
  })).sort((a,b)=>b.gap-a.gap);
  return `${heading('행정 사각지대 탐지','공공서비스 수요에 비해 시설 접근성이 부족할 가능성이 높은 지역을 우선 검토하세요.',action('지역 AI 진단','go-geography',{icon:'map'}))}
    ${projectContext()}<div class="split map-split">
    ${section('사각지대 우선 검토 목록',`<div class="table-wrap"><table><thead><tr><th>순위</th><th>행정동</th><th>폭염 취약도</th><th>돌봄 공백도</th><th>시설 수</th><th>검토 점수</th></tr></thead><tbody>${list.map((row,index)=>`<tr><td>${index+1}</td><td>${escape(row.name)}</td><td>${fmt(row.heat)}점</td><td>${fmt(row.care)}점</td><td>${fmt(row.facilities)}곳</td><td><strong>${fmt(row.gap)}점</strong></td></tr>`).join('')}</tbody></table></div>`,badge('시연 규칙','orange'))}
    ${section('탐지 기준',`<div class="research-content"><strong>현재 시연 모델</strong><p>폭염 취약도 42% + 돌봄 공백도 42% + 시설 부족 보정값을 합산합니다.</p><strong>실제 적용에 필요한 자료</strong><ul><li>서비스별 시설 위치·수용량·운영시간</li><li>보행 및 대중교통 접근시간</li><li>연령·가구·소득 등 정책 수요 데이터</li><li>민원과 현장 점검 결과</li></ul><p class="note">점수는 공식 판정이 아니라 현장 확인 대상을 좁히는 시연값입니다.</p></div>`)}
    </div>`;
}

function comparisonPage() {
  const custom=state.sources.filter(source=>!source.sample);
  return `${heading('타 지자체 정책 분석','유사 지역의 정책 조건과 성과를 동일한 기준으로 비교해 적용 가능성을 검토하세요.',action('비교 데이터 등록','register',{icon:'plus'}))}
    ${projectContext()}<div class="split">
    ${section('비교 준비 상태',`<dl class="details"><dt>기준 지역</dt><dd>대구광역시 남구</dd><dt>비교 지역 자료</dt><dd>${custom.length?custom.length+'개 등록':'등록 전'}</dd><dt>필수 비교 항목</dt><dd>정책 대상 · 투입 예산 · 시행 기간 · 성과지표 · 지역 여건</dd><dt>비교 원칙</dt><dd>같은 기간과 단위로 표준화한 뒤 지역 규모 차이를 보정</dd></dl>`,custom.length?badge('자료 확인 필요','orange'):badge('데이터 필요','orange'))}
    ${section('정책 사례 비교',custom.length?`<div class="research-content"><p>등록한 자료의 지역명·정책명·예산·성과지표 열을 데이터 관리센터에서 매핑한 뒤 비교할 수 있습니다.</p><ul>${custom.slice(0,6).map(source=>`<li>${escape(source.name)} · ${escape(source.provider)} · ${source.rows.length}행</li>`).join('')}</ul><div class="form-actions"><a class="btn primary" href="#data">데이터 매핑 확인</a></div></div>`:empty('비교할 지자체의 정책 사업, 예산과 성과 데이터를 등록하면 성공·실패 조건을 같은 기준으로 비교할 수 있습니다.'))}
    </div>`;
}

function performancePage() {
  return `${heading('정책 성과 관리','정책 시행 이후 실제 성과를 예측값과 비교하고 다음 정책에 반영하세요.',action('정책 시뮬레이션','go-simulation',{icon:'sim'}))}
    ${projectContext()}${section('예측 대비 실제 성과',state.scenarios.length?`<div class="table-wrap"><table><thead><tr><th>대상</th><th>정책</th><th>기준 값</th><th>예측 결과</th><th>실제 성과</th><th>상태</th></tr></thead><tbody>${state.scenarios.map(item=>`<tr><td>${escape(item.district)}</td><td>${escape(item.label)}</td><td>${fmt(item.baseline)}${escape(item.baselineUnit)}</td><td>${fmt(item.after)}${escape(item.unit)}</td><td>성과 데이터 필요</td><td>${badge('측정 전','orange')}</td></tr>`).join('')}</tbody></table></div>`:empty('저장된 정책 시나리오가 없습니다. 정책 시뮬레이션 결과를 저장하면 성과 추적 기준선이 만들어집니다.'))}
    <div class="dashboard-bottom">${section('성과 측정 절차',`<ol class="project-flow"><li><span>01</span><div><strong>예측 기준선 저장</strong><p>대상 지역, 예산, 예상 효과와 가정을 기록</p></div></li><li><span>02</span><div><strong>시행 이후 데이터 연결</strong><p>동일 지표·공간·기간의 실제 측정값 등록</p></div></li><li><span>03</span><div><strong>오차와 원인 검토</strong><p>예측 대비 차이와 외부 요인을 분석해 다음 정책에 반영</p></div></li></ol>`)}</div>`;
}

function reports() {
  return `${heading('행정 보고서 생성','저장한 정책 시뮬레이션과 분석 결과를 행정 보고서로 정리하고 내보내세요.',action('PDF로 인쇄','print-report',{icon:'report'})+action('시뮬레이션 열기','go-simulation',{icon:'sim'}))}
  ${section('저장된 시나리오',state.scenarios.length?`<div class="table-wrap"><table><thead><tr><th>대상</th><th>정책</th><th>기준 자료</th><th>추정 비용</th><th>저장일</th><th>내보내기</th></tr></thead><tbody>${state.scenarios.map(item=>`<tr><td>${escape(item.district)}</td><td>${escape(item.label)}</td><td>${item.input==='sample'?'시연용 샘플':'등록 데이터'}</td><td>${fmt(item.spend)}원</td><td>${new Date(item.date).toLocaleDateString('ko-KR')}</td><td><button class="text-button" type="button" data-report="${item.id}">CSV</button></td></tr>`).join('')}</tbody></table></div>`:empty('정책 시뮬레이션에서 실행 결과를 저장하면 여기에 표시됩니다.'))}
  <div class="dashboard-bottom">${section('행정과제 검토 목록',state.savedPlans.length?`<div class="table-wrap"><table><thead><tr><th>과제명</th><th>만들 결과물</th><th>저장일</th><th>내보내기</th></tr></thead><tbody>${state.savedPlans.map(item=>`<tr><td><a class="text-button" href="#research/${escape(item.id)}">${escape(item.title)}</a></td><td>${escape(item.output)}</td><td>${new Date(item.date).toLocaleDateString('ko-KR')}</td><td><button type="button" class="text-button" data-discover-download="${escape(item.id)}">CSV</button></td></tr>`).join('')}</tbody></table></div>`:empty('추천 과제를 저장하면 여기에 표시됩니다.'))}</div>`;
}

function workspaceHome() {
  const profile=activeProfile(),items=projectsFor(state.workspace,profile.id);
  const recent=items.slice().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,4);
  return `${heading('어떤 문제를 해결하고 싶으신가요?','보유한 데이터에서 새로운 가능성을 발견해 보세요.',action('새 프로젝트','project-new',{primary:true,icon:'layers'})+action('데이터 추가','register',{icon:'database'}))}
    <section class="card workspace-prompt"><form id="workspace-prompt"><label for="workspace-question">목표, 연구 주제 또는 사업 아이디어</label><div class="prompt-row"><textarea id="workspace-question" name="question" rows="2" maxlength="1000" placeholder="해결하고 싶은 문제와 현재 상황을 설명해 주세요."></textarea><button class="btn primary">AI와 프로젝트 구체화</button></div></form></section>
    <div class="workspace-grid">${section('최근 진행 중인 프로젝트',recent.length?`<div class="workspace-project-grid">${recent.map(item=>`<a class="workspace-project-card" href="#${projectRoute(profile.id,item.id,'overview')}"><span>${badge(item.status==='active'?'진행 중':'계획 중',item.status==='active'?'teal':'blue')}</span><h3>${escape(item.title)}</h3><p>${escape(item.objective||item.description||'목표를 구체화해 보세요.')}</p><small>${item.sourceIds.length}개 데이터 연결 · ${new Date(item.updatedAt).toLocaleDateString('ko-KR')}</small></a>`).join('')}</div>`:empty('새 프로젝트를 만들면 목표, 데이터, 분석 기록을 독립적으로 관리할 수 있습니다.'))}
    ${section('AI가 발견할 수 있는 가능성',`<div class="insight-list"><article><strong>보유 데이터 연결</strong><p>${state.sources.length?`${state.sources.length}개 등록 자료의 공통 식별자와 활용 가능성을 점검할 수 있습니다.`:'데이터를 등록하면 구조, 결측값, 결합 키를 분석합니다.'}</p></article><article><strong>맞춤 추천</strong><p>${escape(profile.goal||'프로필 목표와 관심 분야를 설정하면 관련 프로젝트를 추천합니다.')}</p></article><article><strong>후속 분석</strong><p>새 데이터가 추가되면 기존 프로젝트와의 연관성과 재분석 필요 여부를 안내합니다.</p></article></div>`)}</div>`;
}

const deepJobs=new Set(),deepErrors=new Map();
const deepRead=p=>storage.readProject(p.id,'deep-analysis',{});
function deepSave(p,patch,label) {
  const old=deepRead(p),at=new Date().toISOString();
  return storage.writeProject(p.id,'deep-analysis',{...old,...patch,updatedAt:at,history:[...(old.history||[]),{at,label}]});
}
function refreshDeepReview(button,message) {
  const studio=$('.deep-studio');
  const opened=[...studio.querySelectorAll('details')].map(detail=>detail.open);
  const {action,key}=button.dataset;
  const top=button.getBoundingClientRect().top;
  render();
  const updated=$('.deep-studio');
  updated.querySelectorAll('details').forEach((detail,index)=>{detail.open=Boolean(opened[index]);});
  const focused=[...updated.querySelectorAll(`[data-action="${action}"]`)].find(candidate=>candidate.dataset.key===key);
  if(focused){
    focused.focus({preventScroll:true});
    window.scrollBy(0,focused.getBoundingClientRect().top-top);
  }
  toast(message);
}
function deepPage() {
  const project=activeProject();
  const evidence=studioEvidence();
  const model=isBudget()?readBudget():null;
  const budget=model?.programs.length?{sample:model.sample,lines:evaluateBudget(model).lines}:null;
  return deepView({project,budget,sources:scopedSources(),menu:projectMenu(project),evidence,stale:studioStaleCheck(evidence),
    deep:deepRead(project),error:deepErrors.get(project.id),needs:requirementsOf(project).map(n=>({...n,status:requirementStatus(n,scopedSources(),staleDataset)})),
    plan:storage.readProject(project.id,executionKey,null),href:projectHref,history:investigationRecords(project),
    messages:assistantMessages(assistantScope()),busy:deepJobs.has(project.id),ready:state.config.claudeReady});
}
function resultRanges(ref) {
  if(!ref.id.startsWith('analysis:')||!ref.rows?.length)return;
  const [headers,...rows]=ref.rows;
  return headers.flatMap((name,i)=>{
    const values=rows.map(row=>row[i]).filter(value=>typeof value==='number'&&Number.isFinite(value));
    return values.length?[{column:name,minimum:Math.min(...values),maximum:Math.max(...values),numericRows:values.length}]:[];
  }).slice(0,8);
}
function deepRefs(refs){return refs.map(({id,title,version,provenance})=>({id,title,version,provenance:(provenance||[]).map(({id,name,version})=>({id,name,version}))}));}
async function runAgentDiscovery(goal,withColumns=false) {
  if(catalogJob)return;
  const project=activeProject(),profile=activeProfile(),scope=storage;
  const referenced=catalogState.sourceId?scopedSources().filter(s=>s.id===catalogState.sourceId):scopedSources();
  const columns=withColumns?[...new Set(referenced.flatMap(datasetColumns))].slice(0,32):[];
  if(withColumns&&!columns.length){toast('먼저 분석에 사용할 자료를 연결하세요.');return;}
  const controller=new AbortController();
  catalogJob=controller;catalogState={goal,busy:true,agentBusy:true};render();
  const current=()=>catalogJob===controller&&!controller.signal.aborted&&scope===storage&&activeProject()?.id===project?.id&&activeProfile()?.id===profile?.id;
  try{
    const response=await fetch('/api/agent-discovery',{method:'POST',headers:{'content-type':'application/json',accept:'application/x-ndjson'},body:JSON.stringify({goal,columns}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(95000)])});
    let agent;
    if(response.headers.get('content-type')?.includes('application/x-ndjson')){
      let buffer='';
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
      try{for(;;){
        const {done,value}=await reader.read();if(done)break;
        buffer+=value;
        const lines=buffer.split('\n');buffer=lines.pop();
        for(const line of lines){
          const event=JSON.parse(line);
          if(event.result){if(event.status>=400)throw Error(event.result.error);agent=event.result;}
          const status=current()&&$('#agent-discovery [role=status]');
          if(status&&event.text)status.textContent=event.text;
        }
      }}finally{reader.releaseLock();}
    }else agent=await response.json();
    if(!current())return;
    if(!agent)throw Error('탐색 응답이 중단되었습니다. 다시 시도하세요.');
    if(!response.ok)throw Error(agent.error||'탐색 요청에 실패했습니다.');
    catalogState={goal,agent,records:agent.records,done:true};
    if(project){
      const dashboard=storage.readProject(project.id,'dashboard',{});
      storage.writeProject(project.id,'dashboard',{...dashboard,agentRuns:[...(dashboard.agentRuns||[]),agent].slice(-3)});
    }
  }catch(error){if(current())catalogState={goal,error:error.message};}
  finally{if(catalogJob===controller){catalogJob=null;if(!controller.signal.aborted)render();}}
}
async function deepGenerate() {
  const project=activeProject(),scope=assistantScope(),evidence=studioEvidence();
  if(!project||deepJobs.has(project.id)) return;
  const stale=studioStaleCheck(evidence),available=evidence.filter(r=>!stale(r)).slice(0,20);
  const profileId=activeProfile()?.id,account=auth.user?.id;
  deepJobs.add(project.id);deepErrors.delete(project.id);render();
  try {
    const refs=available.map(r=>({id:r.id,title:r.title,version:r.version,
      columns:r.id.startsWith('data:')?datasetColumns(scopedSources().find(s=>'data:'+s.id===r.id)||{}).slice(0,12):undefined,
      aggregates:resultRanges(r),metrics:r.metrics?.slice(0,4).map(({label,value,unit})=>({label,value,unit})),sample:r.provenance?.some(p=>scopedSources().some(s=>s.id===p.id&&s.sample))}));
    const joins=relationships(scopedSources()).map(j=>({left:j.left,right:j.right,key:j.a,matched:j.overlap,duplicates:j.duplicates}));
    const response=await fetch('/api/analyze',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:(project.objective||project.title).slice(0,1000),context:{task:'deep-proposal',refs,joins}})});
    const result=await response.json();if(!response.ok||!result.proposal) throw Error(result.error||'분석 응답을 확인할 수 없습니다.');
    if(assistantScope()!==scope||activeProject()?.id!==project.id||activeProfile()?.id!==profileId||auth.user?.id!==account)return;
    if(deepRefs(available).some(studioStaleCheck(studioEvidence())))throw Error('참조 자료가 변경되었습니다. 다시 분석하세요.');
    const p=result.proposal,old=deepRead(project);
    const items=rows=>rows.map(row=>({...row,id:crypto.randomUUID(),refs:deepRefs(evidence.filter(r=>row.refs.includes(r.id)))}));
    const saved=deepSave(project,{insight:p.insight,lastAI:new Date().toISOString(),requests:items(p.requests),
      hypotheses:[...(old.hypotheses||[]),...items(p.hypotheses).map(h=>({...h,status:'AI 제안 가설'}))],
      alternatives:[...(old.alternatives||[]),...items(p.alternatives).map(a=>({...a,method:a.description}))]},'AI 가설 및 대안 생성');
    if(!saved)throw Error('저장 공간을 확인하고 다시 시도해 주세요.');
    state.assistant.wallet=applyCreditUsage(state.assistant.wallet,result.usage||{});write('assistant-wallet',state.assistant.wallet);
  }catch(error){if(assistantScope()===scope&&activeProfile()?.id===profileId&&auth.user?.id===account)deepErrors.set(project.id,error.message);}
  finally{deepJobs.delete(project.id);if(assistantScope()===scope&&state.page==='deep-analysis')render();}
}
function projectOverview() {
  const project=activeProject(),profile=activeProfile(),linked=sources().filter(source=>project.sourceIds.includes(source.id));
  const tools=(project.reviewConfig?.problemDraft?action('심층 분석 및 과제 구체화','project-workflow'):'')+action('프로젝트 설정','project-settings')+action(project.favorite?'즐겨찾기 해제':'즐겨찾기','project-favorite')+action('이름 변경','project-rename')+
    action('AI 실행 계획','project-execution')+
    (profile.type==='personal'?'<button type="button" class="btn" data-storage-action="export-project">프로젝트 내보내기</button>':'');
  if (isBudget()) return heading('종합 대시보드',escape(project.title),tools)+budgetView('dashboard',readBudget(),project,linked,projectHref)+studioDashboard(project,linked);
  const analyses=storage.readProject(project.id,'analysis-results',{});
  const charts=workflowRefs(project).chart.slice(0,4).map(chart=>workCard(escape(chart.label),
    (needsRefresh({provenance:chart.provenance},linked)?'<p class="form-error">원본 갱신 필요</p>':'')+chartHtml(chart.series))).join('');
  const results=Object.entries(analyses).filter(([id,entry])=>entry.result&&projectMenu(project).some(m=>m.id===id));
  const widgets=storage.readProject(project.id,'dashboard',null)?.analysisWidgets;
  const preview=results.filter(([id])=>!Array.isArray(widgets)||widgets.includes(id)).map(([id,{result}])=>workCard(`<a href="${projectHref(id)}">${projectModules[id].label}</a>`,
    (needsRefresh(result,linked)?'<p class="form-error">원본 갱신 필요 · 저장된 결과를 표시합니다.</p>':'')+
    (result.scope?`<p>검토 입력 ${fmt(result.scope.inputRows)}행 · 결과 ${fmt(result.rows.length)}행</p>`:'')+
    workTable(result.headers,result.rows.slice(0,5).map(row=>row.map(value=>escape(typeof value==='number'?fmt(value):value??'—'))))+ `<p class="note">${escape(result.note)}</p>`)).join('');
  const widgetForm=results.length?workCard('분석 위젯',`<form id="analysis-widgets" class="form work-form"><div class="work-fields">${results.map(([id])=>
    `<label><input type="checkbox" name="widget" value="${escape(id)}" ${!Array.isArray(widgets)||widgets.includes(id)?'checked':''}>${escape(projectModules[id].label)}</label>`).join('')}</div><button class="btn">표시 위젯 저장</button></form>`):'';
  return `${heading(projectSection?'종합 대시보드':escape(project.title),escape(project.title+(project.objective?' · '+project.objective:'')),tools)}
    <section class="project-summary"><div><span>프로젝트 목표</span><strong>${escape(project.objective||'목표를 구체화해 주세요.')}</strong></div><div><span>현재 상태</span><strong>${escape(project.status==='active'?'진행 중':'계획 중')}</strong></div><div><span>연결 데이터</span><strong>${linked.length}개</strong></div><div><span>마지막 작업</span><strong>${new Date(project.updatedAt).toLocaleDateString('ko-KR')}</strong></div></section>
    ${projectReadiness(workflowNodes(project),requirementsOf(project),linked,staleDataset)}${studioDashboard(project,linked)}
    <div class="workspace-grid">${section('추천 다음 작업',`<ol class="project-flow"><li><span>01</span><div><strong>${linked.length?'데이터 구조와 품질 확인':'필요 데이터 정의 및 등록'}</strong><p>${linked.length?'실제 컬럼, 결측값과 결합 가능한 키를 확인합니다.':'프로젝트 목표를 측정할 데이터와 출처를 정리합니다.'}</p></div></li><li><span>02</span><div><strong>분석 워크플로우 발전</strong><p>가설, 분석, 검증, 결과물 단계를 프로젝트에 맞게 진행합니다.</p></div></li></ol>`,action('워크플로우 열기','project-workflow',{primary:true}))}
    ${section('연결된 데이터',linked.length?`<div class="project-source-list">${linked.map(source=>`<div><span class="tile teal">${icon('database',17)}</span><p><strong>${escape(source.name)}</strong><small>${source.sample?'시연 자료':'등록 데이터'} · v${source.version||1}</small></p></div>`).join('')}</div>`:empty('연결된 데이터가 없습니다. 데이터 보관함에서 자료를 등록하고 프로젝트에 연결하세요.'),action('데이터 보관함','project-data',{icon:'database'}))}</div>${widgetForm}${preview}${charts}`;
}

function studioDashboard(project,linked) {
  const saved=storage.readProject(project.id,'dashboard',{}),data=requirementsOf(project),reports=readReports();
  const progress=acquisitionOf(data,linked,staleDataset),quality=readinessOf(data,linked,staleDataset);
  const decision=readDecision(),final=decision.history.at(-1),search=saved.catalogSearch;
  const execution=storage.readProject(project.id,executionKey,{}),simulations=studioSimulations();
  const evidence=studioEvidence(),stale=studioStaleCheck(evidence),affected=evidence.filter(stale).length+
    reports.filter(report=>report.sections.some(section=>section.evidence.some(stale))).length;
  const nodes=workflowNodes(project);
  const next=nodes.find(node=>node.status!=='완료'&&!statusOfStep(node,nodes,data,linked,staleDataset).blocked);
  const widgets={
    data:['자료 확보 및 품질',`필수 ${progress.acquired}/${progress.required}개 확보 · ${quality.verified}개 검증`,'data'],
    catalog:['공식 데이터 검색',search?`${search.query} · ${search.count}개 · ${search.at.slice(0,10)}`:'데이터 화면에서 공식 제공처를 검색하세요.','data'],
    ai:['승인형 분석 실행',execution.runId?`완료 ${Object.values(execution.states||{}).filter(item=>item.status==='완료').length} / ${execution.plan?.steps?.length||0}단계`:'실행 계획을 승인하면 진행 상태가 표시됩니다.','workflow'],
    decision:['해결안 및 최종 선정',final?`${decision.alternatives.length}개 대안 · ${final.alternatives.find(item=>item.id===final.selected)?.title}`:`${decision.alternatives.length}개 대안 · 선정 대기`,'decision'],
    simulation:['시뮬레이션',simulations.length?`${simulations.length}개 저장 · ${simulations[0].title}`:'계산 후 시나리오를 저장하세요.','simulation'],
    reports:['보고서 진행',`${reports.length}개 보고서 · 저장 버전 ${reports.reduce((sum,item)=>sum+item.versions.length,0)}개`,'reports'],
    updates:['갱신 필요 근거',`${affected}개 저장 결과·보고서 초안 · 자료 ${data.filter(item=>requirementStatus(item,linked,staleDataset)==='갱신 필요').length}개`,'reports'],
    next:['다음 작업',next?.title||(nodes.length?'진행 및 선행 조건을 검토하세요.':'워크플로우 단계를 추가하세요.'),'workflow']
  };
  const modules=new Set(projectMenu(project).map(item=>item.id)),available=Object.entries(widgets).filter(([,item])=>modules.has(item[2]));
  const order=saved.studioWidgets||available.map(([id])=>id);
  const controls=`<details class="progress-options"><summary>위젯 선택 및 순서</summary><form id="studio-widgets" class="form work-form">
    <div class="work-fields">${available.map(([id,[title]])=>`<label>${escape(title)}<select name="${id}">
    ${[['','숨기기'],...available.map((_,index)=>[index+1,String(index+1)])].map(([value,label])=>
      `<option value="${value}" ${(order.includes(id)?order.indexOf(id)+1:'')===value?'selected':''}>${label}</option>`).join('')}</select></label>`).join('')}</div>
    <button class="btn">위젯 저장</button></form></details>`;
  const glyphs={data:'database',catalog:'search',ai:'ai',decision:'check',simulation:'sim',reports:'report',updates:'link',next:'layers'};
  const tiles=order.filter(id=>Object.hasOwn(widgets,id)&&modules.has(widgets[id][2])).map(id=>{
    const [title,detail,section]=widgets[id];
    return `<li><a class="progress-widget" href="${projectHref(section)}">
      <span class="progress-widget-heading"><span class="progress-widget-icon">${icon(glyphs[id],17)}</span>
        <strong>${escape(title)}</strong>${icon('chevron',14)}</span>
      <span class="progress-widget-detail">${escape(detail)}</span>
    </a></li>`;
  }).join('');
  return `<section class="card work-card project-progress"><h2>프로젝트 진행 현황</h2>${controls}
    ${tiles?`<ul class="progress-widgets">${tiles}</ul>`:'<p class="note">위젯 선택 및 순서에서 표시할 항목을 선택하세요.</p>'}</section>`;
}

function workflowNodes(project) {
  const investigation=investigationStages(project.reviewConfig?.problemDraft);
  if(Array.isArray(project.moduleConfig?.templateStages)) {
    return storage.readProject(project.id,'workflow',[...investigation,...project.moduleConfig.templateStages.map((step,i)=>({...step,id:'node-'+(i+1),status:'시작 전'}))]);
  }
  const steps=projectTemplates[project.workflowTemplateId||project.projectType]?.steps||[];
  return storage.readProject(project.id,'workflow',[...investigation,...steps.map((section,index)=>({id:'node-'+(index+1),section,title:projectModules[section].label,status:'시작 전'}))]);
}

function workflowRefs(project) {
  const linked=sources().filter(source=>project.sourceIds.includes(source.id));
  const analysis=storage.readProject(project.id,'analysis-results',{});
  const execution=storage.readProject(project.id,executionKey,{});
  const runs=[execution,...(execution.history||[])];
  return {modules:projectMenu(project).map(item=>item.id),
    dataset:linked.map(source=>({id:source.id,label:source.name})),
    analysis:Object.entries(analysis).filter(([,entry])=>entry.result).map(([id])=>({id,label:projectModules[id]?.label||id})),
    chart:runs.flatMap(run=>Object.entries(run.states||{}).filter(([,entry])=>entry.data?.series).map(([id,entry])=>({
      id:run.runId+':'+id,label:run.plan?.steps?.find(step=>step.id===id)?.title||id,series:entry.data.series,provenance:entry.provenance}))),
    assistant:assistantMessages('project:'+project.id).filter(item=>item.role==='assistant').map(item=>({id:item.at,label:item.at,text:item.text})),
    file:(cloudSync?.view().heads||[]).filter(item=>!item.deleted&&(
      project.cloudFileKeys?.includes(item.key)||item.key.startsWith('profiles/'+project.profileId+'/projects/'+project.id+'/')))
      .map(item=>({id:item.key,label:item.name}))};
}

function openStage(id,editing) {
  const project=activeProject(),node=project&&workflowNodes(project).find(item=>item.id===id);
  if(!node) return;
  activeStage=id;
  const dialog=$('#dialog');
  dialog.innerHTML=stageDocument(node,workflowRefs(project),projectHref,editing);
  if(!dialog.open) dialog.showModal();
}

function changeStageBlocks(operation,entry) {
  const project=activeProject(),nodes=project&&workflowNodes(project);
  const node=nodes?.find(item=>item.id===activeStage);
  if(!node) return;
  const updated=editBlocks(node.blocks||[],operation,entry);
  if(storage.writeProject(project.id,'workflow',nodes.map(item=>item===node?{...item,blocks:updated}:item))) {
    openStage(node.id);render();
  }
}

function openRequirement(id='',candidate=null) {
  const project=activeProject();
  if(!project) {toast('프로젝트를 먼저 열어 주세요.');return;}
  const item=id?requirementsOf(project).find(entry=>entry.id===id):null;
  if(id&&!item) return;
  requirementCatalog=candidate?{project:project.id,id:candidate.id,title:candidate.title,detail:candidate.detail,checkedAt:candidate.checkedAt}:null;
  const dialog=$('#dialog');
  dialog.innerHTML=requirementForm(item||(candidate?{name:candidate.title,source:candidate.detail,
    status:'후보 발견',region:candidate.region,period:candidate.coverage,unit:candidate.unit}:{status:'미확보'}),scopedSources());
  if(!dialog.open) dialog.showModal();
}

function openProjectExecution(question='') {
  const project=activeProject();
  if(!project) return;
  if(!state.config.claudeReady&&!storage.readProject(project.id,executionKey,null)) {
    toast('AI 실행 계획을 만들려면 Claude 설정을 확인하세요.');return;
  }
  const owner=storage,guard=()=>owner===storage&&activeProject()?.id===project.id;
  const usable=()=>projectToolSources(scopedSources()).filter(source=>!staleDataset(source));
  const signature=()=>JSON.stringify(usable().map(item=>[item.id,item.version||1,item.dataset?.originalVersion||item.cloudRef?.sha256]));
  const fingerprint=signature(),sections=projectMenu(project).map(item=>item.id),controllerContext={
    sources:usable(),sections,access:dataAccess(sources()),worker:runTabularTask,
    stillAllowed:()=>guard()&&fingerprint===signature()&&projectMenu(activeProject()).map(item=>item.id).join()===sections.join()
  };
  const saved=owner.readProject(project.id,executionKey,null),dialog=$('#dialog');
  executionOpen=true;
  openExecutionDialog(dialog,{question,context:controllerContext,project,saved:saved?.fingerprint===fingerprint?saved:null,
    save:record=>{
      if(!guard()) return;
      const {history=[],...latest}=owner.readProject(project.id,executionKey,{});
      const archive=latest.runId&&latest.runId!==record.runId?[latest,...history]:history;
      if(!owner.writeProject(project.id,executionKey,{...record,fingerprint,history:archive})) throw new Error('분석 이력을 저장할 공간이 부족합니다.');
    },applySteps:plan=>{
      if(!controllerContext.stillAllowed()) throw new Error('프로젝트가 변경되었습니다.');
      if(!confirm('검토 중인 계획을 현재 프로젝트의 업무 단계로 추가할까요?')) throw new Error('업무 단계 추가를 취소했습니다.');
      const steps=validateProjectPlan(plan,controllerContext).steps,ids=new Map(steps.map(step=>[step.id,crypto.randomUUID()]));
      const nodes=workflowNodes(project);
      if(nodes.length+steps.length>50) throw new Error('업무 단계는 최대 50개입니다.');
      if(!owner.writeProject(project.id,'workflow',[...nodes,...steps.map(step=>({id:ids.get(step.id),title:step.title,
        status:'시작 전',description:plan.purpose,dependsOn:step.dependsOn.map(id=>ids.get(id)),
        plannedTool:step.tool,output:'실행 결과와 검증 근거',validation:'계획의 입력 자료와 조건을 확인',
        blocks:[{id:crypto.randomUUID(),type:'text',text:JSON.stringify(step.args,null,2)},
          ...(step.datasetId?[{id:crypto.randomUUID(),type:'dataset',ref:step.datasetId}]:[])]}))]))
        throw new Error('업무 단계를 저장할 수 없습니다.');
    },registerUsage:usage=>{state.assistant.wallet=applyCreditUsage(state.assistant.wallet,usage);write('assistant-wallet',state.assistant.wallet);},
    onClose:()=>{executionOpen=false;if(guard()) render();}});
}

const investigationJobs=new Set();
function investigationRecords(project) {return storage.readProject(project.id,'investigation-reviews',[]);}

async function saveInvestigation(form,mode) {
  const project=activeProject(),fields=new FormData(form);
  if(!project||project.id!==form.dataset.project) return;
  const topic=fields.get('topic'),text=String(fields.get('text')||'').trim();
  if(!reviewTopics.includes(topic)||!text) return toast('검토 내용과 주제를 입력하세요.');
  const selected=new Set(fields.getAll('evidence')),catalog=studioEvidence(),stale=studioStaleCheck(catalog);
  const evidence=catalog.filter(ref=>selected.has(ref.id));
  if(evidence.length!==selected.size) return toast('근거 목록이 변경되었습니다. 다시 선택하세요.');
  const entry={id:crypto.randomUUID(),at:new Date().toISOString(),actor:auth.user?.name||activeProfile()?.name||'담당자',topic,text,evidence};
  const ask=mode==='ai';
  if(ask&&investigationJobs.has(project.id)) return;
  const button=form.querySelector('[value="ai"]');
  try {
    if(ask) {
      investigationJobs.add(project.id);button.disabled=true;button.textContent='AI 검토 중…';
      const history=investigationRecords(project).slice(-6).flatMap(r=>[{role:'user',text:r.text},...(r.answer?[{role:'assistant',text:r.answer.slice(-1000)}]:[])]);
      const context={task:'investigation',topic,project:aiProjectContext(project),history,
        draft:project.reviewConfig?.problemDraft,requirements:requirementsOf(project).map(({name,status})=>({name,status})),
        workflow:workflowNodes(project).map(({title,status})=>({title,status})),
        datasets:scopedSources().map(s=>({name:s.name,version:s.version||1,columns:datasetColumns(s).slice(0,20),sample:!!s.sample})),
        evidence:evidence.map(ref=>({title:ref.title,version:ref.version,stale:stale(ref),lines:ref.lines,rows:ref.rows?.slice(0,6)}))};
      const response=await fetch('/api/analyze',{method:'POST',headers:{'content-type':'application/json'},body:chatPayload(text,context)});
      const result=await response.json();
      if(!response.ok||!result.answer) throw Error(result.error||'AI 검토에 실패했습니다. 다시 시도하세요.');
      entry.answer=result.answer;
      entry.model=result.model;
      state.assistant.wallet=applyCreditUsage(state.assistant.wallet,result.usage||{});write('assistant-wallet',state.assistant.wallet);
    }
    if(!state.workspace.projects.some(p=>p.id===project.id)) return;
    if(storage.writeProject(project.id,'investigation-reviews',[...investigationRecords(project),entry])&&activeProject()?.id===project.id) {
      if(ask) investigationJobs.delete(project.id);
      render();
    }
  } catch(error) {toast(error.message);}
  finally {if(ask){investigationJobs.delete(project.id);button.disabled=false;button.textContent='AI와 검토';}}
}

function projectWorkflow() {
  const project=activeProject();
  const nodes=workflowNodes(project);
  const evidence=studioEvidence();
  const href=section=>`#${projectRoute(activeProfile().id,project.id,section)}`;
  const tools=[
    ['data','database','프로젝트 데이터','연결 자료의 구조와 품질을 확인합니다.','data'],
    ['geography','map','지도 분석','행정동별 지표와 우선 검토 지역을 살펴봅니다.','map'],
    ['simulation','sim','정책 시뮬레이션','정책 시행 전 효과와 비용을 비교합니다.','simulation'],
    ['budget','chart','예산 최적화','한정된 예산의 배분 대안을 계산합니다.','budget'],
    ['reports','report','보고서','분석과 시나리오 결과를 정리합니다.','reports']
  ].filter(([,,,,module])=>project.enabledModules.includes(module));
  return `${heading('업무 진행 및 검토',escape(project.title)+' · 완료 '+nodes.filter(node=>node.status==='완료').length+' / '+nodes.length,
    action('검토 이력 내보내기','project-docx')+action('AI 실행 계획','project-execution')+action('단계 추가','workflow-add',{primary:true}))}
    ${projectContext()}
    <nav class="workflow-tool-grid" aria-label="프로젝트 분석 기능">${tools.map(([section,glyph,title,detail])=>`<a class="workflow-tool" href="${href(section)}"><span class="tile blue">${icon(glyph,19)}</span><span><strong>${title}</strong><small>${detail}</small></span>${icon('chevron',15)}</a>`).join('')}</nav>
    ${(project.reviewConfig?.problemDrafts||[]).filter(draft=>draft.sourceRefs?.length).map(draft=>workCard('발굴 당시의 자료 · '+escape(draft.title),
      workTable(['자료','제공처','버전','현재 연결'],draft.sourceRefs.map(ref=>[escape(ref.name)+(ref.sample?' · 시연 자료':''),escape(ref.provider),escape(ref.version),
        project.sourceIds.includes(ref.id)?'프로젝트 연결':'원 작업공간 참조']))+
      (state.workspace.profiles.some(p=>p.id===draft.profileId&&canOpen(p))?`<a class="btn" href="#${escape(workspaceRoute(draft.profileId,'data'))}">원 작업공간 데이터 보관함 열기</a>`:''))).join('')}
    ${project.enabledModules.includes('map')?`<section class="workflow-map-block"><div class="card-head workflow-map-head"><div><h2>프로젝트 지도</h2><p>이 프로젝트에 연결된 데이터만 사용해 지표와 우선지역을 표시합니다.</p></div><a class="btn" href="${href('geography')}">${icon('map',17)} 지도 분석 전체 열기</a></div>${mapping()}</section>`:''}
    ${workflowWorkspace(nodes,{view:workflowView,requirements:requirementsOf(project),sources:scopedSources(),stale:staleDataset,href,refs:workflowRefs(project)})}
    ${investigationPanel(project,investigationRecords(project),evidence,studioStaleCheck(evidence),state.config.claudeReady,investigationJobs.has(project.id))}`;
}

function workflowEditor(id) {
  const nodes=workflowNodes(activeProject()),node=nodes.find(item=>item.id===id)||{};
  const dialog=$('#dialog');
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">업무 단계 편집</h2>${action('닫기','close')}</div><form class="form" id="workflow-edit-form" data-key="${escape(node.id||'')}">
    <label>단계 이름<input name="title" required value="${escape(node.title)}" maxlength="120"></label><label>업무 목적<textarea name="description">${escape(node.description)}</textarea></label>
    <label>담당자 메모<textarea name="note">${escape(node.note)}</textarea></label><label>체크리스트 (한 줄씩)<textarea name="checklist">${escape(node.checklist)}</textarea></label>
    <label>관련 근거 / 사업 / 분석<textarea name="references">${escape(node.references)}</textarea></label>
    <label>진행 상태<select name="status">${workflowStates.map(s=>`<option ${node.status===s?'selected':''}>${s}</option>`).join('')}</select></label>
    <label>예상 산출물<input name="output" maxlength="160" value="${escape(node.output)}"></label><label>검증 기준<input name="validation" maxlength="240" value="${escape(node.validation)}"></label>
    ${requirementsOf(activeProject()).length?`<fieldset><legend>이 단계에 필요한 데이터</legend>${requirementsOf(activeProject()).map(item=>`<label><input type="checkbox" name="requirement" value="${escape(item.id)}" ${node.requirementIds?.includes(item.id)?'checked':''}> ${escape(item.name)}</label>`).join('')}</fieldset>`:''}
    ${nodes.some(n=>n.id!==id)?`<fieldset><legend>선행 단계</legend>${nodes.filter(n=>n.id!==id).map(n=>`<label><input type="checkbox" name="dependsOn" value="${escape(n.id)}" ${predecessorIds(node).includes(n.id)?'checked':''}> ${escape(n.title)}</label>`).join('')}</fieldset>`:''}
    <label>표시 순서<input type="number" name="position" min="1" max="${nodes.length+(node.id?0:1)}" value="${node.id?nodes.indexOf(node)+1:nodes.length+1}" required></label>
    <div class="form-actions">${node.id?`<button type="button" class="btn" data-workflow-delete="${escape(node.id)}">단계 삭제</button>`:''}<button class="btn primary">단계 저장</button></div></form>`;
  dialog.showModal();
}

function personalProjectLinks() {
  return state.workspace.projects.filter(p=>!p.archived&&state.workspace.profiles.some(x=>x.id===p.profileId&&x.type==='personal'&&canOpen(x)))
    .map(p=>({...p,href:'#'+projectRoute(p.profileId,p.id,'dashboard')}));
}

function specialistView() {
  const project=activeProject(), section=projectSection, linked=scopedSources();
  const title=projectModules[section]?.label||'예산 최적화';
  if (analysisSections.has(section)) {
    const record=analysisDraft||analysisRecord();
    const stale=needsRefresh(record?.result,linked);
    return heading(title,escape(project.title))+(stale?'<p class="notice">연결한 데이터가 변경되었습니다. 최신 자료로 다시 분석해 주세요.</p>':'')+analysisView(section,linked,record);
  }
  return heading(title,escape(project.title))+budgetView(section,readBudget(),project,linked,projectHref)+(section==='regional-impact'?workCard('배정 예산 지도','<div id="regional-budget-map" class="map"></div><p class="note">지역별 배정액은 표에서 확인하세요. 지도는 등록 좌표가 있는 사업만 표시합니다.</p>'):'');
}

function projectReports() {
  const project=activeProject();
  const analyses=storage.readProject(project.id,'analysis-results',{});
  const execution=storage.readProject(project.id,executionKey,{});
  const graph=projectLineage({sources:scopedSources(),analyses,executions:[execution,...(execution.history||[])],stale:staleDataset});
  const evidence=studioEvidence(),stale=studioStaleCheck(evidence);
  const reports=readReports(),decision=readDecision(),linked=scopedSources();
  const studioNodes=[
    ...requirementsOf(project).map(item=>({label:item.name,kind:'데이터 요구사항',status:requirementStatus(item,linked,staleDataset),
      parents:linked.filter(source=>source.id===item.datasetId).map(source=>source.name),section:'data'})),
    ...studioSimulations().map(item=>({label:item.title,kind:'시뮬레이션',status:stale(item)?'갱신 필요':'저장',
      parents:item.provenance?.map(ref=>ref.name).filter(Boolean)||[],section:item.id.startsWith('budget:')?'scenarios':'simulation'})),
    ...decision.alternatives.map(item=>({label:item.title,kind:'해결안',status:[...item.evidenceRefs,...item.simulationRefs].some(stale)?'갱신 필요':'저장',
      parents:[...item.evidenceRefs,...item.simulationRefs].map(ref=>ref.title),section:'decision'})),
    ...evidence.filter(item=>item.id.startsWith('decision:')).map(item=>({label:item.title,kind:'의사결정',status:stale(item)?'갱신 필요':'선정',
      parents:decision.history.find(entry=>'decision:'+entry.id===item.id)?.alternatives.map(entry=>entry.title)||[],section:'decision'})),
    ...reports.flatMap(report=>report.versions.map(version=>({label:version.title+' v'+version.version,kind:'보고서',
      status:version.sections.some(section=>section.evidence.some(stale))?'갱신 필요':'버전 저장',at:version.at,
      parents:[...new Set(version.sections.flatMap(section=>section.evidence.map(ref=>ref.title)))],section:'reports'})))
  ];
  const allowed=new Set(projectMenu(project).map(item=>item.id));
  return heading('보고서 스튜디오',escape(project.title),action('기본 Word 보고서 받기','project-docx'))+
    (isBudget()?budgetView('reports',readBudget(),project,scopedSources(),projectHref):'')+
    reportStudioView(reports,{selected:reportSelected,editing:reportEditor,evidence,stale,
      canDrive:ownedProfile()&&cloudSync?.view().connection?.connected,aiReady:state.config.claudeReady})+
    lineagePanel([...graph,...studioNodes],section=>allowed.has(section)?projectHref(section):'');
}

const readDecision=()=>storage.readProject(activeProject().id,'decision-studio',{criteria:[],alternatives:[],history:[]});
const readReports=()=>storage.readProject(activeProject().id,'report-studio',[]);

function studioSimulations() {
  const metrics=rows=>rows.map(([id,label,unit,value])=>({id,label,unit,value}));
  const policy=(state.studio.scenarios||[]).filter(entry=>entry.result).map(({id,name,type,result,variables,targetEvidence,date})=>({
    id:'policy:'+id,title:name,version:date,provenance:targetEvidence?.provenance||[],
    lines:['가정 기반 시뮬레이션',policyModules[type]?.label,result.method,'계산 시점 '+result.calculatedAt].filter(Boolean),
    metrics:metrics([['cost','예상 사업비','원',result.total],['budget','가용 예산','원',variables.budget],
      ['target','정책 대상',policyModules[type]?.fields.find(field=>field[0]==='target')?.[2],variables.target],
      ['capacity',policyModules[type]?.beneficiaryLabel||'예상 공급량',policyModules[type]?.fields.find(field=>field[0]==='capacity')?.[2],result.beneficiaries]]),
    rows:[['지표','값'],['가용 예산 (원)',variables.budget],['예상 사업비 (원)',result.total],
      [policyModules[type]?.fields.find(field=>field[0]==='target')?.[1]||'정책 대상',variables.target],
      [policyModules[type]?.beneficiaryLabel||'예상 공급량',result.beneficiaries],['잔여 예산 (원)',result.remaining],
      ...Object.entries(variables).map(([key,value])=>[policyModules[type]?.fields.find(field=>field[0]===key)?.[1]||key,value])]
  }));
  if(!isBudget()) return policy;
  const budget=readBudget();
  const program=budget.programSimulation;
  const programRef=program?[{
    id:'program:'+program.id,title:program.name+' · 사업 시뮬레이션',version:program.at||JSON.stringify([program.revision,program.settings,program.amount]),
    isStale:program.revision!==budget.revision,
    lines:[budget.sample?'가상 시연 자료':'사용자 등록 자료','가정 기반 시뮬레이션 · 예산 모형 v'+program.revision,
      '검토 조건 '+JSON.stringify(program.settings)],metrics:metrics([['cost','예상 사업비','원',program.result.total],['budget','배정 예산','원',program.amount]]),
    rows:[['지표','기준','변경'],['총사업비 (원)',program.base.total,program.result.total],
      ['설치비 (원)',program.base.installation,program.result.installation],['기간 운영비 (원)',program.base.operations,program.result.operations],
      ['사업량',program.base.units,program.result.units],['예상 수혜',program.base.beneficiaries,program.result.beneficiaries]]
  }]:[];
  return [...policy,...programRef,...budget.scenarios.map(({id,name,year,revision,at,result})=>({
    id:'budget:'+id,title:name,version:at,lines:[year+'년 · 예산 모형 v'+revision,budget.sample?'가상 시연 자료':'사용자 등록 자료','계산 시점 '+at],
    metrics:metrics([['cost','배정 사업비','원',result.allocated],['budget','가용 예산','원',result.available]]),
    rows:[['지표','값'],['가용 예산 (원)',result.available],['배분 (원)',result.allocated],['미배분 (원)',result.remaining],
      ['계획 수용 정원 합계',result.lines.reduce((sum,line)=>sum+(line.capacity||0),0)],['제약 위반 건수',result.violations.length],...result.violations.map(value=>['제약',value])]
  }))];
}

function studioEvidence({includeDecision=true,includeSimulations=true}={}) {
  const project=activeProject(),analyses=storage.readProject(project.id,'analysis-results',{});
  const execution=storage.readProject(project.id,executionKey,{});
  const data=scopedSources().filter(source=>!legacyPreview(source)).map(source=>({id:'data:'+source.id,title:source.name,
    version:source.version||1,provenance:[{id:source.id,name:source.name,version:source.version||1,rowCount:datasetRowCount(source)}],
    lines:[source.provider,source.sample?'가상 시연 자료':'사용자 등록 자료',source.provenance?.officialDetail].filter(Boolean)}));
  const analysis=Object.entries(analyses).filter(([,entry])=>entry.result).map(([id,{result,at,mapping,options}])=>({
    id:'analysis:'+id,mapping,title:projectModules[id]?.label||id,version:at,provenance:result.provenance||[],
    lines:[result.note,'계산 시점 '+at,result.scope?.inputRows==null?'':'분석 입력 '+result.scope.inputRows+'행',
      result.rows.length>100?'표 출력 100 / '+result.rows.length+'개 결과행':'',mapping?'열 매핑 '+JSON.stringify(mapping):'',
      options?'분석 조건 '+JSON.stringify(options):''].filter(Boolean),
    rows:[result.headers,...result.rows.slice(0,100)]
  }));
  const charts=workflowRefs(project).chart.map(ref=>({id:'chart:'+ref.id,title:ref.label,version:ref.id,provenance:ref.provenance||[],
    rows:[['차트 항목','값'],...ref.series.map(item=>[item.label,item.value])]}));
  const toolResults=[execution,...(execution.history||[])].flatMap(run=>Object.entries(run.states||{}).filter(([,item])=>item.data&&!item.data.series)
    .map(([id,item])=>{
      const step=run.plan?.steps?.find(entry=>entry.id===id);
      return {id:'run:'+run.runId+':'+id,title:step?.title||id,version:run.runId,provenance:item.provenance||[],
        lines:[step?'실행 조건 '+JSON.stringify(step.params||step.args||{}):'',JSON.stringify(item.data).slice(0,4000)].filter(Boolean)};
    }));
  const decisions=includeDecision?readDecision().history.map(item=>{
    const selected=item.alternatives.find(entry=>entry.id===item.selected);
    return {id:'decision:'+item.id,title:'최종 대안 · '+selected?.title,version:item.id,
      provenance:item.alternatives.flatMap(entry=>[...entry.evidenceRefs,...entry.simulationRefs].flatMap(ref=>ref.provenance||[])),
      dependencies:item.alternatives.flatMap(entry=>[...entry.evidenceRefs,...entry.simulationRefs].map(ref=>({id:ref.id,version:ref.version}))),
      lines:[item.reason,'선정 시점 '+item.at,...item.criteria.map(c=>c.name+' · '+c.direction+' · 가중치 '+c.weight+'%'+(c.target==null?'':' · 목표 '+c.target))],
      rows:[['대안','종합점수',...item.criteria.map(c=>c.name+(c.unit?' ('+c.unit+')':''))],...item.rows.map(row=>[row.title,row.score??'평가 불가',...row.values])]};
  }):[];
  return [...analysis,...charts,...toolResults,...(includeSimulations?studioSimulations():[]),...decisions,...data];
}

function studioStaleCheck(evidence) {
  const byId=new Map(evidence.map(ref=>[ref.id,ref])),linked=scopedSources();
  return ref=>needsRefresh(ref,linked)||!byId.has(ref.id)||byId.get(ref.id).isStale||byId.get(ref.id).version!==ref.version||
    Boolean(ref.dependencies?.some(dep=>!byId.has(dep.id)||byId.get(dep.id).isStale||byId.get(dep.id).version!==dep.version));
}

function projectDecision() {
  const evidence=studioEvidence({includeDecision:false,includeSimulations:false}),simulations=studioSimulations();
  const stale=studioStaleCheck([...evidence,...simulations]);
  return heading('해결안 및 의사결정',escape(activeProject().title))+
    decisionView(readDecision(),{project:activeProject(),editing:decisionEditor,simulations,
      evidence,sensitivity:decisionSensitivity,
      stale:item=>[...item.evidenceRefs,...item.simulationRefs].some(stale),aiReady:state.config.claudeReady});
}

function handleStudioClick(item) {
  const command=item.dataset.studioAction,id=item.dataset.key,project=activeProject();
  if(!project) return;
  try {
    if(state.page==='decision') {
      const saved=readDecision();
      if(command==='decision-ai') {
        state.assistant.open=true;renderFloatingAssistant();
        const field=$('#floating-assistant textarea');
        if(!field) {toast('마이페이지에서 AI Chat을 켜 주세요.');return;}
        field.value='프로젝트 목표에 맞는 해결안과 평가 기준, 제약 및 검증할 위험을 제안해 주세요. 출처 없는 수치는 입력하지 말아 주세요.';
        field.focus();return;
      }
      const [type,operation]=command.split('-');
      if(operation==='edit') decisionEditor={type,id};
      if(operation==='delete'&&confirm(type==='criterion'?'이 평가 기준을 삭제할까요?':'이 대안을 삭제할까요?')) {
        const key=type==='criterion'?'criteria':'alternatives';
        saved[key]=saved[key].filter(entry=>entry.id!==id);
        if(!storage.writeProject(project.id,'decision-studio',saved)) return;
        decisionEditor=null;
      }
      render();return;
    }
    if(state.page!=='reports') return;
    const reports=readReports(),report=reports.find(value=>value.id===reportSelected)||reports.at(-1);
    if(command==='report-open') {reportSelected=id;reportEditor=null;render();return;}
    if(!report) return;
    if(command==='report-section') {reportEditor=id;render();return;}
    if(command==='report-ai') {
      const section=report.sections.find(entry=>entry.id===id);
      if(!section) return;
      state.assistant.open=true;renderFloatingAssistant();
      const field=$('#floating-assistant textarea');
      if(!field) {toast('마이페이지에서 AI Chat을 켜 주세요.');return;}
      field.value='보고서의 「'+section.title+'」 섹션 초안을 제안해 주세요. 확인된 근거와 검증할 가정을 구분하고, 검증되지 않은 수치를 만들지 말아 주세요.';
      field.focus();return;
    }
    if(command==='report-ai-copy') {
      const form=$('#studio-report-section');
      const latest=assistantMessages('project:'+project.id).findLast(message=>message.role==='assistant');
      if(!latest?.text||!form||form.dataset.key!==id) {toast('먼저 이 프로젝트의 AI Chat에서 본문 초안을 요청하세요.');return;}
      if(form.elements.body.value.trim()&&!confirm('편집 중인 본문에 AI 답변을 추가할까요?')) return;
      form.elements.body.value=[form.elements.body.value.trim(),latest.text].filter(Boolean).join('\n\n').slice(0,12000);
      reportAiMarker={section:id,at:latest.at};
      form.elements.body.focus();return;
    }
    if(command==='report-word'||command==='report-drive') {
      const snapshot=report.versions.find(entry=>entry.version===Number(id));
      if(!snapshot) return;
      const name=normalizedFileName(snapshot.title.replace(/[\\/\u0000-\u001f\u007f]/g,' ').slice(0,95)+' v'+snapshot.version+'.docx');
      const blob=createWorkspaceDocx(snapshot.title,reportSections(snapshot),{subtitle:snapshot.subtitle,date:snapshot.at.slice(0,10)});
      if(command==='report-word') downloadBlob(name,blob);
      else void storeCloudFile(name,blob,'reports').then(()=>toast('보고서를 Google Drive에 저장했습니다.')).catch(error=>toast('Drive 저장 실패 · '+error.message));
      return;
    }
    let updated=report;
    if(command==='report-add') {
      if(report.sections.length>=30) throw new Error('보고서별 섹션은 최대 30개입니다.');
      const section=newReportSection();
      updated={...report,sections:[...report.sections,section]};reportEditor=section.id;
    }
    if(command==='report-delete') {
      if(!confirm('보고서 초안에서 이 섹션을 삭제할까요?')) return;
      updated=updateReportSection(report,id,'delete');
      if(reportEditor===id) reportEditor=null;
    }
    if(command==='report-up'||command==='report-down') updated=updateReportSection(report,id,command.slice(7));
    if(command==='report-version') updated={...report,versions:[...report.versions,reportSnapshot(report)]};
    if(updated!==report&&storage.writeProject(project.id,'report-studio',reports.map(entry=>entry.id===report.id?updated:entry))) render();
  } catch(error) {toast(error.message);}
}

function handleStudioSubmit(form) {
  const project=activeProject();
  if(!project) return;
  const formData=new FormData(form),fields=Object.fromEntries(formData),id=form.dataset.key;
  try {
    if(state.page==='decision') {
      const saved=readDecision();
      if(form.id==='studio-criterion') {
        if(!id&&saved.criteria.length>=12) throw new Error('평가 기준은 최대 12개입니다.');
        const item=buildCriterion(fields,id||undefined);
        if(id&&saved.criteria.find(entry=>entry.id===id)?.unit!==item.unit) {
          for(const alternative of saved.alternatives) delete alternative.values[id];
        }
        saved.criteria=id?saved.criteria.map(entry=>entry.id===id?item:entry):[...saved.criteria,item];
      } else if(form.id==='studio-alternative') {
        if(!id&&saved.alternatives.length>=30) throw new Error('대안은 최대 30개입니다.');
        const previous=saved.alternatives.find(entry=>entry.id===id);
        const item=buildAlternative({...fields,evidence:formData.getAll('evidence')},saved.criteria,
          studioEvidence({includeDecision:false,includeSimulations:false}),studioSimulations(),previous);
        saved.alternatives=previous?saved.alternatives.map(entry=>entry.id===id?item:entry):[...saved.alternatives,item];
      } else if(form.id==='studio-select') {
        const stale=studioStaleCheck(studioEvidence({includeDecision:false}));
        const snapshot=snapshotDecision(saved,fields.alternative,fields.reason);
        const scoredIds=new Set(snapshot.rows.filter(row=>row.score!==null).map(row=>row.id));
        if(saved.alternatives.some(item=>scoredIds.has(item.id)&&[...item.evidenceRefs,...item.simulationRefs].some(stale)))
          throw new Error('비교에 사용한 대안의 갱신이 필요한 근거를 검토하세요.');
        saved.history.push(snapshot);
      } else if(form.id==='studio-sensitivity') {
        decisionSensitivity={id:fields.criterion,weight:Number(fields.weight)};render();return;
      } else return;
      if(storage.writeProject(project.id,'decision-studio',saved)) {decisionEditor=null;decisionSensitivity=null;render();}
      return;
    }
    if(state.page!=='reports') return;
    const reports=readReports(),report=reports.find(entry=>entry.id===reportSelected)||reports.at(-1);
    let updated=report;
    if(form.id==='studio-report-new') {
      if(reports.length>=20) throw new Error('프로젝트별 보고서는 최대 20개입니다.');
      updated=newReport(fields.title,fields.type);
    } else {
      if(!report||!fields.title?.trim()) throw new Error('제목을 입력하세요.');
      if(form.id==='studio-report-title') updated={...report,title:fields.title.trim().slice(0,120),subtitle:fields.subtitle.trim().slice(0,120)};
      else if(form.id==='studio-report-section') {
        const current=report.sections.find(entry=>entry.id===id);
        if(!current) return;
        const choices=studioEvidence(),retain=new Map(current.evidence.map(ref=>[ref.id,ref]));
        const evidence=formData.getAll('evidence').map(ref=>formData.has('refresh')?
          choices.find(item=>item.id===ref)||retain.get(ref):retain.get(ref)||choices.find(item=>item.id===ref)).filter(Boolean);
        const section={...current,title:fields.title.trim().slice(0,120),body:fields.body.slice(0,12000),references:fields.references.slice(0,2500),evidence,updatedAt:new Date().toISOString(),
          ...(reportAiMarker?.section===id?{author:'user-reviewed-ai',aiAt:reportAiMarker.at}:{})};
        updated={...report,sections:report.sections.map(entry=>entry.id===id?section:entry)};
      } else return;
    }
    const next=form.id==='studio-report-new'?[...reports,updated]:reports.map(entry=>entry.id===updated.id?updated:entry);
    if(storage.writeProject(project.id,'report-studio',next)) {reportSelected=updated.id;reportEditor=null;reportAiMarker=null;render();}
  } catch(error) {toast(error.message);}
}

function budgetDocument(model,result) {
  return [
    {heading:'작성 범위',lines:[`${model.fiscal.year}년 · ${model.fiscal.account} · 자료 버전 ${model.revision}`,model.sample?'가상 시연 자료':'사용자 등록 자료',model.fiscal.source||'출처 미등록','자체 생성 검토 초안']},
    {heading:'편성 현황',lines:[`가용 ${result.available}원 · 배분 ${result.allocated}원 · 미배분 ${result.remaining}원 · 초과 ${result.excess}원`],rows:[['사업','요구액 (원)','배정액 (원)','재원별 산출','지역','근거'],...result.lines.map(l=>[l.name,l.request,l.amount,Object.entries(l.funding).map(([id,value])=>(result.funds.find(f=>f.id===id)?.name||id)+' '+value+'원').join(', '),l.region,model.programs.find(p=>p.id===l.id)?.evidence||'미확인'])]},
    {heading:'연도별 운영 부담',rows:[['연도','금액 (원)'],...Object.entries(result.future)]},
    {heading:'검토 및 제약',lines:[...result.violations,...result.warnings,...Object.values(model.review).filter(Boolean)]}
  ];
}

function workspaceMissing() {
  return `${heading('워크스페이스를 찾을 수 없습니다.','프로필 또는 프로젝트가 삭제되었거나 이 브라우저에 저장되어 있지 않습니다.')}<div class="empty"><a class="btn primary" href="#projects">프로필 선택으로 돌아가기</a></div>`;
}

function render() {
  const standalone=welcomePages.includes(state.page);
  document.body.classList.toggle('welcome-flow',standalone);
  $('#sidebar').hidden=standalone;
  $('#topbar').hidden=standalone;
  if (standalone) {
    const views = {
      home: () => welcome.home(state),
      account: () => auth.user?welcome.projects(personalProjectLinks(),auth):welcome.account(auth),
      projects: () => welcome.projects(personalProjectLinks(),auth),
      setup: () => welcome.setup(state.setup.draft,state.setup.step,Boolean(state.profile)&&!state.creatingProfile)
    };
    $('#main').innerHTML=views[state.page]();
    syncLandingMotion();
    renderFloatingAssistant();
    return;
  }
  syncLandingMotion();
  renderShell();
  const plan=state.page==='dashboard'?dashboardPlan():null;
  const metrics=plan?dashboardMetrics(plan,researchSources(plan)):null;
  const pages={'deep-analysis':deepPage,'workspace-home':workspaceHome,'project-overview':projectOverview,'workspace-missing':workspaceMissing,
    dashboard:()=>activeProject()&&activeProfile()?.type!=='sample'?projectOverview():welcome.dashboardIntro(state.profile)+dashboard(plan,metrics),data:dataHub,geography,simulation,budget:budgetOptimization,
    blindspots:blindspotPage,discover:discoveryPage,research:()=>activeProject()?projectWorkflow():researchPage(),ai:()=>activeProject()?heading('AI 대화','이 프로젝트의 대화는 오른쪽 아래 AI Chat에서 확인할 수 있습니다.',action('AI Chat 열기','assistant-open')):aiWorkspace(),comparison:comparisonPage,reports:()=>activeProject()?projectReports():reports(),decision:projectDecision,performance:performancePage,
    'project-specialist':specialistView,'module-disabled':()=>heading('사용할 수 없는 프로젝트 기능','프로젝트 설정에서 사용할 기능을 선택하세요.',action('프로젝트 설정','project-settings')),
    profile:()=>welcome.profileView(canOpen(state.profile)?state.profile:null,{enabled:state.assistant.preferences.enabled,creditLabel:creditLabel(state.assistant.wallet)},auth)+workCard('저장소 및 동기화','<div data-cloud-summary="full"></div>')};
  if (!Object.hasOwn(topicOptions(),state.topic)) state.topic='aging';
  const geoNotice=['geography','simulation'].includes(state.page)&&pendingGeoSources().length?
    workCard('원본 범위 지역 지표',`<p>연결된 원본 데이터셋의 지역 지표를 전체 조건에서 계산합니다.</p>${action('연결 자료 지역 집계','dataset-geography')}`):'';
  const simulationTarget=state.page==='simulation'&&activeProject()?deepRead(activeProject()):null;
  const alternative=simulationTarget?.alternatives?.find(a=>a.id===simulationTarget.simulationAlternative);
  $('#main').innerHTML=geoNotice+(alternative?workCard('검토 중인 대안 · '+escape(alternative.title),'<p>'+escape(alternative.method||alternative.description)+'</p><p>'+escape(alternative.validation)+'</p>'):'')+pages[state.page]();
  if(hubDestination?.route!==location.hash.slice(1)||hubDestination?.store!==storage)hubDestination=null;
  if(hubDestination?.goal)$('#main').insertAdjacentHTML('afterbegin',workCard('업무 요청',`<p>${escape(hubDestination.goal)}</p>`));
  if(state.page==='decision') drawDecisionRadar($('#decision-radar'),readDecision());
  renderStorage();
  if ($('#map')) mountMap($('#map'),rows(),state.topic,current()?.name,chooseDistrict,state.config.naverId,topicInfo(),state.input);
  if ($('#task-map')) {
    const {mapped,topic,mode,selected}=metrics;
    mountMap($('#task-map'),mapped,plan.topic,selected,chooseDashboardDistrict,state.config.naverId,topic,mode);
  }
  if ($('#simulation-map')) mountMap($('#simulation-map'),rows(),state.topic,current()?.name,chooseDistrict,state.config.naverId,topicInfo(),state.input);
  if ($('#regional-budget-map')) {
    const model=readBudget(),result=evaluateBudget(model);
    const points=model.programs.filter(p=>!p.archived&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)).map(p=>({name:p.name,lat:p.lat,lng:p.lng,value:result.lines.find(line=>line.id===p.id)?.amount??0}));
    mountMap($('#regional-budget-map'),points,'custom-budget',null,name=>{
      const line=result.lines.find(line=>line.name===name);
      if (line) toast(`${line.name} · ${line.region} · ${fmt(line.amount)}원`);
    },state.config.naverId,{unit:'원',label:'사업 배정액'},'custom');
  }
  renderFloatingAssistant();
}
function chooseDashboardDistrict(name) {
  state.dashboardDistrict=name;
  render();
  [...document.querySelectorAll('#task-map [data-district]')].find(item=>item.dataset.district===name)?.focus({preventScroll:true});
}

function chooseDistrict(name) {
  state.district=name;
  if(activeProject()) storage.writeProject(activeProject().id,'map-settings',{district:name,topic:state.topic});
  render();
  [...document.querySelectorAll('#map [data-district]')].find(element=>element.dataset.district===name)?.focus({preventScroll:true});
}
function download(name,contents,mime='text/csv;charset=utf-8') {
  const url=URL.createObjectURL(new Blob([mime.startsWith('text/csv')?'\uFEFF':'',contents],{type:mime}));
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download=name;anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function downloadBlob(name,blob) {
  const url=URL.createObjectURL(blob),anchor=document.createElement('a');
  anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function downloadReport(name,blob) {
  downloadBlob(name,blob);
  if(cloudSync?.settings().mode==='drive'&&activeProject()&&ownedProfile()) {
    void storeCloudFile(name,blob,'reports').then(()=>toast('보고서를 Google Drive에도 저장했습니다.')).catch(error=>toast('Drive 저장 실패 · '+error.message));
  }
}

const ownedProfile=()=>Boolean(auth.user&&activeProfile()?.type==='personal'&&activeProfile()?.ownerScope==='account:'+auth.user.id);
function cloudFolder() {
  if(!ownedProfile()) return null;
  const profile=activeProfile(),project=activeProject();
  return {scope:'profiles/'+profile.id+(project?'/projects/'+project.id:'')+'/',labels:{profile:profile.name,project:project?.title}};
}
const sharedFileScope=()=>ownedProfile()?'profiles/'+state.activeProfileId+'/':null;
const inCloudFolder=(key,folder=cloudFolder())=>Boolean(folder&&(key.startsWith(folder.scope)||key.startsWith(sharedFileScope()+'files/')));
function renderStorage() {
  const summary=$('[data-cloud-summary]'), files=$('[data-cloud-files]');
  if(!summary&&!files) return;
  const view=cloudSync?.view(),settings=cloudSync?.settings(),profileIds=new Set(state.workspace.profiles.filter(p=>p.type==='personal'&&p.ownerScope==='account:'+auth.user?.id).map(p=>p.id));
  if(summary) summary.innerHTML=storageSummary(view&&{...view,automatic:settings.automatic},settings?.mode,auth.user,summary.dataset?.cloudSummary==='full',
    state.workspace.profiles.filter(p=>profileIds.has(p.id)),state.workspace.projects.filter(p=>profileIds.has(p.profileId)));
  if(files&&!files.querySelector('input[type=file]')?.files?.length) {
    const connections=Object.create(null),projects=projectsFor(state.workspace,state.activeProfileId);
    for(const project of projects) for(const key of project.cloudFileKeys||[]) (connections[key]??=new Set()).add(project.title);
    for(const source of state.sources) if(source.cloudRef?.key) {
      const titles=connections[source.cloudRef.key]??=new Set();
      for(const project of projects) if(project.sourceIds.includes(source.id)) titles.add(project.title);
    }
    for(const key of Object.keys(connections)) connections[key]=[...connections[key]];
    files.innerHTML=cloudFilesView(view,cloudFolder()?.scope,sharedFileScope(),connections);
  }
}
function linkCloudFiles(keys) {
  const project=activeProject();
  if(!project||!keys.length) return;
  const merged=[...new Set([...(project.cloudFileKeys||[]),...keys])];
  if(merged.length!==(project.cloudFileKeys||[]).length) persistWorkspace(updateProject(state.workspace,project.id,{cloudFileKeys:merged}));
}
function refreshFromCache(next) {
  state.workspace=syncSampleProjects(next);
  state.activeProfileId=next.activeProfileId;
  state.activeProjectId=next.activeProjectId;
  state.profile=activeProfile();
  state.assistant.conversations=storage.read('assistant-conversations',{});
  state.savedPlans=storage.read('discovery-plans',[]);
  state.sources=[];
  loadProjectState();
  void loadProfileSources(state.activeProfileId);
}
async function storeCloudFile(name,blob,group='files',onProgress,pickedHash) {
  const current=cloudFolder(),manager=cloudSync,provider=cloudProvider,connection=manager?.view().connection;
  const folder=group==='files'&&current?{scope:sharedFileScope(),labels:{profile:current.labels.profile}}:current;
  if(!folder||!connection?.connected) throw new Error('개인 작업공간에서 Google Drive에 연결해 주세요.');
  const safeName=normalizedFileName(name);
  const labels=Object.fromEntries(Object.entries(folder.labels).filter(([,value])=>value).map(([id,value])=>[id,value.replace(/[\\/\u0000-\u001f\u007f]/g,' ').trim().slice(0,160)||id]));
  const sha256=pickedHash||await hashBytes(await blob.arrayBuffer());
  if(manager!==cloudSync||current.scope!==cloudFolder()?.scope) throw new Error('작업공간이 변경되었습니다.');
  const existing=manager.view().heads.find(h=>h.key.startsWith(folder.scope+group+'/')&&h.sha256===sha256&&!h.deleted&&
    (group==='files'?h.name.split('.').at(-1).toLowerCase()===safeName.split('.').at(-1).toLowerCase():h.name===safeName));
  if(existing) return existing;
  const slot=await hashBytes(new TextEncoder().encode(JSON.stringify([connection.space,folder.scope,group,safeName,sha256])));
  const pending=read('cloud-file-pending',{});
  const extension=safeName.split('.').at(-1).toLowerCase();
  const originalKey=folder.scope+group+'/'+sha256+'-'+extension;
  const occupied=manager.view().heads.some(h=>h.key===originalKey);
  const work=pending[slot]||{key:group==='files'&&!occupied?originalKey:folder.scope+group+'/'+crypto.randomUUID(),operation:crypto.randomUUID()};
  if(!write('cloud-file-pending',{...pending,[slot]:work})) throw new Error('업로드 재개 정보를 저장하지 못했습니다.');
  let head;
  try {head=await provider.uploadFile(work.key,safeName,blob,{labels,onProgress,sha256,operation:work.operation});}
  catch(error) {
    if(error.code!=='conflict'||group!=='files') throw error;
    await manager.refresh();
    head=manager.head(work.key);
    if(!head||head.deleted||head.sha256!==sha256) throw error;
  }
  if(manager!==cloudSync) return head;
  const latest=read('cloud-file-pending',{});
  delete latest[slot];write('cloud-file-pending',latest);
  await manager.refresh();return head;
}

function openFileAnalysis(input=null) {
  const profileId=state.activeProfileId,projectId=activeProject()?.id,account=auth.user?.id,scope=storage;
  const contextValid=()=>storage===scope&&auth.user?.id===account&&state.activeProfileId===profileId&&activeProject()?.id===projectId;
  const access=dataAccess(sources()),items=sources().filter(item=>!legacyPreview(item));
  const canMaterialize=Boolean(cloudFolder()&&cloudSync?.view().connection?.connected);
  async function persistOriginal(file,signal) {
    if(!file) return null;
    if(signal.aborted) throw signal.reason;
    if(file.datasetId) {
      const source=access.getDataset(file.datasetId);
      return {kind:'dataset',id:source.id,version:source.version||1,name:source.name};
    }
    if(file.key) {
      const id=file.id||(await cloudProvider.getFileMetadata(file.key)).file.id;
      return {kind:'drive',id,key:file.key,name:file.name,size:file.size,sha256:file.sha256,revision:file.revision};
    }
    const {sha256}=await runTabularTask({task:'hash',left:{blob:file.blob}},{signal});
    if(!contextValid()) throw new Error('작업공간이 변경되었습니다.');
    if(canMaterialize&&cloudSync.settings().mode==='drive') {
      const head=await storeCloudFile(file.name,file.blob,'files',undefined,sha256);
      if(!contextValid()) throw new Error('작업공간이 변경되었습니다.');
      return persistOriginal(head,signal);
    }
    await scope.saveDatasetFile(profileId,sha256,file.blob);
    return {kind:'local',id:sha256,sha256,name:file.name,size:file.size,modified:file.modified};
  }
  openTabularDialog($('#dialog'),{input,contextValid,datasets:items,resolveDataset:id=>access.descriptor(id),canMaterialize,async save(result,execution,kind,control) {
    const now=new Date().toISOString();
    const {left,right}=execution,name=left.name;
    const leftOriginal=await persistOriginal(left,control.signal),rightOriginal=await persistOriginal(right,control.signal);
    if(!contextValid()||control.signal.aborted) return;
    const {rows,dataset}=buildDataset({kind,result,execution,originalRef:leftOriginal,rightRef:rightOriginal,at:now});
    if(kind==='materialized') {
      if(!canMaterialize) throw new Error('Google Drive 연결을 확인하세요.');
      const output=await runTabularTask({task:'materialize',...execution},control);
      if(!contextValid()||control.signal.aborted) return;
      if(output.rowCount!==dataset.rowCount) throw new Error('처리한 행 수가 변경되었습니다. 분석을 다시 실행하세요.');
      const {sha256}=await runTabularTask({task:'hash',left:{blob:output.blob}},control);
      if(!contextValid()||control.signal.aborted) return;
      const head=await storeCloudFile(name.replace(/\.[^.]+$/,'').slice(0,120)+'-processed.csv',output.blob,'files',undefined,sha256);
      if(!contextValid()||control.signal.aborted) return;
      dataset.materializedRef=await persistOriginal(head,control.signal);
    }
    if(!contextValid()||control.signal.aborted) return;
    const labels={virtual:right?'결합 데이터셋':'가상 데이터셋',aggregate:'집계 데이터셋',sample:'표본 데이터셋',materialized:'Drive 처리본'};
    const source={id:crypto.randomUUID(),profileId,visibility:'profile',origin:'dataset',name:name+' · '+labels[kind],
      provider:leftOriginal.key?'Google Drive':leftOriginal.kind==='dataset'?'연결 자료':'현재 기기',
      category:labels[kind],type:'데이터셋',sample:false,rows,dataset,originalName:name,version:1,createdAt:now,updatedAt:now,
      cloudRef:leftOriginal.key?leftOriginal:undefined};
    await saveSources(current=>[source,...current]);
    if(scope!==storage||auth.user?.id!==account) return;
    const project=state.workspace.projects.find(item=>item.id===projectId&&item.profileId===profileId);
    if(project) {
      const next=updateProject(state.workspace,project.id,{sourceIds:[...new Set([...project.sourceIds,source.id])]});
      if(contextValid()) persistWorkspace(next);
      else if(scope.writeWorkspace(next)) state.workspace=next;
    }
    if(!contextValid()) return;
    $('#dialog').close();state.detail=source.id;render();toast(labels[kind]+'을 등록했습니다.');
  }});
}

async function selectPickerFiles() {
  const before=cloudFolder()?.scope,manager=cloudSync,provider=cloudProvider;
  const current=()=>manager===cloudSync&&cloudFolder()?.scope===before;
  if(!before) return;
  const ids=await pickDriveFile(await provider.picker());
  if(!ids.length||!current()) return;
  const metadata=await Promise.allSettled(ids.map(id=>provider.importMetadata(id)));
  if(!current()) return;
  const files=metadata.filter(item=>item.status==='fulfilled').map(item=>item.value);
  const errors=metadata.filter(item=>item.status==='rejected').map(item=>item.reason.message);
  const dialog=$('#dialog');
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">Drive 파일 가져오기</h2>${action('닫기','close')}</div>
    <p>선택한 원본을 프로필 공유 폴더에 등록합니다.</p>${files.length?workTable(['이름','형식','크기'],files.map(file=>[escape(file.name),escape(file.type),fmt(file.size)+'바이트'])):''}
    ${errors.length?`<p class="form-error">${escape(errors.join(' · '))}</p>`:''}
    ${files.length?'<button class="btn primary" type="button" data-picker-import>선택한 파일 가져오기</button>':''}<p role="status" data-picker-status></p>`;
  dialog.showModal();
  dialog.querySelector('[data-picker-import]')?.addEventListener('click',async event=>{
    const button=event.currentTarget,status=dialog.querySelector('[data-picker-status]');
    button.disabled=true;
    const imported=[],failures=[];
    for(const file of files) {
      if(!current()||!dialog.open) return;
      status.textContent='가져오는 중 · '+file.name;
      try {
        const existing=manager.view().heads.find(head=>head.key.startsWith(sharedFileScope()+'files/')&&head.sha256===file.sha256&&
          head.name.split('.').at(-1).toLowerCase()===file.name.split('.').at(-1).toLowerCase()&&!head.deleted);
        const head=existing||await (async()=>{
          const blob=await provider.importFile(file.id,file.sha256);
          if(!current()||!dialog.open) throw new Error('가져오기를 취소했습니다.');
          return storeCloudFile(file.name,blob,'files',undefined,file.sha256);
        })();
        imported.push(head);
      } catch(error) {failures.push(file.name+' · '+error.message);}
    }
    if(!current()||!dialog.open) return;
    linkCloudFiles(imported.map(file=>file.key));
    renderStorage();
    if(failures.length) {
      status.textContent=imported.length+'개 완료 · '+failures.join(' / ');
      button.disabled=false;return;
    }
    dialog.close();
    if(imported.length===1&&supportsAnalysis(imported[0].name)) await cloudFileAction('analyze-file',imported[0]).catch(error=>toast(error.message));
    else toast(imported.length+'개 원본을 등록했습니다. 목록에서 분석하거나 프로젝트에 연결할 수 있습니다.');
  });
}
async function storageAction(button) {
  const act=button.dataset.storageAction,key=button.dataset.cloudKey,cloudFile=key&&cloudSync?.head(key);
  if(!cloudSync&&!['export','export-project'].includes(act)) return;
  button.disabled=true;
  try {
    if(act==='connect') {
      const {url}=await cloudSync.connect();
      const target=new URL(url);
      if(target.origin!=='https://accounts.google.com') throw new Error('Google OAuth 주소를 확인할 수 없습니다.');
      location.assign(target.href);
    } else if(act==='disconnect') {
      if(confirm('Google 권한을 철회할까요? 이미 저장된 Drive 파일과 기기 사본은 그대로 유지됩니다.')) await cloudSync.disconnect();
    } else if(act==='local') {
      cloudSync.configure({mode:'local',bootstrap:false});await cloudSync.refresh();
    } else if(act==='check') {
      const status=await cloudSync.refresh();
      if(status?.connected&&cloudSync.settings().mode==='drive') await cloudSync.sync({check:true});
    } else if(act==='sync') {
      if(cloudSync.settings().mode!=='drive') throw new Error('저장소 설정에서 동기화할 범위를 먼저 선택하세요.');
      await cloudSync.sync({check:true});
    } else if(act==='remote') {
      if(confirm('현재 작업공간을 복원 전 사본으로 보관하고 Drive 상태를 이 기기에서 열까요?')) await cloudSync.restoreRemote();
    } else if(act==='backup') {
      if(confirm('복원 전 로컬 작업공간을 다시 열까요?')) await cloudSync.restoreBackup();
    } else if(act==='export'||act==='export-project') {
      const project=activeProject();
      if(act==='export-project'&&(!project||activeProfile()?.type!=='personal')) return;
      const selection=act==='export-project'?{kind:'project',profileId:project.profileId,projectId:project.id}:{kind:'all'};
      const records=await collectWorkspaceRecords(storage,auth.user?.id,selection);
      downloadBlob(act==='export-project'?'AI-data-project.json':'AI-data-workspace.json',new Blob([JSON.stringify({schema:1,records:[...records].map(([k,v])=>[k,v.data])})],{type:'application/json'}));
    } else if(act==='picker') {
      await selectPickerFiles();
    } else if(cloudFile&&inCloudFolder(cloudFile.key)) {
      if(act==='link-file') {linkCloudFiles([key]);toast('프로젝트에 원본을 연결했습니다.');}
      else if(act==='version-download') downloadBlob(cloudFile.name,await cloudProvider.downloadFile(key,button.dataset.version));
      else await cloudFileAction(act,cloudFile);
    }
  } catch(error) {toast(error.message);}
  finally {button.disabled=false;renderStorage();}
}

async function cloudFileAction(act,file) {
  if(act==='analyze-file') {
    const before=cloudFolder()?.scope,accountId=auth.user?.id;
    const {file:metadata}=await cloudProvider.getFileMetadata(file.key);
    if(cloudFolder()?.scope!==before||auth.user?.id!==accountId) return;
    openFileAnalysis({...file,id:metadata.id,accountId});
    return;
  }
  if(act==='download') {downloadBlob(file.name,await cloudProvider.downloadFile(file.key));return;}
  if(act==='register-file') {
    const before=cloudFolder()?.scope;
    if(file.size>2000000||!tabularDriveTypes.includes(file.name.split('.').at(-1).toLowerCase())) throw new Error('2 MB 이하의 지원 표 형식을 선택하세요.');
    const blob=await cloudProvider.downloadFile(file.key);
    if(cloudFolder()?.scope!==before) return;
    useDriveFile(new File([blob],file.name),{key:file.key,sha256:file.sha256,revision:file.revision});
    return;
  }
  if(act==='open') {
    const {file:metadata}=await cloudProvider.getFileMetadata(file.key);
    const target=new URL(metadata.webViewLink);
    if(target.origin==='https://drive.google.com') window.open(target.href,'_blank','noopener,noreferrer');
    return;
  }
  if(act==='rename') {
    const name=prompt('기존 확장자를 유지한 새 이름을 입력하세요.',file.name);
    if(name&&name!==file.name) await cloudProvider.renameFile(file.key,file.revision,normalizedFileName(name));
  } else if(act==='replace') {
    const dialog=$('#dialog');
    dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">새 파일 버전 저장</h2>${action('닫기','close')}</div><form id="cloud-replace" class="form" data-cloud-key="${escape(file.key)}"><label>동일한 형식의 파일 선택<input type="file" name="file" accept=".${escape(file.name.split('.').at(-1))}" required></label><p class="note">현재 파일은 버전 이력에 남습니다.</p><button class="btn primary">새 버전 업로드</button></form>`;
    dialog.showModal();return;
  } else if(act==='trash') {
    if(confirm(`“${file.name}”의 현재 Drive 파일을 휴지통으로 옮길까요?`)) await cloudProvider.deleteFile(file.key,file.revision);
  } else if(act==='versions') {
    const {versions}=await cloudProvider.versions(file.key),dialog=$('#dialog');
    dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">파일 버전</h2>${action('닫기','close')}</div><ul>${versions.map(v=>`<li><button type="button" class="btn" data-storage-action="version-download" data-cloud-key="${escape(file.key)}" data-version="${escape(v.operation)}">${escape(new Date(v.committed).toLocaleString('ko-KR'))} · 다운로드</button></li>`).join('')}</ul>`;
    dialog.showModal();return;
  } else if(act==='preview') {
    const ext=file.name.split('.').at(-1).toLowerCase();
    if(file.size>2000000||!['csv','tsv','json','geojson','xml','txt'].includes(ext)) throw new Error('이 파일은 Drive 원본 열기 또는 다운로드로 확인할 수 있습니다.');
    const raw=decodeTable(await (await cloudProvider.downloadFile(file.key)).arrayBuffer());
    const dialog=$('#dialog');
    const body=['csv','tsv'].includes(ext)?(()=>{
      const rows=parseRows(raw,ext.toUpperCase()).slice(0,30),keys=Object.keys(rows[0]);
      return workTable(keys,rows.map(row=>keys.map(key=>escape(row[key]))));
    })():`<pre class="storage-preview">${escape(raw.slice(0,30000))}</pre>`;
    dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${escape(file.name)}</h2>${action('닫기','close')}</div>${body}`;
    dialog.showModal();return;
  }
  await cloudSync.refresh();
}

function useDriveFile(file,reference=null) {
  openRegistration('file');
  const transfer=new DataTransfer();
  transfer.items.add(file);
  $('#register-form').elements.file.files=transfer.files;
  $('#register-form').elements.title.value=file.name.slice(0,100);
  if(reference) driveSourceRef={nonce:registerNonce,file:reference};
}

async function submitStorage(form) {
  const data=new FormData(form),button=form.querySelector('button');
  if(button.disabled) return;
  const original=button.textContent;
  button.disabled=true;
  try {
    if(form.id==='cloud-upload'||form.id==='cloud-replace') {
      const file=data.get('file');
      if(!file?.size||file.size>100*1024*1024) throw new Error('최대 100 MiB 파일을 선택하세요.');
      const onProgress=(sent,total)=>{button.textContent='Drive 저장 중 '+Math.floor(100*sent/total)+'%';};
      if(form.id==='cloud-replace') {
        const entry=cloudSync.head(form.dataset.cloudKey),folder=cloudFolder();
        if(!entry||!inCloudFolder(entry.key,folder)||entry.name.split('.').at(-1).toLowerCase()!==normalizedFileName(file.name).split('.').at(-1).toLowerCase())
          throw new Error('현재 파일과 같은 확장자를 선택하세요.');
        await cloudProvider.updateFile(entry.key,entry.name,file,{base:entry.revision,labels:folder.labels,onProgress});
        $('#dialog').close();await cloudSync.refresh();
      } else {
        const before=cloudFolder()?.scope,manager=cloudSync;
        const head=await storeCloudFile(file.name,file,'files',onProgress);
        if(manager===cloudSync&&cloudFolder()?.scope===before) linkCloudFiles([head.key]);
      }
      form.reset();toast('Google Drive에 저장했습니다.');renderStorage();
    } else if(form.id==='cloud-migration') {
      const [kind,id]=String(data.get('scope')).split(':');
      const profileId=kind==='profile'?id:state.workspace.projects.find(p=>p.id===id)?.profileId;
      const selection=kind==='all'?{kind}:{kind,profileId,projectId:kind==='project'?id:undefined};
      if(!['all','profile','project'].includes(kind)||(kind!=='all'&&!profileId)) throw new Error('이전 범위를 확인해 주세요.');
      const records=await collectWorkspaceRecords(storage,auth.user.id,selection);
      const current=cloudSync.settings().selection||{kind:'all'},remote=cloudSync.view().heads.some(h=>h.key==='workspace'&&!h.deleted);
      if(remote&&(current.kind!==selection.kind||current.profileId!==selection.profileId||current.projectId!==selection.projectId))
        throw new Error('이미 저장된 작업공간의 동기화 범위는 현재 설정을 유지합니다.');
      const total=[...records.values()].reduce((bytes,record)=>bytes+new Blob([JSON.stringify(record.data)]).size,0);
      const count=records.get('workspace').data;
      if(!confirm(`프로필 ${count.profileIds.length}개, 프로젝트 ${count.projects.length}개 · 파일 ${records.size}개 · ${(total/1048576).toFixed(2)} MiB를 Drive에 복사할까요? 기기 원본은 보관합니다.`)) return;
      cloudSync.configure({mode:'drive',selection,bootstrap:!remote});
      await cloudSync.sync({initial:true});
    } else {
      const file=data.get('backup');
      if(!file?.size||file.size>24*1024*1024) throw new Error('24 MiB 이하 작업공간 JSON을 선택하세요.');
      const payload=JSON.parse(await file.text());
      if(payload.schema!==1||!Array.isArray(payload.records)) throw new Error('내보낸 작업공간 형식을 확인하세요.');
      const restore=prepareRestore(new Map(payload.records),auth.user.id),existing=storage.readWorkspace();
      if(restore.profiles.some(p=>existing?.profiles.some(item=>item.id===p.id))||restore.projects.some(p=>existing?.projects.some(item=>item.id===p.id)))
        throw new Error('동일한 프로필 또는 프로젝트가 이미 있어 기존 자료를 보존했습니다.');
      if(!confirm('선택한 작업공간을 현재 계정의 기기 저장소로 가져올까요?')) return;
      cloudSync.configure({mode:'local',bootstrap:false});
      await cloudSync.flush();
      refreshFromCache(await restoreWorkspaceRecords(storage,restore,{mergeSources:true}));
      toast('기기에 작업공간을 가져왔습니다.');
    }
  } catch(error) {toast(error.message);}
  finally {button.disabled=false;button.textContent=original;}
}
const csv = collection => collection.map(row=>row.map(csvQuote).join(',')).join('\r\n');

let pendingApi, registerNonce=0, driveSourceRef=null;
const apiResponseInputs=['endpoint','format','path','auth','secret','param','headerName','country','start','end'];
const apiSignature=form=>JSON.stringify(apiResponseInputs.map(name=>form.get(name)));

function updateApiAuthFields(form) {
  const {auth,secret,param,headerName}=form.elements;
  for(const [input,enabled] of [[secret,auth.value!=='none'],[param,auth.value==='service'],[headerName,auth.value==='header']]) {
    input.closest('label').hidden=!enabled;
    input.disabled=!enabled;
    input.required=enabled;
  }
  form.querySelector('#auth-fields').hidden=auth.value==='none';
}

function clearApiCheck(form) {
  pendingApi=null;
  const status=form.querySelector('#register-status');
  status.textContent='';
  status.classList.remove('good');
  form.querySelector('#register-preview').replaceChildren();
}

function openRegistration(method='') {
  pendingApi=null;
  registerNonce++;
  registrationCatalog=null;
  const dialog=$('#dialog');
  if (!method) {
    dialog.innerHTML=`<div class="dialog-head"><div><h2 id="dialog-title">새로운 데이터 등록</h2><p>분석에 사용할 자료의 등록 방식을 선택하세요.</p></div><button type="button" class="close" data-action="close" aria-label="닫기">×</button></div>
    <div class="method-list">${[['api','API 연동','공공데이터 또는 외부 API 응답 가져오기','link'],['file','파일 업로드','CSV, TSV, JSON, GeoJSON, XML 파일','report'],['table','CSV·Excel 분석','열, 필터, 셀 범위를 선택해 등록','database'],['manual','직접 입력','소규모 데이터의 열과 행 붙여넣기','layers']].map(([key,title,desc,glyph])=>`<button type="button" data-method="${key}"><div class="tile blue">${icon(glyph,22)}</div><span><strong>${title}</strong><small>${desc}</small></span>${icon('chevron',17)}</button>`).join('')}</div>`;
  } else {
    const title={api:'API 데이터 등록',file:'파일 데이터 등록',manual:'데이터 직접 입력'}[method];
    dialog.innerHTML=`<div class="dialog-head"><div><h2 id="dialog-title">${title}</h2><p>등록 후 항목 매핑과 미리보기를 확인할 수 있습니다.</p></div><button type="button" class="close" data-action="close" aria-label="닫기">×</button></div>
    <form id="register-form" class="form" data-method="${method}"><label>데이터명 <input name="title" required maxlength="100" placeholder="예: 남구 행정동별 인구현황"></label>
    <div class="form-grid"><label>제공 기관 <input name="provider" maxlength="70" placeholder="예: 대구광역시 남구"></label><label>데이터 분야 <select name="category"><option>인구·가구</option><option>복지</option><option>재난·안전</option><option>도시·환경</option><option>기타</option></select></label></div>
    ${method==='api'?`<label>API 요청 주소 <input name="endpoint" type="url" required placeholder="https://apis.data.go.kr/…"></label>
      <label>인증 방식 <select name="auth" id="auth-mode"><option value="service">서비스 키 (URL 매개변수)</option><option value="header">API 키 (HTTP 헤더)</option><option value="bearer">Bearer 토큰</option><option value="none">인증 없음</option></select></label>
      <div id="auth-fields"><label>API 키 또는 토큰 <input type="password" name="secret" autocomplete="off" maxlength="2048" required placeholder="발급받은 키를 붙여 넣으세요"></label>
        <label>키 매개변수 이름 <input name="param" value="serviceKey" maxlength="50" required></label>
        <label hidden>키 헤더 이름 <input name="headerName" value="X-API-Key" maxlength="50" disabled></label></div>
      <details class="api-response-settings"><summary>응답 설정</summary><div class="form-grid">
        <label>응답 형식 <select name="format"><option value="auto">자동 감지</option><option>JSON</option><option>CSV</option><option>TSV</option><option>GeoJSON</option><option>XML</option></select></label>
        <label>JSON 배열 경로 <input name="path" maxlength="150" placeholder="예: response.body.items"></label>
      </div></details>
      <p class="note">공공데이터포털은 보통 serviceKey, KOSIS는 apiKey를 사용합니다. 키는 제공처 요청에만 사용하며 등록 설정에 저장하지 않습니다.</p>`:method==='file'?
      '<label>파일 <input type="file" name="file" accept=".csv,.tsv,.json,.geojson,.xml" required></label><label>문자 인코딩 <select name="encoding"><option value="auto">자동 감지 (UTF-8 / CP949)</option><option value="utf8">UTF-8</option><option value="cp949">CP949</option></select></label><p class="note">CSV, TSV, JSON, GeoJSON, XML · 최대 2 MB</p>':
      '<label>CSV 형식으로 붙여넣기 <textarea name="rows" rows="5" required maxlength="200000" placeholder="동명,인구수,65세이상&#10;대명1동,9000,2400"></textarea></label>'}
    <div id="register-status" role="status" class="form-error"></div>${method==='api'?'<div id="register-preview"></div>':''}<div class="form-actions">${action('이전','register')}${method==='api'?action('연결 테스트','test-api',{icon:'link'}):''}<button class="btn primary">${icon('check',17)} 등록하기</button></div></form>`;
  }
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('input, .method-list button, .close')?.focus();
}

async function register(formElement, test=false) {
  if(formElement.dataset.loading) return;
  formElement.dataset.loading='true';
  const method=formElement.dataset.method, form=new FormData(formElement), status=$('#register-status');
  const signature=method==='api'?apiSignature(form):null;
  const nonce=registerNonce,profileId=state.activeProfileId,projectId=activeProject()?.id,official=registrationCatalog;
  const previous=formElement.dataset.refreshId?state.sources.find(source=>source.id===formElement.dataset.refreshId&&source.type==='API'):null;
  for (const button of formElement.querySelectorAll('button')) button.disabled=true;
  status.textContent=test?'연결 확인 중…':'데이터 확인 중…';
  status.classList.remove('good');
  try {
    let loaded, type;
    if (method==='api') {
      type='API';
      if(pendingApi?.signature===signature)loaded=pendingApi.loaded;
      else if(official?.providerId==='world-bank'&&form.get('endpoint')===official.api){
        const params=new URLSearchParams({indicator:official.sourceId,country:String(form.get('country')).toUpperCase(),start:form.get('start'),end:form.get('end')});
        const response=await fetch('/api/indicator-preview?'+params);
        const data=await response.json();if(!response.ok)throw Error(data.error);
        loaded={rows:data.rows,raw:JSON.stringify(data.rows),format:'JSON',origin:'https://api.worldbank.org',path:'',authMode:'none',officialApi:data.api};
        test=true;
      }else loaded=await fetchApiRows(form);
      if (registerNonce!==nonce || !$('#dialog').open || signature!==apiSignature(new FormData(formElement))) return;
      if (test) {
        pendingApi={signature,loaded};
        const preview=loaded.rows.slice(0,3),keys=columns(preview).slice(0,6).map(({key})=>key);
        status.textContent='연결 성공 · '+fmt(loaded.rows.length)+'개 행 · '+loaded.format;
        if(official){status.textContent+=' · '+(new Blob([loaded.raw]).size/1024).toFixed(1)+' KB · 미리보기 확인 후 등록하세요.';}
        status.classList.add('good');
        formElement.querySelector('#register-preview').innerHTML=keys.length?
          workTable(keys,preview.map(row=>keys.map(key=>escape(row[key])))):'';
        return;
      }
    } else if (method==='file') {
      const file=form.get('file');
      type=String(file.name.split('.').at(-1)).toUpperCase().replace('GEOJSON','GeoJSON');
      if (!['CSV','TSV','JSON','GeoJSON','XML'].includes(type)) throw new Error('CSV, TSV, JSON, GeoJSON, XML 파일을 선택해 주세요.');
      if (file.size>2000000) throw new Error('파일 크기는 최대 2 MB입니다.');
      const raw=decodeTable(await file.arrayBuffer(),String(form.get('encoding')));
      loaded={rows:parseRows(raw,type),raw};
    } else {
      type='직접 입력';
      const raw=String(form.get('rows'));
      loaded={rows:parseRows(raw,'CSV'),raw};
    }
    if (registerNonce!==nonce || !$('#dialog').open||state.activeProfileId!==profileId||activeProject()?.id!==projectId) return;
    const name=String(form.get('title')).trim();
    if (!name) throw new Error('데이터 이름을 입력해 주세요.');
    if(official&&(!loaded.rows.length||loaded.rows.length>10000))
      throw new Error('검색 결과 간편 등록은 1~10,000행을 지원합니다. 큰 파일은 CSV·Excel 분석에서 등록하세요.');
    const now=new Date().toISOString();
    const officialFields=official&&(method==='file'||form.get('endpoint')===official.api)?
      {catalogId:official.id,officialTitle:official.title,officialProvider:official.organization,catalogName:official.provider,officialId:official.sourceId,officialDetail:official.detail,officialCheckedAt:official.checkedAt,coverage:official.coverage,license:official.license||official.terms,originalApi:loaded.officialApi||null,metadataUrl:official.metadataUrl||null,verification:method==='file'?'사용자가 선택한 파일 · 원본 일치 여부 확인 필요':'공식 API 행 확인'}:null;
    const duplicate=loaded.officialApi&&sources().find(item=>item.provenance?.originalApi===loaded.officialApi);
    if(duplicate){
      const project=activeProject();
      if(project&&!project.sourceIds.includes(duplicate.id)&&!persistWorkspace(updateProject(state.workspace,project.id,{sourceIds:[...project.sourceIds,duplicate.id]})))return;
      $('#dialog').close();state.detail=duplicate.id;render();toast('같은 국가와 기간의 기존 자료를 열었습니다.');return;
    }
    const source={...previous,id:previous?.id||crypto.randomUUID(),profileId:state.activeProfileId,visibility:'profile',origin:method,sample:false,
      provenance:{provider:String(form.get('provider')).trim()||'사용자 등록',registeredAt:previous?.createdAt||now,...officialFields},version:(previous?.version||0)+1,createdAt:previous?.createdAt||now,updatedAt:now,
      name,type,category:String(form.get('category')),provider:String(form.get('provider')).trim()||'사용자 등록',rows:loaded.rows,raw:loaded.raw,
      originalFormat:method==='api'?loaded.format:type, originalName:method==='file'?form.get('file').name:'',
      ...(driveSourceRef?.nonce===nonce?{cloudRef:driveSourceRef.file}:{}),size:method==='file'?form.get('file').size:new Blob([loaded.raw]).size};
    if(method==='api') source.api={origin:loaded.origin,method:'GET',format:loaded.format,path:loaded.path,authMode:loaded.authMode,lastSuccess:now};
    if(officialFields&&!source.cloudRef&&ownedProfile()&&cloudSync?.settings().mode==='drive') {
      const extension=String(source.originalFormat).toLowerCase();
      const original=method==='file'?form.get('file'):new Blob([loaded.raw],{type:'application/json'});
      const fileName=method==='file'?original.name:name.replace(/[\\/\u0000-\u001f\u007f]/g,' ')+'.'+extension;
      const head=await storeCloudFile(fileName,original);
      if(registerNonce!==nonce||!$('#dialog').open||state.activeProfileId!==profileId||activeProject()?.id!==projectId) return;
      source.cloudRef=head;
      source.originalName=head.name;
    }
    const detected=sourceMapping(source);
    const extra=numericColumns(source).filter(key=>!Object.values(detected).includes(key));
    const hasStandard=['heat','care','population','senior','facilities'].some(field=>detected[field]);
    if (!previous&&!hasStandard && extra.length===1 && (detected.name || (detected.lat&&detected.lng) || loaded.rows.some(row=>row.__geometry))) {
      source.indicator={key:extra[0],label:extra[0].slice(0,60),unit:'',aggregation:'strict'};
    }
    await saveSources(current=>[source,...current.filter(item=>item.id!==source.id)]);
    const project=state.workspace.projects.find(item=>item.id===projectId&&item.profileId===profileId);
    if (project) {
      const next=updateProject(state.workspace,project.id,{sourceIds:[...new Set([...project.sourceIds,source.id])]});
      if (state.activeProfileId===profileId&&activeProject()?.id===projectId) persistWorkspace(next);
      else if (storage.writeWorkspace(next)) state.workspace=next;
    }
    if (state.activeProfileId!==profileId||activeProject()?.id!==projectId) return;
    $('#dialog').close();
    if (state.page==='research'&&savedResearch()) {
      updateResearch(state.researchId,(plan,research)=>({...plan,sourceIds:[...new Set([...(plan.sourceIds??[]),source.id])],
        data:[...new Set([...(plan.data??[]),source.name])],research:{...research,checked:false,draftStale:Boolean(research.draft)}}));
      render();
      toast('데이터를 등록했습니다.');
      return;
    }
    if (state.page==='discover') {
      selectInput('custom');
      if (state.discovery.ids.size<8) state.discovery.ids.add(source.id);
      state.discovery.error='';
      render();
      toast('데이터를 등록했습니다.');
      return;
    }
    selectInput('custom');
    state.detail=source.id;
    if (state.page==='data') render();
    else location.hash='data';
    toast('데이터를 등록했습니다.');
  } catch (error) {
    if(registerNonce===nonce&&(!signature||signature===apiSignature(new FormData(formElement))))
      status.textContent=error instanceof SyntaxError?'API 응답의 JSON 형식을 확인해 주세요.':error.message;
  } finally {
    delete formElement.dataset.loading;
    for (const button of formElement.querySelectorAll('button')) button.disabled=false;
  }
}
$('#dialog').addEventListener('close',()=>{pendingApi=null;registerNonce++;});

async function openSampleProfile(reset=false) {
  const instanceId=read('sample-instance-id',null)||crypto.randomUUID();
  write('sample-instance-id',instanceId);
  const instance=createSampleWorkspaceInstance(instanceId);
  const old=state.workspace.profiles.find(item=>item.templateId==='sample-daegu-namgu'||item.id===instance.profile.id);
  if (old&&!reset) {location.hash=workspaceRoute(old.id);return;}
  let next={...state.workspace,profiles:state.workspace.profiles.filter(item=>item.id!==old?.id),projects:state.workspace.projects.filter(item=>item.profileId!==old?.id)};
  next=addProfile(next,instance.profile);
  for (const project of instance.projects) next=addProject(next,project);
  next={...next,activeProfileId:instance.profile.id,activeProjectId:null};persistWorkspace(next);
  state.sources=[];selectInput('sample');
  if (reset) {
    await storage.updateSources([],()=>[],old?.id||instance.profile.id).catch(()=>{});
    for (const project of instance.projects) storage.clearProject(project.id);
    if (location.hash.slice(1)===workspaceRoute(instance.profile.id,'home')) {syncRoute();return;}
  }
  location.hash=workspaceRoute(instance.profile.id,'home');
}

const formTemplates=new WeakMap();

function openProjectDialog(project=null,draft=null) {
  const dialog=$('#dialog');
  draftProject=draft;
  const existing=draft&&activeProfile()?.type==='personal'?projectsFor(state.workspace,state.activeProfileId):[];
  const ownerScope=auth.user?'account:'+auth.user.id:'browser';
  const saved=state.workspace.profiles.find(p=>p.type==='personal'&&p.ownerScope===ownerScope)?.templates||{};
  const templates={...projectTemplates,...saved};
  const options=ids=>ids.map(id=>`<option value="${escape(id)}">${escape(templates[id].label)}</option>`).join('');
  dialog.innerHTML=`<div class="dialog-head"><div><h2 id="dialog-title">${project?'프로젝트 이름 변경':'새 프로젝트 만들기'}</h2><p>${project?'표시 이름만 바뀌며 데이터 연결은 유지됩니다.':'목표를 먼저 적으면 필요한 데이터와 분석 단계를 이어서 구성할 수 있습니다.'}</p></div><button type="button" class="close" data-action="close" aria-label="닫기">×</button></div>
    <form id="${project?'project-rename-form':'project-create-form'}" class="form"><label>프로젝트명<input name="title" required maxlength="100" value="${escape(project?.title||draft?.title||'')}"></label>${project?'':`<label>목표<textarea name="objective" rows="3" maxlength="500">${escape(draft?.goal)}</textarea></label>
      ${draft?`<p class="note">${escape(draft.status)} · 필요 자료 ${draft.required.length}개</p><ul>${draft.required.map(item=>'<li>'+escape(item.name)+'</li>').join('')}</ul>`:''}
      ${existing.length?`<label>저장 대상<select name="existing"><option value="">새 프로젝트</option>${existing.map(item=>'<option value="'+escape(item.id)+'">'+escape(item.title)+'</option>').join('')}</select></label><p class="note">기존 프로젝트에는 검토한 과제, 요구사항과 선택 자료만 추가됩니다.</p>`:''}
      <label>프로젝트 템플릿<select name="projectType">${options(['custom'])}<optgroup label="범용 템플릿">${options(['ideation','commercialization','product','experiment','general-research','general-business'])}</optgroup><optgroup label="분야별 분석">${options(['budget-planning','population-policy','welfare-accessibility','local-commerce','urban-safety'])}</optgroup><optgroup label="내 템플릿" data-personal-templates>${options(Object.keys(saved))}</optgroup></select></label>
      <div class="form-actions"><button type="button" class="btn" data-action="recommend-project">기본 템플릿 추천</button><button type="button" class="btn" data-action="generate-template">AI 템플릿 생성</button></div><p data-template-feedback role="status"></p><div data-template-tip class="note">목표를 입력하면 AI가 작업 단계를 구성합니다.</div>
      <details><summary>사용 기능 조정</summary>${moduleOptions(draft?projectTemplates[draft.template].modules:[])}</details>`}<div class="form-actions"><button type="button" class="btn" data-action="close">취소</button><button class="btn primary">${project?'저장':draft?'검토 완료 및 저장':'프로젝트 만들기'}</button></div></form>`;
  if(!project) formTemplates.set($('#project-create-form'),templates);
  if(draft) setTemplate($('#project-create-form'),draft.template);
  if(!dialog.open) dialog.showModal();
}

function moduleOptions(enabled) {
  return `<fieldset class="module-options"><legend>사용 기능</legend>${Object.values(projectModules).filter(m=>m.requiredModule).map(m=>`<label><input type="checkbox" name="modules" value="${m.requiredModule}" ${enabled.includes(m.requiredModule)?'checked':''}> ${m.label}</label>`).join('')}</fieldset>`;
}

function projectSettings() {
  const project=activeProject(),dialog=$('#dialog');
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">프로젝트 설정</h2>${action('닫기','close')}</div><form class="form" id="project-settings-form"><label>목표<textarea name="objective" maxlength="500">${escape(project.objective)}</textarea></label>${moduleOptions(projectMenu(project).map(item=>item.requiredModule).filter(Boolean))}<button class="btn primary">저장</button></form>`;
  dialog.showModal();
}

function privateProfile() {
  const scope=auth.user?'account:'+auth.user.id:'browser';
  const current=activeProfile();
  const isPersonal=p=>p?.type==='personal'&&p.ownerScope===scope&&p.workspaceName!==cityTwinProject.title&&p.templateId!==cityTwinProject.id;
  if (isPersonal(current)) return current;
  const found=state.workspace.profiles.find(isPersonal);
  if (found) return found;
  const profile=createProfile({name:auth.user?.name||'내 프로필',workspaceName:'내 작업공간',ownerScope:scope});
  const next=addProfile(state.workspace,profile);
  return storage.writeWorkspace(next)?(state.workspace=next,profile):null;
}

function openWelcomeDataDiscovery() {
  const profile=privateProfile();
  if(!profile) return false;
  state.discovery.mode='data';
  location.hash=workspaceRoute(profile.id,'discover');
  return true;
}

async function generateTemplate(button) {
  const form=button.form,goal=form.elements.objective.value.trim(),feedback=form.querySelector('[data-template-feedback]');
  if(!goal) {feedback.textContent='어떤 프로젝트를 만들고 싶은지 목표를 입력하세요.';form.elements.objective.focus();return;}
  const selected=form.elements.projectType.value;
  button.disabled=true;feedback.textContent='목표에 맞는 작업 단계를 구성하고 있습니다…';
  try {
    const response=await fetch('/api/analyze',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({question:goal,context:{generateTemplate:true}})});
    const result=await response.json();
    if(!response.ok||!result.template) throw Error(result.error||'AI 템플릿을 생성하지 못했습니다.');
    if(!form.isConnected||!form.closest('dialog')?.open) return;
    if(goal!==form.elements.objective.value.trim()||selected!==form.elements.projectType.value) {feedback.textContent='입력이 변경되었습니다. 현재 목표로 다시 생성해 주세요.';return;}
    const id='ai-'+crypto.randomUUID();
    formTemplates.get(form)[id]=result.template;
    form.querySelector('[data-personal-templates]').append(new Option(result.template.label,id));
    setTemplate(form,id);
    state.assistant.wallet=applyCreditUsage(state.assistant.wallet,result.usage||{});write('assistant-wallet',state.assistant.wallet);
    feedback.textContent='단계를 확인하세요. 프로젝트를 만들면 내 템플릿에 저장되어 다시 사용할 수 있습니다.';
  } catch(error) {feedback.textContent=error.message;} finally {button.disabled=false;}
}

function setTemplate(form,id) {
  const template=formTemplates.get(form)[id]||projectTemplates.custom;
  form.elements.projectType.value=id;
  for (const input of form.querySelectorAll('[name="modules"]')) input.checked=template.modules.includes(input.value);
  if(template.stages) {
    form.querySelector('[data-template-tip]').innerHTML='<strong>진행 단계</strong><ol>'+template.stages.map(step=>'<li>'+escape(step.title)+'</li>').join('')+'</ol>';
    return;
  }
  form.querySelector('[data-template-tip]').textContent=template.modules.length?'필요 자료: '+[...new Set(Object.values(projectModules).filter(m=>template.modules.includes(m.requiredModule)).flatMap(m=>m.requiredData))].join(' · '):'필요한 기능을 직접 선택할 수 있습니다.';
}

function saveBudgetAction(actionName,data,id) {
  const model=readBudget(),project=activeProject();
  if (actionName==='docx'||actionName==='report-download') {
    let snapshot=model.reports.find(r=>r.id===id);
    if (actionName==='docx') {
      snapshot={id:crypto.randomUUID(),at:new Date().toISOString(),revision:model.revision,sections:budgetDocument(model,evaluateBudget(model))};
      model.reports.push(snapshot);
      if (!storage.writeProject(project.id,'budget-model',model)) return;
      render();
    }
    if (snapshot) (actionName==='docx'?downloadReport:downloadBlob)('예산 편성 검토.docx',createWorkspaceDocx(project.title,snapshot.sections));
    return;
  }
  if (actionName==='csv') {
    download('사업별 예산.csv',csv([['사업','요구액','배분액','지역'],...evaluateBudget(model).lines.map(l=>[l.name,l.request,l.amount,l.region])]));
    return;
  }
  updateBudget(model,actionName,data,id);
  if (storage.writeProject(project.id,'budget-model',model)) render();
}

document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  const menu=$('#sidebar').querySelector('.mobile-project-menu[open]');
  if(menu){menu.open=false;menu.querySelector('summary').focus();}
});
document.addEventListener('click',event=>{
  if (!(event.target instanceof Element)) return;
  const mobileMenu=$('#sidebar').querySelector('.mobile-project-menu[open]');
  if(mobileMenu&&(!mobileMenu.contains(event.target)||event.target.closest('a'))) mobileMenu.open=false;
  const item=event.target.closest('button, a[href="#data"]');
  if (!item) return;
  if(item.dataset.hubTask&&isHubRoute()){
    if($('#dialog').open)$('#dialog').close();
    openHubTask(item.dataset.hubTask,item.dataset.hubProject);return;
  }
  if(item.dataset.action==='hub-all'&&isHubRoute()){
    const profile=activeProfile(),dialog=$('#dialog');
    dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">전체 프로젝트</h2>${action('닫기','close')}</div><div class="hub-choice">${hubProjects().map(p=>`<button class="btn" data-hub-task="dashboard" data-hub-project="${escape(p.id)}">${escape(p.title)}</button>`).join('')||action('새 프로젝트 만들기','project-new')}</div>`;
    dialog.showModal();return;
  }
  if(item.dataset.action==='hub-stop'){hubController?.abort();return;}
  if(item.hasAttribute('data-analysis-stop')) {specialistJob?.abort();return;}
  if (item.matches('a[data-setup-signup]')) {
    try {sessionStorage.setItem('city-twin-demo-goal',state.demo.question.trim());}
    catch { /* Sign-in remains available without browser storage. */ }
    return;
  }
  const {action:act,topic,selectDistrict,filter,source,report,method,welcomeExample,section:sidebarSection}=item.dataset;
  const {studioLoad,studioClone,studioDelete,kpi}=item.dataset;
  if(act==='deep-detail'){
    const key=item.dataset.key,source=scopedSources().find(s=>s.id===key),j=relationships(scopedSources()).find(pair=>pair.id===key);
    if(!source&&!j)return;
    const target=document.querySelectorAll(source?'#deep-stage-0 details':'#deep-stage-1 details');
    const index=source?scopedSources().findIndex(s=>s.id===source.id):relationships(scopedSources()).findIndex(pair=>pair.id===key);
    const detail=target[index];if(detail){detail.open=true;detail.scrollIntoView({block:'center'});detail.querySelector('summary')?.focus();}return;
  }
  if(act==='deep-jump'){const el=document.getElementById('deep-stage-'+item.dataset.key);el?.focus();el?.scrollIntoView({block:'start'});return;}
  if(act==='deep-review'){
    const p=activeProject(),d=deepRead(p),i=Number(item.dataset.key),signature=reviewSignature(i,scopedSources(),studioEvidence(),d);
    if(!signature)return;
    const reviews={...d.reviews,[i]:d.reviews?.[i]===signature?null:signature};
    if(deepSave(p,{reviews},'단계 검토 · '+item.title))refreshDeepReview(item,reviews[i]?'단계 검토를 완료했습니다.':'단계 검토 완료를 취소했습니다.');
    return;
  }
  if(act==='deep-generate'){void deepGenerate();return;}
  if(act==='deep-search'){pendingDeepSearch={project:activeProject().id,query:item.dataset.key};location.hash=projectHref('data');return;}
  if(act==='deep-join'){const p=activeProject(),joins=new Set(deepRead(p).joins||[]),key=item.dataset.key;
    if(joins.has(key))joins.delete(key);else if(relationships(scopedSources()).some(j=>j.id===key&&j.overlap))joins.add(key);
    if(deepSave(p,{joins:[...joins]},'결합 기준 검토'))refreshDeepReview(item,joins.has(key)?'결합 기준 확인을 저장했습니다.':'결합 기준 확인을 취소했습니다.');return;}
  if(act==='deep-apply'||act==='deep-sim'){
    const p=activeProject(),a=deepRead(p).alternatives?.find(r=>r.id===item.dataset.key);if(!a)return;
    if(act==='deep-sim'){if(projectMenu(p).some(m=>m.id==='simulation')&&deepSave(p,{simulationAlternative:a.id},'시뮬레이션 검토 대상 선택'))location.hash=projectHref('simulation');return;}
    const nodes=workflowNodes(p);if(nodes.some(n=>n.deepAlternative===a.id))return toast('이미 업무 단계에 반영했습니다.');
    if(nodes.length>=50)return toast('업무 단계는 최대 50개입니다.');
    if(storage.writeProject(p.id,'workflow',[...nodes,{id:crypto.randomUUID(),deepAlternative:a.id,title:a.title,description:a.method||a.description,validation:a.validation,status:'시작 전'}]))toast('업무 단계에 추가했습니다.');return;
  }
  if(item.dataset.storageAction) {void storageAction(item);return;}
  if(item.dataset.studioAction) {handleStudioClick(item);return;}
  if(item.dataset.needEdit!==undefined) {openRequirement(item.dataset.needEdit);return;}
  if(item.dataset.agentCancel!==undefined){catalogJob?.abort();catalogJob=null;catalogState={goal:catalogState.goal};render();return;}
  if(item.dataset.catalogNeed!==undefined) {
    const candidate=catalogState.records?.[Number(item.dataset.catalogNeed)];
    if(candidate) openRequirement('',candidate);
    return;
  }
  if(item.dataset.catalogAi!==undefined) {
    state.assistant.open=true;renderFloatingAssistant();
    const input=$('#floating-assistant textarea');
    if(!input) {toast('마이페이지에서 AI Chat을 켜 주세요.');return;}
    input.value='프로젝트 목표와 자료 요구사항에 맞는 공식 제공처, 검색어, 지역, 기간, 필요 열, 단위, 결합 키와 분석 방법을 제안해 주세요. 존재 확인이 되지 않은 데이터명, 다운로드 URL, API 주소는 제안하지 마세요.';
    input.focus();return;
  }
  if(item.dataset.catalogCompare!==undefined) {
    const candidate=catalogState.records?.[Number(item.dataset.catalogCompare)],project=activeProject();
    if(!candidate||!project) return;
    const dialog=$('#dialog'),sources=scopedSources().filter(source=>!legacyPreview(source));
    dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">결합 조건 검토</h2>${action('닫기','close')}</div>
      <p>${escape(candidate.title)} · ${escape(candidate.coverage||'기간 확인 필요')} · ${escape(candidate.region||'지역 확인 필요')}</p>
      ${workTable(['보유 데이터셋','등록 범위','열 후보'],sources.map(source=>[escape(source.name),escape(datasetRange(source)),escape(datasetColumns(source).slice(0,30).join(', '))]))}
      <p class="note">외부 자료를 등록한 뒤 실제 열, 지역 코드와 기준일 값을 비교해 결합 가능성을 확인하세요.</p>`;
    if(!dialog.open) dialog.showModal();
    return;
  }
  if(item.dataset.catalogRegister!==undefined||item.dataset.catalogFile!==undefined) {
    const api=item.dataset.catalogRegister!==undefined;
    const candidate=catalogState.records?.[Number(api?item.dataset.catalogRegister:item.dataset.catalogFile)];
    if(!candidate||(api&&!/^https:\/\/api\.worldbank\.org\/v2\/country\/KOR\/indicator\/[A-Z0-9.]+\?format=json&source=2&per_page=100$/.test(candidate.api))) return;
    const existing=!api&&sources().find(s=>s.provenance?.catalogId===candidate.id);
    if(existing){
      const project=activeProject();
      if(project&&!project.sourceIds.includes(existing.id)){
        if(!persistWorkspace(updateProject(state.workspace,project.id,{sourceIds:[...project.sourceIds,existing.id]})))return;
        toast('보관함의 기존 자료를 프로젝트에 연결했습니다.');
      }else toast('이미 등록된 자료를 엽니다.');
      state.detail=existing.id;render();return;
    }
    openRegistration(api?'api':'file');
    registrationCatalog=candidate;
    const form=$('#register-form');
    form.elements.title.maxLength=Math.max(100,candidate.title.length);
    form.elements.title.value=candidate.title;
    form.elements.provider.maxLength=Math.max(70,candidate.organization?.length||0);
    form.elements.provider.value=candidate.organization||'';
    if(api) {
      const year=new Date().getFullYear();
      form.querySelector('#register-preview').insertAdjacentHTML('beforebegin',`<div class="work-fields"><label>국가 코드<input name="country" required value="KOR" pattern="[A-Za-z]{3}" maxlength="3"></label><label>시작 연도<input required name="start" type="number" value="${year-10}"></label><label>종료 연도<input required name="end" type="number" value="${year}"></label></div>`);
      form.elements.endpoint.value=candidate.api;
      form.elements.format.value='JSON';
      form.elements.path.value='1';
      form.elements.auth.value='none';
      updateApiAuthFields(form);
      void register(form,true);
    }
    return;
  }
  if(item.dataset.proposalProject!==undefined) {
    const plan=state.discovery.plans[Number(item.dataset.proposalProject)];
    if(plan) openProjectDialog(null,{...projectDraft(state.discovery.question||plan.what,plan,
      sources().filter(source=>plan.sourceIds.includes(source.id))),profileId:state.activeProfileId});
    return;
  }
  if(act==='welcome-project-draft'&&state.demo.draft) {openProjectDialog(null,state.demo.draft);return;}
  if(act==='welcome-data-start') {
    if(auth.user) openWelcomeDataDiscovery();
    else location.hash='account/data';
    return;
  }
  if(act==='project-execution') {openProjectExecution();return;}
  if(item.dataset.workflowView&&['list','flow','board'].includes(item.dataset.workflowView)) {workflowView=item.dataset.workflowView;render();return;}
  if(item.dataset.workflowOpen) {openStage(item.dataset.workflowOpen);return;}
  if(item.dataset.workflowBlock&&activeStage) {openStage(activeStage,item.dataset.workflowBlock);return;}
  if(item.dataset.workflowBlockDelete||item.dataset.workflowUp||item.dataset.workflowDown) {
    const operation=item.dataset.workflowBlockDelete?'delete':item.dataset.workflowUp?'up':'down';
    if(operation!=='delete'||confirm('이 문서 블록을 삭제할까요?'))
      changeStageBlocks(operation,{id:item.dataset.workflowBlockDelete||item.dataset.workflowUp||item.dataset.workflowDown});
    return;
  }
  if(item.dataset.workflowCheck) {
    const [blockId,index]=item.dataset.workflowCheck.split(':'),project=activeProject();
    const block=project&&workflowNodes(project).find(node=>node.id===activeStage)?.blocks?.find(entry=>entry.id===blockId);
    const lines=block?.text.split('\n');
    if(block?.type==='checklist'&&lines[index]!==undefined) {
      lines[index]=lines[index].startsWith('[x] ')?lines[index].slice(4):'[x] '+lines[index].replace(/^\[ \]\s*/,'');
      changeStageBlocks('save',{...block,text:lines.join('\n')});
    }
    return;
  }
  if(item.dataset.workflowCopy) {
    const project=activeProject(),nodes=project&&workflowNodes(project),node=nodes?.find(entry=>entry.id===item.dataset.workflowCopy);
    if(!node) return;
    const copy={...node,id:crypto.randomUUID(),title:node.title.slice(0,113)+' 복제본',status:'시작 전'};
    try {if(storage.writeProject(project.id,'workflow',saveWorkflowStep(nodes,copy,nodes.indexOf(node)+1))) {openStage(copy.id);render();}}
    catch(error) {toast(error.message);}
    return;
  }
  if(item.dataset.workflowAi) {
    const project=activeProject(),node=project&&workflowNodes(project).find(entry=>entry.id===item.dataset.workflowAi);
    if(node) {
      const status=statusOfStep(node,workflowNodes(project),requirementsOf(project),scopedSources(),staleDataset);
      if(status.blocked) {toast(status.label+' · '+status.reason);return;}
      openProjectExecution([node.title,node.description].filter(Boolean).join(' · ').slice(0,1000));
    }
    return;
  }
  if(item.dataset.workflowSource) {
    if(!scopedSources().some(source=>source.id===item.dataset.workflowSource)) return;
    $('#dialog').close();
    if(state.page==='data') {state.detail=item.dataset.workflowSource;render();}
    else {pendingDatasetDetail=item.dataset.workflowSource;route('data');}
    return;
  }
  if(item.dataset.workflowFile) {
    const project=activeProject();
    if(!project||!workflowRefs(project).file.some(file=>file.id===item.dataset.workflowFile)) return;
    const head=cloudSync?.head(item.dataset.workflowFile);
    if(head) void cloudFileAction('open',head).catch(error=>toast(error.message));
    return;
  }
  if (item.dataset.assistantProposal!==undefined) {
    const project=activeProject(),messages=assistantMessages(),index=Number(item.dataset.assistantProposal),message=messages[index];
    const title=message?.proposal?.title;
    if (!project||message.applied||message.proposal?.type!=='add-workflow-step'||typeof title!=='string'||!title.trim()||title.length>120) return;
    if (!confirm('현재 프로젝트에 다음 업무 단계를 추가할까요?\n'+title)) return;
    const node={id:crypto.randomUUID(),title,status:'시작 전'};
    const nodes=workflowNodes(project);
    if(nodes.length>=50) {toast('업무 단계는 최대 50개입니다.');return;}
    if (storage.writeProject(project.id,'workflow',saveWorkflowStep(nodes,node,nodes.length))) {
      persistAssistantMessages(messages.map((entry,i)=>i===index?{...entry,applied:true}:entry));
      render();toast('업무 단계를 추가했습니다.');
    }
    return;
  }
  if (item.dataset.recommendProject) {
    const project=projectsFor(state.workspace,state.activeProfileId).find(p=>p.id===item.dataset.recommendProject);
    const source=state.sources.find(s=>s.id===item.dataset.recommendSource), section=item.dataset.recommendSection;
    if (!project||!source||!projectMenu(project).some(m=>m.id===section)) return;
    if (!project.sourceIds.includes(source.id)) {
      if (!confirm(`“${project.title}”에 “${source.name}” 자료를 연결할까요?`)) return;
      if (!persistWorkspace(updateProject(state.workspace,project.id,{sourceIds:[...project.sourceIds,source.id]}))) return;
    }
    location.hash=projectRoute(project.profileId,project.id,section);
    return;
  }
  if (item.dataset.budgetAction) {
    const key=item.dataset.budgetAction;
    if ((key==='apply-suggestion'||key==='load-scenario')&&!confirm('현재 편집 중인 배분안을 변경할까요?')) return;
    let data=null;
    if (key==='select-scenario') {
      const reason=prompt('이 배분안을 현재 검토안으로 적용할 이유를 입력하세요.');
      if (!reason?.trim()) return;
      data=new FormData();data.set('reason',reason.trim());
    }
    try {saveBudgetAction(key,data,item.dataset.key);} catch(error) {toast(error.message);}
    return;
  }
  if (act==='project-settings'&&activeProject()) {projectSettings();return;}
  if (act==='generate-template') {void generateTemplate(item);return;}
  if (act==='recommend-project') {setTemplate(item.form,recommendTemplate(item.form.elements.objective.value));return;}
  if (act==='auth-login'||act==='auth-signup') {if(!auth.busy){auth.mode=act.slice(5);auth.error='';render();}return;}
  if (act==='auth-logout') {void logout();return;}
  if (act==='analysis-export'&&analysisRecord()?.result) {const result=analysisRecord().result;download('분석 결과.csv',csv([result.headers,...result.rows]));return;}
  if (act==='project-docx') {
    const project=activeProject(),linked=scopedSources();
    const items=storage.readProject(activeProject().id,'analysis-results',{});
    const selected=project.reviewConfig?.problemDraft;
    const sections=[{heading:'프로젝트 목표',lines:[project.objective,...(selected?.questions||[])]},
      {heading:'필수 자료와 검증 상태',lines:[],rows:[['자료','필수 여부','검증 상태','출처'],...requirementsOf(project).map(item=>[
        item.name,item.required?'필수':'선택',requirementStatus(item,linked,staleDataset),item.source||''
      ])]},
      {heading:'실행 단계와 검증',lines:[],rows:[['단계','상태','산출물','검증 기준'],...workflowNodes(project).map(node=>[
        node.title,node.status,node.output||'',node.validation||''
      ])]},
      {heading:'활용 자료 및 출처',lines:linked.map(s=>[s.name,s.provider,'v'+(s.version||1),s.sample?'시연 자료':'등록 자료',datasetRowCount(s)+'행'].join(' · '))},
      {heading:'원본 품질',rows:[['자료','검사 범위','결측값','중복 행'],...linked.map(source=>{
        const q=requirementQuality({},source);
        return [source.name,q.range,Array.isArray(q.nulls)?q.nulls.reduce((sum,n)=>sum+n,0):q.nulls??'미확인',q.duplicateRows??'미확인'];
      })]},
      {heading:'결합 키 검토',lines:relationships(linked).map(j=>[j.left,j.a+' ↔ '+j.b,j.right,'공통 키 '+j.overlap,'중복 일치 '+j.duplicates,(deepRead(project).joins||[]).includes(j.id)?'담당자 기준 확인':'검증 필요'].join(' · '))},
      ...studioSimulations().map(r=>({heading:r.title,lines:(r.metrics||[]).map(m=>[m.label,m.value,m.unit].filter(v=>v!=null).join(' '))})),
      ...['hypotheses','alternatives','requests'].flatMap(key=>(deepRead(project)[key]||[]).map(item=>({heading:item.title,lines:[item.status||'검토 제안',item.description,item.method,item.target,item.resources,item.effect,item.limits,item.validation,item.opinion,...(item.refs||[]).map(r=>r.title+' · '+r.version)].filter(Boolean)}))),
      ...investigationRecords(project).map(r=>({heading:r.topic+' · '+r.actor,lines:[r.at,r.text,...(r.answer?['AI 검토 제안',r.answer]:[]),...r.evidence.flatMap(ref=>[ref.title+' · '+ref.version,...(ref.lines||[]),...(ref.provenance||[]).map(p=>p.name+' · v'+p.version)])]})),
      ...Object.entries(items).filter(([,entry])=>entry.result).map(([id,{result,at}])=>({heading:projectModules[id]?.label||id,
      lines:[result.note,'계산 시점 '+at,...(needsRefresh(result)?['연결 원본 갱신 필요. 이 보고서는 저장된 분석을 포함합니다.']:[]),
        ...result.provenance.flatMap(ref=>{
          const original=ref.officialSource||linked.find(s=>s.id===ref.id&&(s.version||1)===(ref.version||1))?.provenance;
          return original?.officialDetail?[[original.officialTitle,original.officialProvider,original.officialId,original.officialDetail,original.originalApi,original.officialCheckedAt,original.license,original.verification,ref.columns?.join(', ')].filter(Boolean).join(' · ')]:[];
        }),...result.provenance.map(ref=>[ref.name,'v'+ref.version,ref.range,ref.rowCount==null?'':ref.rowCount+'행',ref.originalVersion].filter(Boolean).join(' · '))],
      rows:[result.headers,...result.rows.slice(0,300).map(row=>row.map(formatAnalysisValue))]}))];
    downloadReport('프로젝트 결과 보고서.docx',createWorkspaceDocx(activeProject().title,sections));return;
  }
  if (item.dataset.workflowEdit) {workflowEditor(item.dataset.workflowEdit);return;}
  if (item.dataset.workflowDelete) {
    if (!confirm('업무 단계를 삭제할까요?')) return;
    const id=item.dataset.workflowDelete,nodes=workflowNodes(activeProject()).filter(n=>n.id!==id).map(n=>
      predecessorIds(n).includes(id)?{...n,depends:'',dependsOn:predecessorIds(n).filter(ref=>ref!==id)}:n);
    if (storage.writeProject(activeProject().id,'workflow',nodes)) {$('#dialog').close();render();}
    return;
  }
  if (act==='assistant-open') {state.assistant.open=true;renderFloatingAssistant();$('#floating-assistant textarea')?.focus();return;}
  if (act==='assistant-close') {state.assistant.open=false;renderFloatingAssistant();return;}
  if (act==='open-sample-profile') {void openSampleProfile();return;}
  if (act==='sample-reset') {if(confirm('이 체험에서 변경한 데이터와 프로젝트를 초기 상태로 되돌릴까요?')) void openSampleProfile(true);return;}
  if (act==='profile-new') {state.creatingProfile=true;state.setup={step:0,draft:{}};route('setup');return;}
  if (act==='project-new'||act==='new-blank-project') {openProjectDialog();return;}
  if (act==='project-rename'&&activeProject()) {openProjectDialog(activeProject());return;}
  if (act==='project-favorite'&&activeProject()) {persistWorkspace(updateProject(state.workspace,activeProject().id,{favorite:!activeProject().favorite}));render();return;}
  if (act==='project-workflow'&&activeProject()) {location.hash=projectRoute(activeProfile().id,activeProject().id,'workflow');return;}
  if (act==='project-data'&&activeProject()) {location.hash=projectRoute(activeProfile().id,activeProject().id,'data');return;}
  if (act==='workflow-add'&&activeProject()) {
    workflowEditor();
    return;
  }
  if (kpi!==undefined && state.studio.result) {
    const module=policyModules[state.studio.type],result=state.studio.result;
    const details=[
      ['총 가용 예산','사용자 입력 예산',state.studio.variables.budget],['총 예상 사업비','설치비 + 운영비',result.total],
      [module.unitLabel,'사용자 입력 수량',state.studio.variables.units],[module.beneficiaryLabel,'수량 × 단위 수용량(대상 인구 상한)',result.beneficiaries],
      ['예상 접근률','기존 접근률 + 신규 수혜량 ÷ 대상 인구',result.after],['접근률 변화','시행 후 예상 - 시행 전',result.change],
      ['수혜 단위당 사업비','총사업비 ÷ 신규 수혜량',result.perBeneficiary],['잔여 예산','가용 예산 - 총사업비',result.remaining]
    ][Number(kpi)];
    $('#dialog').innerHTML=`<div class="dialog-head"><div><h2 id="dialog-title">${escape(details[0])}</h2><p>산출 근거</p></div><button type="button" class="close" data-action="close" aria-label="닫기">×</button></div><dl class="details"><dt>산출식</dt><dd>${escape(details[1])}</dd><dt>계산값</dt><dd>${fmt(details[2])}</dd><dt>사용 데이터</dt><dd>${scopedSources().map(source=>escape(source.name)).join(' · ')}</dd><dt>분석 방법</dt><dd>${escape(result.method)}</dd><dt>기준일</dt><dd>등록 데이터의 기준일 확인 필요</dd></dl>`;
    $('#dialog').showModal();return;
  }
  if (studioLoad||studioClone||studioDelete) {
    const found=state.studio.scenarios.find(entry=>entry.id===(studioLoad||studioClone||studioDelete));
    if (!found) return;
    if (studioDelete) state.studio.scenarios=state.studio.scenarios.filter(entry=>entry.id!==studioDelete);
    else if (studioClone) state.studio.scenarios=[...state.studio.scenarios,{...structuredClone(found),id:crypto.randomUUID(),name:found.name+' 복사본'}];
    else Object.assign(state.studio,{type:found.type,variables:structuredClone(found.variables),result:structuredClone(found.result),targetEvidence:found.targetEvidence||null,scenarioName:found.name});
    saveStudio();render();return;
  }
  if (welcomeExample!==undefined || act==='welcome-local') {
    const example=examples[Number(welcomeExample??0)];
    if (!example||state.demo.busy) return;
    if(act==='welcome-local') return runWelcomeDemo(example.question);
    Object.assign(state.demo,{question:example.question,result:null});
    render();
    $('#welcome-question').focus();
    return;
  }
  if (item.dataset.projectId!==undefined) {
    if (item.dataset.projectId===cityTwinProject.id) {
      void openSampleProfile();
      return;
    }
    if (selectDashboardPlan(item.dataset.projectId)) route('dashboard');
    return;
  }
  if (act==='welcome-back') {showSetupStep(state.setup.step-1);return;}
  if (act==='welcome-map') {
    selectInput('sample');
    state.topic='heat';
    state.result=null;
    route('geography');
    return;
  }
  if (act==='welcome-discover') {
    if (activeProfile()?.type!=='sample') {openProjectDialog();return;}
    if (!state.discovery.question) state.discovery.question=state.profile?.goal??'';
    route('discover');
    return;
  }
  const {discoverMode,discoverMap,discoverSim,discoverSave,discoverDownload,researchOpen,researchStage,dashboardDistrict}=item.dataset;
  if (dashboardDistrict!==undefined) {chooseDashboardDistrict(dashboardDistrict);return;}
  if (act==='dashboard-map') {openPlanAnalysis(dashboardPlan(),'geography');return;}
  if (act==='research-dashboard') {
    const plan=savedResearch();
    if (plan&&selectDashboardPlan(plan.id)) route('dashboard');
    return;
  }
  if (researchOpen!==undefined) {
    const plan=state.discovery.plans[researchOpen];
    const saved=plan&&saveDiscovered(plan);
    if (saved) route('research/'+saved.id);
    return;
  }
  if (researchStage) {
    state.researchStage=researchStage;
    render();
    document.querySelector(`[data-research-stage="${researchStage}"]`)?.focus({preventScroll:true});
    return;
  }
  if (act==='research-register') {openRegistration();return;}
  if (act==='research-map'||act==='research-sim') {openPlanAnalysis(savedResearch(),act==='research-map'?'geography':'simulation');return;}
  if (['research-export','research-verify','research-draft'].includes(act)) {
    const plan=savedResearch();
    if (!plan) return;
    const picked=researchSources(plan), evidence=pairEvidence(picked,investigatePair(plan,picked));
    if (act==='research-export') {
      download('CITY-TWIN-AI-과제조사.md',researchMarkdown(plan,picked.map(source=>source.name+(source.sample?' (시연)':'')),evidence),'text/markdown;charset=utf-8');
      return;
    }
    if (updateResearch(plan.id,(item,research)=>({...item,research:act==='research-draft'?
      {...research,draftStale:false,draft:draftSolution(item,research,evidence,priorityDistricts(picked,item.topic).slice(0,3).map(row=>row.name))}:{...research,checked:!research.checked}}))) render();
    return;
  }
  if (discoverMode) {
    Object.assign(state.discovery,{mode:discoverMode,error:'',plans:[],joins:[]});
    render();
    $(`[data-discover-mode="${discoverMode}"]`)?.focus();
    return;
  }
  if (discoverMap!==undefined) {openDiscoveredAnalysis(discoverMap,'geography');return;}
  if (discoverSim!==undefined) {openDiscoveredAnalysis(discoverSim,'simulation');return;}
  if (discoverSave!==undefined) {
    const plan=state.discovery.plans[discoverSave];
    if (!plan) return;
    if (saveDiscovered(plan)) toast('행정과제 검토 목록에 저장했습니다.');
    return;
  }
  if (discoverDownload) {
    const plan=state.savedPlans.find(item=>item.id===discoverDownload);
    if (plan) download('CITY-TWIN-AI-행정과제.csv',csv([
      ['과제',plan.title],...Object.entries(questions).map(([key,label])=>[label,plan[key]]),
      ['사용 자료',(plan.data??[]).join(' / ')],['추가 자료',plan.missing.join(' / ')],
      ['확인 범위',plan.scope],['결과물',plan.output],['개선안',plan.action]
    ]));
    return;
  }
  if (act==='discover-register') {openRegistration();return;}
  if (act==='clear-discovery-context') {state.planContext=null;state.result=null;render();return;}
  if (item.matches('a[href="#data"]') && state.page==='data') {state.detail=null;render();return;}
  if (topic) {state.topic=topic;state.result=null;state.unitCost='';state.impact='';if(activeProject()) storage.writeProject(activeProject().id,'map-settings',{district:state.district,topic});render();return;}
  if (selectDistrict) {chooseDistrict(selectDistrict);return;}
  if (filter) {state.filter=filter;render();return;}
  if (source) {
    state.detail=source;
    if (state.page==='data') render(); else location.hash='data';
    return;
  }
  if (report) {
    const result=state.scenarios.find(item=>item.id===report);
    if (!result) return;
    download('CITY-TWIN-AI-정책시뮬레이션.csv',csv([
      ['대상','정책','자료','자료명','기준 값','기준 단위','모의 결과','결과 단위','설치 가능','소요액(원)','예산(원)','가정','저장일'],
      [result.district,result.label,result.input==='sample'?'시연용 샘플':'등록 데이터',result.sources?.join(' / '),result.baseline,result.baselineUnit,result.after,result.unit,result.affordable,result.spend,result.budget,result.explanation,result.date]
    ]));return;
  }
  if (method==='table') {openFileAnalysis();return;}
  if (method) {openRegistration(method);return;}
  if (act==='sidebar-section'&&sidebarSection) {
    state.sidebarSections={...state.sidebarSections,[sidebarSection]:state.sidebarSections?.[sidebarSection]===false};
    write('sidebar-sections',state.sidebarSections);render();return;
  }
  if (act==='collapse') {
    state.collapsed=!state.collapsed;
    write('collapsed',state.collapsed);
    render();
    $('#sidebar [data-action="collapse"]')?.focus({preventScroll:true});
    return;
  }
  if (['studio-left','studio-right','studio-compare'].includes(act)) {
    state.studio[act==='studio-left'?'leftOpen':act==='studio-right'?'rightOpen':'compareOpen']=!state.studio[act==='studio-left'?'leftOpen':act==='studio-right'?'rightOpen':'compareOpen'];
    saveStudio();render();return;
  }
  if (act==='studio-reset') {state.studio.variables=defaultVariables(state.studio.type);state.studio.result=null;saveStudio();render();return;}
  if (act==='studio-new') {state.studio.active=false;state.studio.request='';state.studio.result=null;saveStudio();render();return;}
  if (act==='studio-save') {
    if (!state.studio.result) {toast('먼저 시뮬레이션을 실행해 주세요.');return;}
    const entry={id:crypto.randomUUID(),name:state.studio.scenarioName,type:state.studio.type,variables:structuredClone(state.studio.variables),result:structuredClone(state.studio.result),targetEvidence:state.studio.targetEvidence,date:new Date().toISOString()};
    state.studio.scenarios=[entry,...state.studio.scenarios];saveStudio();render();toast('시나리오를 저장했습니다.');return;
  }
  if (act==='studio-docx') {
    if (!state.studio.result) {toast('먼저 시뮬레이션을 실행해 주세요.');return;}
    const blob=createPolicyDocx({title:policyModules[state.studio.type].title,region:cityTwinProject.region,module:policyModules[state.studio.type],variables:state.studio.variables,result:state.studio.result,sources:scopedSources(),scenarioName:state.studio.scenarioName});
    downloadReport('정책 시뮬레이션.docx',blob);return;
  }
  if (act==='print-report') {window.print();return;}
  if (act==='register') {openRegistration();return;}
  if (act==='tabular-analysis') {openFileAnalysis();return;}
  if (act==='dataset-geography') {void prepareGeography(item);return;}
  if (act==='close') {$('#dialog').close();return;}
  if (act==='test-api') {
    const form=$('#register-form');
    const fields=form.elements;
    if([fields.endpoint,fields.secret,fields.param,fields.headerName].every(field=>field.reportValidity())) void register(form,true);
    return;
  }
  if (act?.startsWith('go-')) {route(act.slice(3));return;}
  if (act==='export') {
    const topic=topicInfo();
    download('CITY-TWIN-AI-행정동지표.csv',csv([
      ['자료','지역·지점','총인구','고령인구','시설 수',topic.label+(topic.unit?' ('+topic.unit+')':''),'위도','경도'],
      ...rows().map(row=>[state.input==='sample'?'시연용 샘플':'등록 데이터',row.name,row.population,row.senior,row.facilities,metric(row,state.topic),row.lat,row.lng])
    ]));return;
  }
  if (act==='save-scenario'&&state.result) {
    if (state.scenarios.some(item=>item.id===state.result.id)) {toast('이미 저장한 시나리오입니다.');return;}
    const updated=[state.result,...state.scenarios];if (!storage.writeProject(projectStorageKey(),'scenarios',updated)) return;
    state.scenarios=updated;toast('시나리오를 보고서에 저장했습니다.');return;
  }
  const selected=sources().find(source=>source.id===state.detail);
  if (!selected) return;
  if(act==='reopen-dataset') {
    const access=dataAccess(sources()),profile=state.activeProfileId;
    void access.descriptor(selected.id).then(input=>{
      if(state.activeProfileId===profile) openFileAnalysis({...input,datasetId:selected.id});
    }).catch(error=>toast(error.message));
    return;
  }
  if(act==='refresh-api-source'&&selected.type==='API') {
    openRegistration('api');
    const form=$('#register-form');
    form.dataset.refreshId=selected.id;
    form.elements.title.value=selected.name;
    form.elements.provider.value=selected.provider;
    form.elements.category.value=selected.category;
    form.elements.format.value=selected.api?.format||selected.originalFormat||'JSON';
    form.elements.path.value=selected.api?.path||'';
    form.elements.endpoint.placeholder=selected.api?.origin?selected.api.origin+'/…':'원본 요청 주소를 다시 입력하세요';
    if(apiAuthModes.includes(selected.api?.authMode)) {
      form.elements.auth.value=selected.api.authMode;
      updateApiAuthFields(form);
    }
    return;
  }
  if(act==='unlink-project-source'&&activeProject()&&!selected.sample) {
    const project=activeProject();
    if(confirm('이 프로젝트의 참조만 해제할까요? 프로필 보관함과 Drive 원본은 유지됩니다.')) {
      persistWorkspace(updateProject(state.workspace,project.id,{sourceIds:project.sourceIds.filter(id=>id!==selected.id)}));
      state.detail=null;render();
    }
    return;
  }
  if (act==='analyze-source') {state.planContext=selected.sample?null:{title:selected.name,ids:[selected.id]};selectInput(selected.sample?'sample':'custom');
    const data=selected.sample?[]:getSourceData(selected).rows;
    state.topic=selected.indicator?'custom-'+selected.id:['aging','heat','care'].find(topic=>data.some(row=>metric(row,topic)!==null))??state.topic;
    state.result=null;state.unitCost='';state.impact='';route('geography');return;}
  if (act==='delete-source'&&!selected.sample) {
    const dialog=$('#dialog');
    dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">데이터 삭제</h2><button type="button" class="close" data-action="close" aria-label="닫기">×</button></div>
      <p>‘${escape(selected.name)}’ 데이터를 삭제할까요?</p><div class="form-actions">${action('취소','close')}<button class="btn danger" type="button" id="confirm-delete">삭제</button></div>`;
    dialog.showModal();
    $('#confirm-delete').onclick=async event=>{
      event.currentTarget.disabled=true;
      try {await saveSources(current=>current.filter(source=>source.id!==selected.id));}
      catch (error) {toast(error.message);$('#confirm-delete')?.removeAttribute('disabled');return;}
      state.discovery.ids.delete(selected.id);state.discovery.plans=[];state.detail=null;state.result=null;dialog.close();render();toast('데이터를 삭제했습니다.');
    };return;
  }
  if (act==='download-source') {
    if(selected.cloudRef&&cloudProvider) {
      const provider=cloudProvider,{key,sha256}=selected.cloudRef;
      void (async()=>{
        const current=cloudSync?.view().heads.find(item=>item.key===key);
        const history=current&&current.sha256!==sha256?await provider.versions(key):null;
        const version=history?.versions.find(item=>item.sha256===sha256)?.operation;
        const blob=await provider.downloadFile(key,version,sha256);
        if(provider===cloudProvider) downloadBlob(selected.originalName||selected.name,blob);
      })().catch(error=>toast(error.message));
      return;
    }
    const format=selected.originalFormat||selected.type;
    const isJson=['JSON','GeoJSON'].includes(format);
    const keys=columns(selected.rows).map(column=>column.key);
    const content=selected.raw??(isJson?JSON.stringify(selected.rows,null,2):csv([keys,...selected.rows.map(row=>keys.map(key=>row[key]))]));
    const name=selected.origin==='analysis'?selected.name+'.csv':selected.originalName||selected.name+'.'+(isJson?format.toLowerCase():format==='TSV'?'tsv':format==='XML'?'xml':'csv');
    download(name,content,isJson?'application/json;charset=utf-8':format==='TSV'?'text/tab-separated-values;charset=utf-8':format==='XML'?'application/xml;charset=utf-8':'text/csv;charset=utf-8');
  }
});
document.addEventListener('input',event=>{
  if(event.target.form?.id==='hub-question'&&['question','source','project'].includes(event.target.name))hubState()[event.target.name]=event.target.value;
  if(event.target.form?.dataset.method==='api'&&apiResponseInputs.includes(event.target.name)) clearApiCheck(event.target.form);
  if(event.target.id==='welcome-question') {
    Object.assign(state.demo,{question:event.target.value,typing:true});
    syncLandingMotion();
  }
  if (event.target.matches('[data-work-filter]')) for (const row of event.target.closest('section').querySelectorAll('tbody tr')) row.hidden=!row.textContent.toLowerCase().includes(event.target.value.toLowerCase());
  if (event.target.matches('[data-budget-form="allocation"] input')) {
    const model=readBudget();
    try {
      updateBudget(model,'allocation',new FormData(event.target.form));
      const result=evaluateBudget(model);
      event.target.form.querySelector('[data-allocation-total]').textContent=`${fmt(result.allocated)}원 배분 · ${fmt(result.remaining)}원 미배분 · ${result.violations.length}건 위반`;
    } catch {event.target.form.querySelector('[data-allocation-total]').textContent='원 단위 입력을 확인하세요.';}
  }
  if (event.target.matches('#studio-ai [name="question"]')) state.studio.aiQuestion=event.target.value;
  if (event.target.matches('#studio-variables input[type="number"]')) {
    state.studio.variables[event.target.name]=Number(event.target.value);
    const range=event.target.form.querySelector(`[data-sync="${event.target.name}"]`);if(range) range.value=event.target.value;
  }
  if (event.target.matches('#studio-variables input[type="range"]')) {
    const key=event.target.dataset.sync;state.studio.variables[key]=Number(event.target.value);
    event.target.form.elements[key].value=event.target.value;
  }
  if (event.target.id==='welcome-question') state.demo.question=event.target.value;
  if (event.target.matches('#welcome-setup textarea, #welcome-setup input[type="text"], #welcome-setup input:not([type])')) {
    state.setup.draft[event.target.name]=event.target.value;
  }
  if (event.target.matches('#discover-form [name="situation"]')) state.discovery.question=event.target.value;
  if (event.target.id==='search') {
    state.search=event.target.value;const filtered=filteredSources();
    $('#source-list').innerHTML=sourceTable(filtered);$('#visible-count').textContent=filtered.length+'건';
  }
  if (event.target.matches('#simulate [name="units"]')) state.units=event.target.value;
  if (event.target.matches('#simulate [name="budget"]')) state.budget=event.target.value;
  if (event.target.matches('#simulate [name="unitCost"]')) state.unitCost=event.target.value;
  if (event.target.matches('#simulate [name="impact"]')) state.impact=event.target.value;
  if (event.target.matches('#ask-ai [name="question"]')) state.question=event.target.value;
});
document.addEventListener('change',event=>{
  const element=event.target;
  if(element.matches('#register-form input[name="file"]')) driveSourceRef=null;
  if(element.id==='cloud-automatic'&&cloudSync) {
    try {cloudSync.configure({automatic:element.checked});if(element.checked) cloudSync.notify('workspace-v2');} catch(error) {toast(error.message);}
    return;
  }
  if (element.matches('#project-create-form [name="projectType"]')) {setTemplate(element.form,element.value);return;}
  if (element.matches('[data-analysis-picker]')) {
    const data=new FormData(element.form);
    analysisDraft={mapping:{source:data.get('source'),secondary:data.get('secondary')},options:{},result:analysisRecord()?.result};render();return;
  }
  if (element.id==='assistant-enabled') {
    state.assistant.preferences={...state.assistant.preferences,enabled:element.checked};
    if (!element.checked) state.assistant.open=false;
    write('assistant-preferences',state.assistant.preferences);render();toast(element.checked?'AI Chat 버튼을 표시합니다.':'AI Chat 버튼을 숨겼습니다.');return;
  }
  if (element.matches('#studio-variables select[name="policyType"]')) {
    state.studio.type=element.value;state.studio.variables=defaultVariables(element.value);state.studio.result=null;state.studio.scenarioName=policyModules[element.value].title;saveStudio();render();return;
  }
  if (element.matches('#welcome-setup input[type="radio"], #welcome-setup input[type="checkbox"]')) {
    const {name,value,type}=element;
    const data=new FormData(element.form);
    state.setup.draft[name]=type==='radio'?value:data.getAll(name);
    if (name==='interests') {
      const visible=new Set(Object.values(welcomeTopics(state.setup.draft.interests)).flat());
      state.setup.draft.details=state.setup.draft.details?.filter(detail=>visible.has(detail));
      render();
      [...document.querySelectorAll('#welcome-setup [name="interests"]')].find(input=>input.value===value)?.focus({preventScroll:true});
    }
    return;
  }
  if (element.matches('#discover-form [name="data-source"]')) {
    const ids=state.discovery.ids;
    if (element.checked && ids.size>=8) {element.checked=false;toast('자료는 최대 8개까지 선택할 수 있습니다.');return;}
    if (element.checked) ids.add(element.value); else ids.delete(element.value);
    state.discovery.error='';
    state.discovery.plans=[];
    state.discovery.joins=[];
    render();
    [...document.querySelectorAll('#discover-form [name="data-source"]')].find(input=>input.value===element.value)?.focus({preventScroll:true});
    return;
  }
  if (element.matches('#research-pair select[name="leftId"], #research-pair select[name="rightId"]')) {
    const form=element.form;
    const col=form.elements[element.name==='leftId'?'a':'b'];
    const source=sources().find(item=>item.id===element.value);
    col.replaceChildren(new Option('열 선택',''),...columns(source?.rows??[]).filter(({key})=>key!=='__geometry').map(({key})=>new Option(key,key)));
    return;
  }
  if (element.id==='dashboard-plan') {
    if (selectDashboardPlan(element.value)) {render();$('#dashboard-plan')?.focus({preventScroll:true});}
    return;
  }
  if (element.id==='auth-mode') {
    updateApiAuthFields(element.form);clearApiCheck(element.form);return;
  }
  if (element.id==='input-mode') {state.planContext=null;selectInput(element.value);}
  else if (element.matches('select[name="topic"]')) {state.topic=element.value;state.unitCost='';state.impact='';}
  else if (element.matches('select[name="district"]')) state.district=element.value;
  else return;
  state.result=null;
  state.answer='';
  render();
});
document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id==='hub-question'){
    event.preventDefault();
    const question=form.elements.question.value.trim();
    if(question&&isHubRoute()&&!state.assistant.busy)await sendAssistantQuestion(question,false,true);
    return;
  }
  if(form.id==='deep-chat'){event.preventDefault();const q=String(new FormData(form).get('question')).trim(),scope=assistantScope();if(q&&!state.assistant.busy){await sendAssistantQuestion(q);if(scope===assistantScope()&&state.page==='deep-analysis')render();}return;}
  if(form.dataset?.deepEdit){event.preventDefault();const kind=form.dataset.deepEdit;if(!['hypotheses','alternatives'].includes(kind))return;
    const p=activeProject(),d=deepRead(p),fields=new FormData(form),id=form.dataset.id||crypto.randomUUID(),rows=d[kind]||[];
    const previous=rows.find(row=>row.id===id);
    const item={...previous,...Object.fromEntries(fields),id,updatedAt:new Date().toISOString(),refs:deepRefs(studioEvidence().filter(r=>fields.getAll('ref').includes(r.id)))};delete item.ref;
    item.refs.push(...(previous?.refs||[]).filter(r=>fields.getAll('oldRef').includes(r.id)));delete item.oldRef;
    if(!String(item.title).trim()||kind==='hypotheses'&&!hypothesisStates.includes(item.status))return;
    if(deepSave(p,{[kind]:[...rows.filter(r=>r.id!==id),item]},item.title+' 검토 저장'))render();return;}
  if(form.id==='investigation-review') {event.preventDefault();await saveInvestigation(form,event.submitter?.value);return;}
  if(form.dataset?.catalogAttach!==undefined) {
    event.preventDefault();
    const project=activeProject(),candidate=catalogState.records?.[Number(form.dataset.catalogAttach)];
    if(!project||!candidate) return;
    const id=new FormData(form).get('requirement'),items=requirementsOf(project);
    if(!items.some(item=>item.id===id)) return;
    const next=items.map(item=>item.id===id?{...item,
      status:!item.datasetId&&['미확보','검색 중'].includes(item.status)?'후보 발견':item.status,
      catalogCandidate:{id:candidate.id,title:candidate.title,detail:candidate.detail,checkedAt:candidate.checkedAt}}:item);
    if(persistWorkspace(updateProject(state.workspace,project.id,{dataRequirements:next}))) render();
    return;
  }
  if(form.id.startsWith('studio-report-')||['studio-criterion','studio-alternative','studio-select','studio-sensitivity'].includes(form.id)) {
    event.preventDefault();handleStudioSubmit(form);return;
  }
  if(form.id==='agent-discovery'){event.preventDefault();const fields=new FormData(form);await runAgentDiscovery(String(fields.get('goal')).trim(),fields.get('mode')==='schema');return;}
  if(form.id==='catalog-search') {
    event.preventDefault();
    if(catalogState.busy) return;
    const fields=Object.fromEntries(new FormData(form)),query=fields.q.trim();
    const filters={provider:fields.provider,region:fields.region.trim(),year:fields.year,auth:fields.auth,format:fields.format};
    const controller=new AbortController();
    catalogJob=controller;catalogState={query,...filters,busy:true};render();
    try {
      const response=await fetch('/api/dataset-search?'+new URLSearchParams({q:query,provider:filters.provider}),{
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])
      });
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||'데이터 검색에 실패했습니다.');
      const records=result.records.filter(record=>
        (!filters.auth||record.authRequired===(filters.auth==='yes'))&&(!filters.format||record.format===filters.format)&&
        (!filters.region||[record.region,record.title,record.description].some(value=>value?.toLowerCase().includes(filters.region.toLowerCase())))&&
        (!filters.year||(record.start&&record.end&&record.start.slice(0,4)<=filters.year&&record.end.slice(0,4)>=filters.year)));
      if(!controller.signal.aborted) {
        catalogState={query,...filters,records,providers:result.providers,partial:result.partial,done:true};
        const project=activeProject();
        if(project) storage.writeProject(project.id,'dashboard',{...storage.readProject(project.id,'dashboard',{}),
          catalogSearch:{query,count:records.length,at:new Date().toISOString()}});
      }
    } catch(error) {if(!controller.signal.aborted) catalogState={query,...filters,error:error.message};}
    finally {
      if(catalogJob===controller) catalogJob=null;
      if(!controller.signal.aborted) render();
    }
    return;
  }
  if(form.id==='data-requirement-form') {
    event.preventDefault();
    const project=activeProject(),items=project&&requirementsOf(project);
    if(!project) return;
    const input=new FormData(form),fields=Object.fromEntries(input),id=form.dataset.key||crypto.randomUUID();
    if(form.dataset.key&&!items.some(item=>item.id===id)) return;
    if(!form.dataset.key&&items.length>=50) {toast('프로젝트별 요구사항은 최대 50개입니다.');return;}
    try {
      const source=scopedSources().find(item=>item.id===fields.datasetId&&!legacyPreview(item));
      const existing=items.find(item=>item.id===id);
      const candidate=existing?.catalogCandidate||(!existing&&requirementCatalog?.project===project.id?requirementCatalog:null);
      const record={...buildRequirement({...fields,required:input.has('required')},{id,source}),
        ...(candidate?{catalogCandidate:{id:candidate.id,title:candidate.title,detail:candidate.detail,checkedAt:candidate.checkedAt}}:{})};
      const next=items.some(item=>item.id===id)?items.map(item=>item.id===id?record:item):[...items,record];
      if(persistWorkspace(updateProject(state.workspace,project.id,{dataRequirements:next}))) {$('#dialog').close();render();}
    } catch(error) {toast(error.message);}
    return;
  }
  if(form.id==='workflow-block-form') {
    event.preventDefault();
    const project=activeProject();
    if(!project||!activeStage) return;
    const {type,text,ref}=Object.fromEntries(new FormData(form));
    try {
      const entry=buildBlock({type,text,ref:ref.startsWith(type+':')?ref.slice(type.length+1):''},{
        id:form.dataset.key||crypto.randomUUID(),sources:scopedSources(),refs:workflowRefs(project)
      });
      changeStageBlocks('save',entry);
    } catch(error) {toast(error.message);}
    return;
  }
  if (form.id==='welcome-demo') {
    event.preventDefault();
    const question=form.elements.question.value.trim();
    if (!question) {toast('해결하고 싶은 문제를 입력해 주세요.');return;}
    return runWelcomeDemo(question);
  }
  if(['cloud-migration','cloud-upload','cloud-replace','cloud-restore-file'].includes(form.id)) {
    event.preventDefault();
    if(cloudSync) void submitStorage(form);
    return;
  }
  if (form.id==='login-form'||form.id==='signup-form') {event.preventDefault();void submitAuth(form);return;}
  if (form.hasAttribute('data-budget-form')) {
    event.preventDefault();
    const key=form.dataset.budgetForm,data=new FormData(form);
    try {
      if (key==='import') {
        const id=activeProject().id,model=readBudget(),file=data.get('file');
        if (!file?.size||file.size>1000000) throw new Error('1MB 이하의 CSV를 선택하세요.');
        const rows=parseRows(await file.text(),'CSV');
        if (activeProject()?.id!==id||readBudget().revision!==model.revision) return;
        for (const row of rows) {
          const values=new FormData();
          for (const [name,value] of Object.entries({...row,years:row.years||1})) values.set(name,String(value??''));
          updateBudget(model,'program',values);
        }
        if (storage.writeProject(id,'budget-model',model)) render();
      } else saveBudgetAction(key,data,form.dataset.key);
    } catch(error) {toast(error.message);}
    return;
  }
  if (form.hasAttribute('data-analysis-form')) {
    event.preventDefault();
    const scope=storage,project=activeProject(),section=projectSection,linked=scopedSources();
    if(!project||specialistJob) return;
    const controller=new AbortController(),button=form.querySelector('button[type=submit],button:not([type])'),
      cancel=form.querySelector('[data-analysis-stop]'),status=form.querySelector('[data-analysis-status]');
    specialistJob=controller;button.disabled=true;cancel.hidden=false;status.textContent='연결 자료 확인 중…';
    try {
      const data=new FormData(form),mapping={source:data.get('source'),secondary:data.get('secondary')},options={};
      for (const [key,value] of data) {
        if (key.startsWith('map-')) mapping[key.slice(4)]=value;
        if (key.startsWith('opt-')) options[key.slice(4)]=value;
      }
      const primary=linked.find(item=>item.id===mapping.source);
      const secondary=section==='welfare'&&mapping.secondary&&mapping.secondary!==mapping.source?linked.find(item=>item.id===mapping.secondary):null;
      if(!primary||mapping.secondary&&section==='welfare'&&!secondary) throw new Error('프로젝트에 연결된 분석 및 결합 자료를 확인하세요.');
      const inputs=secondary?[primary,secondary]:[primary],access=dataAccess(sources());
      if(inputs.some(source=>source.dataset?.kind==='sample')&&!confirm('선택한 표본 데이터셋 범위로 분석할까요?')) return;
      const [left,right]=await Promise.all(inputs.map(source=>access.descriptor(source.id)));
      const result=await runTabularTask({task:'specialist',left,right,settings:{},rightSettings:{},section,mapping,options},{
        signal:controller.signal,onProgress:info=>{status.textContent=info.phase+' '+info.progress+'%';}
      });
      if(controller.signal.aborted||scope!==storage||activeProject()?.id!==project.id||projectSection!==section) return;
      result.provenance=inputs.map(source=>({id:source.id,name:source.name,version:source.version||1,sample:source.sample,
        ...(source.provenance?.officialDetail?{officialSource:{...source.provenance,analysis:undefined}}:{}),
        provider:source.provider,originalFileId:source.cloudRef?.id,originalVersion:source.dataset?.originalVersion||source.cloudRef?.sha256,
        range:datasetRange(source),rootRows:source.dataset?.lineage.rootRows??datasetRowCount(source),rowCount:datasetRowCount(source),
        filteredRows:source.dataset?.lineage.filteredRows??0,excludedRows:source.dataset?.lineage.excludedRows??0,
        columns:section==='statistics'?datasetColumns(source):datasetColumns(source).filter(key=>Object.values(mapping).includes(key)),
        quality:source.dataset?.qualityProfile}));
      result.scope={inputRows:result.inputRows??result.used??datasetRowCount(primary),used:result.used};
      if(JSON.stringify(result).length>700000) throw new Error('저장할 분석 결과가 너무 큽니다. 필요한 지역이나 기간만 선택하세요.');
      const records=scope.readProject(project.id,'analysis-results',{});
      if(scope.writeProject(project.id,'analysis-results',{...records,[section]:{mapping,options,result,at:new Date().toISOString()}})) {analysisDraft=null;render();}
    } catch(error) {if(!controller.signal.aborted) toast(error.message);}
    finally {
      if(specialistJob===controller) specialistJob=null;
      button.disabled=false;cancel.hidden=true;status.textContent=controller.signal.aborted?'작업을 취소했습니다.':'';
    }
    return;
  }
  if (form.id==='workflow-edit-form') {
    event.preventDefault();
    const project=activeProject(),input=new FormData(form);
    if(!project) return;
    const values=Object.fromEntries(input),nodes=workflowNodes(project),id=form.dataset.key||crypto.randomUUID();
    if (!values.title.trim()) return toast('단계 이름을 입력하세요.');
    const previous=nodes.find(node=>node.id===id),needs=requirementsOf(project);
    const record={...previous,...values,id,title:values.title.trim(),depends:'',dependsOn:input.getAll('dependsOn'),
      requirementIds:input.getAll('requirement').filter(id=>needs.some(item=>item.id===id))};
    try {
      const reordered=saveWorkflowStep(nodes,record,Number(values.position)-1);
      const readiness=statusOfStep(record,reordered,needs,scopedSources(),staleDataset);
      if(workflowStates.indexOf(record.status)<0||readiness.blocked&&['진행 중','완료'].includes(record.status))
        throw new Error('선행 단계와 필수 자료를 먼저 확인하세요. '+readiness.reason);
      if(storage.writeProject(project.id,'workflow',reordered)) {$('#dialog').close();render();}
    } catch(error) {toast(error.message);}
    return;
  }
  if (form.id==='project-settings-form') {
    event.preventDefault();
    const data=new FormData(form),project=activeProject(),enabledModules=data.getAll('modules');
    persistWorkspace(updateProject(state.workspace,project.id,{objective:String(data.get('objective')).trim(),enabledModules,moduleConfig:{...project.moduleConfig,disabled:Object.values(projectModules).map(m=>m.requiredModule).filter(id=>id&&!enabledModules.includes(id))}}));
    $('#dialog').close();syncRoute();return;
  }
  if(form.id==='analysis-widgets') {
    event.preventDefault();
    const project=activeProject();
    if(!project) return;
    const ids=Object.keys(storage.readProject(project.id,'analysis-results',{}));
    const analysisWidgets=new FormData(form).getAll('widget').filter(id=>ids.includes(id));
    if(storage.writeProject(project.id,'dashboard',{...storage.readProject(project.id,'dashboard',{}),analysisWidgets})) render();
    return;
  }
  if(form.id==='studio-widgets') {
    event.preventDefault();
    const project=activeProject();
    if(!project) return;
    const configured=new FormData(form);
    const ordered=['data','catalog','ai','decision','simulation','reports','updates','next'].flatMap(id=>{
      const position=Number(configured.get(id));
      return Number.isInteger(position)&&position>=1&&position<=8?[{id,position}]:[];
    }).sort((a,b)=>a.position-b.position).map(item=>item.id);
    if(storage.writeProject(project.id,'dashboard',{...storage.readProject(project.id,'dashboard',{}),studioWidgets:ordered})) render();
    return;
  }
  if (form.id==='project-link-source') {
    event.preventDefault();
    const project=activeProject(),id=String(new FormData(form).get('id'));
    if (project&&sources().some(source=>source.id===id)) {persistWorkspace(updateProject(state.workspace,project.id,{sourceIds:[...new Set([...project.sourceIds,id])]}));render();}
    return;
  }
  if (form.id==='floating-assistant-form') {
    event.preventDefault();
    const question=String(new FormData(form).get('question')).trim();
    if (!question||state.assistant.busy) return;
    form.reset();
    if(event.submitter?.value==='execution') openProjectExecution(question);
    else void sendAssistantQuestion(question,event.submitter?.value==='dataset');
    return;
  }
  if (form.id==='project-create-form') {
    event.preventDefault();
    const data=new FormData(form),title=String(data.get('title')).trim(),projectType=String(data.get('projectType'));
    if (!title) {toast('프로젝트명을 입력하세요.');return;}
    const profile=privateProfile();
    if (!profile) return;
    const template=formTemplates.get(form)[projectType]||projectTemplates.custom;
    const enabledModules=data.getAll('modules');
    const objective=String(data.get('objective')).trim(),draft=draftProject;
    const draftNeeds=(draft?.required||[]).map(item=>buildRequirement({...item,required:true,status:'미확보'},{id:crypto.randomUUID()}));
    const sourceIds=draft?.profileId===profile.id?draft.sourceIds.filter(id=>state.sources.some(item=>item.id===id&&!legacyPreview(item))):[];
    const existing=String(data.get('existing')||'');
    const target=existing&&projectsFor(state.workspace,profile.id).find(item=>item.id===existing);
    if(existing&&!target) {toast('저장할 프로젝트가 변경되었습니다.');return;}
    if(target&&requirementsOf(target).length+draftNeeds.length>50) {toast('프로젝트별 요구사항은 최대 50개입니다.');return;}
    const accepted=draft?{...draft,goal:objective,at:new Date().toISOString()}:null;
    const project=target||createProject(profile.id,{title,objective,projectType,domain:template.domain,workflowTemplateId:projectType,
      enabledModules,moduleConfig:template.stages?{templateStages:template.stages.filter(step=>!projectModules[step.section]?.requiredModule||enabledModules.includes(projectModules[step.section].requiredModule))}:{},
      sourceIds,dataRequirements:draftNeeds,reviewConfig:accepted?{problemDraft:accepted,problemDrafts:[accepted]}:{}});
    const priorDrafts=target?.reviewConfig?.problemDrafts||(target?.reviewConfig?.problemDraft?[target.reviewConfig.problemDraft]:[]);
    const next=target?updateProject(state.workspace,target.id,{dataRequirements:[...requirementsOf(target),...draftNeeds],
      sourceIds:[...new Set([...target.sourceIds,...sourceIds])],reviewConfig:{...target.reviewConfig,problemDraft:accepted,
        problemDrafts:accepted?[...priorDrafts,accepted]:priorDrafts}}):addProject(state.workspace,project);
    if(!target&&projectType.startsWith('ai-')) next.profiles=next.profiles.map(p=>p.id===profile.id?{...p,templates:{...p.templates,[projectType]:template}}:p);
    if (!storage.writeWorkspace(next)) return;
    draftProject=null;state.workspace=next;$('#dialog').close();location.hash=projectRoute(profile.id,project.id,'dashboard');return;
  }
  if (form.id==='project-rename-form') {
    event.preventDefault();const project=activeProject();if (!project) return;
    persistWorkspace(updateProject(state.workspace,project.id,{title:String(new FormData(form).get('title')).trim()}));$('#dialog').close();render();return;
  }
  if (form.id==='workspace-prompt') {
    event.preventDefault();const question=String(new FormData(form).get('question')).trim();
    if (!question) {toast('해결하고 싶은 문제를 입력해 주세요.');return;}
    openProjectDialog();
    $('#project-create-form').elements.objective.value=question.slice(0,500);
    return;
  }
  if (form.id==='studio-ai') {
    event.preventDefault();
    const question=String(new FormData(form).get('question')).trim();
    if (!question||!state.studio.result||state.studio.aiBusy) return;
    if (!state.config.claudeReady) {state.studio.aiAnswer='Claude API가 설정되지 않아 추가 분석을 실행할 수 없습니다. 현재 화면의 계산 근거와 데이터 준비도를 확인해 주세요.';saveStudio();render();return;}
    const studio=state.studio,key=projectStorageKey();
    studio.aiBusy=true;studio.aiAnswer='';render();
    try {
      const response=await fetch('/api/analyze',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question,context:{
        task:'simulation',project:aiProjectContext(activeProject()),region:activeProfile()?.region,policy:policyModules[studio.type].title,scenario:studio.scenarioName,
        variables:studio.variables,result:studio.result,sources:scopedSources().map(source=>source.name),notice:'수치는 검증 가능한 계산 엔진 결과이며 시설 위치와 도로망 접근성은 미확보 상태'
      }})});
      const output=await response.json();studio.aiAnswer=response.ok&&output.answer?output.answer:'AI 분석 응답을 받지 못했습니다.';
    } catch {studio.aiAnswer='AI 연결에 실패했습니다. 기존 계산 결과와 설정은 보존되었습니다.';}
    finally {
      studio.aiBusy=false;
      if (state.studio===studio) {saveStudio();if(state.page==='simulation')render();}
      else {
        const stored=storage.readProject(key,'simulation-studio',null);
        if (stored?.result&&stored.result.calculatedAt===studio.result?.calculatedAt) storage.writeProject(key,'simulation-studio',{...stored,aiBusy:false,aiAnswer:studio.aiAnswer});
      }
    }
    return;
  }
  if (form.id==='simulation-start') {
    event.preventDefault();
    const request=String(new FormData(form).get('request')).trim();
    if (!request) {toast('정책 목표를 입력해 주세요.');return;}
    const parsed=parsePolicyRequest(request);
    Object.assign(state.studio,{active:true,request,type:parsed.type,variables:parsed.variables,result:null,scenarioName:parsed.title});
    saveStudio();render();return;
  }
  if (form.id==='studio-variables') {
    event.preventDefault();
    const data=new FormData(form),module=policyModules[state.studio.type];
    const variables=Object.fromEntries(module.fields.map(([key])=>[key,Number(data.get(key))]));
    try {
      let evidence=null;
      if(data.get('targetEvidence')) {
        const record=storage.readProject(activeProject().id,'analysis-results',{}).welfare;
        evidence=policyTargetEvidence(record,Number(data.get('targetEvidence')));
        if(!evidence||needsRefresh(record?.result)) throw new Error('복지 분석이 바뀌었습니다. 최신 분석 결과를 선택하세요.');
        variables.target=evidence.value;
      }
      const result=calculatePolicy(state.studio.type,variables);
      Object.assign(state.studio,{variables,result,targetEvidence:evidence,scenarioName:String(data.get('scenarioName')).trim()||module.title});
      state.district=String(data.get('district'));saveStudio();render();
    }
    catch(error){toast(error.message);}
    return;
  }
  if (form.id==='welcome-setup') {
    event.preventDefault();
    advanceSetup();
    return;
  }
  if (form.id.startsWith('research-')) {
    event.preventDefault();
    const plan=savedResearch();
    if (!plan) return;
    const data=new FormData(form);
    const base=researchState(plan);
    let next=base, source;
    if (form.id==='research-pair') {
      const pair=Object.fromEntries(['leftId','rightId','a','b'].map(key=>[key,String(data.get(key)??'')]));
      if (!pairEvidence(researchSources(plan),pair)) {toast('서로 다른 두 자료와 각각의 결합 열을 선택해 주세요.');return;}
      next={...base,pair,checked:false};
    }
    if (form.id==='research-attach') {
      source=sources().find(source=>source.id===data.get('source'));
      if (!source) return;
      next={...base,checked:false};
    }
    if (form.id==='research-task-add') {
      const title=String(data.get('title')).trim();
      if (!title||base.tasks.length>=30) return;
      const savedTask={id:crypto.randomUUID(),title,detail:String(data.get('detail')).trim(),note:'',done:false};
      next={...base,tasks:[...base.tasks,savedTask],checked:false};
    }
    if (form.id==='research-tasks') {
      next={...base,tasks:base.tasks.map(task=>({...task,done:data.has('done-'+task.id),note:String(data.get('note-'+task.id)??'').trim()})),checked:false};
    }
    if (form.id==='research-solution') {
      next={...base,solution:Object.fromEntries(Object.keys(solutionFields).map(key=>[key,String(data.get(key)??'').trim()])),checked:false};
    }
    const ok=updateResearch(plan.id,item=>({...item,research:{...next,draftStale:Boolean(base.draft)},...(source?{
      sourceIds:[...new Set([...(item.sourceIds??[]),source.id])],data:[...new Set([...(item.data??[]),source.name])]
    }:{})}));
    if (ok) {render();toast('조사 페이지에 저장했습니다.');}
    return;
  }
  if (form.id==='discover-form') {event.preventDefault();await discover();return;}
  if (form.id==='register-form') {event.preventDefault();void register(form);return;}
  if (form.id==='source-mapping') {
    event.preventDefault();
    const selected=state.sources.find(source=>source.id===state.detail);
    if (!selected) return;
    const data=new FormData(form);
    const mapping=Object.fromEntries(Object.keys(fieldLabels).map(field=>[field,String(data.get('field-'+field))]));
    const key=String(data.get('indicator')||'');
    const indicator=key?{key,label:String(data.get('indicator-label')).trim()||key,unit:String(data.get('indicator-unit')).trim(),aggregation:String(data.get('indicator-aggregation'))}:null;
    const button=form.querySelector('button');
    button.disabled=true;
    try {
      await saveSources(current=>current.map(source=>source.id===selected.id?{...source,mapping,indicator,aggregation:String(data.get('aggregation'))}:source));
      state.result=null;state.discovery.plans=[];render();toast('데이터 매핑을 저장했습니다.');
    } catch (error) {toast(error.message);button.disabled=false;}
    return;
  }
  if (form.id==='simulate') {
    event.preventDefault();
    const settings=new FormData(form);
    state.units=Number(settings.get('units'));state.budget=Number(settings.get('budget'));
    state.result=makeScenario(Number(settings.get('unitCost')),Number(settings.get('impact')));
    render();
    if (!state.result) $('#simulation-error').textContent='시뮬레이션에 필요한 기준 지표가 없습니다. 값이 있는 지역을 선택하거나 데이터 매핑을 확인하세요.';
    return;
  }
  if (form.id==='budget-optimize') {
    event.preventDefault();
    const settings=new FormData(form);
    const budget=Number(settings.get('budget'));
    const priority=String(settings.get('priority'));
    if (!Number.isFinite(budget)||budget<=0) {toast('가용 예산을 확인해 주세요.');return;}
    state.optimization={budget,priority,result:budgetPlan(budget,priority)};
    render();
    return;
  }
  if (form.id!=='ask-ai') return;
  event.preventDefault();
  if (state.aiBusy) return;
  const question=state.question.trim();
  if (!question) {toast('분석 질문을 입력해 주세요.');return;}
  const district=current(), topic=topicInfo();
  if (!district || metric(district,state.topic)===null) {state.answer='선택한 지역에 계산 가능한 지표가 없습니다. 열 매핑이나 분석 자료를 확인해 주세요.';render();return;}
  function summarizeData() {
    const list=ranked();
    const order=list.findIndex(row=>row.name===district.name)+1;
    const mean=average(list.map(row=>metric(row,state.topic)));
    state.answer=`기본 데이터 요약\n${district.name} · ${topic.label} ${fmt(metric(district,state.topic))}${topic.unit}. 값이 있는 ${list.length}곳 중 높은 순서로 ${order}번째이며 평균은 ${fmt(mean)}${topic.unit}입니다. 기간·단위·누락 내용을 확인한 후 지역 현황 분석에서 함께 비교하세요.`;
  }
  if (!state.config.claudeReady) {summarizeData();render();return;}
  const context={profile:{id:activeProfile()?.id,type:activeProfile()?.type,roles:activeProfile()?.roles,purpose:activeProfile()?.purpose,interests:activeProfile()?.interests},project:activeProject()?{id:activeProject().id,title:activeProject().title,objective:activeProject().objective,domain:activeProject().domain}:null,sources:scopedSources().filter(source=>Boolean(source.sample)===(state.input==='sample')).slice(0,12).map(source=>source.name),date:district.dates?.[state.topic.startsWith('custom-')?'value':state.topic]||'',source:state.input==='sample'?'시연용 샘플':'등록 데이터 집계',region:state.input==='sample'?'대구 남구':'등록 자료에 기록된 지역',district:district.name, metric:topic.label,value:metric(district,state.topic),unit:topic.unit,population:district.population,senior:district.senior,facilities:district.facilities};
  state.aiBusy=true;state.answer='';render();
  try {
    const response=await fetch('/api/analyze',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question,context:{...context,task:'indicator'}})});
    const output=await response.json();
    if (response.ok && output.answer) state.answer=output.answer;
    else {summarizeData();state.answer='Claude 연결 오류로 기본 요약을 표시합니다.\n\n'+state.answer;}
  } catch {summarizeData();state.answer='Claude 연결 오류로 기본 요약을 표시합니다.\n\n'+state.answer;}
  finally {state.aiBusy=false;if (state.page==='ai') render();}
});

function showSetupStep(step) {
  state.setup.step=step;
  render();
  window.scrollTo(0,0);
  $('#setup-title')?.focus({preventScroll:true});
}

function advanceSetup() {
  const {draft,step}=state.setup;
  const message=[
    !draft.purpose&&'사용 목적을 선택해 주세요.',
    !draft.roles?.length&&'활동 유형을 하나 이상 선택해 주세요.',
    !draft.interests?.length&&!draft.custom?.trim()&&'관심 분야를 선택하거나 직접 입력해 주세요.'
  ][step];
  if (message) {$('#setup-error').textContent=message;return;}
  if (step<6) {showSetupStep(step+1);return;}
  const current=activeProfile();
  const editing=Boolean(current)&&!state.creatingProfile&&current.type==='personal'&&current.ownerScope===(auth.user?'account:'+auth.user.id:'browser');
  const profile=createProfile({...draft,id:editing?current.id:undefined,name:draft.name||auth.user?.name||'나의 프로필',workspaceName:draft.workspaceName||'나의 AI 데이터 스튜디오',ownerScope:auth.user?'account:'+auth.user.id:'browser',type:'personal',custom:draft.custom?.trim()??'',goal:draft.goal?.trim()??''});
  let next=editing?{...state.workspace,profiles:state.workspace.profiles.map(item=>item.id===profile.id?profile:item)}:addProfile(state.workspace,profile);
  next={...next,activeProfileId:profile.id,activeProjectId:null};
  if (!storage.writeWorkspace(next)) return;
  state.workspace=next;state.creatingProfile=false;
  if(draft.storageMode==='현재 기기에만 저장할래요') cloudSync?.configure({mode:'local'});
  if(draft.storageMode==='개인 클라우드에 저장할래요') {
    state.activeProfileId=profile.id;state.activeProjectId=null;state.profile=profile;
    location.hash=auth.user?'profile':'account';
  } else {
    const discover=location.hash==='#setup/data';
    if(discover) state.discovery.mode='data';
    location.hash=workspaceRoute(profile.id,discover?'discover':'home');
  }
}

async function runWelcomeDemo(question) {
  const demo=state.demo;
  if (demo.busy) return;
  const example=examples.find(item=>item.question===question);
  const starter=example||starterPlan(question);
  const requestAI=!example&&state.config.claudeReady;
  Object.assign(demo,{question,busy:requestAI,result:starter,starter,draft:projectDraft(question,starter),local:Boolean(example?.local),
    engine:example?'예시 분석 계획':'기본 탐색 가이드',status:requestAI?'기본 계획을 먼저 표시했어요. AI 제안이 도착하면 이 결과가 갱신됩니다.':''});
  render();
  const resultPanel=$('#welcome-result');
  resultPanel?.focus({preventScroll:true});
  resultPanel?.scrollIntoView?.({behavior:landingReducedMotion?.matches?'instant':'smooth',block:'start'});
  if (!requestAI) return;
  try {
    const response=await fetch('/api/discover',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({surface:'home',mode:'problem',question,sources:[],joins:[]}),signal:AbortSignal.timeout(28000)});
    const payload=await response.json();
    const plan=payload.plans?.[0];
    if (!response.ok||![plan?.title,plan?.how,plan?.output].every(value=>typeof value==='string'&&value.trim())||
        !Array.isArray(plan.missing)||!plan.missing.length) throw new Error('AI 탐색 결과 없음');
    Object.assign(demo,{result:plan,draft:projectDraft(question,plan),engine:'AI 분석 제안',status:''});
  } catch {
    demo.status='AI 제안을 받지 못해 기본 탐색 가이드를 표시하고 있어요. 다시 탐색할 수 있습니다.';
  } finally {
    demo.busy=false;
    if (state.page==='home') {
      const focused=document.activeElement;
      const resultFocused=focused===$('#welcome-result');
      const linkFocused=focused?.closest?.('#welcome-result a');
      render();
      if (resultFocused||linkFocused) $('#welcome-result')?.focus({preventScroll:true});
    }
  }
}

async function submitAuth(form) {
  if (auth.busy) return;
  const values=Object.fromEntries(new FormData(form)),mode=form.id==='signup-form'?'signup':'login';
  if (mode==='signup'&&values.password!==values.confirmPassword) {form.querySelector('[role="alert"]').textContent='비밀번호 확인이 일치하지 않습니다.';return;}
  auth.busy=true;auth.error='';
  const button=form.querySelector('button[type="submit"],button:not([type])');
  button.disabled=true;
  try {
    const response=await fetch('/api/auth/'+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:values.name,email:values.email,password:values.password})});
    const payload=await response.json();
    if (!response.ok||!payload.user) throw new Error(payload.error||'계정 요청에 실패했습니다.');
    try {localStorage.setItem('data-ai-session-change',crypto.randomUUID());} catch { /* The account binding is also enforced by the Worker. */ }
    const dataIntent=location.hash==='#account/data';
    location.hash=mode==='signup'?(dataIntent?'setup/data':'setup'):(dataIntent?'account/data':'projects');
    location.reload();
  } catch(error) {
    auth.error=error.message;
    form.querySelector('[role="alert"]').textContent=auth.error;
  } finally {auth.busy=false;button.disabled=false;}
}

async function logout() {
  try {
    cloudSync?.stop();
    await cloudSync?.flush();
    const response=await fetch('/api/auth/logout',{method:'POST'});
    if (!response.ok) throw new Error('로그아웃에 실패했습니다.');
    try {localStorage.setItem('data-ai-session-change',crypto.randomUUID());} catch { /* The account binding is also enforced by the Worker. */ }
    location.hash='account';
    location.reload();
  } catch(error) {cloudSync?.resume();toast(error.message);}
}

if(auth.user) cloudSync=createSyncManager({storage,userId:auth.user.id,provider:cloudProvider,onStatus:renderStorage,onRestore:refreshFromCache,
  onApplying:enabled=>{$('#main').inert=enabled;$('#sidebar').inert=enabled;}});
window.addEventListener('storage',event=>{
  if(event.key==='data-ai-session-change') {cloudSync?.stop();location.reload();}
});
syncRoute();
if(cloudSync) {
  const result=new URLSearchParams(location.search).get('storage');
  if(result) {
    history.replaceState(null,'',location.pathname+location.hash);
    if(result!=='connected') toast('Google Drive 연결을 완료하지 못했습니다. 접근 동의와 설정을 확인해 주세요.');
  }
  const connectCache=()=>void cloudSync.refresh().then(status=>{
    if(!status?.connected) return;
    const hasPersonal=state.workspace.profiles.some(p=>p.type==='personal'&&p.ownerScope==='account:'+auth.user.id);
    if(cloudSync.settings().mode==='auto'&&!hasPersonal&&cloudSync.view().heads.some(h=>h.key==='workspace'&&!h.deleted)) cloudSync.configure({mode:'drive'});
    if(cloudSync.settings().mode==='drive'&&cloudSync.settings().automatic) return cloudSync.sync();
  }).catch(()=>{});
  connectCache();
  window.addEventListener('online',connectCache);
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'&&cloudSync.settings().mode==='drive'&&cloudSync.settings().automatic)
      void cloudSync.sync().catch(()=>{});
  });
  setInterval(()=>{
    if(document.visibilityState==='visible'&&navigator.onLine&&cloudSync.settings().mode==='drive'&&cloudSync.settings().automatic&&cloudSync.view().status!=='conflict')
      void cloudSync.sync().catch(()=>{});
  },90000);
}
try {
  const profile=activeProfile();
  if (profile||!state.activeProfileId) await loadProfileSources(profile?.id);
} catch { /* Local storage remains available in restricted browsers. */ }
fetch('/api/config').then(response=>response.json()).then(config=>{
  state.config=config;
  if (!welcomePages.includes(state.page)) render();
}).catch(()=>{});
