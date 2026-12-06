import {escapeHtml as e,icon} from '../core/ui.js';
import {inspectJoins} from '../discovery.js';
import {joinEvidence} from '../research.js';
import {canUseInline,datasetColumns,datasetRowCount} from '../analysis/dataset-model.js';
import {profileRows} from '../analysis/profiling.js';
import {compatibleAnalyses,formatAnalysisValue} from './analysis.js';
import {projectModules} from '../workspace/module-registry.js';
import {workTable} from './budget-views.js';

export const deepStages=['데이터 확보 및 검증','데이터 통합 및 연관성 분석','문제 원인 및 가설 검증','해결방안 및 대안 구체화','시뮬레이션 및 효과 검증'];
export const hypothesisStates=['AI 제안 가설','추가 검증 필요','데이터에서 관련 패턴 확인','담당자 검토 완료','기각 또는 보류'];
export function relationships(sources) {
  const inline=sources.filter(s=>canUseInline(s)&&datasetRowCount(s)<=10000);
  return inspectJoins(inline).map(j=>{
    const left=inline.find(s=>s.id===j.leftId),right=inline.find(s=>s.id===j.rightId);
    const stats=joinEvidence(left,right,j.a,j.b);
    return {...j,...stats,id:JSON.stringify([left.id,left.version||1,j.a,right.id,right.version||1,j.b]),left:left.name,right:right.name};
  });
}
const textFields={hypotheses:{title:'가설명',description:'관련 요인 및 설명',limits:'반대 근거 또는 한계',validation:'검증 방법 및 추가 조사',opinion:'담당자 의견'},
  alternatives:{title:'대안명',description:'대상 문제 및 추진 목적',method:'실행 방법',target:'대상 지역·수혜자',resources:'필요 자원 및 비용 산출 자료',effect:'기대효과',limits:'제약 및 부작용',validation:'성과 지표 및 검증 방법',opinion:'담당자 의견'}};
