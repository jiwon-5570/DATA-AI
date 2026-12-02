import {canUseInline,datasetColumns,datasetRowCount,legacyPreview} from './dataset-model.js';

export function runTabularTask(data,{signal,onProgress=()=>{}}={}) {
  return new Promise((resolve,reject)=>{
    if(signal?.aborted) {reject(signal.reason);return;}
    const worker=new Worker('/analysis/tabular-worker.js',{type:'module'});
    const finish=(error,result)=>{
      worker.terminate();
      signal?.removeEventListener('abort',abort);
      if(error) reject(error);else resolve(result);
    };
    const abort=()=>finish(signal.reason||new Error('작업을 취소했습니다.'));
    signal?.addEventListener('abort',abort,{once:true});
    worker.onmessage=({data})=>{
      if(data.progress!==undefined) onProgress(data);
      else finish(data.error?new Error(data.error):null,data.result);
    };
    worker.onerror=()=>finish(new Error('분석 작업을 완료할 수 없습니다. 자료 범위와 브라우저 메모리를 확인하세요.'));
    try {worker.postMessage(data);} catch(error) {finish(error);}
  });
}

export function createDatasetAccess({sources,storage,profileId,accountId,getHead=()=>null,run=runTabularTask}) {
  const byId=new Map(sources.filter(source=>source.sample||!source.profileId||source.profileId===profileId).map(source=>[source.id,source]));
  function getDataset(id) {
    const source=byId.get(id);
    if(!source) throw new Error('현재 작업공간에 연결된 자료를 선택하세요.');
    return source;
  }
  async function resolveRef(reference,trail) {
    if(!reference) throw new Error('등록한 원본 참조를 확인할 수 없습니다.');
    if(reference.kind==='dataset') {
      const source=getDataset(reference.id);
      if((source.version||1)!==reference.version) throw new Error('연결한 데이터셋 버전이 바뀌었습니다. 다시 결합하세요.');
      return descriptor(source.id,trail);
    }
    if(reference.kind==='drive') {
      const head=getHead(reference.key);
      if(head&&(head.deleted||head.sha256!==reference.sha256)) throw new Error('Drive 원본이 변경되었습니다. 최신 버전으로 데이터셋을 다시 등록하세요.');
      if(!accountId||!reference.key?.startsWith('profiles/'+profileId+'/')) throw new Error('현재 계정의 원본을 확인할 수 없습니다.');
      return {...reference,accountId};
    }
    if(reference.kind!=='local') throw new Error('지원하지 않는 원본 참조입니다.');
    const blob=await storage.loadDatasetFile(profileId,reference.id);
    if(!blob||blob.size!==reference.size) throw new Error('이 기기에 원본이 없습니다. 원본을 다시 선택하거나 Drive 저장본을 사용하세요.');
    return {...reference,blob};
  }
  async function descriptor(id,trail=new Set()) {
    const source=getDataset(id);
    if(legacyPreview(source)) throw new Error('이전 미리보기 등록본입니다. 원본 다시 분석에서 데이터셋을 등록하세요.');
    if(canUseInline(source)&&!source.dataset?.materializedRef) return {kind:'inline',name:source.name,columns:datasetColumns(source),rows:source.rows||[]};
    if(trail.has(id)||trail.size>=5) throw new Error('순환하거나 5단계를 초과한 데이터셋 참조입니다.');
    const branch=new Set([...trail,id]),meta=source.dataset;
    if(meta.materializedRef) return resolveRef(meta.materializedRef,branch);
    const definition=meta.queryDefinition;
    return {kind:'query',name:source.name,columns:meta.schema,left:await resolveRef(meta.originalRef,branch),
      right:definition.rightRef?await resolveRef(definition.rightRef,branch):null,...definition};
  }
  async function operation(task,id,options={},control) {
    const left=await descriptor(id);
    return run({task,left,settings:{},options},control);
  }
  return {getDataset,descriptor,getSchema:id=>datasetColumns(getDataset(id)),getRowCount:id=>datasetRowCount(getDataset(id)),
    getLineage:id=>getDataset(id).dataset?.lineage||null,
    preview:(id,options,control)=>operation('analyze',id,options,control),
    aggregate:(id,options,control)=>operation('analyze',id,{...options,pageSize:1},control),
    scan:(id,options,control)=>operation('bounded-rows',id,options,control),
    profile:(id,options,control)=>operation('profile',id,options,control),
    resolveRef};
}
