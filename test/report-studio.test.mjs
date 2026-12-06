import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,editReport,newBlock,displayRows,snapshotDocument,validateDocument} from '../public/reports/document-model.js';
import {documentDocx} from '../public/reports/document-export.js';
import {reportView} from '../public/reports/document-view.js';
import worker from '../worker/index.js';

const ref={id:'budget-model:finance',title:'재정 현황',version:3,rows:[['지표','금액 (원)'],['가용 재원',52000000]],lines:['시연 자료']};
const project={id:'budget-p',profileId:'sample-p',title:'예산 검토'};
test('삽입 자료의 저장 수치를 보존하고 단위 환산과 변경 검사에 활용한다',()=>{
  const doc=createDocument(project,'budget','예산 보고서',[]);
  doc.sections[1].blocks.push(newBlock('evidence',{ref:structuredClone(ref),format:'full'}));
  const snapshot=snapshotDocument(doc);
  doc.sections.reverse();
  doc.sections.find(s=>s.blocks.some(b=>b.ref)).blocks.at(-1).ref.version=4;
  assert.equal(snapshot.sections[1].blocks.at(-1).ref.version,3);
  assert.equal(doc.profileId,project.profileId);
  assert.deepEqual(displayRows(ref.rows,'만원'),[['지표','금액 (만원)'],['가용 재원','5,200']]);
  assert.equal(ref.rows[1][1],52000000);
  assert.ok(validateDocument(editReport(snapshot),r=>r.version!==4).some(x=>x.message.includes('변경')));
  doc.sections.find(section=>section.blocks.some(b=>b.ref)).blocks.push(newBlock('paragraph',{text:'가용 재원 5100만 원'}));
  assert.ok(validateDocument(doc,()=>false).some(x=>x.message.includes('금액과 저장된 표 수치가 다릅니다')));
});

test('기존 본문과 자료를 블록으로 가져오고 Word에 제목, 표, 시연 안내, 링크를 보존한다',async()=>{
  const saved={title:'<보고서>',versions:[],sections:[{id:'a',title:'재정 검토',body:'한글 본문',references:'근거 확인',evidence:[{...ref,lines:['시연 자료','https://www.data.go.kr/data/123/fileData.do']}]}]};
  const doc=editReport(saved);
  assert.deepEqual(doc.sections[0].blocks.map(b=>b.type),['paragraph','evidence','paragraph']);
  assert.equal(saved.sections[0].blocks,undefined);
  const buffer=new Uint8Array(await documentDocx(doc).arrayBuffer());
  const zipText=new TextDecoder().decode(buffer);
  for(const snippet of ['&lt;보고서&gt;','한글 본문','52000000','<w:tbl>','w:instr="PAGE"','word/header.xml','w:hyperlink','word/footer.xml','시연 자료 포함'])assert.ok(zipText.includes(snippet),snippet);
  const rendered=reportView(doc,{outline:true,resources:true,section:'a',tab:'analysis',zoom:100},{project,evidence:[],modules:[],stale:()=>false,href:()=>''});
  assert.ok(rendered.includes('&lt;보고서&gt;'));
  assert.doesNotMatch(rendered,/<보고서>/);
});

test('Word 패키지의 삽입 이미지는 미디어와 관계로 저장된다',async()=>{
  const doc=createDocument(project,'general','이미지 문서',[],true);
  const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/cwgAAAAASUVORK5CYII=';
  doc.sections[0].blocks.push(newBlock('image',{image,ratio:1,text:'검증 이미지'}));
  const content=new TextDecoder().decode(await documentDocx(doc).arrayBuffer());
  assert.match(content,/word\/media\/figure-\d+\.png/);
  assert.match(content,/relationships\/image/);
  assert.match(content,/r:embed="rId\d+"/);
});

test('전체 AI 초안은 현재 목차에 속하는 텍스트 항목만 반환한다',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({content:[{type:'tool_use',name:'submit_report_draft',input:
    {text:'목차별 초안',sections:[{index:0,text:'배경 초안'},{index:8,text:'범위 밖'},{index:1,text:42}]}}]}));
  const response=await worker.fetch(new Request('http://localhost/api/analyze',{method:'POST',body:JSON.stringify({
    question:'전체 보고서 초안',context:{task:'report-compose',mode:'전체 보고서 초안',outline:['배경','결론']}
  })}),{ANTHROPIC_API_KEY:'fixture'});
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).sections,[{index:0,text:'배경 초안'}]);
});
