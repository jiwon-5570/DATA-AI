import {escapeHtml as e} from '../core/ui.js';
import {workCard as card,workTable} from '../projects/budget-views.js';
import {evaluateAlternatives,reportSections,reportTemplates,sensitivityEvaluation} from './studio-model.js';

const action=(name,command,id='')=>`<button type="button" class="btn" data-studio-action="${command}" data-key="${e(id)}">${e(name)}</button>`;
const workCard=(title,body,actions='')=>card(title,(actions?'<div class="form-actions">'+actions+'</div>':'')+body);
const field=(label,name,value='',attrs='')=>`<label>${label}<input name="${name}" value="${e(value)}" ${attrs}></label>`;
const area=(label,name,value='',max=1500)=>`<label>${label}<textarea name="${name}" maxlength="${max}" rows="3">${e(value)}</textarea></label>`;
const options=(items,value)=>items.map(([id,label])=>`<option value="${e(id)}" ${id===value?'selected':''}>${e(label)}</option>`).join('');
const select=(label,name,items,value)=>`<label>${label}<select name="${name}">${options(items,value)}</select></label>`;
const form=(id,body,label,key='')=>`<form id="${id}" data-key="${e(key)}" class="form work-form">${body}<div class="form-actions"><button class="btn primary">${label}</button></div></form>`;
const pct=value=>value==null?'평가 불가':Number(value).toLocaleString('ko-KR',{maximumFractionDigits:2});
const directions=[['benefit','높을수록 좋음'],['cost','낮을수록 좋음'],['target','목표값에 가까울수록 좋음']];

function ranking(result,criteria) {
  if(result.error) return `<p class="note">${e(result.error)}</p>`;
  if(!result.rows.length) return '<p class="note">비교할 대안을 등록하세요.</p>';
  return workTable(['대안','종합점수',...criteria.map(item=>item.name+(item.unit?' ('+item.unit+')':'')),...(result.comparisonUnit?['비용 대비 효과 ('+result.comparisonUnit+')']:[])],
    result.rows.map(row=>[e(row.title),e(pct(row.score))+(row.score==null?'':` <meter aria-label="종합점수" min="0" max="100" value="${row.score}"></meter>`),
      ...row.values.map((value,index)=>value===null?'미입력':e(String(value))+(row.score===null?'':` <small>· 정규화 ${pct(100*row.normalized[index])}% · 기여 ${pct(row.contributions[index])}점</small>`)),
      ...(result.comparisonUnit?[row.efficiency==null?'—':pct(row.efficiency)]:[])]));
}

export function drawDecisionRadar(canvas,state) {
  if(!canvas) return;
  const {criteria,alternatives}=state,result=evaluateAlternatives(criteria,alternatives);
  const rows=result.rows.filter(row=>row.score!==null).slice(0,6),context=canvas.getContext('2d');
  if(!context||criteria.length<3||rows.length<2) return;
  const center=[canvas.width/2,canvas.height/2],radius=105,
    colors=['#185995','#11796b','#974791','#ad4c18','#424f8a','#536118'];
  function coordinates(index,ratio) {
    const angle=Math.PI*2*index/criteria.length-Math.PI/2;
    return [center[0]+Math.cos(angle)*radius*ratio,center[1]+Math.sin(angle)*radius*ratio];
  }
  function polygon(values) {
    context.beginPath();
    values.forEach((value,index)=>{
      const [x,y]=coordinates(index,value);
      if(index===0) context.moveTo(x,y);else context.lineTo(x,y);
    });
    context.closePath();
  }
  context.strokeStyle='#9aafc3';
  for(const value of [0.25,0.5,0.75,1]) {polygon(criteria.map(()=>value));context.stroke();}
  context.font='12px sans-serif';
  context.fillStyle='#102d48';
  criteria.forEach((criterion,index)=>{
    const [x,y]=coordinates(index,1),[labelX,labelY]=coordinates(index,1.17);
    context.beginPath();context.moveTo(...center);context.lineTo(x,y);context.stroke();
    context.textAlign=Math.abs(labelX-center[0])<5?'center':labelX>center[0]?'left':'right';
    context.fillText(criterion.name.slice(0,14),labelX,labelY+4,105);
  });
  rows.forEach((row,index)=>{
    polygon(row.normalized);context.strokeStyle=colors[index];context.lineWidth=2;
    context.fillStyle=colors[index]+'20';context.fill();context.stroke();
  });
}

