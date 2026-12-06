const defaultPrefix = 'city-twin-';

export function createWorkspaceStorage({prefix=defaultPrefix, onError=()=>{},onChange=()=>{}}={}) {
  let sourceStore;
  let sourceWrites=Promise.resolve();

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(prefix+key)) ?? fallback; }
    catch { return fallback; }
  }

  function write(key, value) {
    try {
      const text=JSON.stringify(value);
      if (localStorage.getItem(prefix+key)!==text) {
        localStorage.setItem(prefix+key,text);
        onChange(key);
      }
      return true;
    } catch {
      onError('브라우저 저장 공간을 확인해 주세요.');
      return false;
    }
  }

  function remove(key) {
    try { localStorage.removeItem(prefix+key);onChange(key);return true; }
    catch { return false; }
  }

  function openSourceStore() {
    if (!sourceStore) sourceStore=new Promise((resolve,reject)=>{
      const request=indexedDB.open('city-twin-data',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('workspace');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(new Error('데이터 저장소를 열 수 없습니다.'));
    });
    return sourceStore;
  }

  function sourceRecord(db, update, scopeId='legacy') {
    return new Promise((resolve,reject)=>{
      const transaction=db.transaction('workspace',update?'readwrite':'readonly');
      const store=transaction.objectStore('workspace');
      const key=prefix===defaultPrefix?`sources:${scopeId}`:`${prefix}sources:${scopeId}`;
      const request=store.get(key);
      let stored;
      request.onsuccess=()=>{
        stored=request.result;
        if (!update && !Array.isArray(stored) && (scopeId==='legacy'||scopeId==='legacy-workspace')) stored=read('sources',[]);
        if (update) {
          const fallback=(scopeId==='legacy'||scopeId==='legacy-workspace')?read('sources',[]):read(`sources:${scopeId}`,[]);
          stored=update(Array.isArray(stored)?stored:fallback);
          store.put(stored,key);
        }
      };
      transaction.oncomplete=()=>resolve(stored);
      transaction.onabort=transaction.onerror=()=>reject(transaction.error??request.error);
    });
  }

  async function loadSources(scopeId='legacy') {
    try { return await sourceRecord(await openSourceStore(),null,scopeId); }
    catch { return read(`sources:${scopeId}`,(scopeId==='legacy'||scopeId==='legacy-workspace')?read('sources',[]):[]); }
  }

  async function datasetFile(profileId,id,blob) {
    const db=await openSourceStore();
    return new Promise((resolve,reject)=>{
      const transaction=db.transaction('workspace',blob?'readwrite':'readonly');
      const store=transaction.objectStore('workspace');
      const key=prefix+'dataset-file:'+JSON.stringify([profileId,id]);
      const request=blob?store.put(blob,key):store.get(key);
      transaction.oncomplete=()=>resolve(request.result);
      transaction.onabort=transaction.onerror=()=>reject(transaction.error||request.error);
    });
  }

  function updateSources(currentSources, update, scopeId='legacy') {
    const task=sourceWrites.then(async()=>{
      const db=await openSourceStore().catch(()=>null);
      if (db) {
        try {
          const result=await sourceRecord(db,update,scopeId);
          onChange(`sources:${scopeId}`);return result;
        }
        catch { throw new Error('브라우저 저장 공간을 확인하거나 자료를 나누어 등록해 주세요.'); }
      }
      const updated=update(currentSources);
      if (!write(`sources:${scopeId}`,updated)) throw new Error('브라우저 저장 공간이 부족합니다. 자료를 나누어 등록해 주세요.');
      return updated;
    });
    sourceWrites=task.catch(()=>{});
    return task;
  }

  const readWorkspace = () => read('workspace-v2',null);
  const writeWorkspace = workspace => write('workspace-v2',workspace);
  const readProject = (projectId,key,fallback) => read(`project:${projectId}:${key}`,fallback);
  const writeProject = (projectId,key,value) => write(`project:${projectId}:${key}`,value);
  const clearProject = projectId => ['scenarios','simulation-studio','workflow','chats','dashboard','recommendations','analyses','budget-model','analysis-results','analysis-execution-v5','decision-studio','report-studio','investigation-reviews','deep-analysis'].map(key=>remove(`project:${projectId}:${key}`)).every(Boolean);
  const keys = (start='')=>{
    try {
      return Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(key=>key?.startsWith(prefix+start)).map(key=>key.slice(prefix.length));
    } catch {return [];}
  };

  return {read, write, remove, loadSources, updateSources, readWorkspace, writeWorkspace, readProject, writeProject, clearProject, keys,
    loadDatasetFile:(profile,id)=>datasetFile(profile,id),saveDatasetFile:(profile,id,blob)=>datasetFile(profile,id,blob)};
}
