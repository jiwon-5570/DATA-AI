import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv, parseRows} from '../public/data.js';
import {inspectJoins, suggestLocally} from '../public/discovery.js';
import {joinEvidence} from '../public/research.js';
import {escapeHtml} from '../public/core/ui.js';
import {calculatePolicy, defaultVariables, parsePolicyRequest} from '../public/simulation.js';
import {createPolicyDocx} from '../public/core/docx.js';
import {createProfile, createProject, createWorkspaceState, addProject, projectsFor, sourcesForProject} from '../public/workspace/models.js';
import {migrateLegacyWorkspace} from '../public/core/migration.js';
import {parseRoute, projectRoute} from '../public/core/router.js';
import {createSampleWorkspaceInstance, syncSampleProjects} from '../public/samples/daegu-profile.js';
import {profileRows} from '../public/analysis/profiling.js';
import {createWorkspaceStorage} from '../public/core/storage.js';
import {applyCreditUsage, coinsForUsage, createCreditWallet, creditLabel} from '../public/core/credits.js';

const source=(id, rows, extra={})=>({id,name:id,category:'테스트',provider:'테스트',sample:false,rows,...extra});

test('CSV 따옴표와 줄바꿈을 보존해 파싱한다',()=>{
  assert.deepEqual(parseCsv('name,note\n대명1동,"쉼터, 2곳"'),[{name:'대명1동',note:'쉼터, 2곳'}]);
});

test('JSON 배열 경로에서 행을 읽는다',()=>{
  const rows=parseRows('{"response":{"items":[{"동":"봉덕1동","값":3}]}}','JSON','response.items');
  assert.deepEqual(rows,[{'동':'봉덕1동','값':3}]);
});

test('두 자료의 결합 범위와 중복을 계산한다',()=>{
  const left=source('left',[{행정동명:'A'},{행정동명:'B'},{행정동명:'B'}]);
  const right=source('right',[{지역명:'B'},{지역명:'C'}]);
  assert.deepEqual(joinEvidence(left,right,'행정동명','지역명'),{
    overlap:1,leftOnly:1,rightOnly:1,duplicates:1,pairs:2,
    leftBlank:0,rightBlank:0,preview:[{key:'B',leftCount:2,rightCount:1}]
  });
  const joins=inspectJoins([left,right]);
  assert.equal(joins.length,1);
  assert.equal(joins[0].count,1);
});

test('AI가 없어도 입력 자료에서 과제 초안을 만든다',()=>{
  const population=source('population',[{행정동:'대명1동',총인구:1000,'65세이상':250}]);
  const plans=suggestLocally('data','',[population],[]);
  assert.ok(plans.length>0);
  assert.ok(plans.every(plan=>plan.sourceIds.includes('population')));
  assert.ok(plans.every(plan=>plan.title && plan.how && plan.output));
});

test('사용자 문자열을 HTML에서 안전하게 표시한다',()=>{
  assert.equal(escapeHtml('<script>"x" & y</script>'),'&lt;script&gt;&quot;x&quot; &amp; y&lt;/script&gt;');
});

test('정책 시뮬레이션이 설치비와 운영비를 원 단위로 계산한다',()=>{
  const variables={...defaultVariables('welfare'),budget:300000000,units:3,installCost:45000000,operatingCost:8000000,years:3};
  const result=calculatePolicy('welfare',variables);
  assert.equal(result.installation,135000000);
  assert.equal(result.operations,72000000);
  assert.equal(result.total,207000000);
  assert.equal(result.remaining,93000000);
  assert.equal(result.feasible,true);
});

test('자연어 정책 요청에서 분야와 억 원 예산을 구조화한다',()=>{
  const parsed=parsePolicyRequest('남구 폭염 취약지역에 3억 원으로 무더위쉼터를 설치하고 싶습니다.');
  assert.equal(parsed.type,'climate');
  assert.equal(parsed.variables.budget,300000000);
});

test('편집 가능한 Word Open XML 문서를 생성한다',async()=>{
  const variables=defaultVariables('welfare'),result=calculatePolicy('welfare',variables);
  const blob=createPolicyDocx({title:'복지시설 확충',region:'대구 남구',module:(await import('../public/simulation.js')).policyModules.welfare,variables,result,sources:[],scenarioName:'기준'});
  const bytes=new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual([...bytes.slice(0,4)],[0x50,0x4b,0x03,0x04]);
  assert.ok(bytes.length>1000);
});

