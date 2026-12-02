import {escapeHtml as e} from '../core/ui.js';
import {workCard,workTable} from '../projects/budget-views.js';
import {legacyPreview} from '../analysis/dataset-model.js';
import {checkedLink,requirementStatus,requirementStates,readinessOf,workflowStates,statusOfStep,blockTypes,predecessorIds} from './problem-model.js';
import {chartHtml} from '../analysis/project-execution.js';

const button=(label,attribute,id='')=>'<button type="button" class="btn" '+attribute+'="'+e(id)+'">'+e(label)+'</button>';
const option=(id,label,selected)=>'<option value="'+e(id)+'" '+(id===selected?'selected':'')+'>'+e(label)+'</option>';
const fields={name:'필요 데이터명',reason:'필요한 이유',analysis:'사용할 분석',period:'기간',region:'지역',columns:'필요한 열',unit:'단위',joinKey:'결합 기준',source:'출처'};
const manualPortals=[['공공데이터포털','https://www.data.go.kr/'],['KOSIS','https://kosis.kr/'],
  ['지방재정365','https://www.lofin365.go.kr/'],['SGIS','https://sgis.kostat.go.kr/']];
const external=(label,url)=>checkedLink(url)?'<a class="btn" href="'+e(checkedLink(url))+'" target="_blank" rel="noopener noreferrer">'+e(label)+'</a>':'';
export function catalogPanel({query='',records=[],busy=false,error='',done=false,partial=false},canAttach) {
  const matches=records.map((record,index)=>`<article class="workflow-node"><div><h3>${e(record.title)}</h3><p>${e(record.label)} · ${e(record.provider)}</p><p>${e(record.description||'설명 확인 필요')}</p>
    <dl class="details"><dt>공식 제공기관</dt><dd>${e(record.organization||record.provider)}</dd><dt>제공 형식</dt><dd>${e(record.format)}</dd>
    <dt>지역 범위</dt><dd>${e(record.region)}</dd><dt>기간</dt><dd>${e(record.coverage)}</dd><dt>갱신 주기</dt><dd>${e(record.frequency)}</dd>
    <dt>최종 수정</dt><dd>${e(record.modified)}</dd><dt>단위</dt><dd>${e(record.unit||'확인 필요')}</dd></dl>
    <p class="note">연관성 · 검색어와 지표 키워드가 일치합니다. 지표 정의와 기간을 확인한 뒤 분석에 연결하세요.</p>
    <div class="form-actions">${external('공식 지표 상세',record.detail)}${external('이용 조건',record.terms)}${external('대한민국 JSON 열기',record.api)}
    ${button('API 등록 (대한민국)','data-catalog-register',index)}${canAttach?button('필요 자료에 추가','data-catalog-need',index):''}</div></div></article>`).join('');
  return workCard('외부 데이터 검색',`<form id="catalog-search" class="form work-form"><label>검색어<input name="q" required minlength="2" maxlength="100" value="${e(query)}" placeholder="인구, 고용, 예산, 대기"></label>
    <button class="btn primary" ${busy?'disabled':''}>${busy?'공식 지표 조회 중…':'World Bank 지표 검색'}</button></form>
    <p class="note">World Bank의 연결된 주요 지표를 조회합니다. 국내 포털은 공식 사이트에서 직접 검색할 수 있습니다.</p>
    <div class="form-actions">${manualPortals.map(([label,url])=>external(label,url)).join('')}</div>
    <p role="status">${e(error||(!busy&&done&&!records.length?'연결된 지표에서 일치하는 검색 결과를 찾지 못했습니다.':partial?'일부 지표를 조회하지 못했습니다.':''))}</p>${matches}`);
}

export function requirementsPanel(items,sources,stale) {
  const progress=readinessOf(items,sources,stale);
  return workCard('프로젝트 데이터 요구사항',
    `<p>검증된 필수 데이터 ${progress.verified} / ${progress.required}${progress.percent===null?' · 필수 요구사항을 등록하세요.':' · 확보율 '+progress.percent+'%'}</p>`+
    button('요구사항 추가','data-need-edit')+
    (items.length?workTable(['필요 데이터','현재 상태','연결 데이터','작업'],items.map(item=>[
      e(item.name)+(item.required?' · 필수':' · 선택'),e(requirementStatus(item,sources,stale)),
      e(sources.find(source=>source.id===item.datasetId)?.name||'—'),button('상세·수정','data-need-edit',item.id)
    ])):''));
}

export function requirementForm(item,sources) {
  return `<div class="dialog-head"><h2 id="dialog-title">데이터 요구사항</h2><button type="button" class="btn" data-action="close">닫기</button></div>
  <form id="data-requirement-form" class="form" data-key="${e(item.id)}"><div class="form-grid">
    ${Object.entries(fields).map(([key,label])=>`<label>${label}<input name="${key}" maxlength="${key==='name'?120:300}" value="${e(item[key])}" ${key==='name'?'required':''}></label>`).join('')}
    <label>상태<select name="status">${requirementStates.map(value=>option(value,value,item.status)).join('')}</select></label>
    <label>연결 데이터셋<select name="datasetId">${option('','선택',item.datasetId)}${sources.filter(item=>!legacyPreview(item)).map(source=>option(source.id,source.name,item.datasetId)).join('')}</select></label>
    <label><input type="checkbox" name="required" ${item.required!==false?'checked':''}> 필수 요구사항</label></div>
    <p class="note">실제 열, 기준일과 단위를 검증한 후 상태를 분석 가능으로 지정하세요.</p><button class="btn primary">저장</button></form>`;
}

export function workflowWorkspace(nodes,{view,requirements,sources,stale,href,refs}) {
  const views=[['list','단계 목록'],['flow','흐름도'],['board','상태 보드']];
  const tabs='<div class="tabs">'+views.map(([id,label])=>'<button type="button" data-workflow-view="'+id+'" aria-pressed="'+(view===id)+'">'+label+'</button>').join('')+'</div>';
  const step=(node,index)=>{
    const state=statusOfStep(node,nodes,requirements,sources,stale);
    const parents=nodes.filter(item=>predecessorIds(node).includes(item.id));
    return `<article class="workflow-node"><span>${index+1}</span><div><h3>${button(node.title,'data-workflow-open',node.id)}</h3>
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

export function lineagePanel(nodes) {
  return nodes.length?workCard('자료 및 결과의 연결',`<div class="workflow-board v5-workflow-flow">${nodes.slice(0,40).map(node=>
    `<article class="workflow-node"><div><small>${e(node.kind)} · ${e(node.status)}</small><h3>${e(node.label)}</h3>
    ${node.parents.length?`<p> ← ${e(node.parents.join(' + '))}</p>`:''}
    <p class="note">${e(node.at||node.version||'')}</p></div></article>`).join('')}</div>
    ${nodes.length>40?'<p class="note">최대 40개 연결을 표시합니다.</p>':''}`):'';
}
