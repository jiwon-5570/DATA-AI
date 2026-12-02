import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {csvRows,analyzeTable,inspectRows} from '../public/analysis/tabular-engine.js';
import {openXlsx} from '../public/analysis/xlsx-reader.js';

function zip(files) {
  const entryBuffers=[],directory=[];
  let offset=0,size=0;
  for(const [path,text] of Object.entries(files)) {
    const name=Buffer.from(path),raw=Buffer.from(text),data=deflateRawSync(raw);
    let crc=0xffffffff;
    for(const byte of raw) {
      crc^=byte;
      for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    crc=(crc^0xffffffff)>>>0;
    const local=Buffer.alloc(30),central=Buffer.alloc(46);
    for(const [header,shift] of [[local,0],[central,2]]) {
      header.writeUInt16LE(20,4+shift);header.writeUInt16LE(8,8+shift);
      header.writeUInt32LE(crc,14+shift);header.writeUInt32LE(data.length,18+shift);
      header.writeUInt32LE(raw.length,22+shift);header.writeUInt16LE(name.length,26+shift);
    }
    local.writeUInt32LE(0x04034b50);central.writeUInt32LE(0x02014b50);
    central.writeUInt32LE(offset,42);
    offset+=local.length+name.length+data.length;size+=central.length+name.length;
    entryBuffers.push(local,name,data);directory.push(central,name);
  }
  const end=Buffer.alloc(22),count=Object.keys(files).length;
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);
  end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);
  return new Blob([...entryBuffers,...directory,end]);
}

const files={
  'xl/workbook.xml':'<workbook><sheets><sheet name="원본" r:id="r1"/><sheet name="통계 &amp; 검토" r:id="r2"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="r1" Type="urn:test/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="urn:test/worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml':'<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>제목</t></is></c></row></sheetData></worksheet>',
  'xl/worksheets/sheet2.xml':'<worksheet><sheetData><row r="2"><c r="B2" t="s"><v>0</v></c><c r="C2" t="inlineStr"><is><t>수치</t></is></c><c r="D2" t="inlineStr"><is><t>날짜</t></is></c></row><row r="3"><c r="B3" t="s"><v>1</v></c><c r="C3"><f>2+3</f><v>5</v></c><c r="D3" s="1"><v>46023</v></c></row><row r="5"><c r="B5" t="inlineStr"><is><r><t>둘</t></r><r><t>째</t></r></is></c><c r="C5"/><c r="D5" t="e"><v>#VALUE!</v></c></row></sheetData></worksheet>',
  'xl/sharedStrings.xml':'<sst><si><t>이름</t></si><si><t>첫째</t></si></sst>',
  'xl/styles.xml':'<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>'
};

test('CSV handles split CRLF, escaped quotes, embedded newlines and Korean bytes',async()=>{
  const bytes=new TextEncoder().encode('키,메모\r\n1,"한""글\r\n둘째"\r\n');
  const stream=new ReadableStream({start(controller){
    for(const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  }});
  const parsed=[];
  for await(const row of csvRows(stream)) parsed.push(row);
  assert.deepEqual(parsed,[['키','메모'],['1','한"글\r\n둘째']]);
  await assert.rejects(analyzeTable(csvRows(new Blob(['a\n"bad']).stream())),/닫히지/);
});

const parse=rows=>csvRows(new Blob([rows]).stream());
test('filter, pagination, quality checks, groups and bounded left join apply to the same rows',async()=>{
  const input='id,group,score\n1,A,4\n2,A,7\n1,A,8\n3,B,9\n4,B,\n';
  const result=await analyzeTable(parse(input),{columns:['id','score'],filter:{column:'group',operator:'eq',value:'A'},
    group:'group',value:'score',duplicate:'id',leftKey:'id',rightKey:'key',rightColumns:['name'],page:2,pageSize:2},
  parse('key,name\n1,하나\n3,셋\n'));
  assert.equal(result.total,5);assert.equal(result.matched,3);assert.equal(result.joinMatches,2);
  assert.equal(result.sum,19);assert.equal(result.duplicateCount,1);assert.deepEqual(result.missing,[0,0,1]);
  assert.deepEqual(result.groups,[{key:'A',count:3,sum:19,numeric:3}]);
  assert.deepEqual(result.rows,[{id:'1',score:'8','결합 · name':'하나'}]);
  await assert.rejects(analyzeTable(parse(input),{leftKey:'id',rightKey:'id'},parse('id\n1\n1\n')),/중복/);
});

test('XLSX reads selected sheets, range and header, typed cells, blanks and cached formulas',async()=>{
  const workbook=await openXlsx(zip(files));
  assert.deepEqual(workbook.sheets,['원본','통계 & 검토']);
  const options={sheet:workbook.sheets[1],range:'B2:D5',header:2};
  assert.deepEqual(await inspectRows(workbook.rows(options)),{columns:['이름','수치','날짜'],types:['텍스트','숫자','날짜']});
  const result=await analyzeTable(workbook.rows(options),{value:'수치'});
  assert.equal(result.matched,3);assert.equal(result.sum,5);assert.deepEqual(result.missing,[1,2,2]);
  assert.deepEqual(result.rows[0],{'이름':'첫째','수치':5,'날짜':'2026-01-01'});
  assert.equal(result.rows[2]['이름'],'둘째');
  await assert.rejects(inspectRows(workbook.rows({...options,header:1})),/헤더/);
});

test('XLSX blocks traversal, XML entity declarations, corrupted CRC and decompression bombs',async()=>{
  await assert.rejects(openXlsx(zip({...files,'../test':'x'})),/안전하게/);
  await assert.rejects(openXlsx(zip({...files,'xl/workbook.xml':'<!DOCTYPE a [<!ENTITY x "y">]>'+files['xl/workbook.xml']})),/안전하게/);
  const bad=new Uint8Array(await zip(files).arrayBuffer());
  const eocd=new DataView(bad.buffer,bad.length-22),central=eocd.getUint32(16,true);
  bad[central+16]^=1;
  await assert.rejects(openXlsx(new Blob([bad])),/안전하게/);
  await assert.rejects(openXlsx(zip({...files,'xl/oversized.xml':'a'.repeat(4*1024*1024)})),/안전하게/);
});
