import {tabularLimit} from './tabular-engine.js';

const xmlLimit=32*1024*1024;
const fail=()=>new Error('안전하게 읽을 수 없는 XLSX 파일입니다.');
const utf8=new TextDecoder('utf-8',{fatal:true});
const escapes={'lt':'<','gt':'>','amp':'&','quot':'"','apos':"'"};
const decode=text=>text.replace(/&(#x[\da-f]+|#\d+|lt|gt|amp|quot|apos);/gi,(_,key)=>{
  if(key[0]!=='#') return escapes[key]??'';
  const number=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
  return number>0&&number<=0x10ffff&&!(number>=0xd800&&number<=0xdfff)?String.fromCodePoint(number):'\ufffd';
});
const attrs=tag=>Object.fromEntries([...tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
  .map(([,key,double,single])=>[key,decode(double??single)]));
const textNodes=xml=>[...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g,'').matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)]
  .map(([,value])=>decode(value)).join('');
const crcTable=Uint32Array.from({length:256},(_,value)=>{
  for(let bit=0;bit<8;bit++) value=(value>>>1)^((value&1)?0xedb88320:0);
  return value;
});

async function zipParts(blob) {
  if(blob.size<22||blob.size>tabularLimit) throw fail();
  const tail=new DataView(await blob.slice(Math.max(0,blob.size-65557)).arrayBuffer());
  let end=tail.byteLength-22;
  while(end>=0&&(tail.getUint32(end,true)!==0x06054b50||end+22+tail.getUint16(end+20,true)!==tail.byteLength)) end--;
  if(end<0||tail.getUint32(end+4,true)!==0) throw fail();
  const count=tail.getUint16(end+10,true),size=tail.getUint32(end+12,true),start=tail.getUint32(end+16,true);
  if(!count||count>1124||count!==tail.getUint16(end+8,true)||size>1024*1024||start+size>blob.size-tail.byteLength+end) throw fail();
  const directory=new DataView(await blob.slice(start,start+size).arrayBuffer()),entries=new Map();
  let cursor=0,total=0;
  for(let i=0;i<count;i++) {
    if(cursor+46>size||directory.getUint32(cursor,true)!==0x02014b50) throw fail();
    const flags=directory.getUint16(cursor+8,true),method=directory.getUint16(cursor+10,true);
    const crc=directory.getUint32(cursor+16,true),compressed=directory.getUint32(cursor+20,true),bytes=directory.getUint32(cursor+24,true);
    const length=directory.getUint16(cursor+28,true),offset=directory.getUint32(cursor+42,true);
    const next=cursor+46+length+directory.getUint16(cursor+30,true)+directory.getUint16(cursor+32,true);
    if(next>size||!length||(flags&65)||![0,8].includes(method)||bytes>xmlLimit||offset+30+compressed>start||bytes>Math.max(2*1024*1024,compressed*500)) throw fail();
    const name=utf8.decode(new Uint8Array(directory.buffer,cursor+46,length));
    if(/(^\/|\\|\0|(^|\/)\.\.(\/|$)|vbaProject|(?:^|\/)externalLinks\/)/i.test(name)||entries.has(name)) throw fail();
    total+=bytes;
    if(total>128*1024*1024) throw fail();
    entries.set(name,{name,method,bytes,compressed,offset,crc});cursor=next;
  }
  return async (name,optional=false)=>{
    const entry=entries.get(name);
    if(!entry&&optional) return '';
    if(!entry) throw fail();
    const {offset,bytes,method,compressed,crc}=entry;
    const header=new DataView(await blob.slice(offset,offset+30).arrayBuffer());
    if(header.getUint32(0,true)!==0x04034b50||header.getUint16(8,true)!==method||header.getUint16(6,true)&65) throw fail();
    const filenameLength=header.getUint16(26,true),body=offset+30+filenameLength+header.getUint16(28,true);
    if(body+compressed>start||utf8.decode(await blob.slice(offset+30,offset+30+filenameLength).arrayBuffer())!==name) throw fail();
    const data=blob.slice(body,body+compressed);
    const stream=method===8?data.stream().pipeThrough(new DecompressionStream('deflate-raw')):data.stream();
    const reader=stream.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
    let xml='',read=0,checksum=0xffffffff;
    try {
      for(;;) {
        const {value,done}=await reader.read();
        if(done) break;
        read+=value.byteLength;
        if(read>bytes) throw fail();
        for(const byte of value) checksum=(checksum>>>8)^crcTable[(checksum^byte)&255];
        xml+=decoder.decode(value,{stream:true});
      }
      xml+=decoder.decode();
      if(read!==bytes||((checksum^0xffffffff)>>>0)!==crc||/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw fail();
      return xml;
    } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
  };
}

function relationshipPath(target) {
  if(!target) throw fail();
  const path=target.startsWith('/')?target.slice(1):'xl/'+target;
  if(!/^xl\/worksheets\/[\w.-]+\.xml$/i.test(path)) throw fail();
  return path;
}

export async function openXlsx(blob) {
  const load=await zipParts(blob);
  const book=await load('xl/workbook.xml');
  const rels=await load('xl/_rels/workbook.xml.rels');
  const targets=new Map([...rels.matchAll(/<Relationship\b([^>]+)>/g)].map(([,tag])=>{
    const props=attrs(tag);
    return [props.Id,props.TargetMode!=='External'&&props.Type?.endsWith('/worksheet')?props.Target:null];
  }));
  const sheets=[...book.matchAll(/<sheet\b([^>]+)>/g)].map(([,tag])=>{
    const props=attrs(tag);
    return {name:props.name,id:props['r:id']};
  }).filter(sheet=>sheet.name&&targets.get(sheet.id));
  if(!sheets.length) throw fail();
  const date1904=/(?:^|\s)date1904\s*=\s*["'](?:1|true)["']/i.test(book.match(/<workbookPr\b[^>]*>/)?.[0]||'');
  return {
    sheets:sheets.map(sheet=>sheet.name),
    async *rows({sheet=sheets[0].name,range='',header=1,progress=()=>{}}={}) {
      const selected=sheets.find(item=>item.name===sheet);
      if(!selected) throw new Error('분석할 워크시트를 선택하세요.');
      const [first,last,top,bottom]=parseRange(range);
      const sheetXml=await load(relationshipPath(targets.get(selected.id)));
      const stringXml=await load('xl/sharedStrings.xml',true),shared=[];
      for(const [,value] of stringXml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)){
        if(shared.length>=300000) throw fail();
        shared.push(textNodes(value));
      }
      const formats=dateStyles(await load('xl/styles.xml',true));
      header=Number(header)||top;
      if(!Number.isInteger(header)||header<top||header>bottom) throw new Error('헤더 행은 지정한 범위 안에 있어야 합니다.');
      let record=0,previous=0,headerSeen=false,sequence=0;
      for(const match of sheetXml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
        const row=Number(attrs(match[1]).r)||sequence+1;
        if(row<=sequence||row>1048576) throw fail();
        sequence=row;
        if(row<header) continue;
        if(row>bottom) break;
        if(!headerSeen&&row!==header) break;
        const data=[];
        let cursor=0;
        for(const [,tag,content=''] of (match[2]||'').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
          const props=attrs(tag),position=columnNumber(props.r?.match(/^[A-Z]+/)?.[0])||cursor+1;
          cursor=position;
          if(position<first||position>last) continue;
          if(position-first>=256) throw new Error('한 번에 최대 256개 열 범위를 읽을 수 있습니다.');
          data[position-first]=cellValue(props,content,shared,formats,date1904);
        }
        if(typeof last==='number'&&last!==Infinity) data.length=last-first+1;
        if(headerSeen) for(let gap=previous+1;gap<row;gap++) yield [];
        headerSeen=true;previous=row;
        if(++record%250===0) progress(match.index/sheetXml.length);
        yield data;
      }
      if(!headerSeen) throw new Error('지정한 헤더 행을 시트에서 찾을 수 없습니다.');
      progress(1);
    }
  };
}

function columnNumber(letters='') {
  return [...letters].reduce((number,letter)=>number*26+letter.charCodeAt(0)-64,0);
}

function parseRange(value) {
  if(!value.trim()) return [1,Infinity,1,1048576];
  const match=/^([A-Z]{1,3})([1-9]\d{0,6}):([A-Z]{1,3})([1-9]\d{0,6})$/.exec(value.trim().toUpperCase());
  if(!match) throw new Error('범위는 A1:D500처럼 입력하세요.');
  const [,left,top,right,bottom]=match,first=columnNumber(left),last=columnNumber(right);
  if(last<first||last>16384||last-first>=256||Number(bottom)<Number(top)||Number(bottom)>1048576) throw new Error('범위는 최대 256열이며 Excel 시트 안에 있어야 합니다.');
  return [first,last,Number(top),Number(bottom)];
}

function dateStyles(xml) {
  const custom=new Map([...xml.matchAll(/<numFmt\b([^>]+)>/g)].map(([,tag])=>{
    const props=attrs(tag);
    return [Number(props.numFmtId),(props.formatCode||'').replace(/"[^"]*"|\\.|\[(?![hms]+\])[^\]]*\]/gi,'')];
  }));
  const section=xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1]||'';
  return [...section.matchAll(/<xf\b([^>]*)>/g)].map(([,tag])=>{
    const id=Number(attrs(tag).numFmtId),code=custom.get(id)||'';
    return id>=14&&id<=22||id>=45&&id<=47||/[ymdhs]/i.test(code);
  });
}

function cellValue(props,content,shared,formats,date1904) {
  if(props.t==='inlineStr') return textNodes(content);
  const value=decode(content.match(/<v(?:\s[^>]*)?>([^<]*)<\/v>/)?.[1]||'');
  if(props.t==='s') return /^\d+$/.test(value)?shared[Number(value)]??'':'';
  if(props.t==='b') return value==='1';
  if(props.t==='e') return '';
  if(props.t==='d'||props.t==='str'||!value) return value;
  const number=Number(value);
  if(!Number.isFinite(number)) return value;
  if(!formats[Number(props.s)]||number<0||number>2958465) return number;
  if(!date1904&&number>=60&&number<61) return '1900-02-29';
  const epoch=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,number<60?31:30);
  const date=new Date(epoch+Math.round(number*86400000)).toISOString();
  return Number.isInteger(number)?date.slice(0,10):date;
}
