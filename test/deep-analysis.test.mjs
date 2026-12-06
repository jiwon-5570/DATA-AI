import test from 'node:test';
import assert from 'node:assert/strict';
import {relationships} from '../public/projects/deep-analysis.js';
import worker from '../worker/index.js';

test('결합 근거는 실제 중복과 빈 키를 계산하고 버전이 바뀌면 확인 키도 바뀐다',()=>{
  const left={id:'l',name:'수요',rows:[{행정동명:'A'},{행정동명:'B'},{행정동명:'B'},{행정동명:''}]};
  const right={id:'r',name:'공급',rows:[{지역명:'B'},{지역명:'C'}]};
  const [pair]=relationships([left,right]);
  assert.deepEqual([pair.overlap,pair.leftOnly,pair.rightOnly,pair.duplicates,pair.leftBlank,pair.pairs],[1,1,1,1,1,2]);
  assert.notEqual(relationships([{...left,version:2},right])[0].id,pair.id);
  assert.deepEqual(relationships([left]),[]);
});

test('Claude 검토 제안은 전달한 근거만 복원하고 잘못된 참조와 구조를 거부한다',async()=>{
  const request=()=>new Request('http://localhost/api/analyze',{method:'POST',body:JSON.stringify({question:'지역 복지 분석',context:{task:'deep-proposal',refs:[{id:'data:test',title:'복지 자료'}],joins:[]}})});
  assert.equal((await worker.fetch(request(),{})).status,503);
  const row={title:'원인 후보',description:'접근성 차이',validation:'지역 비교',refs:['R1']};
  const proposal={insight:'이동 시간 차이를 조사하세요.',hypotheses:[row],alternatives:[row,row],requests:[row]};
  const oldFetch=globalThis.fetch;
  try {
    globalThis.fetch=async()=>Response.json({content:[{type:'tool_use',name:'submit_proposal',input:proposal}]});
    const call=()=>worker.fetch(request(),{ANTHROPIC_API_KEY:'test'});
    const valid=await call();
    assert.equal(valid.status,200);
    assert.deepEqual((await valid.json()).proposal.hypotheses[0].refs,['data:test']);
    row.refs=['unknown'];
    assert.equal((await call()).status,502);
    row.refs=['R1'];row.command='run';
    assert.equal((await call()).status,502);
  } finally {globalThis.fetch=oldFetch;}
});
