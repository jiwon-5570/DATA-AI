import {escapeHtml as e} from '../core/ui.js';
import {tabularLimit} from './tabular-engine.js';

export const supportsAnalysis=name=>/\.(csv|tsv|xlsx)$/i.test(name);
const xlsx=input=>/\.xlsx$/i.test(input?.name||'');
const table=(columns,rows)=>'<div class="table-wrap"><table><thead><tr>'+columns.map(value=>'<th>'+e(value)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(value=>'<td>'+e(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const select=(name,label,columns,attrs='')=>'<label>'+label+'<select name="'+name+'" '+attrs+'><option value="">선택</option>'+columns.map(value=>'<option>'+e(value)+'</option>').join('')+'</select></label>';
const settingsHtml=side=>`<div class="form-grid" data-analysis-settings="${side}" hidden>
  <label data-analysis-encoding>문자 인코딩<select name="${side}Encoding"><option value="utf-8">UTF-8</option><option value="euc-kr">CP949</option></select></label>
  <label data-analysis-excel>워크시트<select name="${side}Sheet"></select></label>
  <label data-analysis-excel>셀 범위<input name="${side}Range" placeholder="A1:D500" maxlength="24"></label>
  <label data-analysis-excel>헤더 행<input name="${side}Header" type="number" min="1" max="1048576" placeholder="범위의 첫 행"></label>
  <button class="btn" type="button" data-analysis-inspect="${side}">열 확인</button></div>`;

export function openTabularDialog(dialog,{input,contextValid,save}) {
  const files={left:input||null,right:null},descriptions={left:null,right:null};
  let worker=null,runSequence=0,result=null,execution=null;
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">CSV·Excel 분석</h2><button type="button" class="btn" data-analysis-close>닫기</button></div>
  <form class="form" id="tabular-analysis-form">
    ${input?`<p>${e(input.name)} · Drive 원본</p>`:'<label>분석 파일<input type="file" name="left" accept=".csv,.tsv,.xlsx" required></label>'}
    ${settingsHtml('left')}
    <details><summary>다른 파일 결합</summary><label>결합 파일<input type="file" name="right" accept=".csv,.tsv,.xlsx"></label>${settingsHtml('right')}<div data-analysis-join></div></details>
    <div data-analysis-columns></div>
    <div class="form-actions"><button class="btn primary" data-analysis-run disabled>분석 실행</button><button class="btn" type="button" data-analysis-cancel disabled>작업 취소</button></div>
    <progress data-analysis-progress max="100" value="0" hidden></progress><p role="status" data-analysis-status></p>
    <div data-analysis-result></div>
  </form>`;
  const form=dialog.querySelector('form'),$=selector=>form.querySelector(selector);
  const status=$('[data-analysis-status]'),meter=$('[data-analysis-progress]'),run=$('[data-analysis-run]'),cancel=$('[data-analysis-cancel]');
  const output=$('[data-analysis-result]');
  const settings=side=>({sheet:form.elements[side+'Sheet'].value,range:form.elements[side+'Range'].value,
    header:Number(form.elements[side+'Header'].value),encoding:form.elements[side+'Encoding'].value});
  const ready=()=>Boolean(descriptions.left&&(!files.right||descriptions.right));
  const stop=()=>{
    runSequence++;worker?.terminate();worker=null;meter.hidden=true;cancel.disabled=true;run.disabled=!ready();
  };
  const request=(data,done)=>{
    if(!contextValid()) {dialog.close();return;}
    stop();
    const sequence=runSequence;
    try {worker=new Worker('/analysis/tabular-worker.js',{type:'module'});}
    catch {status.textContent='이 브라우저에서 분석 작업을 시작할 수 없습니다.';return;}
    meter.value=0;meter.hidden=false;run.disabled=true;cancel.disabled=false;
    status.textContent='파일 읽는 중…';
    const finish=message=>{
      if(sequence!==runSequence||!dialog.open) return;
      stop();
      if(!contextValid()){dialog.close();return;}
      if(message.error) {status.textContent=message.error;return;}
      status.textContent='';
      done(message.result);
    };
    worker.onmessage=({data:message})=>{
      if(sequence!==runSequence) return;
      if(message.progress!==undefined){meter.value=message.progress;status.textContent=message.phase+' '+message.progress+'%';}
      else finish(message);
    };
    worker.onerror=()=>finish({error:'분석 작업이 중단되었습니다. 선택 범위를 줄여 다시 시도하세요.'});
    worker.postMessage(data);
  };
  const invalidate=()=>{result=null;execution=null;output.replaceChildren();};
  function choices(side) {
    const description=descriptions[side];
    if(side==='left') {
      $('[data-analysis-columns]').innerHTML=description?`<label>미리보기 및 등록 열<select name="columns" multiple size="5">${description.columns.map((name,index)=>`<option value="${e(name)}" ${index<8?'selected':''}>${e(name)} · ${e(description.types[index])}</option>`).join('')}</select></label>
      <div class="form-grid">${select('filterColumn','필터 열',description.columns)}<label>조건<select name="operator"><option value="contains">포함</option><option value="eq">같음</option><option value="gte">이상</option><option value="lte">이하</option><option value="blank">결측</option></select></label><label>비교 값<input name="filterValue" maxlength="512"></label>
      ${select('group','그룹 열',description.columns)}${select('value','합계·평균 열',description.columns)}${select('duplicate','중복 확인 열',description.columns)}</div>`:'';
    }
    const columns=descriptions.left?.columns,right=descriptions.right?.columns;
    $('[data-analysis-join]').innerHTML=columns&&right?`<div class="form-grid">${select('leftKey','원본 결합 키',columns)}${select('rightKey','결합 파일 키',right)}
      <label>붙일 열<select name="rightColumns" multiple size="4">${right.map(name=>'<option>'+e(name)+'</option>').join('')}</select></label>
      <label>결합 방식<select name="joinType"><option value="left">원본 행 유지</option><option value="inner">일치 행만</option></select></label></div>`:'';
    run.disabled=!ready();
  }
  function inspect(side,initial=false) {
    if(!files[side]) return;
    const read=()=>{
      descriptions[side]=null;choices(side);invalidate();
      request({task:'inspect',left:files[side],settings:settings(side)},description=>{
        descriptions[side]=description;choices(side);
      });
    };
    if(initial&&xlsx(files[side])) request({task:'sheets',left:files[side],settings:settings(side)},({sheets})=>{
      form.elements[side+'Sheet'].innerHTML=sheets.map(name=>'<option>'+e(name)+'</option>').join('');
      read();
    });
    else read();
  }
  function setInput(side,source) {
    stop();invalidate();files[side]=source;descriptions[side]=null;choices(side);
    const controls=$('[data-analysis-settings="'+side+'"]');
    controls.hidden=!source;
    controls.querySelector('[data-analysis-encoding]').hidden=xlsx(source);
    controls.querySelectorAll('[data-analysis-excel]').forEach(item=>item.hidden=!xlsx(source));
    form.elements[side+'Sheet'].replaceChildren();form.elements[side+'Range'].value='';form.elements[side+'Header'].value='';
    if(!source) return;
    if(!supportsAnalysis(source.name)||!source.size||source.size>tabularLimit) {
      status.textContent='1바이트~100 MiB의 CSV, TSV 또는 XLSX를 선택하세요.';return;
    }
    inspect(side,true);
  }
  function show(data) {
    result=data;
    const pages=Math.max(1,Math.ceil(data.matched/data.pageSize));
    output.innerHTML=`<p>전체 ${data.total.toLocaleString()}행 · 결과 ${data.matched.toLocaleString()}행${execution.options.duplicate?' · 중복 '+data.duplicateCount.toLocaleString()+'건':''}${files.right?' · 결합 일치 '+data.joinMatches.toLocaleString()+'행':''}${data.numeric?' · 합계 '+data.sum.toLocaleString()+' · 평균 '+(data.sum/data.numeric).toLocaleString():''}</p>
      <p class="note">처리 시간 ${(data.durationMs/1000).toFixed(2)}초 · 결측값 ${data.columns.map((name,index)=>e(name)+' '+data.missing[index].toLocaleString()+'개').join(' · ')}</p>
      ${table(data.columns,data.rows.map(row=>data.columns.map(column=>row[column])))}
      ${data.previewTruncated?'<p class="note">선택한 열의 텍스트가 많아 이 페이지의 일부 행만 표시합니다.</p>':''}
      <div class="form-actions"><button type="button" class="btn" data-analysis-page="${data.page-1}" ${data.page<=1?'disabled':''}>이전</button> ${data.page} / ${pages} <button type="button" class="btn" data-analysis-page="${data.page+1}" ${data.page>=pages?'disabled':''}>다음</button>
      <button type="button" class="btn primary" data-analysis-save ${data.rows.length?'':'disabled'}>이 페이지를 등록</button></div>
      ${data.groups.length?`<details><summary>그룹 집계 ${data.groups.length}개</summary>${table(['그룹','행','합계','평균'],data.groups.slice(0,200).map(group=>[group.key,group.count,group.numeric?group.sum:'',group.numeric?group.sum/group.numeric:'']))}${data.groups.length>200?'<p>처음 200개 그룹을 표시합니다.</p>':''}</details>`:''}`;
  }
  const analyze=page=>request({...execution,task:'analyze',options:{...execution.options,page}},show);
  form.addEventListener('change',event=>{
    const field=event.target;
    if(field.type==='file') {
      const blob=field.files[0];
      setInput(field.name,blob?{blob,name:blob.name,size:blob.size,modified:blob.lastModified}:null);
    } else if(field.closest('[data-analysis-settings]')) {
      const side=field.closest('[data-analysis-settings]').dataset.analysisSettings;
      descriptions[side]=null;choices(side);stop();invalidate();
      status.textContent='열 확인을 눌러 변경한 범위를 읽어 주세요.';
    } else {stop();invalidate();}
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(worker||!ready()) return;
    const values=new FormData(form),get=key=>String(values.get(key)||'');
    if(files.right&&(!get('leftKey')||!get('rightKey'))) {status.textContent='두 파일의 결합 키를 선택하세요.';return;}
    const columns=values.getAll('columns');
    if(!columns.length){status.textContent='분석 열을 한 개 이상 선택하세요.';return;}
    execution={left:files.left,right:files.right,settings:settings('left'),rightSettings:settings('right'),
      options:{columns,filter:{column:get('filterColumn'),operator:get('operator'),value:get('filterValue')},
        group:get('group'),value:get('value'),duplicate:get('duplicate'),leftKey:get('leftKey'),rightKey:get('rightKey'),
        rightColumns:values.getAll('rightColumns'),innerJoin:get('joinType')==='inner'}};
    analyze(1);
  });
  const close=event=>{
    if(event.target.closest('[data-analysis-close]')) dialog.close();
  };
  dialog.addEventListener('click',close);
  dialog.addEventListener('close',()=>{stop();dialog.removeEventListener('click',close);},{once:true});
  form.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button) return;
    if(button.dataset.analysisInspect) inspect(button.dataset.analysisInspect);
    if(button.hasAttribute('data-analysis-cancel')) {stop();status.textContent='분석을 취소했습니다.';}
    if(button.dataset.analysisPage&&execution&&!worker) analyze(Number(button.dataset.analysisPage));
    if(button.hasAttribute('data-analysis-save')&&result&&execution&&!worker&&contextValid()) {
      button.disabled=true;
      try {await save(result,execution);}
      catch(error) {status.textContent=error.message;button.disabled=false;}
    }
  });
  if(!dialog.open) dialog.showModal();
  else dialog.querySelector('input[type=file]')?.focus();
  if(input) setInput('left',input);
}
