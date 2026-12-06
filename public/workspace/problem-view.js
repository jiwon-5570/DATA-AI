import {escapeHtml as e,icon} from '../core/ui.js';
import {workCard,workTable} from '../projects/budget-views.js';
import {legacyPreview} from '../analysis/dataset-model.js';
import {acquisitionOf,checkedLink,requirementStatus,requirementStates,readinessOf,workflowStates,statusOfStep,blockTypes,predecessorIds} from './problem-model.js';
import {chartHtml} from '../analysis/project-execution.js';
import {reviewTopics} from './problem-model.js';

export function investigationPanel(project,entries,evidence,stale,aiReady,busy) {
  const records=entries.slice().reverse().map(entry=>`<article class="workflow-node"><div>
    <h3>${e(entry.topic)} · ${e(entry.actor)}</h3><small>${e(new Date(entry.at).toLocaleString('ko-KR'))}</small>
    <p class="workflow-block-text">${e(entry.text)}</p>
    ${entry.answer?`<details open><summary>AI 검토 제안</summary><p class="workflow-block-text">${e(entry.answer)}</p></details>`:''}
    ${entry.evidence.map(ref=>`<details><summary>${e(ref.title)} · ${e(ref.version)} ${stale(ref)?'· 근거 갱신 필요':''}</summary>
      <p class="workflow-block-text">${e((ref.lines||[]).join('\n'))}</p>
      ${ref.id.startsWith('data:')&&evidence.some(current=>current.id===ref.id)?button('원본 데이터 열기','data-workflow-source',ref.id.slice(5)):''}
      ${ref.rows?.length?workTable(ref.rows[0],ref.rows.slice(1).map(row=>row.map(e))):''}
      <p>${e((ref.provenance||[]).map(p=>p.name+' · v'+p.version).join(', '))}</p></details>`).join('')}
    </div></article>`).join('');
  return workCard('심층 분석 및 과제 구체화',`<form id="investigation-review" data-project="${e(project.id)}" class="form work-form">
    <label>검토 주제<select name="topic">${reviewTopics.map(t=>option(t,t)).join('')}</select></label>
    <label>질문 또는 검토 기록<textarea name="text" required maxlength="1000" placeholder="어떤 가설을 검증하거나 어떤 판단을 인계할까요?"></textarea></label>
    ${evidence.length?`<details><summary>원본 데이터·분석 결과·의사결정 근거 선택</summary>${evidence.map(ref=>`<label><input type="checkbox" name="evidence" value="${e(ref.id)}"> ${e(ref.title)} · ${e(ref.version)}</label>`).join('')}</details>`:''}
    <div class="form-actions"><button class="btn" value="note">검토 기록 저장</button><button class="btn primary" value="ai" ${!aiReady||busy?'disabled':''}>${busy?'AI 검토 중…':'AI와 검토'}</button></div>
    ${!aiReady?'<p class="note">AI 검토에는 서버의 Claude 연결이 필요합니다.</p>':''}</form>
    <h3>검토 이력 · ${entries.length}건</h3>${records||'<p class="note">질문과 답변, 담당자 판단 및 선택한 근거가 이 프로젝트에 저장됩니다.</p>'}`);
}

const button=(label,attribute,id='')=>'<button type="button" class="btn" '+attribute+'="'+e(id)+'">'+e(label)+'</button>';
const option=(id,label,selected)=>'<option value="'+e(id)+'" '+(id===selected?'selected':'')+'>'+e(label)+'</option>';
const fields={name:'필요 데이터명',reason:'필요한 이유',analysis:'사용할 분석',period:'기간',region:'지역',columns:'필요한 열',unit:'단위',joinKey:'결합 기준',source:'출처'};
const manualPortals=[['공공데이터포털','https://www.data.go.kr/'],['KOSIS','https://kosis.kr/'],
  ['지방재정365','https://www.lofin365.go.kr/'],['SGIS','https://sgis.kostat.go.kr/'],['대구 공공데이터','https://data.daegu.go.kr/'],
  ['국가공간정보','https://www.vworld.kr/'],['기상자료','https://data.kma.go.kr/'],['OECD','https://data-explorer.oecd.org/'],['UN Data','https://data.un.org/']];
