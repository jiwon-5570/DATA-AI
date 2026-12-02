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

export function openTabularDialog(dialog,{input,contextValid,save,datasets=[],resolveDataset,canMaterialize=false}) {
  const files={left:input||null,right:null},descriptions={left:null,right:null};
  let worker=null,runSequence=0,result=null,execution=null,saving=null;
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">CSV·Excel 분석</h2><button type="button" class="btn" data-analysis-close>닫기</button></div>
  <form class="form" id="tabular-analysis-form">
    ${input?`<p>${e(input.name)} · 선택한 원본</p>`:'<label>분석 파일<input type="file" name="left" accept=".csv,.tsv,.xlsx"></label>'}
    ${!input&&datasets.length?datasetPicker('left'):''}
    ${settingsHtml('left')}
    <details><summary>결합</summary><label>결합 파일<input type="file" name="right" accept=".csv,.tsv,.xlsx"></label>${datasets.length?datasetPicker('right'):''}${settingsHtml('right')}<div data-analysis-join></div></details>
    <div data-analysis-columns></div>
    <div class="form-actions"><button class="btn primary" data-analysis-run disabled>분석 실행</button><button class="btn" type="button" data-analysis-cancel disabled>작업 취소</button></div>
    <progress data-analysis-progress max="100" value="0" hidden></progress><p role="status" data-analysis-status></p>
    <div data-analysis-result></div>
  </form>`;
  function datasetPicker(side) {
    return `<label>등록 데이터셋<select data-analysis-dataset="${side}"><option value="">선택</option>${datasets.map(source=>`<option value="${e(source.id)}">${e(source.name)}</option>`).join('')}</select></label>`;
  }
  const form=dialog.querySelector('form'),$=selector=>form.querySelector(selector);
  const status=$('[data-analysis-status]'),meter=$('[data-analysis-progress]'),run=$('[data-analysis-run]'),cancel=$('[data-analysis-cancel]');
  const output=$('[data-analysis-result]');
  const settings=side=>({sheet:form.elements[side+'Sheet'].value,range:form.elements[side+'Range'].value,
    header:Number(form.elements[side+'Header'].value),encoding:form.elements[side+'Encoding'].value});
  const ready=()=>Boolean(descriptions.left&&(!files.right||descriptions.right));
  const commonKey=(left,right)=>left?.find(name=>right?.includes(name));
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
      if(message.progress!==undefined){meter.value=message.progress;status.textContent=message.phase+' '+message.progress+'%'+(message.processed?' · '+message.processed.toLocaleString()+'행 읽음':'');}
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
      ${select('group','그룹 열',description.columns)}${select('value','합계·평균 열',description.columns)}${select('duplicate','중복 확인 열',description.columns)}</div>
      <details><summary>전처리 설정</summary><div class="form-grid"><label><input name="trim" type="checkbox">문자열 앞뒤 공백 제거</label><label><input name="dropDuplicates" type="checkbox">중복 확인 열의 첫 행만 유지</label></div>
      <div class="form-grid">${select('transformColumn','변환할 열',description.columns)}<label>자료형<select name="transformType"><option value="">유지</option><option value="number">숫자</option><option value="text">텍스트</option><option value="date">날짜 YYYY-MM-DD</option></select></label><label>빈 값 채우기<input name="fill" maxlength="256"></label>
      <label>계산 열 이름<input name="calculatedName" maxlength="120"></label>${select('calculatedLeft','계산 왼쪽 열',description.columns)}${select('calculatedRight','계산 오른쪽 열',description.columns)}
      <label>계산 방식<select name="calculatedOp"><option value="add">더하기</option><option value="subtract">빼기</option><option value="multiply">곱하기</option><option value="divide">나누기</option></select></label></div>
      <div class="form-grid">${description.columns.map((name,index)=>`<label>${e(name)} 새 이름<input name="rename-${index}" maxlength="120" placeholder="${e(name)}"></label>`).join('')}</div></details>`:'';
    }
    const columns=descriptions.left?.columns,right=descriptions.right?.columns;
    $('[data-analysis-join]').innerHTML=columns&&right?`<div class="form-grid">${select('leftKey','원본 결합 키',columns)}${select('rightKey','결합 파일 키',right)}
      <label>붙일 열<select name="rightColumns" multiple size="4">${right.map(name=>'<option>'+e(name)+'</option>').join('')}</select></label>
      <label>결합 방식<select name="joinType"><option value="left">원본 행 유지</option><option value="inner">일치 행만</option></select></label>
      <label>키 비교<select name="keyMode"><option value="">앞뒤 공백 제거</option><option value="text">대소문자·공백·전각 표준화</option><option value="month">연월 (YYYY-MM) 일치</option></select></label>
      <label><input name="allowMany" type="checkbox">중복 키 결합 허용</label></div>`:'';
    const recommended=commonKey(columns,right);
    if(recommended) {form.elements.leftKey.value=recommended;form.elements.rightKey.value=recommended;}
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
    controls.hidden=!source||Boolean(source.datasetId);
    controls.querySelector('[data-analysis-encoding]').hidden=xlsx(source);
    controls.querySelectorAll('[data-analysis-excel]').forEach(item=>item.hidden=!xlsx(source));
    form.elements[side+'Sheet'].replaceChildren();form.elements[side+'Range'].value='';form.elements[side+'Header'].value='';
    if(!source) return;
    if(!source.datasetId&&(!supportsAnalysis(source.name)||!source.size||source.size>tabularLimit)) {
      status.textContent='1바이트~100 MiB의 CSV, TSV 또는 XLSX를 선택하세요.';return;
    }
    inspect(side,true);
  }
  function show(data) {
    result=data;
    const pages=Math.max(1,Math.ceil(data.matched/data.pageSize));
    output.innerHTML=`<p>전체 ${data.total.toLocaleString()}행 · 결과 ${data.matched.toLocaleString()}행${execution.options.duplicate?' · 중복 '+data.duplicateCount.toLocaleString()+'건':''}${files.right?' · 결합 일치 '+data.joinMatches.toLocaleString()+'행':''}${data.numeric?' · 합계 '+data.sum.toLocaleString()+' · 평균 '+(data.sum/data.numeric).toLocaleString():''}</p>
      <p class="note">처리 시간 ${(data.durationMs/1000).toFixed(2)}초 · 결측값 ${data.columns.map((name,index)=>e(name)+' '+data.missing[index].toLocaleString()+'개').join(' · ')}</p>
      <p class="note">미리보기 · 이 표의 행은 전체 분석 결과와 별도로 표시됩니다.</p>
      ${data.join?`<p class="note">결합 ${data.join.relationship} · 오른쪽 ${data.join.rightRows}행, 고유 키 ${data.join.rightKeys}개, 중복 ${data.join.rightDuplicateRows}행 · 왼쪽 일치율 ${data.join.matchRate==null?'—':(data.join.matchRate*100).toFixed(1)+'%'} · 불일치 ${data.join.leftUnmatched}행</p>`:''}
      ${table(data.columns,data.previewRows.map(row=>data.columns.map(column=>row[column])))}
      ${data.previewTruncated?'<p class="note">선택한 열의 텍스트가 많아 이 페이지의 일부 행만 표시합니다.</p>':''}
      <div class="form-actions"><button type="button" class="btn" data-analysis-page="${data.page-1}" ${data.page<=1?'disabled':''}>이전</button> ${data.page} / ${pages} <button type="button" class="btn" data-analysis-page="${data.page+1}" ${data.page>=pages?'disabled':''}>다음</button>
      </div><div class="form-actions"><button type="button" class="btn primary" data-analysis-save="virtual">전체 조건을 데이터셋으로 저장</button>
      <button type="button" class="btn" data-analysis-save="aggregate">집계만 저장</button>
      ${canMaterialize?'<button type="button" class="btn" data-analysis-save="materialized">전체 처리 결과를 Drive에 저장</button>':''}
      <button type="button" class="btn" data-analysis-save="sample" ${data.previewRows.length&&!data.previewTruncated?'':'disabled'}>이 페이지를 표본으로 저장</button></div>
      ${data.groups.length?`<details><summary>그룹 집계 ${data.groups.length}개</summary>${table(['그룹','행','합계','평균'],data.groups.slice(0,200).map(group=>[group.key,group.count,group.numeric?group.sum:'',group.numeric?group.sum/group.numeric:'']))}${data.groups.length>200?'<p>처음 200개 그룹을 표시합니다.</p>':''}</details>`:''}`;
  }
  const analyze=page=>request({...execution,task:'analyze',options:{...execution.options,page}},show);
  form.addEventListener('change',async event=>{
    const field=event.target;
    if(field.dataset.analysisDataset) {
      const side=field.dataset.analysisDataset,id=field.value;
      if(form.elements[side]) form.elements[side].value='';
      setInput(side,null);
      if(!id) return;
      try {
        const source=await resolveDataset(id);
        if(field.value===id&&dialog.open&&contextValid()) setInput(side,{...source,datasetId:id});
      } catch(error) {status.textContent=error.message;}
      return;
    }
    if(field.type==='file') {
      const registered=$('[data-analysis-dataset="'+field.name+'"]');
      if(registered) registered.value='';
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
    if(values.has('dropDuplicates')&&!get('duplicate')) {status.textContent='중복을 제거할 열을 선택하세요.';return;}
    const rename=Object.fromEntries(descriptions.left.columns.flatMap((name,index)=>{
      const replacement=get('rename-'+index).trim();
      return replacement?[[name,replacement]]:[];
    }));
    execution={left:files.left,right:files.right,settings:settings('left'),rightSettings:settings('right'),
      options:{columns,filter:{column:get('filterColumn'),operator:get('operator'),value:get('filterValue')},
        group:get('group'),value:get('value'),duplicate:get('duplicate'),leftKey:get('leftKey'),rightKey:get('rightKey'),
        rightColumns:values.getAll('rightColumns'),innerJoin:get('joinType')==='inner',allowMany:values.has('allowMany'),keyMode:get('keyMode'),
        trim:values.has('trim'),dropDuplicates:values.has('dropDuplicates'),...(Object.keys(rename).length?{rename}:{}),
        ...(get('transformColumn')?{transform:{column:get('transformColumn'),type:get('transformType'),fill:get('fill')}}:{}),
        ...(get('calculatedName').trim()?{calculated:{name:get('calculatedName').trim(),left:get('calculatedLeft'),right:get('calculatedRight'),operator:get('calculatedOp')}}:{})}};
    analyze(1);
  });
  const close=event=>{
    if(event.target.closest('[data-analysis-close]')) dialog.close();
  };
  dialog.addEventListener('click',close);
  dialog.addEventListener('close',()=>{saving?.abort();stop();dialog.removeEventListener('click',close);},{once:true});
  form.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button) return;
    if(button.dataset.analysisInspect) inspect(button.dataset.analysisInspect);
    if(button.hasAttribute('data-analysis-cancel')) {
      if(saving) saving.abort();
      else {stop();status.textContent='분석을 취소했습니다.';}
      return;
    }
    if(saving) return;
    if(button.dataset.analysisPage&&execution&&!worker) analyze(Number(button.dataset.analysisPage));
    if(button.hasAttribute('data-analysis-save')&&result&&execution&&!worker&&contextValid()) {
      if(button.dataset.analysisSave==='sample'&&!confirm('현재 미리보기 페이지의 '+result.previewRows.length+'행을 별도 표본으로 저장할까요?')) return;
      const controller=new AbortController(),inputs=[...form.elements].filter(element=>!element.disabled&&element!==cancel);
      saving=controller;cancel.disabled=false;
      inputs.forEach(element=>{element.disabled=true;});
      status.textContent='데이터셋 저장 중…';
      try {
        await save(result,execution,button.dataset.analysisSave,{signal:controller.signal,
          onProgress:info=>{status.textContent=info.phase+' '+info.progress+'%';}});
      } catch(error) {if(!controller.signal.aborted) status.textContent=error.message;}
      finally {
        saving=null;cancel.disabled=true;
        inputs.forEach(element=>{element.disabled=false;});
        if(controller.signal.aborted&&dialog.open) status.textContent='데이터셋 저장을 취소했습니다.';
      }
    }
  });
  if(!dialog.open) dialog.showModal();
  else dialog.querySelector('input[type=file]')?.focus();
  if(input) setInput('left',input);
}