export function decisionView(state,{project,editing,simulations,evidence,sensitivity,stale,aiReady}) {
  const {criteria,alternatives,history}=state,criterion=criteria.find(item=>item.id===editing?.id&&editing.type==='criterion');
  const current=editing?.type==='alternative'?alternatives.find(item=>item.id===editing.id)||{}:null;
  const result=evaluateAlternatives(criteria,alternatives);
  const radar=criteria.length>=3&&result.eligible>=2?`<figure class="studio-radar"><canvas id="decision-radar" width="480" height="275" aria-label="평가 기준별 정규화 레이더 차트"></canvas>
    <figcaption>레이더 차트 · 종합점수 순으로 최대 6개 완성 대안</figcaption><ol class="studio-radar-key">${result.rows.filter(item=>item.score!==null).slice(0,6).map(item=>`<li>${e(item.title)}</li>`).join('')}</ol></figure>`:'';
  const configured=criteria.length?workTable(['기준','단위','방향','가중치','작업'],criteria.map(item=>[e(item.name),e(item.unit),e(directions.find(([id])=>id===item.direction)?.[1]||'')+(item.target==null?'':' · '+e(item.target)),e(item.weight)+'%',
    action('수정','criterion-edit',item.id)+action('삭제','criterion-delete',item.id)])):'<p class="note">비용, 효과 등 프로젝트에 맞는 비교 기준을 추가하세요.</p>';
  const criteriaForm=editing?.type==='criterion'?form('studio-criterion',`<div class="work-fields">
    ${field('기준명','name',criterion?.name,'required maxlength="80"')}${field('단위','unit',criterion?.unit,'maxlength="40"')}
    ${select('평가 방향','direction',directions,criterion?.direction)}${field('목표값','target',criterion?.target,'type="number" step="any"')}
    ${field('가중치 (%)','weight',criterion?.weight,'type="number" step="any" min="0" max="100" required')}
    ${select('비용 대비 효과에 사용','kind',[['','미사용'],['cost','비용'],['effect','효과']],criterion?.kind)}</div>`,'기준 저장',criterion?.id):'';
  const draftForm=current?form('studio-alternative',`${field('대안 이름','title',current.title,'required maxlength="100"')}
    ${area('해결안 설명','description',current.description)}<div class="work-fields">${area('가정','assumptions',current.assumptions,800)}
    ${area('제약','constraints',current.constraints,800)}${area('위험','risks',current.risks,800)}
    ${select('사용자 검토','validationStatus',[['draft','검토 전'],['reviewed','검토 완료']],current.validationStatus)}
    ${select('저장된 시뮬레이션','simulation',[['','선택'],...simulations.map(ref=>[ref.id,ref.title])],current.simulationRefs?.[0]?.id)}</div>
    ${evidence.length?`<fieldset><legend>근거 연결</legend>${evidence.map(ref=>`<label><input type="checkbox" name="evidence" value="${e(ref.id)}" ${current.evidenceRefs?.some(item=>item.id===ref.id)?'checked':''}> ${e(ref.title)}</label>`).join('')}</fieldset>`:''}
    <div class="work-fields">${criteria.map(item=>{
      const metrics=new Map(simulations.flatMap(ref=>ref.metrics||[]).filter(metric=>metric.unit===item.unit).map(metric=>[metric.id,metric.label]));
      return `<div>${field(e(item.name)+(item.unit?' ('+e(item.unit)+')':''),'value-'+item.id,current.values?.[item.id]?.value,'type="number" step="any"')}
      ${field('수치 출처·계산 방법','source-'+item.id,current.values?.[item.id]?.source,'maxlength="300"')}
      ${metrics.size?select('시뮬레이션 값 사용','metric-'+item.id,[['','직접 입력'],...metrics],current.values?.[item.id]?.metricId):''}</div>`;
    }).join('')}</div>`,'대안 저장',current.id):'';
  const alternativesList=alternatives.map(item=>`<article class="workflow-node"><div><h3>${e(item.title)}</h3><p>${e(item.description)}</p>
    <p class="note">${item.validationStatus==='reviewed'?'사용자 검토 완료':'검토 전'}${stale(item)?' · 연결 근거 갱신 필요':''}</p>
    ${[['가정',item.assumptions],['제약',item.constraints],['위험',item.risks]].filter(([,value])=>value).map(([label,value])=>`<p><strong>${label}</strong> · ${e(value)}</p>`).join('')}
    ${[...item.evidenceRefs,...item.simulationRefs].map(ref=>`<details><summary>${e(ref.title)}</summary>${(ref.lines||[]).map(line=>`<p>${e(line)}</p>`).join('')}
      ${ref.rows?.length?workTable(ref.rows[0],ref.rows.slice(1,6).map(row=>row.map(e))):''}</details>`).join('')}
    <div class="form-actions">${action('수정','alternative-edit',item.id)}${action('삭제','alternative-delete',item.id)}</div></div></article>`).join('');
  const adjusted=sensitivity?sensitivityEvaluation(criteria,alternatives,sensitivity.id,sensitivity.weight):null;
  const choose=result.eligible>=2?form('studio-select',`<div class="work-fields">${select('선정할 대안','alternative',result.rows.filter(row=>row.score!==null).map(row=>[row.id,row.title]))}${area('선정 이유','reason','',1200)}</div>`,'최종 대안 및 평가 버전 저장'):'';
  return workCard('프로젝트 목표',`<p>${e(project.objective||'프로젝트 설정에서 목표를 입력하세요.')}</p>`+(aiReady?action('AI에 해결안·평가 기준 질문','decision-ai'):''))+
    workCard('평가 기준',configured+criteriaForm,action('기준 추가','criterion-edit'))+
    workCard('해결안',(alternativesList?`<div class="workflow-board">${alternativesList}</div>`:'')+draftForm,action('대안 추가','alternative-edit'))+
    workCard('대안 비교',`<p class="note">완성된 대안을 기준으로 최소·최대 정규화 후 가중합을 계산합니다. 모두 같은 값이면 해당 기준은 모두 100%입니다.</p>`+
      ranking(result,criteria)+radar+(criteria.length>1&&!result.error?form('studio-sensitivity',`<div class="work-fields">${select('바꿔 볼 기준','criterion',criteria.map(item=>[item.id,item.name]),sensitivity?.id)}${field('변경 가중치 (%)','weight',sensitivity?.weight,'type="number" step="any" required min="0" max="100"')}</div>`,'민감도 비교'):'')+
      (adjusted?`<h3>가중치 변경 결과</h3><p class="note">다른 기준의 가중치를 기존 비율에 따라 재배분했습니다.</p>`+ranking(adjusted,criteria):'')+choose)+
    workCard('선정 이력',history.length?history.toReversed().map(snapshot=>`<details><summary>${e(snapshot.alternatives.find(item=>item.id===snapshot.selected)?.title)} · ${e(snapshot.at)}${snapshot.alternatives.some(stale)?' · 근거 갱신 필요':''}</summary>
      <p>${e(snapshot.reason)}</p><p>${snapshot.criteria.map(item=>e(item.name)+' '+e(item.weight)+'%').join(' · ')}</p>${ranking(snapshot,snapshot.criteria)}</details>`).join(''):'<p class="note">최종 선정 기록이 없습니다.</p>');
}

