import test from 'node:test';
import assert from 'node:assert/strict';
import {createSampleWorkspaceInstance} from '../public/samples/daegu-profile.js';
import {createProfile,createProject} from '../public/workspace/models.js';
import {projectRoute} from '../public/core/router.js';

test('모든 실무 메뉴와 개인 프로젝트가 앱 진입점에서 렌더링된다',async()=>{
  const demo=createSampleWorkspaceInstance('render-check');
  const personal=createProfile({id:'personal',workspaceName:'내 작업공간'});
  const blank=createProject(personal.id,{id:'blank',title:'내 실험 프로젝트'});
  const store=new Map([['city-twin-workspace-v2',JSON.stringify({version:2,profiles:[demo.profile,personal],projects:[...demo.projects,blank]})]]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)
  }});
  const elements=new Map();
  const element=key=>{
    if (key.startsWith('#')&&!['#sidebar','#main','#topbar','#dialog','#toast','#floating-assistant'].includes(key)) return null;
    if (!elements.has(key)) elements.set(key,{innerHTML:'',addEventListener(){},querySelector(){return null;},focus(){}});
    return elements.get(key);
  };
  globalThis.document={body:{classList:{toggle(){}}},querySelector:element,addEventListener(){}};
  globalThis.location={hash:'#projects'};
  const listeners={};
  globalThis.window={addEventListener:(name,fn)=>listeners[name]=fn,scrollTo(){}};
  globalThis.fetch=async()=>Response.json({user:null,claudeReady:false,naverId:''});
  await import('../public/app.js');
  assert.match(element('#main').innerHTML,/새 프로젝트 시작/);
  const show=(profile,project,section)=>{
    location.hash='#'+projectRoute(profile.id,project.id,section);
    listeners.hashchange();
    return element('#main').innerHTML;
  };
  const budget=demo.projects.find(p=>p.projectType==='budget-planning');
  for (const section of ['dashboard','finance','data','programs','allocation','simulation','scenarios','optimization','regional-impact','review','workflow','reports','budget']) {
    assert.match(show(demo.profile,budget,section),/<h1>/,section);
    assert.doesNotMatch(element('#main').innerHTML,/사용할 수 없는 프로젝트 기능/,section);
  }
  for (const [type,sections] of Object.entries({'population-policy':['population','migration','projection'],'welfare-accessibility':['welfare','accessibility'],'local-commerce':['commerce','vacancy'],'urban-safety':['safety']})) {
    const project=demo.projects.find(p=>p.projectType===type);
    for (const section of sections) assert.match(show(demo.profile,project,section),/분석 실행 및 저장/,section);
  }
  const custom=show(personal,blank,'dashboard');
  assert.match(custom,/내 실험 프로젝트/);
  assert.doesNotMatch(custom,/CITY TWIN AI|행정과제 발굴|대구 남구/);
  assert.doesNotMatch(element('#sidebar').innerHTML,/CITY TWIN AI|행정과제 발굴|정책 시뮬레이션/);
  assert.match(show(personal,blank,'simulation'),/사용할 수 없는 프로젝트 기능/);
});
