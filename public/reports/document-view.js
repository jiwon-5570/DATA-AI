import {escapeHtml as e,icon} from '../core/ui.js';
import {checkedLink} from '../workspace/problem-model.js';
import {reportTemplates} from '../workspace/studio-model.js';
import {blockTypes,displayRows,sectionLabel,sourceLines,documentReferences,mappedPoints} from './document-model.js';

export const command=(label,cmd,id='',extra='')=>`<button type="button" class="btn" data-doc-command="${cmd}" data-key="${e(id)}" ${extra}>${label}</button>`;
const input=(name,value,type='text',extra='')=>`<input type="${type}" data-setting="${name}" value="${e(value)}" ${extra}>`;
const select=(name,options,value)=>`<select data-setting="${name}">${Object.entries(options).map(([id,label])=>`<option value="${e(id)}" ${id===value?'selected':''}>${e(label)}</option>`).join('')}</select>`;
const links=text=>checkedLink(text)?`<a href="${e(checkedLink(text))}" target="_blank" rel="noopener noreferrer">${e(text)}</a>`:e(text);
const renderTable=rows=>rows?.length?`<div class="doc-table"><table><thead><tr>${rows[0].map(cell=>`<th>${e(cell)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(row=>`<tr>${row.map(cell=>`<td>${e(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'';
function chart(rows){
  const values=(rows||[]).slice(1).filter(row=>typeof row[1]==='number'&&Number.isFinite(row[1])).slice(0,16);
  const peak=Math.max(1,...values.map(row=>Math.abs(row[1])));
  return values.length?`<ul class="doc-chart">${values.map(([label,value])=>`<li><span>${e(label)}</span><meter min="0" max="${peak}" value="${Math.abs(value)}"></meter><strong>${e(value)}</strong></li>`).join('')}</ul>`:'';
}
export const validImage=value=>typeof value==='string'&&/^data:image\/(?:png|jpeg);base64,[a-z0-9+/]+=*$/i.test(value);
export const userRows=text=>String(text||'').split(/\r?\n/).filter(Boolean).slice(0,100).map(line=>line.split('\t').slice(0,15));
function blockContent(block,report){
  const {ref,format,type,text}=block;
  if(ref){
    const rows=ref.rows||[];
    return `<h4>${e(ref.title)}</h4>${['full','summary','source'].includes(format)?sourceLines(ref).map(line=>`<p>${links(line)}</p>`).join(''):''}
    ${format==='map'&&validImage(block.image)?`<figure><img src="${e(block.image)}" alt="저장 자료의 좌표 분포"><figcaption>${e(block.text)}</figcaption></figure>`:format==='chart'?chart(rows):['table','full','metrics','sample'].includes(format)?renderTable(displayRows(format==='metrics'?rows.slice(0,5):rows,report.settings.unit)):''}`;
  }
  if(type==='image')return validImage(block.image)?`<figure><img src="${e(block.image)}" alt="${e(text)}"><figcaption>${e(text)}</figcaption></figure>`:'';
  if(type==='rule')return '<hr>';
  if(type==='break')return '<div class="doc-page-break"></div>';
  if(type==='table')return renderTable(userRows(text));
  if(['bullet','numbered','checklist'].includes(type)){
    const tag=type==='numbered'?'ol':'ul';
    return `<${tag}>${text.split(/\r?\n/).filter(Boolean).map(line=>`<li>${type==='checklist'?(line.startsWith('[x]')?'☑ ':'☐ '):''}${e(line.replace(/^\[(?: |x)\] /,''))}</li>`).join('')}</${tag}>`;
  }
  const tag=type==='heading'?({1:'h2',2:'h3',3:'h4'})[block.level]||'h3':type==='quote'?'blockquote':'p';
  return `<${tag}>${type==='ai'?'<small class="doc-ai-label">AI 초안 · 검토 필요</small>':''}${e(text)}</${tag}>`;
}
const blockStyle=b=>`text-align:${['left','center','right'].includes(b.align)?b.align:'left'};font-weight:${b.bold?700:'inherit'};font-style:${b.italic?'italic':'normal'};text-decoration:${b.underline?'underline':'none'};color:${/^#[0-9a-f]{6}$/i.test(b.color||'')?b.color:'inherit'};font-size:${Number(b.size)>=8&&Number(b.size)<=32?b.size+'pt':'inherit'}`;
function paper(report,sections,{editing,stale,sample}){
  const s=report.settings,refs=documentReferences(report);
  const titles=new Map(refs.map(ref=>[ref.id+':'+ref.version,ref]));
  const footer=i=>`<footer>${e(s.footer)} ${s.pageNumbers?i:''}</footer>`;
  const cover=s.cover&&!editing?`<article class="doc-paper doc-cover"><header>${e(s.header)}</header><h1>${e(report.title)}</h1><p>${e(report.subtitle)}</p><p>${e(s.author)} ${e(s.organization)} ${e(s.date)}</p>${sample?'<p>시연 자료 포함</p>':''}<h2>문서 목차</h2><ul>${report.sections.map((section,i)=>`<li><a href="#doc-section-${i}" data-doc-outline="${e(section.id)}">${e(sectionLabel(section,i,report.sections))}</a></li>`).join('')}</ul>${footer(1)}</article>`:'';
  return cover+sections.map(section=>{
    const i=report.sections.indexOf(section);
    return `<article class="doc-paper" id="doc-section-${i}"><header>${e(s.header||report.title)}${sample?' · 시연 자료 포함':''}</header>
      ${editing?`<input class="doc-heading" data-section-title maxlength="120" aria-label="섹션 제목" value="${e(section.title)}">`:`<h2>${e(sectionLabel(section,i,report.sections))}</h2>`}
      ${section.blocks.map(b=>`<div class="doc-block ${b.type==='break'?'doc-block-break':''}" data-block="${e(b.id)}">
        ${editing?`<div class="doc-block-tools"><small>${e(blockTypes[b.type]||'블록')}</small>${b.ref&&stale(b.ref)?command('변경 확인','refresh',b.id):''}${command('↑','block-up',b.id,'aria-label="블록 위로"')}${command('↓','block-down',b.id,'aria-label="블록 아래로"')}${command('복제','block-copy',b.id)}${command('삭제','block-delete',b.id)}</div>`:''}
        ${editing&&!b.ref&&!['break','rule'].includes(b.type)?`<textarea data-block-text aria-label="${e(blockTypes[b.type])}" maxlength="12000" rows="${Math.min(8,Math.max(2,b.text.split('\n').length+1))}" placeholder="${b.type==='table'?'행은 줄바꿈, 열은 탭으로 구분':'내용을 입력하세요'}" style="${blockStyle(b)}">${e(b.text)}</textarea>`:''}
        ${!editing||b.ref||['image','rule','break'].includes(b.type)?`<div style="${blockStyle(b)}">${blockContent(b,report)}</div>`:''}
        ${b.ref&&stale(b.ref)?'<small class="doc-warning">근거 변경 · 저장 당시 수치</small>':''}</div>`).join('')}${footer(i+1+Number(s.cover))}</article>`;
  }).join('')+(!editing&&titles.size?`<article class="doc-paper"><h2>부록. 데이터 출처 및 산출 근거</h2>${[...titles.values()].map(ref=>`<h3>${e(ref.title)}</h3>${sourceLines(ref).map(line=>`<p>${links(line)}</p>`).join('')}`).join('')}${footer(report.sections.length+Number(s.cover)+1)}</article>`:'');
}

export function reportView(report,ui,config){
  const {project,evidence,stale,budget,ready,modules}=config,s=report.settings;
  const active=report.sections.find(section=>section.id===ui.section)||report.sections[0];
  const refList=evidence.filter(ref=>ui.tab==='sources'?ref.id.startsWith('data:'):!ref.id.startsWith('data:'));
  const sample=Boolean(budget?.sample||documentReferences(report).some(r=>r.provenance?.some(p=>p.sample)||r.lines?.some(line=>line.includes('시연 자료'))));
  const modes={analysis:'분석 결과',sources:'원본 데이터',ai:'AI 작성'};
  const types={blank:'빈 문서',...(budget?{budget:'종합 정책 예산 보고서'}:{}),...Object.fromEntries(Object.entries(reportTemplates).map(([id,[name]])=>[id,name]))};
  const modelField=(label,name,value,type,extra)=>`<label>${label}${input(name,value,type,extra)}</label>`;
  const sections=ui.preview?report.sections:active?[active]:[];
  const margin=Math.min(35,Math.max(8,Number(s.margin)||20)),size=s.size==='Letter'?'letter':'A4',direction=s.direction==='landscape'?'landscape':'portrait';
  const paperWidth=size==='letter'?(direction==='landscape'?279:216):(direction==='landscape'?297:210);
  return `<div class="document-studio"><style>@page report-sheet {size:${size} ${direction};margin:${margin}mm}</style><header class="page-head"><div><h1>보고서 스튜디오</h1><p>${e(project.title)} · ${e(report.title)}</p></div><div class="document-actions">${command('저장된 보고서','library')}${command('＋ 새 보고서','new')}</div></header>
    ${sample?'<p class="doc-sample">시연 자료가 포함된 보고서입니다.</p>':''}
    <nav class="doc-toolbar" aria-label="문서 작업">${command('편집','edit')}${command('미리보기','preview')}${command('삽입','insert')}${command('AI 작성 지원','tab','ai')}${command('↶','undo','','aria-label="실행 취소"')}${command('↷','redo','','aria-label="다시 실행"')}${command('목차','outline')}${command('자료','resources')}${command('집중 모드','focus')}${command('−','zoom-out','','aria-label="축소"')}${command(ui.zoom===100?'너비 맞춤':ui.zoom+'%','zoom-reset')}${command('＋','zoom-in','','aria-label="확대"')}
      <span data-doc-status role="status">${e(ui.saveStatus||'편집하면 자동 저장됩니다.')}</span>${command('검증','validate')}${command('버전 저장','save')}${command('PDF로 저장·인쇄','print')}${command('Word 받기','word')}</nav>
    <div class="doc-layout ${ui.outline?'':'doc-no-outline'} ${ui.resources?'':'doc-no-assets'}">
    ${ui.outline?`<aside class="doc-side doc-outline"><header><h2>문서 목차</h2>${command('＋','section-add','','aria-label="섹션 추가"')}</header><nav>
      ${s.cover?command('표지','preview'):''}${report.sections.map((section,i)=>command(e(sectionLabel(section,i,report.sections)),'section',section.id,section===active?'aria-current="true"':'')).join('')}</nav>
      ${active?`<div class="document-actions">${command('↑','section-up','','aria-label="섹션 위로"')}${command('↓','section-down','','aria-label="섹션 아래로"')}${command('복제','section-copy')}${command('삭제','section-delete')}</div>`:''}
      <details ${ui.settings?'open':''} data-doc-settings><summary>보고서 설정</summary><div class="doc-settings">
      ${modelField('제목','title',report.title,'text','maxlength="120"')}${modelField('부제','subtitle',report.subtitle,'text','maxlength="120"')}
      <label>유형${select('type',types,report.type)}</label>${modelField('작성자','author',s.author)}${modelField('소속','organization',s.organization)}${modelField('작성일','date',s.date,'date')}
      <label>용지${select('size',{A4:'A4',Letter:'Letter'},s.size)}</label><label>방향${select('direction',{portrait:'세로',landscape:'가로'},s.direction)}</label>
      ${modelField('여백 (mm)','margin',s.margin,'number','min="8" max="35"')}${modelField('기본 크기 (pt)','fontSize',s.fontSize,'number','min="9" max="20"')}${modelField('줄 간격','lineHeight',s.lineHeight,'number','min="1" max="2.4" step="0.1"')}
      <label>기본 글꼴${select('font',{'Malgun Gothic':'맑은 고딕',serif:'명조','sans-serif':'고딕'},s.font)}</label><label>금액 단위${select('unit',{원:'원',만원:'만원',억원:'억원'},s.unit)}</label>
      ${modelField('머리글','header',s.header)}${modelField('바닥글','footer',s.footer)}
      <label><input type="checkbox" data-setting="cover" ${s.cover?'checked':''}> 표지</label><label><input type="checkbox" data-setting="pageNumbers" ${s.pageNumbers?'checked':''}> 페이지 번호</label></div></details></aside>`:''}
    <section class="doc-desk" aria-label="문서 편집 영역" style="--doc-margin:${margin}mm;--doc-size:${Number(s.fontSize)||11}pt;--doc-line:${Number(s.lineHeight)||1.6};--doc-font:${s.font==='serif'?'serif':s.font==='sans-serif'?'sans-serif':'Malgun Gothic'};--doc-width:${paperWidth}mm;--doc-zoom:${ui.zoom/100}">
      ${!ui.preview&&active?`<div class="doc-format"><label>삽입 <select data-doc-add>${Object.entries(blockTypes).filter(([id])=>!['evidence','ai'].includes(id)).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label>${command('블록 추가','block-add')}
        ${[['굵게','bold'],['기울임','italic'],['밑줄','underline'],['왼쪽','left'],['가운데','center'],['오른쪽','right']].map(([label,id])=>command(label,'style',id)).join('')}
        <label>제목 수준 <select data-block-style="level"><option value="1">제목 1</option><option value="2">제목 2</option><option value="3">제목 3</option></select></label><label>글자색 <input type="color" data-block-style="color"></label><label>크기 <input type="number" min="8" max="32" data-block-style="size"></label></div>`:''}
      <div class="doc-pages">
        ${paper(report,sections,{editing:!ui.preview,stale,sample})}</div>
      <div class="doc-print">${paper(report,report.sections,{editing:false,stale,sample})}</div>
    </section>
    ${ui.resources?`<aside class="doc-side doc-assets"><h2>프로젝트 분석 자료</h2><nav class="doc-tabs">${Object.entries(modes).map(([id,label])=>command(label,'tab',id,ui.tab===id?'aria-current="true"':'')).join('')}</nav>
      ${ui.tab==='ai'?`<label>작성 작업<select data-ai-mode>${['현재 섹션 초안','전체 보고서 초안','분석 요약','전문 문체로 변경','문단 보완','핵심 시사점','표 및 차트 설명','개선방안','결론 및 제언','출처 정리','보고서 검토'].map(label=>`<option ${ui.aiMode===label?'selected':''}>${label}</option>`).join('')}</select></label>
        ${ready?command(ui.aiBusy?'작성 중…':ui.aiError?'초안 다시 요청':'초안 요청','ai','',ui.aiBusy?'disabled':''):'<p>Claude 연결 후 AI 작성 지원을 사용할 수 있습니다.</p>'}
        ${ui.aiBusy?`<p class="doc-ai-progress" role="status"><span aria-hidden="true"></span> 보고서 초안을 작성 중입니다.</p>${command('요청 취소','ai-cancel')}`:''}
        ${ui.aiError?`<p class="doc-ai-error" role="alert">${e(ui.aiError)}</p>`:''}
        ${ui.aiNote?`<p class="note" role="status">${e(ui.aiNote)}</p>`:''}
        ${config.chatDraft?command('최근 AI Chat 답변 검토','ai-chat-draft'):''}
        ${ui.aiText?`<div class="doc-ai-draft"><h3 role="status">초안이 준비됐습니다</h3><details><summary>현재 본문 보기</summary><p>${e(active?.blocks.filter(b=>!b.ref).map(b=>b.text).join('\n'))}</p></details><p>${e(ui.aiText)}</p>${ui.aiSections?.length?command('새 보고서로 저장','ai-new'):command('본문에 초안 추가','ai-add')+command('이전 버전 보존 후 문단 교체','ai-apply')}${command('닫기','ai-clear')}</div>`:''}`:
      refList.length?refList.map(ref=>`<article class="doc-resource"><h3>${e(ref.title)}</h3><small>${e(ref.version)} · ${stale(ref)?'재분석 필요':'저장된 자료'}</small><p>${e((ref.lines||[]).slice(0,2).join(' · '))}</p><label>삽입 형식<select data-insert-format>${[...(ref.id.startsWith('data:')?[['source','출처 정보'],...(ref.rows?.length?[['sample','등록 자료 표본']]:[])]:[['full','전체 분석 섹션'],['summary','설명 및 산출 근거'],...(ref.rows?.length?[['table','결과표'],['metrics','핵심 지표']]:[]),...(ref.rows?.slice(1).some(row=>Number.isFinite(row[1]))?[['chart','차트']]:[])]),...(mappedPoints(ref.rows).length?[['map','좌표 분포 지도']]:[])].map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>
      ${ref.section&&modules.some(m=>m.id===ref.section)?`<a href="${config.href(ref.section)}">원본 열기</a>`:''} ${command('＋ 문서에 삽입','evidence',ref.id,!active?'disabled':'')}</article>`).join(''):
      `<p>${ui.tab==='sources'?'연결한 자료가 없습니다.':'저장된 분석 결과가 없습니다.'}</p><a href="${config.href(ui.tab==='sources'?'data':'dashboard')}">프로젝트에서 자료 준비</a>`}</aside>`:''}</div></div>`;
}
