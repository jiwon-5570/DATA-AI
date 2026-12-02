import {escapeHtml as e} from '../core/ui.js';
import {tabularDriveTypes} from './storage-provider.js';
import {supportsAnalysis} from '../analysis/tabular-view.js';

const labels={local:'기기 저장',ready:'Drive 연결됨',syncing:'동기화 중',synced:'동기화 완료',changed:'동기화 대기',network:'오프라인 또는 네트워크 오류',offline:'오프라인',conflict:'변경 충돌',missing:'원본 없음',reauthorize:'인증 만료',quota:'저장 공간 부족',rate_limit:'요청 한도',setup_required:'이전 범위 선택 필요'};
const bytes=value=>Number.isFinite(value)&&value>=0?(value/(1024*1024)).toLocaleString('ko-KR',{maximumFractionDigits:2})+' MiB':'확인 불가';
const number=value=>value===undefined||value===null?NaN:Number(value);
const when=value=>value?new Date(value).toLocaleString('ko-KR'):'기록 없음';
const ctl=(id,label)=>`<button type="button" class="btn" data-storage-action="${id}">${label}</button>`;
const controlFormat='CSV·TSV·XLSX는 분석 창에서 열 수 있습니다. JSON·GeoJSON·XML은 2 MB 이하에서 등록할 수 있습니다.';

export function storageSummary(view,mode,user,full=false,profiles=[],projects=[]) {
  if(!user) return '<p class="note">기기 저장 · Google Drive는 로그인 후 연결할 수 있습니다.</p>'+(full?ctl('export','게스트 작업공간 내보내기'):'');
  if(!view) return '<p class="note">저장소 상태 확인 중…</p>';
  const {connection,status,progress,lastSync,error}=view,connected=connection?.connected;
  const limit=number(connection?.quota?.limit),usage=number(connection?.quota?.usage);
  const indexed=Number.isFinite(view.indexedBytes)?bytes(view.indexedBytes):'확인 불가';
  const quota=connected?`<p>Google Drive 계정 · 사용 ${bytes(usage)} · 전체 ${Number.isFinite(limit)?bytes(limit):'한도 미제공'} · 남음 ${bytes(limit-usage)}</p><p>AI 데이터 스튜디오 현재 등록본 · ${indexed}</p>`:'';
  const summary=`<div class="storage-card"><div><strong>${mode==='drive'?'개인 Google Drive':'현재 기기'} · ${e(labels[status]||'저장소 확인 필요')}</strong><p>${connected?e(connection.account)+' · ':''}마지막 동기화 ${when(lastSync)}${progress?' · '+progress.join(' / '):''}</p>${quota}${error?`<p class="form-error" role="status">${e(error)}</p>`:''}</div><div class="form-actions">${connected?ctl('sync','지금 동기화'):''}${full?'':'<a class="btn" href="#profile">저장소 설정</a>'}</div></div>`;
  if(!full) return summary;
  const scope=`<form id="cloud-migration" class="form work-form"><label>Drive로 복사할 범위<select name="scope"><option value="all">이 계정의 전체 작업공간</option>${profiles.map(p=>`<option value="profile:${e(p.id)}">프로필 · ${e(p.name)}</option>`).join('')}${projects.map(p=>`<option value="project:${e(p.id)}">프로젝트 · ${e(p.title)}</option>`).join('')}</select></label><button class="btn primary">데이터 확인 및 이전</button></form>`;
  return summary+`<p>로컬 사본을 유지합니다. 예시 프로필과 게스트 작업공간은 복사 범위에서 제외됩니다. AI 요청 시 필요한 집계와 작업 맥락이 Claude에 전달될 수 있습니다.</p>
    <div class="form-actions">${connected?ctl('disconnect','권한 철회 및 연결 해제')+ctl('local','현재 기기에만 저장')+ctl('remote','Drive 사본 복원')+ctl('backup','복원 전 로컬 사본 열기'):connection?.available?ctl('connect','Google Drive 연결'):'<span class="note">서버에서 Google OAuth 설정이 필요합니다.</span>'}
    ${ctl('export','작업공간 내보내기')}${ctl('check','상태 새로고침')}</div>
    ${connected?`<label class="assistant-toggle"><input type="checkbox" id="cloud-automatic" ${view.automatic!==false?'checked':''}>자동 동기화</label>${scope}`:''}
    <form id="cloud-restore-file" class="form work-form"><label>이 앱에서 내보낸 작업공간 JSON<input type="file" name="backup" accept=".json" required></label><button class="btn">로컬로 가져오기</button></form>
    <p class="note">연결을 해제해도 Drive에 저장한 파일은 남습니다. OneDrive, Dropbox, S3 및 기관 내부 저장소는 지원 예정입니다.</p>`;
}