const external=(label,url)=>checkedLink(url)?'<a class="btn" href="'+e(checkedLink(url))+'" target="_blank" rel="noopener noreferrer">'+e(label)+'</a>':'';
const evidenceLink=(label,url)=>checkedLink(url)?'<a href="'+e(checkedLink(url))+'" target="_blank" rel="noopener noreferrer">'+e(label)+'</a>':e(label);
export function catalogPanel({query='',provider='all',auth='',year='',region='',format='',records=[],providers={},busy=false,error='',done=false,partial=false,agent=null,goal='',agentBusy=false,sourceId=null},canAttach,requirements=[],aiReady=false) {
  const verified=value=>e(value||'확인 필요');
  const providerLabels={dataPortal:'공공데이터포털',worldBank:'World Bank',kosis:'KOSIS'};
  const providerStates={ready:'조회 완료',partial:'일부 조회',upstream:'응답 오류','missing-key':'인증키 미설정',quota:'한도 초과',denied:'접근 거부'};
  const types={file:'파일 데이터',api:'오픈API',link:'연계 데이터'};
  const matches=records.map((record,index)=>`<article class="workflow-node"><div><h3>${e(record.title)}</h3><p>${e([record.provider,types[record.kind],'공식 검색 결과'].filter(Boolean).join(' · '))}</p><p>${verified(record.description)}</p>
    ${record.fit?`<p><strong>${e(({fit:'목적에 적합',conditional:'조건부 활용',mismatch:'목적과 불일치',unchecked:'적합성 미확인'})[record.fit])}</strong> · ${e(record.fitReason)}</p>`:''}
    <details><summary>메타데이터와 확인 시점</summary><dl class="details"><dt>공식 식별자</dt><dd>${verified(record.sourceId)}</dd><dt>검색 플랫폼</dt><dd>${verified(record.provider)}</dd><dt>공식 제공기관</dt><dd>${verified(record.organization)}</dd><dt>제공 형식</dt><dd>${verified(record.format)}</dd>
    <dt>지역 범위</dt><dd>${verified(record.region)}</dd><dt>기간</dt><dd>${verified(record.coverage)}</dd><dt>갱신 주기</dt><dd>${verified(record.frequency)}</dd>
    <dt>최종 수정</dt><dd>${verified(record.modified)}</dd><dt>단위</dt><dd>${verified(record.unit)}</dd><dt>확인 시점</dt><dd>${verified(record.checkedAt)}</dd></dl></details>
    ${record.metadataColumns?.length?`<p>원본에 명시된 열 · ${e(record.metadataColumns.join(', '))}</p>`:''}
    <p class="note">${record.api?'국가 코드와 연도를 지정해 실제 행을 미리 볼 수 있습니다.':
      record.kind==='api'?'공식 상세에서 활용 신청과 호출 주소를 확인한 뒤 데이터 보관함에서 API를 등록하세요.':
      record.kind==='link'?'공식 상세에서 제공기관의 데이터 이용 방법을 확인하세요.':'공식 상세에서 제공 형식을 확인한 다음 내려받은 파일을 등록하세요.'}</p>
    <div class="form-actions">${external('공식 출처 열기',record.detail)}${external('이용 조건',record.terms)}${external('API 사용 안내',record.apiGuide)}
    ${record.api?button('원본 미리보기 및 연결','data-catalog-register',index):
      record.kind==='api'||record.kind==='link'?'':button('내려받은 파일 등록','data-catalog-file',index)}${canAttach?button('필요 자료에 추가','data-catalog-need',index)+button('결합 조건 검토','data-catalog-compare',index):''}</div>
    ${requirements.length?`<form class="form work-form" data-catalog-attach="${index}"><label>기존 요구사항에 후보 연결<select name="requirement" required>${option('','선택')}${requirements.map(item=>option(item.id,item.name)).join('')}</select></label><button class="btn">후보 연결</button></form>`:''}
    </div></article>`).join('');
  const kosisStatus={'missing-key':'KOSIS 서버 인증 키가 아직 설정되지 않았습니다.',quota:'KOSIS 조회 한도를 초과했습니다.',denied:'KOSIS 인증을 확인해 주세요.',upstream:'KOSIS 응답을 받지 못했습니다.'};
  const portalStatus={'missing-key':'목록 API 키가 필요합니다. 위의 목적 기반 탐색은 공개 웹에서도 자료를 찾습니다.',quota:'공공데이터포털 조회 한도를 초과했습니다.',
    denied:'공공데이터포털 목록조회서비스의 활용 신청과 인증키를 확인해 주세요.',upstream:'공공데이터포털 응답을 받지 못했습니다.',partial:'공공데이터포털 검색 결과 일부를 불러왔습니다.'};
  const portalSearch='https://www.data.go.kr/tcs/dss/selectDataSetList.do?'+new URLSearchParams({keyword:query});
  const status=error||(!busy&&done&&!records.length&&!(provider==='data-go-kr'&&portalStatus[providers.dataPortal])?
      '연결된 제공처에서 일치하는 검색 결과를 찾지 못했습니다.':partial?'일부 World Bank 지표를 조회하지 못했습니다.':'');
  return `<section class="card work-card catalog-panel"><h2>외부 데이터 검색</h2>
    <form id="agent-discovery" class="form agent-discovery-form"><label>탐색 목적<textarea required minlength="2" maxlength="700" name="goal" placeholder="예: 대학생의 통학 시간과 학업 성과를 비교하고 싶어요">${e(goal||agent?.goal||'')}</textarea></label>
      <div class="agent-discovery-actions"><label>탐색 방식<select name="mode"><option value="goal">목표 기반 자동 탐색</option><option value="schema" ${sourceId?'selected':''}>${sourceId?'참조한 자료의 열 기반 탐색':'연결 자료의 열 기반 자동 탐색'}</option></select></label>
      <div class="form-actions"><button class="btn primary" ${busy?'disabled':''}>목적에 맞는 실제 데이터 찾기</button>${agentBusy?button('취소','data-agent-cancel'):''}</div></div>
      ${agentBusy?'<p role="status">공식 카탈로그와 웹 도구를 조회하고 있습니다.</p>':''}</form>
    ${agent&&matches?`<div class="workflow-board catalog-results" aria-label="공식 데이터 검색 결과">${matches}</div>`:''}
    <div class="discovery-controls">
    ${agent?`<details class="discovery-assessment" ${records.length?'':'open'}><summary>탐색 결과 및 검증 근거 · 공식 데이터 ${records.length}건</summary><p>필요 데이터 유형 · ${e(agent.needs.join(', ')||'미확인')}</p><p>추가 확보 필요 · ${e(agent.missing.join(', ')||(records.some(r=>r.fit==='fit')?'추가 요청 없음':'확보 여부 미확인'))}</p>
      <details><summary>검색 기록과 출처 ${agent.evidence.pages.length}건</summary>
      ${agent.searches.map(s=>`<p>${e(s.query)} · 카탈로그 후보 ${e(s.count)}건 · ${e(Object.entries(s.providers||{}).filter(([,v])=>v).map(([k,v])=>(providerLabels[k]||k)+' '+(providerStates[v]||v)).join(' / '))}</p>`).join('')}
      <p>웹 검색 ${e(agent.usage.webSearch)}회 · 원문 조회 ${agent.evidence.pages.filter(p=>p.fetchId).length}건 · 입력 ${e(agent.usage.input)}토큰 · 출력 ${e(agent.usage.output)}토큰${agent.usage.estimatedUsd!=null?' · 응답 기준 예상 비용 $'+e(agent.usage.estimatedUsd):''}</p>
      <ul class="catalog-evidence-list">${agent.evidence.pages.map(p=>`<li>${evidenceLink(p.officialTitle||p.title,p.url)}<small>${p.recordId?'공식 데이터 식별자 확인':p.fetchId?'원문 조회 · 자료 유형 확인 필요':'검색 후보'}</small></li>`).join('')}</ul>
      </details>${agent.notices.map(n=>`<p role="status">${e(n)}</p>`).join('')}</details>`:''}
    <details class="catalog-direct" ${!agent?'open':''}><summary>직접 데이터 검색 및 필터</summary><form id="catalog-search" class="form catalog-search-form" aria-busy="${busy}">
    <label class="catalog-query">검색어·분야<input name="q" required minlength="2" maxlength="100" value="${e(query)}" placeholder="주민등록인구, 고용, 복지"></label>
    <label class="catalog-provider">제공처<select name="provider">${[['all','전체'],['data-go-kr','공공데이터포털'],['kosis','KOSIS'],['world-bank','World Bank']].map(([id,label])=>option(id,label,provider)).join('')}</select></label>
    <label class="catalog-auth">인증<select name="auth">${[['','전체'],['yes','인증 필요'],['no','인증 없이 이용']].map(([id,label])=>option(id,label,auth)).join('')}</select></label>
    <label class="catalog-region">지역<input name="region" maxlength="40" value="${e(region)}" placeholder="메타데이터 내 지역"></label>
    <label class="catalog-year">포함 연도<input name="year" pattern="[0-9]{4}" value="${e(year)}" placeholder="예: 2024"></label>
    <label class="catalog-format">확인된 형식<select name="format">${[['','전체'],['JSON API','JSON API']].map(([id,label])=>option(id,label,format)).join('')}</select></label>
    <button type="submit" class="btn primary catalog-submit" ${busy?'disabled':''}>${icon('search',15)}${busy?'조회 중…':'공식 데이터 검색'}</button></form>
    <div class="catalog-support">
      <p class="note">지역·연도·형식 조건은 확인된 메타데이터에 적용됩니다. World Bank 검색은 주요 WDI 지표를 대상으로 합니다.</p>
      ${aiReady?button('AI에 검색어 추천 요청','data-catalog-ai'):''}
    </div>
    ${kosisStatus[providers?.kosis]?'<p role="status">'+e(kosisStatus[providers.kosis])+'</p>':''}
    ${portalStatus[providers?.dataPortal]?'<div class="form-actions"><p role="status">'+e(portalStatus[providers.dataPortal])+'</p>'+
      external('공공데이터포털에서 이 검색어로 찾기',portalSearch)+(providers.dataPortal==='missing-key'||providers.dataPortal==='denied'?
        external('목록조회서비스 활용 신청','https://www.data.go.kr/data/15077093/openapi.do'):'')+'</div>':''}
    </details></div><details class="catalog-portals"><summary>공식 사이트에서 직접 찾기</summary><div class="form-actions">${manualPortals.map(([label,url])=>external(label,url)).join('')}</div></details>
    <p class="catalog-status" role="status">${e(status)}</p>
    ${!agent&&matches?`<div class="workflow-board catalog-results">${matches}</div>`:''}</section>`;
}

