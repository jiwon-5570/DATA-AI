import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker/index.js';
import {blankBudget,evaluateBudget,optimizeBudget,sampleBudget,simulateProgram} from '../public/projects/budget.js';
import {analyzeRows,distanceMeters} from '../public/projects/analysis.js';
import {specialistDemoSources} from '../public/samples/specialist-data.js';
import {createSampleWorkspaceInstance,syncSampleProjects} from '../public/samples/daegu-profile.js';
import {createWorkspaceState} from '../public/workspace/models.js';
import {projectMenu,resolveSection} from '../public/workspace/module-registry.js';
import {parseRoute} from '../public/core/router.js';
import {createWorkspaceDocx} from '../public/core/docx.js';

test('레지스트리·기존 URL·템플릿 및 사용자 모듈 설정을 보존한다',()=>{
  const {profile,projects}=createSampleWorkspaceInstance('v3');
  const budget=projects.find(item=>item.projectType==='budget-planning');
  budget.enabledModules=budget.enabledModules.filter(id=>id!=='optimization');
  const workspace=createWorkspaceState({profiles:[profile],projects});
  const updated=syncSampleProjects(workspace);
  const restored=updated.projects.find(item=>item.id===budget.id);
  assert.equal(restored.templateId,'sample-budget-simulation');
  assert.equal(updated,workspace);
  assert.ok(!projectMenu(restored).some(m=>m.id==='optimization'));
  assert.equal(resolveSection('budget'),'optimization');
  assert.equal(parseRoute('#workspace/%ZZ/project/z/finance').kind,'invalid');
  assert.equal(parseRoute('#workspace/p/project/z/finance').section,'finance');
});

test('배분 합계와 정책사업 비용을 같은 입력으로 검증한다',async()=>{
  const model=sampleBudget();
  const result=evaluateBudget(model);
  assert.equal(result.available,12000000000);
  assert.equal(result.allocated,12000000000);
  assert.equal(result.remaining,0);
  assert.deepEqual(result.violations,[]);
  assert.equal(result.future[2027],130000000);
  const high=simulateProgram(model.programs[0],1500000000,{costChange:20});
  assert.equal(high.units,2);
  assert.equal(high.total,1380000000);
  const report=createWorkspaceDocx('검토',[{heading:'배정액',rows:result.lines.map(l=>[l.name,l.amount])}]);
  const contents=new TextDecoder().decode(await report.arrayBuffer());
  assert.match(contents,/4500000000/);
});

test('중복 지출 차감, 용도, 매칭 및 필수 배정 위반을 찾는다',()=>{
  const model=blankBudget();
  model.fiscal.funds=[{id:'a',name:'일반',amount:100},{id:'b',name:'보조',amount:100,restriction:'복지',match:100}];
  model.fiscal.commitments=[{id:'x',fundId:'a',amount:20},{id:'x',fundId:'a',amount:20}];
  model.programs=[{id:'p',name:'사업',sector:'복지',min:150,max:200,request:160,mandatory:true,years:1,scores:[80,80,80,80,80,80,80]}];
  model.allocations={p:{a:60,b:100}};
  assert.equal(evaluateBudget(model).available,180);
  assert.match(evaluateBudget(model).violations.join(' '),/매칭/);
  const optimum=optimizeBudget(model);
  assert.ok(optimum.allocations);
  assert.deepEqual(evaluateBudget(model,optimum.allocations).violations,[]);
  model.programs[0].min=181;
  assert.equal(optimizeBudget(model).allocations,null);
});

test('전문 분석은 연결한 데이터에서 이동, 접근성, 상권과 위험 지표를 계산한다',()=>{
  const run=(section,source,keys,options)=>analyzeRows(section,specialistDemoSources,{source,...keys},options).rows;
  assert.equal(run('migration','demo-population',{region:'동명',year:'연도',in:'전입',out:'전출'})[0][4],-130);
  assert.equal(run('population','demo-population',{region:'동명',year:'연도',total:'인구수'})[0][4],null);
  assert.equal(run('projection','demo-population',{region:'동명',year:'연도',total:'인구수'},{rate:0,years:4})[0][5],10100);
  assert.equal(run('welfare','demo-welfare',{region:'동명',senior:'65세이상',supply:'시설수'}).length,2);
  assert.ok(distanceMeters({lat:0,lng:0},{lat:0,lng:1})>111000);
  assert.equal(run('commerce','demo-commerce',{area:'상권',period:'기간',category:'업종',sales:'매출',visits:'유동인구'})[1][6],12.5);
  assert.equal(run('vacancy','demo-commerce',{area:'상권',status:'상태'})[1][4],50);
  assert.equal(run('safety','demo-safety',{region:'동명',exposure:'위험',vulnerability:'취약성'},{weight:100})[0][0],'봉덕1동');
});

test('Worker 회원가입·로그인·세션 복원·로그아웃을 검증한다',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../worker/auth-schema.sql',import.meta.url),'utf8'));
  const AUTH_DB={prepare(sql){return {bind(...args){return {first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args)};}};}};
  const call=(path,body,token)=>worker.fetch(new Request('https://data-ai.test/api/auth/'+path,{
    method:path==='session'?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Cookie:token}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  }),{AUTH_DB});
  const credentials={name:'테스트',email:'test@example.test',password:'Synthetic-test-842!'};
  try {
    const signup=await call('signup',credentials);
    assert.equal(signup.status,201);
    const cookie=signup.headers.get('Set-Cookie');
    assert.match(cookie,/HttpOnly.*SameSite=Lax.*Secure/);
    const token=cookie.split(';')[0];
    assert.equal((await (await call('session',null,token)).json()).user.email,credentials.email);
    assert.equal((await call('signup',credentials)).status,409);
    assert.equal((await call('login',{...credentials,password:'different-test-842'})).status,401);
    assert.equal((await call('logout',null,token)).status,200);
    assert.equal((await (await call('session',null,token)).json()).user,null);
    assert.equal((await call('login',credentials)).status,200);
  } finally {db.close();}
});