function reportPreview(report,stale) {
  if(!report.sections.length) return '';
  return `<div class="workflow-board">${report.sections.map(section=>`<article class="workflow-node"><div><h3>${e(section.title)}</h3>
    ${section.evidence.some(stale)?'<p class="form-error">연결 근거 갱신 필요 · 저장 시점의 값 표시</p>':''}
    ${reportSections({sections:[section]}).map((entry,index)=>(index?`<h4>${e(entry.heading)}</h4>`:'')+entry.lines.map(line=>`<p>${e(line)}</p>`).join('')+
      (entry.rows?.length?workTable(entry.rows[0],entry.rows.slice(1).map(row=>row.map(e))):'')).join('')}</div></article>`).join('')}</div>`;
}

export function reportStudioView(reports,{selected,editing,evidence,stale,canDrive,aiReady}) {
  const report=reports.find(item=>item.id===selected)||reports.at(-1),section=report?.sections.find(item=>item.id===editing);
  const create=form('studio-report-new',`<div class="work-fields">${field('보고서 제목','title','','required maxlength="120"')}${select('유형','type',Object.entries(reportTemplates).map(([id,[label]])=>[id,label]))}</div>`,'보고서 만들기');
  const list=reports.length?'<div class="form-actions">'+reports.map(item=>action(item.title,'report-open',item.id)).join('')+'</div>':'';
  if(!report) return workCard('새 보고서',create);
  const edit=form('studio-report-title',`<div class="work-fields">${field('제목','title',report.title,'required maxlength="120"')}${field('부제','subtitle',report.subtitle,'maxlength="120"')}</div>`,'제목 저장',report.id);
  const outline=report.sections.map(item=>`<li><strong>${e(item.title)}</strong> ${action('편집','report-section',item.id)}${action('위로','report-up',item.id)}${action('아래로','report-down',item.id)}${action('삭제','report-delete',item.id)}</li>`).join('');
  const available=[...evidence,...(section?.evidence||[]).filter(ref=>!evidence.some(item=>item.id===ref.id))];
  const sectionEdit=section?form('studio-report-section',`${field('섹션 제목','title',section.title,'required maxlength="120"')}
    ${area('본문','body',section.body,12000)}${area('출처 및 참고자료','references',section.references,2500)}
    ${available.length?`<fieldset><legend>이 섹션에 삽입할 저장 결과</legend>${available.map(ref=>`<label><input type="checkbox" name="evidence" value="${e(ref.id)}" ${section.evidence.some(item=>item.id===ref.id)?'checked':''}> ${e(ref.title)}${stale(ref)?' · 갱신 필요':''}</label>`).join('')}</fieldset>`:''}
    <label><input type="checkbox" name="refresh"> 최신 저장 결과로 선택한 근거 갱신</label>`,'섹션 저장',section.id):'';
  return workCard('보고서 목록',list+create)+workCard(e(report.title),edit+`<ol class="studio-outline">${outline}</ol>`+sectionEdit,
    action('섹션 추가','report-add')+(section&&aiReady?action('AI에 본문 초안 질문','report-ai',section.id)+action('최근 AI 답변 가져오기','report-ai-copy',section.id):''))+
    workCard('미리보기',report.subtitle?`<p>${e(report.subtitle)}</p>`+reportPreview(report,stale):reportPreview(report,stale),
      action('현재 구성 버전 저장','report-version'))+
    workCard('저장된 버전',report.versions.length?report.versions.toReversed().map(version=>`<details><summary>버전 ${version.version} · ${e(version.at)}</summary>
      <p>${e(version.title)}</p><div class="form-actions">${action('Word 다운로드','report-word',version.version)}${canDrive?action('Google Drive 저장','report-drive',version.version):''}</div>
      ${reportPreview(version,stale)}</details>`).join(''):'<p class="note">현재 구성을 버전으로 저장하면 Word 파일을 내보낼 수 있습니다.</p>');
}