export function requirementsPanel(items,sources,stale) {
  const progress=readinessOf(items,sources,stale);
  const acquisition=acquisitionOf(items,sources,stale);
  const quality=item=>{
    const result=item.quality;
    if(!result) return '—';
    const missing=typeof result.nulls==='number'?result.nulls:result.nulls?Object.values(result.nulls).reduce((sum,count)=>sum+count,0):null;
    const automatic=[result.type,result.rows+'행',missing==null?'결측 확인 필요':'결측 '+missing+'셀',
      result.duplicateRows==null?'중복 확인 필요':'중복 '+result.duplicateRows+'행',
      result.missingColumns.length?'누락 열 '+result.missingColumns.join(', '):item.columns?'필요 열 일치':'필요 열 미지정',
      result.joinKeyInSchema===null?'':result.joinKeyInSchema?'결합 키 열 존재':'결합 키 열 확인 필요'].filter(Boolean);
    return '<small>'+e(automatic.join(' · ')+' · v'+result.version)+'</small>';
  };
  return workCard('프로젝트 데이터 요구사항',
    `<p>필수 자료 확보 ${acquisition.acquired} / ${acquisition.required}${acquisition.percent===null?'':' · '+acquisition.percent+'%'} · 검증 완료 ${progress.verified} / ${progress.required}${progress.percent===null?'':' · '+progress.percent+'%'}</p>`+
    button('요구사항 추가','data-need-edit')+
    (items.length?workTable(['필요 데이터','현재 상태','연결 데이터','자동 품질 점검','작업'],items.map(item=>[
      e(item.name)+(item.required?' · 필수':' · 선택'),e(requirementStatus(item,sources,stale)),
      e(sources.find(source=>source.id===item.datasetId)?.name||'—'),quality(item),
      button('상세·수정','data-need-edit',item.id)+(item.catalogCandidate?external('공식 후보',item.catalogCandidate.detail):'')
    ])):''));
}

