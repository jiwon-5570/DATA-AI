import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv, parseRows} from '../public/data.js';
import {inspectJoins, suggestLocally} from '../public/discovery.js';
import {joinEvidence} from '../public/research.js';
import {escapeHtml} from '../public/core/ui.js';
import {calculatePolicy, defaultVariables, parsePolicyRequest} from '../public/simulation.js';
import {createPolicyDocx} from '../public/core/docx.js';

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
