import {escapeHtml as e} from '../core/ui.js';
import {describeToolSource,projectToolSources,projectTools,validateProjectPlan} from './project-tools.js';

export const executionKey='analysis-execution-v5';
const executionTimeout=90000;
const catalogFor=sources=>projectToolSources(sources).slice(0,12).map(source=>{
  const {id,name,columns,rowCount,asOf}=describeToolSource(source);
  return {id,name:name.slice(0,100),columns:columns.slice(0,20),rowCount,asOf};
});

export async function proposeProjectPlan(question,{sources,sections,project,signal,fetcher=fetch,onUsage}) {
  const catalog=catalogFor(sources);
  while(JSON.stringify(catalog).length>8500) catalog.pop();
  const response=await fetcher('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},
    signal:signal?AbortSignal.any([signal,AbortSignal.timeout(28000)]):AbortSignal.timeout(28000),body:JSON.stringify({question,context:{projectPlanning:{
      datasets:catalog,sections,objective:String(project.objective||'').slice(0,400),instructions:String(project.instructions||'').slice(0,400)
    }}})});
  const data=await response.json();
  if(data.usage) onUsage?.(data.usage);
  if(!response.ok||!data.answer) throw new Error(data.error||'AI 실행 계획을 받지 못했습니다.');
  let plan;
  try {plan=JSON.parse(data.answer.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));}
  catch {throw new Error('AI 실행 계획 형식을 확인할 수 없습니다. 질문을 나누어 다시 시도하세요.');}
  validateProjectPlan(plan,{sources:sources.filter(source=>catalog.some(item=>item.id===source.id)),sections});
  return {plan,model:data.model,usage:data.usage};
}

export async function executeProjectPlan(plan,selected,context,{signal,previous={},onUpdate=()=>{}}={}) {
  const validated=validateProjectPlan(plan,context);
  const selection=new Set(selected),states=structuredClone(previous);
  if(!selection.size||[...selection].some(id=>!validated.steps.some(step=>step.id===id))) throw new Error('실행할 단계를 선택하세요.');
  const control={signal:signal?AbortSignal.any([signal,AbortSignal.timeout(executionTimeout)]):AbortSignal.timeout(executionTimeout)};
  const now=()=>new Date().toISOString();
  const put=(id,value)=>{states[id]=value;onUpdate(structuredClone(states));};
  const assertAllowed=()=>{
    control.signal.throwIfAborted();
    if(!context.stillAllowed()) throw new Error('프로젝트 또는 데이터 범위가 변경되었습니다.');
  };
  const contextForStep={...context,control,results:states,get:id=>{
    const source=context.sources.find(item=>item.id===id);
    if(!source) throw new Error('프로젝트에 연결되지 않은 데이터입니다.');
    return source;
  }};
  for(const step of validated.steps) {
    if(!selection.has(step.id)) continue;
    if(control.signal.aborted||!context.stillAllowed()) {put(step.id,{status:'취소',at:now()});break;}
    if(step.dependsOn.some(id=>states[id]?.status!=='완료')) {
      put(step.id,{status:'대기',error:'선행 단계가 완료되어야 합니다.',at:now()});continue;
    }
    put(step.id,{status:'실행 중',at:now()});
    try {
      assertAllowed();
      const data=await projectTools[step.tool].execute(step,contextForStep);
      assertAllowed();
      const provenance=step.options.from?states[step.options.from]?.provenance||[]:
        [step.datasetId,step.options.rightId].filter(Boolean).map(id=>describeToolSource(contextForStep.get(id)));
      put(step.id,{status:'완료',data,provenance,at:now()});
    } catch(error) {
      const cancelled=control.signal.aborted||!context.stillAllowed();
      put(step.id,{status:cancelled?'취소':'실패',error:cancelled?'실행 중단 또는 실행 시간 한도 도달':error.message,at:now()});
      if(cancelled) break;
    }
  }
  return states;
}

export function chartHtml(series) {
  const max=Math.max(1,...series.map(item=>Math.abs(item.value)));
  return '<ul class="execution-chart">'+series.map(item=>'<li><span>'+e(item.label)+'</span><meter max="'+max+
    '" value="'+Math.abs(item.value)+'" aria-label="'+e(item.label)+'"></meter><strong>'+e(item.value.toLocaleString('ko-KR'))+'</strong></li>').join('')+'</ul>';
}

