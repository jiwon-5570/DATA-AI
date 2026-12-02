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

const blank=value=>value===null||value===undefined||String(value).trim()==='';
function joinKey(value,mode) {
  const text=String(value??'').trim();
  if(mode==='text') return text.normalize('NFKC').replace(/\s+/g,' ').toLowerCase();
  if(mode==='month') {
    const date=/^(\d{4})[-/.](0?[1-9]|1[0-2])(?:[-/.]\d{1,2})?(?:T.*)?$/.exec(text);
    return date?date[1]+'-'+date[2].padStart(2,'0'):'';
  }
  return text;
}

function normalizedDate(value) {
  const match=/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:T.*)?$/.exec(String(value).trim());
  if(!match) return '';
  const [,year,month,day]=match.map(Number);
  const date=new Date(0);
  date.setUTCFullYear(year,month-1,day);
  return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?date.toISOString().slice(0,10):'';
}

export async function* scanTable(input,options={},rightInput=null,scope={}) {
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
      const key=joinKey(values[rightKey],options.keyMode);
      if(!key) continue;
      if(right.has(key)&&!options.allowMany) throw new Error('오른쪽 결합 키가 중복됩니다. 일대다 결합을 선택하거나 고유한 열을 선택하세요.');
      const projection=rightValues.map(i=>values[i]??'');
      chars+=key.length+projection.reduce((sum,value)=>sum+String(value).length,0);
      if(chars>maxKeyChars) throw new Error('결합 키와 선택 열의 데이터가 너무 큽니다.');
      if(!right.has(key)) right.set(key,[]);
      right.get(key).push(projection);
    }
    if(rightKey<0) throw new Error('결합 파일에 헤더가 없습니다.');
    scope.rightRows=count;
    scope.rightKeys=right.size;
  }
  const groups=new Map(),duplicates=options.duplicate?new Set():null;
  let columns,project,filterIndex=-1,groupIndex=-1,valueIndex=-1,duplicateIndex=-1,missing,transformIndex=-1,compute;
  let total=0,matched=0,filtered=0,excluded=0,duplicateCount=0,duplicateChars=0,joinMatches=0;
  let sum=0,numeric=0;
  const matchedKeys=new Map();
  let oneToMany=false,manyToOne=false,manyToMany=false;
  const predicate=options.filter?.operator||'contains';
  const search=String(options.filter?.value??'');
  const searchLower=search.toLowerCase();
  const fixedTransform=options.transform;
  for await(const original of input) {
    let values=original;
    if(!columns) {
      const names=headerNames(values);
      const index=name=>{
        if(!name) return -1;
        const found=names.indexOf(name);
        if(found<0) throw new Error('선택한 열을 현재 헤더에서 찾을 수 없습니다.');
        return found;
      };
      const selected=options.columns?.length?[...new Set(options.columns)]:names.slice(0,20);
      if(selected.length>maxColumns) throw new Error('한 번에 최대 256개 열을 선택할 수 있습니다.');
      project=selected.map(index);
      if(fixedTransform) transformIndex=index(fixedTransform.column);
      const calculated=options.calculated;
      if(calculated) {
        const left=index(calculated.left),right=index(calculated.right);
        if(left<0||right<0||!['add','subtract','multiply','divide'].includes(calculated.operator)||!String(calculated.name||'').trim())
          throw new Error('계산 열의 이름, 연산 및 입력 열을 확인하세요.');
        compute=row=>{
          const a=blank(row[left])?NaN:Number(row[left]),b=blank(row[right])?NaN:Number(row[right]);
          const value=calculated.operator==='add'?a+b:calculated.operator==='subtract'?a-b:calculated.operator==='multiply'?a*b:a/b;
          return Number.isFinite(value)?value:'';
        };
      }
      columns=headerNames([...selected.map(name=>options.rename&&Object.hasOwn(options.rename,name)?options.rename[name]:name),
        ...(compute?[options.calculated.name]:[]),...rightLabel]);missing=columns.map(()=>0);
      filterIndex=index(options.filter?.column);groupIndex=index(options.group);
      valueIndex=index(options.value);duplicateIndex=index(options.duplicate);joinIndex=index(options.leftKey);
      if(right&&joinIndex<0) throw new Error('왼쪽 결합 열을 선택하세요.');
      yield columns;
      continue;
    }
    if(++total>maxRows) throw new Error('분석 행 수 한도인 2,000,000행을 초과했습니다.');
    if(total%4096===0) scope.onRows?.(total);
    if(transformIndex>=0||options.trim) values=original.map(value=>options.trim&&typeof value==='string'?value.trim():value);
    if(transformIndex>=0) {
      let value=values[transformIndex];
      if(blank(value)) value=fixedTransform.fill??'';
      if(!blank(value)&&fixedTransform.type==='number') {
        const number=Number(String(value).replaceAll(',',''));
        value=Number.isFinite(number)?number:'';
      } else if(!blank(value)&&fixedTransform.type==='date') value=normalizedDate(value);
      else if(!blank(value)&&fixedTransform.type==='text') value=String(value);
      values[transformIndex]=value;
    }
    if(filterIndex>=0) {
      const value=values[filterIndex],text=String(value??'');
      const accepted=predicate==='blank'?blank(value):predicate==='eq'?text===search:
        predicate==='gte'||predicate==='lte'?(!blank(value)&&search.trim()!==''&&Number.isFinite(Number(text))&&Number.isFinite(Number(search))&&(predicate==='gte'?Number(text)>=Number(search):Number(text)<=Number(search))):
        text.toLowerCase().includes(searchLower);
      if(!accepted) {filtered++;continue;}
    }
    const key=right?joinKey(values[joinIndex],options.keyMode):'';
    const joined=right?.get(key);
    if(joined) {
      joinMatches++;
      const seen=(matchedKeys.get(key)||0)+1;
      matchedKeys.set(key,seen);
      if(seen*joined.length>100000) throw new Error('한 결합 키에서 100,000행을 초과합니다. 다대다 결합 조건을 확인하세요.');
      oneToMany||=joined.length>1;manyToOne||=seen>1;
      manyToMany||=joined.length>1&&seen>1;
    }
    if(right&&options.innerJoin&&!joined) {excluded++;continue;}
    if(duplicates&&duplicateIndex>=0&&!blank(values[duplicateIndex])) {
      const key=String(values[duplicateIndex]);
      if(duplicates.has(key)) {
        duplicateCount++;
        if(options.dropDuplicates) {excluded++;continue;}
      }
      else {
        duplicateChars+=key.length;
        if(duplicates.size>=maxKeys||duplicateChars>maxKeyChars) throw new Error('중복 검사 범위가 너무 큽니다. 필터로 범위를 줄여 주세요.');
        duplicates.add(key);
      }
    }
    const projected=project.map(index=>values[index]??'');
    if(compute) projected.push(compute(values));
    for(const other of joined||[rightValues.map(()=>'')]) {
      if(++matched>maxRows) throw new Error('결합 후 2,000,000행을 초과했습니다. 결합 키 또는 필터를 조정하세요.');
      const row=right?[...projected,...other]:projected;
      row.forEach((value,index)=>{if(blank(value)) missing[index]++;});
      yield row;
    }
    const value=values[valueIndex],amount=blank(value)?NaN:Number(value);
    const outputCount=joined?.length||1;
    if(Number.isFinite(amount)) {
      sum+=amount*outputCount;numeric+=outputCount;
      if(!Number.isFinite(sum)) throw new Error('집계 합계가 표현 가능한 숫자 범위를 초과했습니다.');
    }
    if(groupIndex>=0) {
      const key=blank(values[groupIndex])?'':String(values[groupIndex]);
      if(key.length>512) throw new Error('그룹 열의 값은 512자 이하여야 합니다.');
      if(!groups.has(key)) {
        if(groups.size>=2000) throw new Error('그룹 개수가 2,000개를 초과했습니다. 필터로 범위를 줄여 주세요.');
        groups.set(key,{key,count:0,sum:0,numeric:0});
      }
      const group=groups.get(key);
      group.count+=outputCount;
      if(Number.isFinite(amount)) {
        group.sum+=amount*outputCount;group.numeric+=outputCount;
        if(!Number.isFinite(group.sum)) throw new Error('그룹 합계가 표현 가능한 숫자 범위를 초과했습니다.');
      }
    }
  }
  if(!columns) throw new Error('파일에 헤더가 없습니다.');
  const join=right?{rightRows:scope.rightRows,rightKeys:scope.rightKeys,
    rightDuplicateRows:[...right.values()].reduce((sum,values)=>sum+values.length-1,0),
    commonKeys:matchedKeys.size,leftUnmatched:total-filtered-joinMatches,
    matchRate:total>filtered?joinMatches/(total-filtered):null,
    relationship:!joinMatches?'일치 없음':manyToMany?'다대다':oneToMany&&manyToOne?'일대다·다대일 혼합':oneToMany?'일대다':manyToOne?'다대일':'일대일'}:null;
  Object.assign(scope,{columns,total,matched,filtered,excluded,missing,duplicateCount,joinMatches,join,sum,numeric,groups:[...groups.values()]});
}

export async function analyzeTable(input,options={},rightInput=null,onRows) {
  const page=Math.max(1,Math.min(maxRows,Math.trunc(Number(options.page)||1)));
  const size=Math.max(1,Math.min(100,Math.trunc(Number(options.pageSize)||50)));
  const offset=(page-1)*size,previewRows=[],scope={onRows};
  let columns,seen=0,previewChars=0,previewTruncated=false;
  for await(const row of scanTable(input,options,rightInput,scope)) {
    if(!columns) {columns=row;continue;}
    if(++seen<=offset||seen>offset+size||previewTruncated) continue;
    previewChars+=row.reduce((sum,value)=>sum+String(value).length,0);
    if(previewChars>100000) previewTruncated=true;
    else previewRows.push(Object.fromEntries(columns.map((column,index)=>[column,row[index]])));
  }
  const {onRows:ignored,...result}=scope;
  return {...result,previewRows,rows:previewRows,page,pageSize:size,previewTruncated};
}
