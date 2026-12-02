export const tabularLimit=100*1024*1024;
const maxField=32768,maxColumns=256,maxRows=2000000,maxKeys=150000,maxKeyChars=4000000;

export async function* csvRows(stream,separator=',',progress=()=>{},encoding='utf-8',expectedBytes=null) {
  const reader=stream.getReader(),decoder=new TextDecoder(encoding,{fatal:true});
  let row=[],field='',quoted=false,closed=false,skipLF=false,seen=0;
  const append=value=>{
    field+=value;
    if(field.length>maxField) throw new Error('한 셀의 텍스트가 32,768자를 초과했습니다.');
  };
  const push=()=>{
    if(row.length>=maxColumns) throw new Error('분석할 수 있는 열은 최대 256개입니다.');
    row.push(field);field='';closed=false;
  };
  try {
    for(;;) {
      const {value,done}=await reader.read();
      if(value) seen+=value.byteLength;
      if(seen>tabularLimit) throw new Error('파일 크기가 100 MiB를 초과했습니다.');
      const chunk=decoder.decode(value,{stream:!done});
      for(const ch of chunk) {
        if(skipLF){skipLF=false;if(ch==='\n') continue;}
        if(quoted) {
          if(ch==='"'){quoted=false;closed=true;} else append(ch);
          continue;
        }
        if(closed&&ch==='"'){append(ch);quoted=true;closed=false;continue;}
        if(ch===separator){push();continue;}
        if(ch==='\n'||ch==='\r'){
          push();skipLF=ch==='\r';
          if(row.length>1||row[0]!=='') yield row;
          row=[];continue;
        }
        if(closed) {
          if(ch===' '||ch==='\t') continue;
          throw new Error('닫는 따옴표 다음에 구분자가 필요합니다.');
        }
        if(ch==='"'&&!field){quoted=true;continue;}
        append(ch);
      }
      if(value) progress(seen);
      if(done) break;
    }
    if(expectedBytes!==null&&seen!==expectedBytes) throw new Error('원본 파일의 크기가 달라졌거나 다운로드가 완료되지 않았습니다.');
    if(quoted) throw new Error('닫히지 않은 따옴표가 있습니다.');
    if(row.length||field||closed){push();yield row;}
  } catch(error) {
    if(error instanceof TypeError) throw new Error('텍스트 인코딩을 확인하세요. UTF-8 또는 CP949를 선택할 수 있습니다.');
    throw error;
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

export function headerNames(values) {
  const seen=new Set();
  return Array.from(values,(value,index)=>{
    const base=String(value??'').trim().slice(0,160)||'열 '+(index+1);
    let name=base,suffix=2;
    while(seen.has(name)) name=base+' ('+suffix+++')';
    seen.add(name);
    return name;
  });
}

export function valueType(value) {
  if(value===undefined||value===null||String(value).trim()==='') return '빈 값';
  if(typeof value==='boolean') return '불리언';
  if(/^\d{4}-\d\d-\d\d(?:T.*)?$/.test(String(value))) return '날짜';
  return Number.isFinite(Number(value))?'숫자':'텍스트';
}

export async function inspectRows(input) {
  let columns,types;
  let sampled=0;
  for await(const row of input) {
    if(!columns) {
      columns=headerNames(row);
      types=columns.map(()=>new Set());
      continue;
    }
    types.forEach((set,index)=>{
      const found=valueType(row[index]);
      if(found!=='빈 값') set.add(found);
    });
    if(++sampled===32) break;
  }
  if(!columns?.length) throw new Error('지정한 헤더나 데이터가 없습니다.');
  return {columns,types:types.map(set=>set.size>1?'혼합':set.values().next().value||'빈 값')};
}

export async function analyzeTable(input,options={},rightInput=null) {
  let right,joinIndex=-1,rightValues=[],rightLabel=[];
  if(rightInput) {
    right=new Map();
    let rightKey=-1,count=0,chars=0;
    for await(const values of rightInput) {
      if(rightKey===-1) {
        const headers=headerNames(values);
        rightKey=headers.indexOf(options.rightKey);
        rightValues=[...new Set(options.rightColumns||[])].map(name=>headers.indexOf(name));
        if(rightKey<0||rightValues.includes(-1)||rightValues.length>16) throw new Error('결합 파일의 키와 가져올 열을 확인하세요.');
        rightLabel=rightValues.map(index=>'결합 · '+headers[index]);
        continue;
      }
      if(++count>maxKeys) throw new Error('오른쪽 결합 파일은 최대 150,000행까지 지원합니다.');
      const key=String(values[rightKey]??'').trim();
      if(!key) continue;
      if(right.has(key)) throw new Error('오른쪽 결합 키가 중복됩니다. 고유한 열을 선택하세요.');
      const projection=rightValues.map(i=>values[i]??'');
      chars+=key.length+projection.reduce((sum,value)=>sum+String(value).length,0);
      if(chars>maxKeyChars) throw new Error('결합 키와 선택 열의 데이터가 너무 큽니다.');
      right.set(key,projection);
    }
    if(rightKey<0) throw new Error('결합 파일에 헤더가 없습니다.');
  }
  const groups=new Map(),duplicates=options.duplicate?new Set():null;
  const page=Math.max(1,Math.min(maxRows,Math.trunc(Number(options.page)||1)));
  const size=Math.max(1,Math.min(100,Math.trunc(Number(options.pageSize)||50)));
  const offset=(page-1)*size,rows=[];
  let columns,project,filterIndex=-1,groupIndex=-1,valueIndex=-1,duplicateIndex=-1,missing;
  let total=0,matched=0,duplicateCount=0,duplicateChars=0,previewChars=0,previewTruncated=false,joinMatches=0;
  let sum=0,numeric=0;
  const blank=value=>value===null||value===undefined||String(value).trim()==='';
  const predicate=options.filter?.operator||'contains';
  const search=String(options.filter?.value??'');
  const searchLower=search.toLowerCase();
  for await(const values of input) {
    if(!columns) {
      const names=headerNames(values);
      const index=name=>{
        if(!name) return -1;
        const found=names.indexOf(name);
        if(found<0) throw new Error('선택한 열을 현재 헤더에서 찾을 수 없습니다.');
        return found;
      };
      const selected=options.columns?.length?[...new Set(options.columns)]:names.slice(0,20);
      if(selected.length>40) throw new Error('한 번에 최대 40개 열을 선택할 수 있습니다.');
      project=selected.map(index);
      columns=headerNames([...selected,...rightLabel]);missing=columns.map(()=>0);
      filterIndex=index(options.filter?.column);groupIndex=index(options.group);
      valueIndex=index(options.value);duplicateIndex=index(options.duplicate);joinIndex=index(options.leftKey);
      if(right&&joinIndex<0) throw new Error('왼쪽 결합 열을 선택하세요.');
      continue;
    }
    if(++total>maxRows) throw new Error('분석 행 수 한도인 2,000,000행을 초과했습니다.');
    if(filterIndex>=0) {
      const value=values[filterIndex],text=String(value??'');
      const accepted=predicate==='blank'?blank(value):predicate==='eq'?text===search:
        predicate==='gte'||predicate==='lte'?(!blank(value)&&search.trim()!==''&&Number.isFinite(Number(text))&&Number.isFinite(Number(search))&&(predicate==='gte'?Number(text)>=Number(search):Number(text)<=Number(search))):
        text.toLowerCase().includes(searchLower);
      if(!accepted) continue;
    }
    const joined=right?.get(String(values[joinIndex]??'').trim());
    if(joined) joinMatches++;
    if(right&&options.innerJoin&&!joined) continue;
    matched++;
    const projected=project.map(index=>values[index]??'');
    if(right) projected.push(...(joined||rightValues.map(()=>'')));
    projected.forEach((value,index)=>{if(blank(value)) missing[index]++;});
    if(duplicates&&duplicateIndex>=0&&!blank(values[duplicateIndex])) {
      const key=String(values[duplicateIndex]);
      if(duplicates.has(key)) duplicateCount++;
      else {
        duplicateChars+=key.length;
        if(duplicates.size>=maxKeys||duplicateChars>maxKeyChars) throw new Error('중복 검사 범위가 너무 큽니다. 필터로 범위를 줄여 주세요.');
        duplicates.add(key);
      }
    }
    const value=values[valueIndex],amount=blank(value)?NaN:Number(value);
    if(Number.isFinite(amount)){sum+=amount;numeric++;}
    if(groupIndex>=0) {
      const key=blank(values[groupIndex])?'':String(values[groupIndex]);
      if(key.length>512) throw new Error('그룹 열의 값은 512자 이하여야 합니다.');
      if(!groups.has(key)) {
        if(groups.size>=2000) throw new Error('그룹 개수가 2,000개를 초과했습니다. 필터로 범위를 줄여 주세요.');
        groups.set(key,{key,count:0,sum:0,numeric:0});
      }
      const group=groups.get(key);
      group.count++;
      if(Number.isFinite(amount)){group.sum+=amount;group.numeric++;}
    }
    if(matched>offset&&matched<=offset+size&&!previewTruncated) {
      previewChars+=projected.reduce((sum,value)=>sum+String(value).length,0);
      if(previewChars>100000) previewTruncated=true;
      else rows.push(Object.fromEntries(columns.map((column,index)=>[column,projected[index]])));
    }
  }
  if(!columns) throw new Error('파일에 헤더가 없습니다.');
  return {columns,rows,total,matched,page,pageSize:size,missing,duplicateCount,joinMatches,sum,numeric,previewTruncated,groups:[...groups.values()]};
}