export function reviewSignature(index,sources,evidence,deep) {
  const data=sources.map(s=>[s.id,s.version||1]);
  const refs=evidence.filter(r=>index!==4||r.metrics?.length).map(r=>[r.id,r.version]);
  const items=index===2?deep.hypotheses:index===3?deep.alternatives:null;
  if(index===0?!data.length:index===1?!deep.joins?.length&&!refs.some(([id])=>id.startsWith('analysis:')):index===4?!refs.length:!items?.length)return null;
  return JSON.stringify([data,index===0?[]:refs,index===1?deep.joins:null,items?.map(i=>[i.id,i.updatedAt||'',i.status||''])]);
}
const formatted=value=>e(formatAnalysisValue(value));
export function deepEditor(kind,item,evidence) {
  const fields=textFields[kind];
  const archived=(item.refs||[]).filter(r=>!evidence.some(ref=>r.id===ref.id&&r.version===ref.version));
  return `<form class="form work-form" data-deep-edit="${kind}" data-id="${e(item.id||'')}"><div class="work-fields">${Object.entries(fields).map(([key,label])=>`<label>${label}<input name="${key}" maxlength="500" ${key==='title'?'required':''} value="${e(item[key])}"></label>`).join('')}
    ${kind==='hypotheses'?`<label>검증 상태<select name="status">${hypothesisStates.map(status=>`<option ${status===(item.status||'추가 검증 필요')?'selected':''}>${status}</option>`).join('')}</select></label>`:''}</div>
    <fieldset><legend>분석 근거 및 시뮬레이션</legend>${evidence.map(ref=>`<label><input type="checkbox" name="ref" value="${e(ref.id)}" ${item.refs?.some(r=>r.id===ref.id&&r.version===ref.version)?'checked':''}> ${e(ref.title)} · ${e(ref.version)}</label>`).join('')||'연결된 근거 없음'}${archived.map(ref=>`<label><input type="checkbox" checked name="oldRef" value="${e(ref.id)}"> ${e(ref.title)} · ${e(ref.version)} (이전 근거)</label>`).join('')}</fieldset><button class="btn">검토 내용 저장</button></form>`;
}
const detail=(title,body,meta='')=>`<details class="deep-detail"><summary><span>${e(title)}</span>${meta?`<small>${e(meta)}</small>`:''}${icon('chevron',16)}</summary><div class="deep-detail-body">${body}</div></details>`;
const actions=(...items)=>items.some(Boolean)?`<div class="deep-actions">${items.join('')}</div>`:'';
const facts=items=>`<dl class="deep-facts">${items.map(([label,value])=>`<div><dt>${e(label)}</dt><dd>${formatted(value)}</dd></div>`).join('')}</dl>`;
function relationshipFlow(sources,joins,usesJoin,confirmed) {
  const lead=joins.find(usesJoin)||joins.find(j=>j.overlap);
  if(!lead) {
    return `<section class="deep-section deep-relations"><h2>데이터 관계도</h2><p class="deep-empty">${!sources.length?'자료를 연결하면 관계도가 표시됩니다.':sources.length===1?'다른 자료를 연결하면 결합 후보를 확인할 수 있습니다.':'연결 자료에서 일치하는 결합 키를 아직 확인하지 못했습니다.'}</p></section>`;
  }
  const used=usesJoin(lead),key=lead.a===lead.b?lead.a:lead.a+' ↔ '+lead.b;
  const related=used?[lead]:[lead,...joins.filter(j=>j!==lead&&j.overlap&&
    (j.a===lead.a&&j.b===lead.b||j.a===lead.b&&j.b===lead.a)&&
    (j.leftId===lead.leftId||j.rightId===lead.leftId))].slice(0,3);
  const ids=new Set(related.flatMap(j=>[j.leftId,j.rightId]));
  const nodes=sources.filter(s=>ids.has(s.id));
  const status=used?'실제 분석에 사용':confirmed.some(j=>j.id===lead.id)?'결합 기준 확인':'결합 후보 · 담당자 검증 필요';
  return `<section class="deep-section deep-relations">
    <div class="deep-relations-heading"><h2>데이터 관계도</h2><small>연결 구조</small></div>
    <div class="deep-flow-inputs">
      ${nodes.map(s=>`<div class="deep-flow-input"><button type="button" class="deep-flow-source" data-action="deep-detail" data-key="${e(s.id)}">${icon('database',17)}<span>${e(s.name)}</span></button></div>`).join('')}
    </div>
    <div class="deep-flow-stem" aria-hidden="true"></div>
    <button type="button" class="deep-flow-join" data-action="deep-detail" data-key="${e(lead.id)}">${icon('link',17)}<span>${e(key)} 기준 결합</span></button>
    <div class="deep-flow-arrow" aria-hidden="true">↓</div>
    <button type="button" class="deep-flow-result" data-action="deep-jump" data-key="1">${used?'계산 결과와 원본 보기':'데이터 연관성 및 결합 근거 검토'}</button>
    <p class="deep-flow-caption">${status} · 대표 자료 쌍 공통 키 ${lead.overlap.toLocaleString('ko-KR')}개</p>
  </section>`;
}
export function deepView({project,budget,sources,menu,evidence,stale,deep,needs,plan,href,history,messages,busy,ready,error}) {
  const joins=relationships(sources),confirmed=joins.filter(j=>j.overlap&&deep.joins?.includes(j.id));
  const links=menu.map(m=>m.id),link=id=>links.includes(id)?`<a class="btn" href="${e(href(id))}">${e(projectModules[id].label)}</a>`:'';
  const results=evidence.filter(r=>/^(analysis|chart|run):/.test(r.id));
  const refNames=item=>(item.refs||[]).map(r=>e(r.title)+(stale(r)?' (재검토 필요)':'')).join(' · ')||'근거 미연결';
  const sourceList=sources.map(s=>{
    const cols=datasetColumns(s),quality=s.dataset?.qualityProfile||(canUseInline(s)&&datasetRowCount(s)<=10000?profileRows(s.rows):{});
    const missing=Array.isArray(quality.missing)?quality.missing.reduce((sum,n)=>sum+(Number(n)||0),0):quality.missing??'미확인';
    return detail(s.name,`<p>${[s.provider,s.originalFormat||s.type,'v'+(s.version||1),s.sample?'시연 자료':'등록 자료'].filter(Boolean).map(e).join(' · ')}</p>
      ${facts([['기준 시점',s.asOf||'미확인'],['단위',s.units||'미확인'],['열',cols.length],['결측',missing],['중복 행',quality.duplicates??quality.duplicateCount??'미확인']])}
      <p>${cols.map(e).join(', ')}</p>
      ${actions(`<button class="btn" data-workflow-source="${e(s.id)}">원본 상세 보기</button>`,...compatibleAnalyses(s,links).map(link))}`,datasetRowCount(s).toLocaleString('ko-KR')+'행');
  }).join('');
  const used=j=>results.some(r=>{
    const m=r.mapping;
    return r.id==='analysis:welfare'&&!stale(r)&&m&&
      ((m.source===j.leftId&&m.secondary===j.rightId&&m.key===j.a&&m.secondaryKey===j.b)||
       (m.source===j.rightId&&m.secondary===j.leftId&&m.key===j.b&&m.secondaryKey===j.a));
  });
  const relationRows=joins.map(j=>{
    const checked=deep.joins?.includes(j.id);
    const status=used(j)?'실제 분석에 사용':!j.overlap?'결합 불가':checked?'결합 기준 확인':j.duplicates?'추가 검증 필요':'결합 후보';
    const key=j.a===j.b?j.a:j.a+' ↔ '+j.b;
    const confirm=j.overlap?`<button class="btn" data-action="deep-join" data-key="${e(j.id)}">${checked?'확인 취소':'결합 기준 확인'}</button>`:'';
    return detail(j.left+' ↔ '+j.right,`<p class="deep-join-info"><strong>${e(key)}</strong> <span>${e(status)}</span></p>
      ${facts([['공통 키',j.overlap],['왼쪽만',j.leftOnly],['오른쪽만',j.rightOnly],['중복 일치 키',j.duplicates],['빈 키',j.leftBlank+' / '+j.rightBlank],['예상 결합 행',j.pairs]])}
      <p>기준 시점, 지역 코드, 단위와 집계 수준을 대조하세요.</p>${actions(confirm)}`,j.overlap.toLocaleString('ko-KR')+'개 일치');
  }).join('');
  const resultView=results.map(r=>detail(r.title+(stale(r)?' · 재분석 필요':''),`<p>${e((r.lines||[]).join(' · '))}</p><p>사용 원본 · ${(r.provenance||[]).map(p=>e(p.name)+' v'+e(p.version)).join(', ')}</p>${r.rows?.length?workTable(r.rows[0],r.rows.slice(1,7).map(row=>row.map(formatted))):''}`)).join('');
  const planSteps=plan?.plan?.steps||[];
  const planSummary=planSteps.length?detail('실행 계획 · '+planSteps.length+'단계',planSteps.map(step=>`<p>${e(step.title)} · ${e(plan.states?.[step.id]?.status||'승인 대기')}</p>`).join('')):'';
  const causeTree=(deep.hypotheses||[]).map(h=>`<li><strong>${e(h.title)}</strong><ul><li>관찰 근거 · ${refNames(h)}</li><li>검증 방법 · ${e(h.validation||'미입력')}</li>${h.limits?`<li>한계 · ${e(h.limits)}</li>`:''}</ul></li>`).join('');
  const records=kind=>(deep[kind]||[]).map(item=>detail(item.title+(item.status?' · '+item.status:''),`<p>${e(item.description)}</p><p>${refNames(item)}</p>${deepEditor(kind,item,evidence)}${kind==='alternatives'?`<button class="btn" data-action="deep-apply" data-key="${e(item.id)}">업무 단계에 반영</button>${links.includes('simulation')?`<button class="btn" data-action="deep-sim" data-key="${e(item.id)}">시뮬레이션에서 검토</button>`:''}`:''}`)).join('')+detail(kind==='alternatives'?'대안 추가':'가설 추가',deepEditor(kind,{},evidence));
  const signatures=deepStages.map((_,i)=>reviewSignature(i,sources,evidence,deep));
  const reviewed=i=>signatures[i]&&signatures[i]===deep.reviews?.[i];
  const stage=(i,body,...buttons)=>{
    const next=reviewed(i)&&i<deepStages.length-1?`<button class="btn" data-action="deep-jump" data-key="${i+1}">다음 단계 · ${deepStages[i+1]}</button>`:'';
    const review=signatures[i]?`<button class="btn deep-review" data-action="deep-review" title="${deepStages[i]}" data-key="${i}">${reviewed(i)?'검토 완료 취소':'단계 검토 완료'}</button>`:'';
    return `<section class="deep-section deep-stage" id="deep-stage-${i}" tabindex="-1"><h2>${deepStages[i]}</h2>${body}${actions(...buttons,next,review)}</section>`;
  };
  const graph=relationshipFlow(sources,joins,used,confirmed);
  const statuses=[sources.length?'검증 필요':'추가 자료 필요',joins.length?'검증 필요':'추가 자료 필요',deep.hypotheses?.length?(deep.hypotheses.every(h=>h.status==='담당자 검토 완료'&&!h.refs?.some(stale))?'검토 완료':'검증 필요'):'시작 전',deep.alternatives?.length?'검증 필요':'시작 전',evidence.some(r=>r.metrics?.length)?'검증 필요':'시작 전'];
  const unmet=needs.filter(n=>n.status!=='분석 가능');
  const lastDate=[deep.lastAI,...results.filter(r=>r.id.startsWith('analysis:')).map(r=>r.version),...Object.values(plan?.states||{}).filter(s=>s.status==='완료').map(s=>s.at)].filter(v=>typeof v==='string'&&Number.isFinite(Date.parse(v))).sort().at(-1);
  const preview=results.find(r=>r.rows?.length>1);
  return `<div class="deep-studio"><header><div><small>${e(project.title)}</small><h1>${project.domain==='public-policy'?'AI 정책 심층 분석':'AI 심층 분석'}</h1><p>${e(project.objective||'프로젝트 설정에서 분석 목표를 입력하세요.')}</p></div><div class="deep-actions"><button class="btn" data-action="project-execution">AI 분석 계획 생성</button><button class="btn primary" data-action="deep-generate" ${busy||!ready?'disabled':''}>${busy?'분석 중…':'AI 심층 분석 실행'}</button><button class="btn" data-action="deep-jump" data-key="history">분석 이력</button></div></header>
    ${error?`<p role="alert" class="error">${e(error)}</p>`:''}<div class="deep-metrics">${[['연결 데이터',sources.length],['결합 기준 확인',confirmed.length],['저장된 분석 결과',results.length],['추가 확보·검증',unmet.length+(deep.requests?.length||0)],['최근 분석',lastDate?new Date(lastDate).toLocaleString('ko-KR'):'없음']].map(([k,v])=>`<div><small>${k}</small><strong>${e(v)}</strong></div>`).join('')}</div>
    <nav class="deep-process">${deepStages.map((s,i)=>`<button data-action="deep-jump" data-key="${i}"><small>0${i+1} · ${reviewed(i)?'검토 완료':busy&&i===2?'분석 중':statuses[i]}</small>${s}</button>`).join('')}</nav>
    <div class="deep-overview">${graph}
    <section class="deep-section deep-insights"><h2>AI 분석 인사이트</h2><p>${e(deep.insight||'목표와 연결 자료를 검토해 문제 후보와 검증 방법을 제안합니다.')}</p>${!ready?'<p class="deep-empty">Claude 연결이 필요합니다.</p>':''}
    ${(deep.hypotheses||[]).slice(-2).map(h=>`<p><b>원인 가설</b> · ${e(h.title)}</p>`).join('')}${(deep.alternatives||[]).slice(-2).map(a=>`<p><b>검토 대안</b> · ${e(a.title)}</p>`).join('')}
    ${(deep.requests||[]).map(q=>detail(q.title,`<p>${e(q.description)} · ${e(q.validation)}</p>${actions(`<button class="btn" data-action="deep-search" data-key="${e(q.title)}">공식 데이터 검색</button>`)}`)).join('')}</section></div>
    ${preview?`<section class="deep-section"><h2>계산 결과 · ${e(preview.title)}</h2><p>${stale(preview)?'원본 변경 · 재분석 필요':e((preview.provenance||[]).map(p=>p.name+' v'+p.version).join(' · '))}</p>${workTable(preview.rows[0],preview.rows.slice(1,5).map(row=>row.map(formatted)))}</section>`:''}
    ${budget?`<section class="deep-section"><h2>사업별 예산 요구와 배정</h2><p>${budget.sample?'시연 예산':'프로젝트 예산'} · 원</p>${workTable(['사업','요구액','배정액'],budget.lines.map(r=>[e(r.name),formatted(r.request),formatted(r.amount)]))}</section>`:''}
    ${stage(0,(sourceList||'<p>연결한 자료가 없습니다.</p>')+unmet.map(n=>detail(n.name,e([n.reason,n.analysis,n.region,n.period].filter(Boolean).join(' · ')))).join(''),link('data'))}
    ${stage(1,`<div class="deep-evidence-grid"><div><h3>결합 근거</h3>${relationRows||'<p class="deep-empty">확인된 결합 후보가 없습니다. 대용량 자료는 실행 계획에서 결합 키를 검사할 수 있습니다.</p>'}</div>
      <div><h3>계산 결과와 원본</h3>${resultView||'<p class="deep-empty">저장된 계산 결과가 없습니다.</p>'}${planSummary}
      ${actions(...menu.filter(m=>compatibleAnalysesForMenu.has(m.id)).map(m=>link(m.id)))}</div></div>`)}
    ${stage(2,`<p>${e(project.reviewConfig?.problemDraft?.goal||project.objective)}</p>`+(causeTree?`<ul class="deep-cause-tree">${causeTree}</ul>`:'')+records('hypotheses'))}
    ${stage(3,((deep.alternatives||[]).length?workTable(['대안','실행 방법','효과 검증','근거'],deep.alternatives.map(a=>[e(a.title),e(a.method),e(a.validation),refNames(a)])):'')+records('alternatives'),link('decision'))}
    ${stage(4,(evidence.filter(r=>r.metrics).map(r=>detail(r.title,(r.metrics||[]).map(m=>e(m.label)+' '+e(m.value)+' '+e(m.unit)).join(' · '))).join('')||'<p>저장된 시뮬레이션 근거가 없습니다.</p>'),...['simulation','programs','allocation','scenarios','optimization'].map(link))}
    <div class="deep-support">
    <section class="deep-section"><details class="deep-detail" open><summary><span>프로젝트 AI 분석관</span>${icon('chevron',16)}</summary><div class="deep-detail-body">${messages.slice(-4).map(m=>`<p><b>${m.role==='user'?'나':'AI'}</b> · ${e(m.text)}</p>`).join('')}<form class="form" id="deep-chat"><label>분석관에게 질문<textarea name="question" required maxlength="1000" placeholder="이 결과에서 더 검증할 원인은 무엇인가요?"></textarea></label>${actions('<button class="btn">질문 보내기</button>')}</form></div></details></section>
    <section class="deep-section" id="deep-stage-history" tabindex="-1"><h2>분석 이력</h2>${[...(deep.history||[]),...history.map(r=>({at:r.at,label:r.topic}))].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,30).map(r=>`<p>${e(r.label)} · ${e(new Date(r.at).toLocaleString('ko-KR'))}</p>`).join('')||'<p>저장된 검토 이력이 없습니다.</p>'}${actions('<button class="btn" data-action="project-docx">Word 보고서 받기</button>',link('reports'))}</section></div></div>`;
}
const compatibleAnalysesForMenu=new Set(['statistics','welfare','population','migration','projection','commerce','safety','accessibility','vacancy','finance','geography']);