export function openExecutionDialog(dialog,{question='',context,project,saved,save,registerUsage,applySteps,onClose}) {
  let record=saved||null,controller=null;
  const stop=()=>controller?.abort();
  dialog.addEventListener('close',()=>{stop();onClose?.();},{once:true});
  function render(message='') {
    const approved=record?.plan,states=record?.states||{};
    const proposal=approved?approved.steps.map(step=>{
      const result=states[step.id];
      return '<article class="workflow-node"><div><label><input type="checkbox" name="step" value="'+e(step.id)+'" '+
        (!result||result.status!=='완료'?'checked':'')+'> '+e(step.title)+'</label><p>'+e(projectTools[step.tool]?.label||step.tool)+
        ' · '+e(result?.status||'승인 대기')+'</p><small>'+e([step.args?.datasetId,step.args?.rightId].filter(Boolean)
          .map(id=>context.sources.find(source=>source.id===id)?.name||id).join(' + '))+'</small>'+
        (result?.error?'<p class="form-error">'+e(result.error)+'</p>':'')+(result?.data?.series?chartHtml(result.data.series):result?.data?
          '<details><summary>작업 결과와 근거</summary><pre class="storage-preview">'+e(JSON.stringify({result:result.data,provenance:result.provenance},null,2))+'</pre></details>':'')+'</div></article>';
    }).join(''):'';
    dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">프로젝트 AI 실행 계획</h2><button type="button" class="btn" data-execution-close>닫기</button></div>
      <form class="form" id="project-execution"><label>분석 목표<textarea name="question" maxlength="1000" required>${e(record?.question||question||project.objective)}</textarea></label>
      <div class="form-actions"><button type="submit" name="operation" value="plan" class="btn">${approved?'새 AI 계획 받기':'AI 계획 받기'}</button>
      <button type="button" class="btn" data-execution-cancel ${controller?'':'disabled'}>진행 취소</button></div>
      <p class="note">AI 계획은 스키마만 사용합니다. 승인한 작업은 읽기 전용이며 결과 이력은 이 프로젝트에 저장됩니다. 계획당 AI 호출 1회, 로컬 실행 최대 90초입니다.</p>
      <p role="status" data-execution-status>${e(message)}</p>
      ${approved?`<h3>${e(approved.purpose)}</h3>${proposal}
        <details><summary>실행 조건 편집</summary><textarea name="edit" rows="8" maxlength="12000">${e(JSON.stringify(approved,null,2))}</textarea>
        <button type="submit" name="operation" value="edit" class="btn">수정 적용</button></details>
        <div class="form-actions"><button type="submit" name="operation" value="run" class="btn primary">선택 단계 승인 및 실행</button>
        ${applySteps?'<button type="submit" name="operation" value="workflow" class="btn">계획을 업무 단계로 추가</button>':''}</div>`:''}</form>`;
    const form=dialog.querySelector('form');
    if(controller) for(const field of form.elements) field.disabled=!field.hasAttribute('data-execution-cancel');
    dialog.querySelector('[data-execution-close]').onclick=()=>dialog.close();
    dialog.querySelector('[data-execution-cancel]').onclick=stop;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(controller||!context.stillAllowed()) return;
      const input=new FormData(form),op=event.submitter?.value||'plan';
      const query=String(input.get('question')).trim();
      let error='';
      try {
        if(op==='workflow') {
          applySteps(record.plan);
          render('사용자 승인으로 계획을 업무 단계에 추가했습니다.');return;
        }
        if(op==='edit') {
          const plan=JSON.parse(input.get('edit'));
          validateProjectPlan(plan,context);
          record={...record,runId:crypto.randomUUID(),plan,states:{}};
          save(record);render('수정한 계획을 검증했습니다. 실행할 단계를 선택하세요.');return;
        }
        controller=new AbortController();
        if(op==='plan') {
          render('AI가 실행 계획을 작성하는 중입니다.');
          const plan=await proposeProjectPlan(query,{...context,project,signal:controller.signal,onUsage:registerUsage});
          if(!context.stillAllowed()||controller.signal.aborted) return;
          record={runId:crypto.randomUUID(),question:query,plan:plan.plan,model:plan.model,usage:plan.usage,states:{}};
          save(record);
        } else {
          const selection=input.getAll('step');
          render('승인한 단계를 실행합니다.');
          const states=await executeProjectPlan(record.plan,selection,context,{signal:controller.signal,previous:record.states,
            onUpdate:states=>{
              record={...record,states};
              if(context.stillAllowed()) save(record);
              if(dialog.open) render('승인한 단계를 실행합니다.');
            }});
          record={...record,states};if(context.stillAllowed()) save(record);
        }
      } catch(failure) {error=controller?.signal.aborted?'작업을 취소했습니다.':failure.message;}
      finally {controller=null;if(dialog.open) render(error);}
    };
  }
  render();
  if(!dialog.open) dialog.showModal();
}
