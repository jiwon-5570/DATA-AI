const defaultPrefix = 'city-twin-';

export function createWorkspaceStorage({prefix=defaultPrefix, onError=()=>{}}={}) {
  let sourceStore;
  let sourceWrites=Promise.resolve();

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(prefix+key)) ?? fallback; }
    catch { return fallback; }
  }

  function write(key, value) {
    try {
      localStorage.setItem(prefix+key, JSON.stringify(value));
      return true;
    } catch {
      onError('브라우저 저장 공간을 확인해 주세요.');
      return false;
    }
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

  function sourceRecord(db, update) {
    return new Promise((resolve,reject)=>{
      const transaction=db.transaction('workspace',update?'readwrite':'readonly');
      const store=transaction.objectStore('workspace');
      const request=store.get('sources');
      let stored;
      request.onsuccess=()=>{
        stored=request.result;
        if (update) {
          stored=update(Array.isArray(stored)?stored:read('sources',[]));
          store.put(stored,'sources');
        }
      };
      transaction.oncomplete=()=>resolve(stored);
      transaction.onabort=transaction.onerror=()=>reject(transaction.error??request.error);
    });
  }

  async function loadSources() {
    return sourceRecord(await openSourceStore());
  }

  function updateSources(currentSources, update) {
    const task=sourceWrites.then(async()=>{
      const db=await openSourceStore().catch(()=>null);
      if (db) {
        try { return await sourceRecord(db,update); }
        catch { throw new Error('브라우저 저장 공간을 확인하거나 자료를 나누어 등록해 주세요.'); }
      }
      const updated=update(currentSources);
      if (!write('sources',updated)) throw new Error('브라우저 저장 공간이 부족합니다. 자료를 나누어 등록해 주세요.');
      return updated;
    });
    sourceWrites=task.catch(()=>{});
    return task;
  }

  return {read, write, loadSources, updateSources};
}
