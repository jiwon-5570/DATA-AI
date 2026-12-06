import test from 'node:test';
import assert from 'node:assert/strict';
import {createSampleWorkspaceInstance} from '../public/samples/daegu-profile.js';
import {createProfile,createProject} from '../public/workspace/models.js';
import {projectRoute,workspaceRoute} from '../public/core/router.js';
import worker from '../worker/index.js';

test('업무 허브는 모델이 만든 임의 화면과 다른 프로젝트 ID를 실행 제안에서 제외한다',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({content:[{type:'tool_use',name:'guide_workspace',input:{answer:'업무 안내',intent:'unknown-route',projectId:'unavailable'}}]}));
  const response=await worker.fetch(new Request('http://localhost/api/analyze',{method:'POST',body:JSON.stringify({question:'어디서 시작할까요?',context:{task:'hub',projects:[{id:'my-project'}]}})}),{ANTHROPIC_API_KEY:'fixture'});
  const result=await response.json();
  assert.equal(result.answer,'업무 안내');assert.equal(result.intent,'answer');assert.equal(result.projectId,'');
});

test('사업화 프로젝트의 작업 목적에 맞는 AI 지시와 응답 길이를 사용한다',async()=>{
  const original=globalThis.fetch;
  const calls=[];
  try {
    globalThis.fetch=async (_url,{body})=>{
      calls.push(JSON.parse(body));
      return Response.json({content:[{type:'text',text:'검토 결과'}]});
    };
    for(const [task,expected] of Object.entries({chat:'이전 대화',data:'결합 키',workflow:'완료 기준',decision:'가중치',reports:'보고서 문안',simulation:'계산된 시나리오',indicator:'기준 시점'})) {
      const context={task,profile:{type:'sample'},project:{projectType:'commercialization',domain:'business'}};
      const response=await worker.fetch(new Request('http://localhost/api/analyze',{method:'POST',body:JSON.stringify({question:'다음 작업은?',context})}),{ANTHROPIC_API_KEY:'test-only'});
      assert.equal(response.status,200);
      const request=calls.at(-1);
      assert.ok(request.system.includes(expected)&&request.system.includes('지불 의향'),task);
      assert.equal(request.max_tokens,task==='reports'?1500:1100);
    }
  } finally {globalThis.fetch=original;}
});

