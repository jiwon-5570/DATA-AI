import {analysisFields,analyzeRows,groupedSpecialist,validPopulationRecord} from '../projects/analysis.js';
import {csvQuote,districtAccumulator} from '../data.js';

export async function summarizeDistricts(input,source) {
  let schema,accumulator,inputRows=0;
  for await(const values of input) {
    if(!schema) {schema=values;accumulator=districtAccumulator({...source,dataset:{schema}},5000);continue;}
    inputRows++;
    accumulator.add(Object.fromEntries(schema.map((name,index)=>[name,values[index]])));
  }
  return {...(accumulator?.result()||{rows:[]}),inputRows};
}

export async function collectRows(input,{columns,maxRows=20000}={}) {
  let schema,indexes,characters=0;
  const rows=[];
  for await(const values of input) {
    if(!schema) {
      schema=columns||values;
      indexes=schema.map(name=>values.indexOf(name));
      if(indexes.includes(-1)) throw new Error('필수 열 매핑을 확인하세요.');
      continue;
    }
    const row=indexes.map(index=>values[index]??'');
    characters+=row.reduce((sum,value)=>sum+String(value).length,0);
    if(rows.length>=maxRows||characters>2000000) throw new Error('이 분석의 처리 한도를 초과했습니다. 필요한 지역·기간으로 필터링한 데이터셋을 등록하세요.');
    rows.push(Object.fromEntries(schema.map((name,index)=>[name,row[index]])));
  }
  return {columns:schema||[],rows};
}

async function compactRegionalRows(input,columns,mapping,section) {
  const groups=new Map();
  let indexes,inputRows=0,characters=0;
  for await(const values of input) {
    if(!indexes) {
      indexes=columns.map(name=>values.indexOf(name));
      if(indexes.includes(-1)) throw new Error('필수 열 매핑을 확인하세요.');
      continue;
    }
    inputRows++;
    const row=Object.fromEntries(columns.map((name,index)=>[name,values[index]??'']));
    const region=String(row[mapping.region]??'').trim();
    if(!region||section!=='welfare'&&!validPopulationRecord(row[mapping.year],row[mapping.total])) continue;
    const key=section==='welfare'?region:JSON.stringify([region,Number(row[mapping.year])]);
    if(groups.has(key)) {groups.get(key).duplicate=true;continue;}
    characters+=key.length+columns.reduce((sum,name)=>sum+String(row[name]).length,0);
    if(groups.size>=20000||characters>2000000) throw new Error('지역·기간 집계 한도를 초과했습니다. 데이터셋의 범위를 줄여 주세요.');
    groups.set(key,{row,duplicate:false});
  }
  return {columns,inputRows,rows:[...groups.values()].flatMap(({row,duplicate})=>duplicate?[row,row]:[row])};
}

export async function profileStream(input) {
  let schema,metrics,total=0,duplicates=0,signatures=new Set(),remaining=2500000;
  for await(const values of input) {
    if(!schema) {
      schema=values;
      metrics=schema.map(()=>({missing:0,numeric:0,dates:0,min:Infinity,max:-Infinity,sum:0,distinct:new Set()}));
      continue;
    }
    total++;
    if(signatures) {
      const signature=JSON.stringify(values);
      if(signatures.has(signature)) duplicates++;
      else if(signatures.size>50000||signature.length>remaining) signatures=null;
      else {signatures.add(signature);remaining-=signature.length;}
    }
    metrics.forEach((metric,index)=>{
      const value=values[index],text=String(value??'').trim();
      if(!text) {metric.missing++;return;}
      if(metric.distinct&&!metric.distinct.has(text)) {
        if(metric.distinct.size>20000||text.length>remaining) metric.distinct=null;
        else {metric.distinct.add(text);remaining-=text.length;}
      }
      const numeric=Number(text.replaceAll(',',''));
      if(Number.isFinite(numeric)) {
        metric.numeric++;metric.sum+=numeric;metric.min=Math.min(metric.min,numeric);metric.max=Math.max(metric.max,numeric);
      }
      if(/^\d{4}[-/.]\d{1,2}(?:[-/.]\d{1,2})?/.test(text)) metric.dates++;
    });
  }
  const rows=(schema||[]).map((name,index)=>{
    const metric=metrics[index],present=total-metric.missing;
    const numeric=present&&metric.numeric/present>.8;
    return [name,numeric?'number':present&&metric.dates/present>.8?'date':'category',metric.missing,metric.distinct?.size??null,
      numeric?metric.min:null,numeric?metric.max:null,numeric?metric.sum:null,numeric?metric.sum/metric.numeric:null];
  });
  return {headers:['컬럼','유형','결측','고유 값','최솟값','최댓값','합계','평균'],rows,used:total,
    note:total+'행 · 중복 '+(signatures?duplicates+'행':'고유값 저장 한도 초과로 미산정')+
      (rows.some(row=>row[3]===null)?' · 일부 열 고유값 미산정':'')};
}

export async function analyzeDatasetStream(section,input,secondary,mapping,options={}) {
  if(section==='statistics') return profileStream(input);
  const fields=analysisFields(section);
  if(!fields.length) throw new Error('지원하는 분석 모듈을 선택하세요.');
  if(section==='commerce'||section==='vacancy') {
    const calculation=groupedSpecialist(section,2000);
    let indexes,inputRows=0;
    for await(const row of input) {
      if(!indexes) {
        indexes=fields.map(field=>row.indexOf(mapping[field]));
        if(indexes.includes(-1)) throw new Error('필수 열 매핑을 확인하세요.');
        continue;
      }
      inputRows++;
      calculation.add(Object.fromEntries(fields.map((field,index)=>[field,row[index]])));
    }
    return {...calculation.result(),inputRows};
  }
  const joins=Boolean(section==='welfare'&&secondary);
  const needed=new Set(fields.filter(field=>!(joins&&field==='supply')).map(field=>mapping[field]).filter(Boolean));
  if(joins) needed.add(mapping.key);
  const left=['population','projection','welfare'].includes(section)
    ?await compactRegionalRows(input,[...needed],mapping,section)
    :await collectRows(input,{columns:[...needed],maxRows:section==='accessibility'?3000:20000});
  const sources=[{id:mapping.source,rows:left.rows,dataset:{schema:left.columns}}];
  if(joins) {
    const right=await collectRows(secondary,{columns:[...new Set([mapping.secondaryKey,mapping.supply])]});
    sources.push({id:mapping.secondary,rows:right.rows,dataset:{schema:right.columns}});
  }
  const result=analyzeRows(section,sources,mapping,options);
  return {headers:result.headers,rows:result.rows,note:result.note,inputRows:left.inputRows??left.rows.length};
}

export async function writeMaterializedCsv(input) {
  const encoder=new TextEncoder(),parts=[];
  const limit=24*1024*1024;
  let bytes=0,pending='',rows=-1;
  function flush() {
    if(!pending) return;
    const chunk=encoder.encode(pending);
    bytes+=chunk.length;
    if(bytes>limit) throw new Error('처리 결과가 24 MiB를 초과합니다. 가상 데이터셋으로 저장하거나 범위를 줄여 주세요.');
    parts.push(chunk);pending='';
  }
  for await(const values of input) {
    pending+=values.map(csvQuote).join(',')+'\r\n';
    rows++;
    if(pending.length>=65536) flush();
  }
  flush();
  return {blob:new Blob(parts,{type:'text/csv'}),rowCount:Math.max(rows,0)};
}
