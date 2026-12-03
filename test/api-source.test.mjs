import assert from 'node:assert/strict';
import test from 'node:test';
import {fetchApiRows} from '../public/analysis/api-source.js';

const form=(changes={})=>new URLSearchParams({
  endpoint:'https://apis.data.go.kr/example/list?pageNo=2&serviceKey=old',auth:'service',
  secret:'test%2Fkey%2Bvalue%3D',param:'serviceKey',format:'auto',...changes
});

test('API 요청은 키를 지정 위치에 전달하고 JSON 결과 행을 자동으로 읽는다',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    requests.push({url,options});
    return Response.json({response:{header:{resultCode:'00'},body:{items:{item:[{district:'대명동',population:2400}]}}}});
  });
  const result=await fetchApiRows(form());
  assert.deepEqual(result.rows,[{district:'대명동',population:2400}]);
  assert.equal(result.format,'JSON');
  assert.equal(result.origin,'https://apis.data.go.kr');
  assert.equal(requests[0].url.searchParams.get('serviceKey'),'test/key+value=');
  assert.equal(requests[0].url.searchParams.getAll('serviceKey').length,1);
  assert.equal(requests[0].url.searchParams.get('pageNo'),'2');
  assert.equal(requests[0].options.redirect,'error');
  assert.equal(requests[0].options.credentials,'omit');

  await fetchApiRows(form({endpoint:'https://example.org',auth:'header',secret:'header-test-key',path:'response.body.items.item'}));
  assert.equal(requests[1].options.headers.get('X-API-Key'),'header-test-key');
  assert.equal(requests[1].url.search,'');
  await fetchApiRows(form({endpoint:'https://example.org',auth:'bearer',secret:'token-test'}));
  assert.equal(requests[2].options.headers.get('Authorization'),'Bearer token-test');
  await fetchApiRows(form({endpoint:'https://example.org',auth:'none'}));
  assert.deepEqual([...requests[3].options.headers],[]);
});

test('API 오류 응답을 데이터로 등록하지 않고 원인을 구분한다',async t=>{
  let reply=()=>Response.json({response:{header:{resultCode:'30'},body:{items:[{unexpected:1}]}}});
  const fetcher=t.mock.method(globalThis,'fetch',async()=>reply());
  await assert.rejects(fetchApiRows(form({secret:''})),/키 또는 토큰을 입력/);
  await assert.rejects(fetchApiRows(form({endpoint:'http://example.org'})),/HTTPS/);
  assert.equal(fetcher.mock.callCount(),0);
  await assert.rejects(fetchApiRows(form()),/등록되어 있지 않습니다/);
  reply=()=>new Response('<OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>22</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>');
  await assert.rejects(fetchApiRows(form()),/일일 호출 한도/);
  reply=()=>new Response('',{status:403});
  await assert.rejects(fetchApiRows(form()),/인증에 실패/);
  reply=()=>new Response('<!DOCTYPE html><html>Login</html>');
  await assert.rejects(fetchApiRows(form()),/웹페이지가 응답/);
  reply=()=>{throw new TypeError('fixture test-key');};
  await assert.rejects(fetchApiRows(form()),{message:/CORS/});
});