test('모든 실무 메뉴와 개인 프로젝트가 앱 진입점에서 렌더링된다',async()=>{
  const demo=createSampleWorkspaceInstance('render-check');
  const personal=createProfile({id:'personal',name:'개인 프로필',workspaceName:'내 작업공간'});
  const blank=createProject(personal.id,{id:'blank',title:'내 실험 프로젝트',enabledModules:['reports']});
  const store=new Map([['city-twin-workspace-v2',JSON.stringify({version:2,profiles:[demo.profile,personal],projects:[...demo.projects,blank]})]]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)
  }});
  const elements=new Map();
  const element=key=>{
    if (key.startsWith('#')&&!['#sidebar','#main','#topbar','#dialog','#toast','#floating-assistant','#welcome-result'].includes(key)) return null;
    if (!elements.has(key)) elements.set(key,{innerHTML:'',addEventListener(){},querySelector(){return null;},focus(){}});
    return elements.get(key);
  };
  const listeners={};
  globalThis.document={body:{classList:{toggle(){}}},querySelector:element,addEventListener:(name,fn)=>listeners[name]=fn};
  globalThis.location={hash:'#projects'};
  globalThis.window={addEventListener:(name,fn)=>listeners[name]=fn,scrollTo(){}};
  let reply;
  globalThis.fetch=(url)=>{
    if (url==='/api/discover') return new Promise(resolve=>{reply=resolve;});
    return Promise.resolve(Response.json({user:null,claudeReady:true,naverId:''}));
  };
  await import('../public/app.js');
  assert.match(element('#main').innerHTML,/새 프로젝트 시작/);
  const show=(profile,project,section)=>{
    location.hash='#'+projectRoute(profile.id,project.id,section);
    listeners.hashchange();
    return element('#main').innerHTML;
  };
  const budget=demo.projects.find(p=>p.projectType==='budget-planning');
  for(const profile of [demo.profile,personal]){
    location.hash='#'+workspaceRoute(profile.id,'assistant');listeners.hashchange();
    const page=element('#main').innerHTML;
    assert.equal(page.match(/class="hub-task"/g)?.length,6);
    assert.match(page,/id="hub-question"/);
    assert.doesNotMatch(page,/id="ask-ai"/);
    if(profile===personal)assert.doesNotMatch(page,/CITY TWIN AI ASSISTANT|정책 예산 시뮬레이션/);
  }
  const footer=()=>element('#sidebar').innerHTML.split('<div class="side-footer">')[1];
  show(demo.profile,budget,'dashboard');
  assert.ok(footer().includes(`<strong>${demo.profile.name}</strong><span>${budget.title}</span>`));
  for (const section of ['dashboard','finance','data','programs','allocation','simulation','scenarios','optimization','regional-impact','review','workflow','decision','reports','budget']) {
    assert.match(show(demo.profile,budget,section),/<h1>/,section);
    assert.doesNotMatch(element('#main').innerHTML,/사용할 수 없는 프로젝트 기능/,section);
  }
  assert.match(show(demo.profile,budget,'decision'),/해결안 및 의사결정[\s\S]*기준 추가[\s\S]*대안 추가/);
  assert.match(show(demo.profile,budget,'reports'),/보고서 스튜디오[\s\S]*새 보고서[\s\S]*문서 목차[\s\S]*문서 편집 영역[\s\S]*프로젝트 분석 자료/);
  const privateReport=show(personal,blank,'reports');
  assert.match(privateReport,/내 실험 프로젝트 보고서/);
  assert.doesNotMatch(privateReport,/시연 자료가 포함된 보고서|재정 현황 분석/);
  const welfare=demo.projects.find(p=>p.projectType==='welfare-accessibility');
  show(demo.profile,welfare,'welfare');
  const topbar=element('#topbar').innerHTML;
  const links=[...topbar.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
  for(const [href,label] of [
    [workspaceRoute(demo.profile.id),demo.profile.workspaceName],
    [projectRoute(demo.profile.id,welfare.id,'dashboard'),welfare.title]
  ]) {
    const link=links.find(([,path,text])=>path==='#'+href&&text===label);
    assert.ok(link,label);
    location.hash=link[1];
    listeners.hashchange();
    assert.match(element('#main').innerHTML,/<h1>/);
    assert.doesNotMatch(element('#main').innerHTML,/사용할 수 없는 프로젝트 기능/);
  }
  assert.match(topbar,/aria-current="page" title="복지 수요와 시설 공급"/);
  assert.doesNotMatch(topbar,/프로젝트 목차/);
  for (const [type,sections] of Object.entries({'population-policy':['population','migration','projection'],'welfare-accessibility':['welfare','accessibility'],'local-commerce':['commerce','vacancy'],'urban-safety':['safety']})) {
    const project=demo.projects.find(p=>p.projectType===type);
    for (const section of sections) assert.match(show(demo.profile,project,section),/분석 실행 및 저장/,section);
  }
  for(const project of demo.projects) assert.match(show(demo.profile,project,'deep-analysis'),/class="deep-studio"/);
  const emptyStudio=show(personal,blank,'deep-analysis');
  assert.match(emptyStudio,/연결한 자료가 없습니다/);
  assert.doesNotMatch(emptyStudio,/남구 행정동별 인구현황/);
  const custom=show(personal,blank,'dashboard');
  assert.match(custom,/내 실험 프로젝트/);
  assert.doesNotMatch(custom,/CITY TWIN AI|행정과제 발굴|대구 남구/);
  assert.doesNotMatch(element('#sidebar').innerHTML,/CITY TWIN AI|행정과제 발굴|정책 시뮬레이션/);
  assert.match(footer(),/title="개인 프로필 · 내 실험 프로젝트"[\s\S]*<strong>개인 프로필<\/strong><span>내 실험 프로젝트<\/span>/);
  assert.match(footer(),/class="side-home-link" href="#home" aria-label="홈으로 돌아가기" title="홈으로 돌아가기"[\s\S]*<span class="side-label">홈으로 돌아가기<\/span>/);
  assert.match(footer(),/data-action="collapse" aria-label="사이드바 접기" title="사이드바 접기" aria-expanded="true"/);
  assert.match(custom,/프로젝트 준비도|AI 실행 계획/);
  assert.match(custom,/<ul class="progress-widgets">[\s\S]*<a class="progress-widget" href="[^"]+">[\s\S]*자료 확보 및 품질/);
  assert.match(show(personal,blank,'data'),/프로젝트 데이터 요구사항[\s\S]*공식 데이터 검색/);
  assert.match(show(personal,blank,'workflow'),/단계별 작업공간[\s\S]*흐름도[\s\S]*상태 보드/);
  const NativeFormData=globalThis.FormData,previousFetch=globalThis.fetch;
  let aiRequest;
  const reviewForm={id:'investigation-review',dataset:{project:blank.id},querySelector:()=>({})};
  try {
    globalThis.FormData=class extends NativeFormData {
      constructor(){super();this.set('topic','원인 검토');this.set('text','교통편이 이용률에 미치는 영향을 검토한다');}
    };
    await listeners.submit({target:reviewForm,submitter:{value:'note'},preventDefault(){}});
    globalThis.fetch=async(_url,{body})=>{aiRequest=JSON.parse(body);return Response.json({answer:'거리별 이용률을 비교하고 연령을 통제하세요.',usage:{}});};
    await listeners.submit({target:reviewForm,submitter:{value:'ai'},preventDefault(){}});
    assert.equal(aiRequest.context.task,'investigation');
    assert.equal(aiRequest.context.history.at(-1).text,'교통편이 이용률에 미치는 영향을 검토한다');
    assert.match(show(personal,blank,'workflow'),/검토 이력 · 2건[\s\S]*거리별 이용률/);
    assert.doesNotMatch(show(demo.profile,budget,'workflow'),/거리별 이용률/);
  } finally {globalThis.FormData=NativeFormData;globalThis.fetch=previousFetch;}
  assert.match(show(personal,blank,'simulation'),/사용할 수 없는 프로젝트 기능/);
  location.hash='#home';
  listeners.hashchange();
  const landing=element('#main').innerHTML;
  const header=landing.match(/<header class="landing-header">([\s\S]*?)<\/header>/)?.[1];
  assert.equal(header?.match(/href="/g)?.length,2);
  assert.match(header,/href="#home"[\s\S]*href="#account">내 작업공간 가기/);
  assert.match(landing,/데이터의 연결을 넘어,[\s\S]*새로운 가능성의 발견으로/);
  assert.match(landing,/landing-nodes--sources[\s\S]*인구·사회[\s\S]*landing-nodes--outcomes[\s\S]*데이터 기반 의사결정/);
  assert.match(landing,/data-action="welcome-data-start"[\s\S]*href="#account"[\s\S]*기존 프로젝트 이어서/);
  assert.match(landing,/data-action="open-sample-profile"[\s\S]*data-action="welcome-local" data-welcome-example="1"[\s\S]*data-welcome-example="2"/);
  const OriginalElement=globalThis.Element;
  class TestButton {
    constructor(action) {this.dataset={action};}
    closest() {return this;}
    hasAttribute() {return false;}
    matches() {return false;}
  }
  globalThis.Element=TestButton;
  try {
    show(demo.profile,welfare,'deep-analysis');
    const oldFetch=globalThis.fetch;
    let finish;
    try {
      globalThis.fetch=()=>new Promise(resolve=>{finish=resolve;});
      listeners.click({target:new TestButton('deep-generate')});
      assert.equal(typeof finish,'function');
      show(personal,blank,'deep-analysis');
      finish(Response.json({proposal:{insight:'이전 프로젝트의 응답',hypotheses:[],alternatives:[],requests:[]}}));
      await new Promise(resolve=>setTimeout(resolve,0));
      assert.doesNotMatch(show(personal,blank,'deep-analysis'),/이전 프로젝트의 응답/);
      assert.doesNotMatch(show(demo.profile,welfare,'deep-analysis'),/이전 프로젝트의 응답/);
    } finally {globalThis.fetch=oldFetch;}
    show(personal,blank,'dashboard');
    listeners.click({target:new TestButton('collapse')});
    assert.match(footer(),/data-action="collapse" aria-label="사이드바 펼치기" title="사이드바 펼치기" aria-expanded="false"/);
    assert.match(footer(),/class="side-home-link" href="#home"/);
    listeners.click({target:new TestButton('collapse')});
    assert.match(footer(),/aria-label="사이드바 접기"/);
    location.hash='#home';
    listeners.hashchange();
    listeners.click({target:new TestButton('welcome-data-start')});
    assert.equal(location.hash,'account/data');
    location.hash='#account/data';
    listeners.hashchange();
    assert.match(element('#main').innerHTML,/id="login-form"/);
    assert.doesNotMatch(element('#main').innerHTML,/welcome-landing/);
    listeners.click({target:new TestButton('auth-signup')});
    assert.match(element('#main').innerHTML,/id="signup-form"/);
  } finally {globalThis.Element=OriginalElement;}
  location.hash='#home';
  listeners.hashchange();
  const submit=()=>listeners.submit({target:{id:'welcome-demo',elements:{question:{value:'싱크홀을 미리 예측하고 싶어'}}},preventDefault(){}});
  const pending=submit();
  assert.match(element('#main').innerHTML,/class="landing-flow" data-busy="true"/);
  assert.match(element('#main').innerHTML,/싱크홀 위험 구간의 점검 우선순위/);
  assert.match(element('#main').innerHTML,/프로젝트 초안 검토/);
  assert.match(element('#main').innerHTML,/AI 제안이 도착하면/);
  reply(Response.json({error:'Claude timeout'},{status:502}));
  await pending;
  assert.match(element('#main').innerHTML,/다시 탐색할 수 있습니다/);
  const retry=submit();
  reply(Response.json({plans:[{title:'도로 구간 점검 계획',missing:['신고 이력'],how:'시점별 비교',output:'점검표'}]}));
  await retry;
  assert.match(element('#main').innerHTML,/class="landing-flow" data-busy="false"/);
  assert.match(element('#main').innerHTML,/AI 분석 제안[\s\S]*도로 구간 점검 계획/);
  assert.doesNotMatch(element('#main').innerHTML,/다시 탐색할 수 있습니다/);
});

test('홈 탐색 API는 화면에 필요한 필드만 제공하는 Claude 응답을 받는다',async()=>{
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async (_url,options)=>{
      const request=JSON.parse(options.body);
      assert.equal(request.max_tokens,1200);
      assert.deepEqual(JSON.parse(request.messages[0].content),{question:'싱크홀을 미리 예측하고 싶어'});
      return Response.json({content:[{type:'text',text:JSON.stringify({plans:[
        {title:'도로 점검',missing:['신고 이력'],how:'구간별 비교',output:'점검표'}
      ]})}]});
    };
    const response=await worker.fetch(new Request('http://localhost/api/discover',{method:'POST',body:JSON.stringify({
      surface:'home',mode:'problem',question:'싱크홀을 미리 예측하고 싶어',sources:[],joins:[]
    })}),{ANTHROPIC_API_KEY:'test-only'});
    assert.equal(response.status,200);
    assert.equal((await response.json()).plans[0].title,'도로 점검');
  } finally {globalThis.fetch=original;}
});
