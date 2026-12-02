import {analyzeTable,csvRows,inspectRows,tabularLimit} from './tabular-engine.js';
import {openXlsx} from './xlsx-reader.js';

async function inputFor(input,settings,onProgress) {
  const {size,name,blob,key,accountId,sha256}=input;
  if(!size||size>tabularLimit) throw new Error('1바이트~100 MiB 범위의 파일을 선택하세요.');
  const extension=name.split('.').at(-1).toLowerCase();
  if(!['csv','tsv','xlsx'].includes(extension)) throw new Error('CSV, TSV 또는 XLSX 파일을 선택하세요.');
  const download=async()=>{
    const url='/api/cloud/download?'+new URLSearchParams({key,sha256});
    const response=await fetch(url,{headers:{'X-Workspace-Account':accountId},cache:'no-store',signal:AbortSignal.timeout(120000)});
    if(!response.ok) {
      const error=await response.json().catch(()=>({}));
      throw new Error(error.error||'Drive 원본을 읽을 수 없습니다.');
    }
    return response;
  };
  if(extension==='xlsx') {
    let file=blob;
    if(!file) {
      const response=await download();
      const reader=response.body.getReader(),parts=[];
      let received=0;
      try {
        for(;;) {
          const {value,done}=await reader.read();
          if(done) break;
          received+=value.byteLength;
          if(received>size) throw new Error('Drive 파일 크기가 변경되었습니다.');
          parts.push(value);onProgress(received/size*0.5);
        }
        if(received!==size) throw new Error('Drive 파일 다운로드가 완료되지 않았습니다.');
        file=new Blob(parts);
      } finally {await reader.cancel().catch(()=>{});}
    }
    const workbook=await openXlsx(file);
    const selection={...settings,sheet:settings.sheet||workbook.sheets[0],progress:ratio=>onProgress(blob?ratio:0.5+ratio*0.5)};
    return {sheets:workbook.sheets,rows:workbook.rows(selection)};
  }
  const stream=blob?blob.stream():(await download()).body;
  return {sheets:[],rows:csvRows(stream,extension==='tsv'?'\t':',',bytes=>onProgress(bytes/size),settings.encoding||'utf-8',size)};
}

self.onmessage=async ({data})=>{
  const {task,left,right,settings,rightSettings,options}=data;
  let last=-1;
  const progress=(phase,ratio)=>{
    const percent=Math.round(Math.max(0,Math.min(1,ratio))*100);
    if(last===percent) return;
    last=percent;self.postMessage({progress:percent,phase});
  };
  try {
    const started=performance.now();
    const prepared=await inputFor(left,settings,ratio=>progress('원본 분석',ratio));
    if(task==='sheets') {
      self.postMessage({result:{sheets:prepared.sheets}});
      return;
    }
    if(task==='inspect') {
      self.postMessage({result:{sheets:prepared.sheets,...await inspectRows(prepared.rows)}});
      return;
    }
    const joined=right?await inputFor(right,rightSettings,ratio=>progress('결합 파일 분석',ratio)):null;
    const result=await analyzeTable(prepared.rows,options,joined?.rows);
    self.postMessage({result:{...result,durationMs:Math.round(performance.now()-started)}});
  } catch(error) {self.postMessage({error:error.message||'파일 분석을 완료하지 못했습니다.'});}
};
