import {escapeHtml as e} from '../core/ui.js';
import {describeToolSource,projectToolSources,projectTools,validateProjectPlan} from './project-tools.js';

export const executionKey='analysis-execution-v5';
const executionTimeout=90000;
const catalogFor=sources=>projectToolSources(sources).slice(0,12).map(source=>{
  const {id,name,columns,rowCount,asOf}=describeToolSource(source);
  return {id,name:name.slice(0,100),columns:columns.slice(0,20),rowCount,asOf,sample:Boolean(source.sample)};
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
  let proposed;
  try {proposed=JSON.parse(data.answer.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));}
  catch { /* A malformed response can still offer project data inspection. */ }
  const scope={sources:sources.filter(source=>catalog.some(item=>item.id===source.id)),sections};
  const candidates=Array.isArray(proposed?.steps)?proposed.steps.slice(0,5):[];
  const ids=new Map(candidates.map((step,index)=>[step?.id,'s'+(index+1)]));
  const plan={purpose:typeof proposed?.purpose==='string'&&proposed.purpose.trim()?proposed.purpose.trim().slice(0,300):'연결 자료를 바탕으로 분석 조건을 확인합니다.',steps:[]};
  let skipped=Math.max(0,(proposed?.steps?.length||0)-candidates.length);
  for(const step of candidates) {
    if(typeof step?.id!=='string'||!step.id.trim()||candidates.filter(item=>item?.id===step.id).length>1) {skipped++;continue;}
    const dependencies=step.dependsOn??[];
    const args=step.tool==='create_chart'&&step.args?.from?{...step.args,from:ids.get(step.args.from)||step.args.from}:step.args;
    const candidate={id:ids.get(step.id),title:typeof step.title==='string'?step.title.trim().slice(0,100):step.title,
      tool:step.tool,args,dependsOn:Array.isArray(dependencies)?dependencies.map(id=>ids.get(id)||''):dependencies};
    const steps=[...plan.steps,candidate];
    try {validateProjectPlan({...plan,steps},scope);plan.steps=steps;}
    catch {skipped++;}
  }
  let notice='';
  if(!plan.steps.length) {
    plan.purpose='연결된 데이터 목록과 열을 확인해 분석에 필요한 자료를 점검합니다.';
    plan.steps=[{id:'s1',title:'연결 데이터와 열 확인',tool:'list_datasets',args:{},dependsOn:[]}];
    notice='AI 응답에서 실행할 수 있는 단계를 찾지 못해 기본 자료 점검 계획을 표시했습니다.';
  } else if(skipped) {
    plan.purpose='AI 제안 중 현재 프로젝트에서 검증된 단계입니다.';
    notice='검증되지 않은 '+skipped+'개 단계와 실행할 수 없는 후속 단계를 제외했습니다.';
  }
  return {plan,notice,model:data.model,usage:data.usage};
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
  let draft=question||saved?.question||project.objective;
  const stop=()=>controller?.abort();
  dialog.addEventListener('close',()=>{stop();onClose?.();},{once:true});
  function render(message='',failed=false) {
    const scrollTop=dialog.querySelector('.execution-body')?.scrollTop||0;
    const approved=record?.plan,states=record?.states||{};
    const proposal=approved?approved.steps.map(step=>{
      const result=states[step.id];
      const sourceNames=[step.args?.datasetId,step.args?.rightId].filter(Boolean).map(id=>context.sources.find(source=>source.id===id)?.name||id);
      return '<li class="execution-step"><input type="checkbox" id="execution-step-'+e(step.id)+'" name="step" value="'+e(step.id)+'" '+
        (!result||result.status!=='완료'?'checked':'')+'><div><label for="execution-step-'+e(step.id)+'">'+e(step.title)+'</label><p class="execution-step-meta"><span>'+e(projectTools[step.tool]?.label||step.tool)+
        '</span><span>'+e(result?.status||'승인 대기')+'</span>'+ (sourceNames.length?'<span>'+e(sourceNames.join(' + '))+'</span>':'')+'</p>'+
        (result?.error?'<p class="form-error">'+e(result.error)+'</p>':'')+(result?.data?.series?chartHtml(result.data.series):result?.data?
          '<details><summary>작업 결과와 근거</summary><pre class="storage-preview">'+e(JSON.stringify({result:result.data,provenance:result.provenance},null,2))+'</pre></details>':'')+'</div></li>';
    }).join(''):'';
    dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">프로젝트 AI 실행 계획</h2><button type="button" class="btn" data-execution-close>닫기</button></div>
      <form class="form" id="project-execution"><div class="execution-body">
      <label>분석 목표<textarea name="question" rows="2" maxlength="1000" required>${e(draft)}</textarea></label>
      <p role="${failed?'alert':'status'}" tabindex="-1" data-execution-status class="${failed?'form-error':'execution-status'}" ${message?'':'hidden'}>${controller?'<span class="execution-spinner" aria-hidden="true"></span>':''}${e(message)}</p>
      ${approved?`<h3>생성된 실행 계획</h3>${record.notice?`<p class="note">${e(record.notice)}</p>`:`<p>${e(approved.purpose)}</p>`}<ol class="execution-steps">${proposal}</ol>
        <details><summary>실행 조건 편집</summary><textarea name="edit" rows="8" maxlength="12000">${e(JSON.stringify(approved,null,2))}</textarea>
        <button type="submit" name="operation" value="edit" class="btn">수정 적용</button></details>`:'<p class="note">AI는 연결 자료의 열 정보를 바탕으로 계획을 제안합니다.</p>'}
      </div><div class="execution-footer"><div class="execution-actions">
        <button type="submit" name="operation" value="plan" class="btn ${approved?'':'primary'}">${approved?'새 AI 계획 받기':'AI 계획 받기'}</button>
        <button type="button" class="btn" data-execution-cancel ${controller?'':'hidden'}>진행 취소</button>
      </div>${approved?`<div class="execution-actions">
        ${applySteps?'<button type="submit" name="operation" value="workflow" class="btn">업무 단계로 추가</button>':''}
        <button type="submit" name="operation" value="run" class="btn primary">선택 단계 승인 및 실행</button>
      </div>`:''}</div></form>`;
    const form=dialog.querySelector('form');
    form.querySelector('.execution-body').scrollTop=scrollTop;
    if(controller) for(const field of form.elements) field.disabled=!field.hasAttribute('data-execution-cancel');
    dialog.querySelector('[data-execution-close]').onclick=()=>dialog.close();
    dialog.querySelector('[data-execution-cancel]').onclick=stop;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(controller) return;
      const input=new FormData(form),op=event.submitter?.value||'plan';
      const query=String(input.get('question')).trim();
      draft=query;
      if(!context.stillAllowed()) {render('연결 자료 또는 프로젝트 설정이 바뀌었습니다. 이 창을 닫고 AI 실행 계획을 다시 열어 주세요.',true);return;}
      if(!query) {render('분석 목표를 입력해 주세요.',true);return;}
      let error='';
      let message='';
      try {
        if(op==='workflow') {
          applySteps(record.plan);
          message='사용자 승인으로 계획을 업무 단계에 추가했습니다.';return;
        }
        if(op==='edit') {
          const plan=JSON.parse(input.get('edit'));
          validateProjectPlan(plan,context);
          record={...record,runId:crypto.randomUUID(),plan,notice:'',states:{}};
          save(record);message='수정한 계획을 검증했습니다. 실행할 단계를 선택하세요.';return;
        }
        controller=new AbortController();
        if(op==='plan') {
          render('실행 계획 작성 중');
          const plan=await proposeProjectPlan(query,{...context,project,signal:controller.signal,onUsage:registerUsage});
          if(controller.signal.aborted) throw new Error('작업을 취소했습니다.');
          if(!context.stillAllowed()) throw new Error('연결 자료가 바뀌었습니다. 이 창을 닫고 AI 실행 계획을 다시 열어 주세요.');
          record={runId:crypto.randomUUID(),question:query,plan:plan.plan,notice:plan.notice,model:plan.model,usage:plan.usage,states:{}};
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
          message=controller.signal.aborted?'작업을 취소했습니다.':'단계별 실행 상태와 결과를 확인하세요.';
        }
      } catch(failure) {
        error=controller?.signal.aborted?'작업을 취소했습니다.':failure.name==='TimeoutError'?'계획 생성 시간이 초과되었습니다. 다시 시도해 주세요.':failure.message;
      } finally {
        controller=null;
        if(dialog.open) {
          render(error||message,Boolean(error));
          if(error||message) dialog.querySelector('[data-execution-status]').focus({preventScroll:true});
        }
      }
    };
  }
  render();
  if(!dialog.open) dialog.showModal();
}