test('여러 프로필과 프로젝트의 참조 범위를 분리한다',()=>{
  const a=createProfile({id:'profile-a'}),b=createProfile({id:'profile-b'});
  let workspace=createWorkspaceState({profiles:[a,b]});
  workspace=addProject(workspace,createProject(a.id,{id:'project-a',sourceIds:['shared','only-a']}));
  workspace=addProject(workspace,createProject(b.id,{id:'project-b',sourceIds:['shared','only-b']}));
  assert.deepEqual(projectsFor(workspace,a.id).map(item=>item.id),['project-a']);
  assert.deepEqual(sourcesForProject([{id:'shared'},{id:'only-a'},{id:'only-b'}],workspace.projects[0]).map(item=>item.id),['shared','only-a']);
});

test('기존 작업공간 마이그레이션은 반복 실행해도 중복되지 않는다',()=>{
  const first=migrateLegacyWorkspace({profile:{goal:'기존 목표'},savedPlans:[{id:'one',title:'기존 과제',ids:['source-1']}]});
  const second=migrateLegacyWorkspace({workspace:first,profile:{goal:'무시됨'},savedPlans:[{id:'one',title:'기존 과제'}]});
  assert.equal(second.version,2);assert.equal(second.profiles.length,1);assert.equal(second.projects.length,1);
  assert.deepEqual(second.projects[0].sourceIds,['source-1']);
});

test('예시 프로필 인스턴스마다 독립 ID와 다섯 개 프로젝트를 만든다',()=>{
  const first=createSampleWorkspaceInstance('a'),second=createSampleWorkspaceInstance('b');
  assert.equal(first.projects.length,5);assert.notEqual(first.profile.id,second.profile.id);
  assert.ok(first.projects.every(item=>item.profileId===first.profile.id));
  assert.ok(first.projects.some(item=>item.templateId==='sample-budget-simulation'&&item.enabledModules.includes('budget')&&item.enabledModules.includes('map')));
  const legacy={version:2,profiles:[{...first.profile,templateId:undefined}],projects:first.projects.filter(item=>item.templateId!=='sample-budget-simulation')};
  assert.equal(syncSampleProjects(legacy).projects.length,5);
  const outdated={version:2,profiles:[first.profile],projects:first.projects.map(item=>item.templateId==='sample-budget-simulation'?{...item,templateVersion:0,enabledModules:item.enabledModules.filter(module=>module!=='map')}:item)};
  assert.ok(syncSampleProjects(outdated).projects.find(item=>item.templateId==='sample-budget-simulation').enabledModules.includes('map'));
});

test('워크스페이스 프로젝트 라우트를 안전하게 해석한다',()=>{
  const hash=projectRoute('profile / 1','project / 1','workflow');
  assert.deepEqual(parseRoute('#'+hash),{kind:'project',profileId:'profile / 1',projectId:'project / 1',section:'workflow'});
  assert.equal(parseRoute('#'+projectRoute('profile','project','budget')).section,'budget');
  assert.equal(parseRoute('#'+projectRoute('profile','project','geography')).section,'geography');
  assert.equal(parseRoute('#workspace/missing/project').kind,'invalid');
});

test('범용 데이터 프로파일이 숫자·날짜·결측·중복을 계산한다',()=>{
  const result=profileRows([{id:'a',value:'10',date:'2026-01-01'},{id:'a',value:'10',date:'2026-01-01'},{id:'b',value:'',date:'2026-02-01'}]);
  assert.equal(result.rowCount,3);assert.equal(result.duplicates,1);assert.deepEqual(result.numericColumns,['value']);assert.deepEqual(result.dateColumns,['date']);
  assert.equal(result.columns.find(item=>item.name==='value').missing,1);
});

test('브라우저 저장소가 프로필과 프로젝트별 값을 분리한다',async()=>{
  const memory=new Map();
  globalThis.localStorage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value)};
  const storage=createWorkspaceStorage({prefix:'test-'});
  const a=await storage.updateSources([],()=>[{id:'a'}],'profile-a');
  const b=await storage.updateSources([],()=>[{id:'b'}],'profile-b');
  storage.writeProject('project-a','scenarios',[{id:'scenario-a'}]);storage.writeProject('project-b','scenarios',[{id:'scenario-b'}]);
  assert.deepEqual(a,[{id:'a'}]);assert.deepEqual(b,[{id:'b'}]);
  assert.equal(storage.readProject('project-a','scenarios',[])[0].id,'scenario-a');assert.equal(storage.readProject('project-b','scenarios',[])[0].id,'scenario-b');
});

test('AI 코인은 테스트 모드에서 사용량을 기록하면서 무제한을 유지한다',()=>{
  const wallet=applyCreditUsage(createCreditWallet(),{input_tokens:750,output_tokens:400});
  assert.equal(coinsForUsage({input_tokens:750,output_tokens:400}),2);
  assert.equal(wallet.balance,null);assert.equal(wallet.consumedCoins,2);
  assert.equal(wallet.inputTokens,750);assert.equal(wallet.outputTokens,400);
  assert.equal(creditLabel(wallet),'∞ 무제한');
});