export function cloudFilesView(view,scope,sharedScope,connections={}) {
  if(!view?.connection?.connected||!scope) return '';
  const heads=view.heads.filter(h=>(h.key.startsWith(scope)||h.key.startsWith(sharedScope+'files/'))&&/\/(files|reports)\//.test(h.key)&&!h.deleted);
  const button=(id,text,h)=>`<button class="btn" type="button" data-storage-action="${id}" data-cloud-key="${e(h.key)}">${text}</button>`;
  const analysis=h=>supportsAnalysis(h.name)?button('analyze-file','분석 열기',h):
    h.size<=2000000&&tabularDriveTypes.includes(h.name.split('.').at(-1).toLowerCase())?button('register-file','분석 자료 등록',h):'';
  const link=h=>scope!==sharedScope&&h.key.startsWith(sharedScope+'files/')?button('link-file','프로젝트에 연결',h):'';
  return `<p class="note">저장 위치 · ${scope===sharedScope?'Google Drive 프로필 공유 폴더':'Google Drive 프로젝트 폴더 및 프로필 공유 원본'}</p><p class="note">${controlFormat}</p><form id="cloud-upload" class="form work-form"><label>원본 파일 (최대 100 MiB)<input type="file" name="file" accept=".csv,.tsv,.xlsx,.json,.geojson,.xml,.txt,.pdf,.docx" required></label><button class="btn primary">Drive에 저장</button></form>
    ${view.connection.picker?ctl('picker','Google Picker로 가져오기'):''}
    ${heads.length?`<div class="table-wrap"><table><thead><tr><th>파일</th><th>저장 위치</th><th>연결 프로젝트</th><th>크기</th><th>버전 / 수정일</th><th>작업</th></tr></thead><tbody>${heads.map(h=>`<tr><td>${e(h.name)}</td><td>${h.key.startsWith(sharedScope+'files/')?'Drive 공유 원본':'Drive 프로젝트 파일'}</td><td>${e(connections[h.key]?.join(', ')||'—')}</td><td>${bytes(h.size)}</td><td>v${h.revision} · ${when(h.modified)}</td><td><div class="form-actions">${analysis(h)}${link(h)}${button('download','다운로드',h)}${button('open','Drive 원본',h)}${supportsAnalysis(h.name)?'':button('preview','미리보기',h)}${button('rename','이름 변경',h)}${button('replace','새 버전',h)}${button('versions','버전 이력',h)}${button('trash','휴지통으로',h)}</div></td></tr>`).join('')}</tbody></table></div>`:'<p class="note">등록된 원본·보고서 파일이 없습니다.</p>'}`;
}

let pickerPromise;
export async function pickDriveFile(credentials) {
  if(!pickerPromise) pickerPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://apis.google.com/js/api.js';
    script.onload=()=>globalThis.gapi.load('picker',{callback:resolve,onerror:reject,timeout:10000,ontimeout:reject});
    script.onerror=reject;
    document.head.append(script);
  }).catch(()=>{pickerPromise=null;throw new Error('Google Picker를 불러올 수 없습니다.');});
  await pickerPromise;
  const picker=globalThis.google.picker;
  return new Promise((resolve,reject)=>{
    const view=new picker.DocsView(picker.ViewId.DOCS).setMode(picker.DocsViewMode.LIST);
    const dialog=new picker.PickerBuilder().addView(view).enableFeature(picker.Feature.MULTISELECT_ENABLED).setMaxItems(10).setOAuthToken(credentials.accessToken)
      .setDeveloperKey(credentials.developerKey).setAppId(credentials.appId).setOrigin(location.origin)
      .setCallback(data=>{
        if(data.action===picker.Action.PICKED) {dialog.dispose();resolve([...new Set((data.docs||[]).map(item=>item.id).filter(Boolean))].slice(0,10));}
        if(data.action===picker.Action.CANCEL) {dialog.dispose();resolve([]);}
        if(data.action===picker.Action.ERROR) {dialog.dispose();reject(new Error('Google Picker에서 파일을 선택하지 못했습니다.'));}
      }).build();
    dialog.setVisible(true);
  });
}