export function requirementForm(item,sources) {
  return `<div class="dialog-head"><h2 id="dialog-title">데이터 요구사항</h2><button type="button" class="btn" data-action="close">닫기</button></div>
  <form id="data-requirement-form" class="form" data-key="${e(item.id)}"><div class="form-grid">
    ${Object.entries(fields).map(([key,label])=>`<label>${label}<input name="${key}" maxlength="${key==='name'?120:300}" value="${e(item[key])}" ${key==='name'?'required':''}></label>`).join('')}
    <label>상태<select name="status">${requirementStates.map(value=>option(value,value,item.status)).join('')}</select></label>
    <label>연결 데이터셋<select name="datasetId">${option('','선택',item.datasetId)}${sources.filter(item=>!legacyPreview(item)).map(source=>option(source.id,source.name,item.datasetId)).join('')}</select></label>
    <label><input type="checkbox" name="required" ${item.required!==false?'checked':''}> 필수 요구사항</label></div>
    <p class="note">필요한 열은 실제 열 이름을 쉼표로 구분합니다. 지역 코드, 기준일, 기간, 단위와 결합 값은 직접 검토한 뒤 분석 가능으로 지정하세요.</p><button class="btn primary">저장</button></form>`;
}

export function workflowWorkspace(nodes,{view,requirements,sources,stale,href,refs}) {
  const views=[['list','단계 목록'],['flow','흐름도'],['board','상태 보드']];
  const tabs='<div class="tabs">'+views.map(([id,label])=>'<button type="button" data-workflow-view="'+id+'" aria-pressed="'+(view===id)+'">'+label+'</button>').join('')+'</div>';
  const step=(node,index)=>{
    const state=statusOfStep(node,nodes,requirements,sources,stale);
    const parents=nodes.filter(item=>predecessorIds(node).includes(item.id));
    return `<article class="workflow-node numbered-workflow-node"><span>${index+1}</span><div><h3>${button(node.title,'data-workflow-open',node.id)}</h3>
      <p>${e(node.description||'')}</p><small>${e(state.label)}${state.reason?' · '+e(state.reason):''}</small>
      ${view==='flow'&&parents.length?`<p class="note">← ${e(parents.map(parent=>parent.title).join(' · '))}</p>`:''}
      ${node.section&&refs.modules.includes(node.section)?`<a href="${e(href(node.section))}">연결된 업무 화면</a>`:''}
      <p class="note">${node.blocks?.length||0}개 문서 블록</p></div></article>`;
  };
  const board=view==='board'?'<div class="workflow-board v5-status-board">'+[...workflowStates,'차단'].map(status=>{
    const group=nodes.map((node,index)=>({node,index})).filter(({node})=>{
      const ready=statusOfStep(node,nodes,requirements,sources,stale);
      return status===(ready.blocked?'차단':node.status);
    });
    return '<section class="card"><h3>'+e(status)+' · '+group.length+'</h3>'+group.map(({node,index})=>step(node,index)).join('')+'</section>';
  }).join('')+'</div>':'<div class="workflow-board '+(view==='flow'?'v5-workflow-flow':'')+'">'+nodes.map(step).join('')+'</div>';
  return workCard('단계별 작업공간',tabs+(nodes.length?board:'<p class="note">단계를 추가해 업무를 계획하세요.</p>'));
}

function showBlock(block,refs,href) {
  const linked=refs[block.type]?.find(item=>item.id===block.ref);
  if(block.type==='heading') return '<h3>'+e(block.text)+'</h3>';
  if(block.type==='link') return external('공식 출처 열기',block.text);
  if(block.type==='dataset') return linked?button(linked.label,'data-workflow-source',linked.id):'<p>연결된 데이터셋이 없습니다.</p>';
  if(block.type==='file') return linked?button(linked.label,'data-workflow-file',linked.id):'<p>연결된 Drive 파일이 없습니다.</p>';
  if(block.type==='chart') return linked?.series?chartHtml(linked.series):'<p>저장한 차트가 없습니다.</p>';
  if(block.type==='assistant') return '<p class="workflow-block-text">'+e(linked?.text||'저장한 AI 답변이 없습니다.')+'</p>';
  if(['analysis','map','simulation'].includes(block.type)) {
    const section=block.type==='analysis'?linked?.id:block.type==='map'?'geography':'simulation';
    return section&&refs.modules.includes(section)?'<a class="btn" href="'+e(href(section))+'">'+e(linked?.label||blockTypes[block.type])+' 열기</a>':'<p>연결된 업무 화면이 없습니다.</p>';
  }
  if(block.type==='table') {
    const rows=block.text.split('\n').map(line=>line.split('\t').map(e));
    return workTable(rows[0],rows.slice(1));
  }
  if(block.type==='checklist') return '<ul>'+block.text.split('\n').map((line,index)=>'<li>'+button(line.startsWith('[x] ')?'완료':'미완료','data-workflow-check',block.id+':'+index)+' '+e(line.replace(/^\[[ x]\]\s*/i,''))+'</li>').join('')+'</ul>';
  return '<p class="workflow-block-text">'+e(block.text)+'</p>';
}

export function stageDocument(node,refs,href,editing=null) {
  const blocks=node.blocks||[],current=blocks.find(block=>block.id===editing)||{};
  return `<div class="dialog-head"><h2 id="dialog-title">${e(node.title)}</h2><button type="button" class="btn" data-action="close">닫기</button></div>
    <div class="form work-form workflow-document"><p>${e(node.description||'')}</p><p class="note">${e(node.status)}${node.output?' · 산출물 '+e(node.output):''}${node.validation?' · 검증 '+e(node.validation):''}</p>
    ${[node.note,node.checklist,node.references].filter(Boolean).map(text=>'<p class="workflow-block-text">'+e(text)+'</p>').join('')}
    <div class="form-actions">${button('단계 설정','data-workflow-edit',node.id)}${button('단계 복제','data-workflow-copy',node.id)}${button('단계에 AI 질문','data-workflow-ai',node.id)}</div>
    ${blocks.map(block=>`<article class="workflow-block"><small>${e(blockTypes[block.type])}</small>${showBlock(block,refs,href)}
      <div class="form-actions">${button('편집','data-workflow-block',block.id)}${button('위로','data-workflow-up',block.id)}
      ${button('아래로','data-workflow-down',block.id)}${button('삭제','data-workflow-block-delete',block.id)}</div></article>`).join('')}</div>
    <form id="workflow-block-form" class="form" data-key="${e(current.id)}">
      <label>블록 유형<select name="type">${Object.entries(blockTypes).map(([key,label])=>option(key,label,current.type||'text')).join('')}</select></label>
      <label>내용<textarea name="text" maxlength="1600" rows="3">${e(current.text)}</textarea></label>
      <p class="note">표는 탭으로 열을 구분합니다. 링크 블록은 HTTPS 주소를 입력합니다.</p>
      <label>참조<select name="ref">${option('','선택',current.ref)}${['dataset','analysis','file','chart','assistant'].map(type=>
        `<optgroup label="${e(blockTypes[type])}">${(refs[type]||[]).map(item=>option(type+':'+item.id,item.label,current.type+':'+current.ref)).join('')}</optgroup>`).join('')}</select></label>
      <button class="btn primary">${editing?'블록 수정':'블록 추가'}</button>
    </form>`;
}

export function projectReadiness(nodes,requirements,sources,stale) {
  const progress=readinessOf(requirements,sources,stale),complete=nodes.filter(node=>node.status==='완료').length;
  const next=nodes.find(node=>node.status!=='완료'&&!statusOfStep(node,nodes,requirements,sources,stale).blocked);
  return workCard('프로젝트 준비도',`<p>필수 자료 ${progress.verified} / ${progress.required} · 완료 단계 ${complete} / ${nodes.length}</p>
    <p>다음 작업 · ${e(next?.title||(nodes.length&&complete===nodes.length?'모든 단계 완료':nodes.length?'선행 작업 또는 부족 자료 확인':'단계를 추가하세요.'))}</p>`);
}

export function lineagePanel(nodes,href=()=>'') {
  return nodes.length?workCard('자료 및 결과의 연결',`<div class="workflow-board v5-workflow-flow">${nodes.slice(0,60).map(node=>{
    const target=href(node.section);
    return `<article class="workflow-node"><div><small>${e(node.kind)} · ${e(node.status)}</small><h3>${target?'<a href="'+e(target)+'">'+e(node.label)+'</a>':e(node.label)}</h3>
    ${node.parents.length?`<p> ← ${e(node.parents.join(' + '))}</p>`:''}
    <p class="note">${e(node.at||node.version||'')}</p></div></article>`;
  }).join('')}</div>
    ${nodes.length>60?'<p class="note">최대 60개 연결을 표시합니다.</p>':''}`):'';
}
