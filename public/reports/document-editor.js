import {escapeHtml as e} from '../core/ui.js';
import {newReportSection,reportTemplates} from '../workspace/studio-model.js';
import {createDocument,editReport,newBlock,snapshotDocument,validateDocument,documentDefaults,sectionLabel} from './document-model.js';
import {command,reportView,validImage} from './document-view.js';
import {reportMap} from './document-export.js';

const sessions=new Map();
const defaultType=config=>config.budget?'budget':(['research','business'].includes(config.project.domain)?config.project.domain:'general');
const warnUnsaved=event=>{event.preventDefault();event.returnValue=true;};
export function reportSession(config){
  const key=config.project.profileId+':'+config.project.id;
  const reports=config.read();
  let ui=sessions.get(key);
  if(!ui){
    const last=reports.at(-1);
    ui={id:last?.id,section:null,block:null,tab:'analysis',zoom:100,outline:true,resources:true,
      undo:[],redo:[],pending:null,saveStatus:last?'저장됨':'',preview:false};
    sessions.set(key,ui);
  }
  const saved=reports.find(item=>item.id===ui.id)||reports.at(-1);
  ui.report=ui.pending||(saved?(ui.report?.id===saved.id&&ui.report?.revision===saved.revision?ui.report:editReport(saved)):
    ui.report||createDocument(config.project,defaultType(config),config.project.title+' 보고서',config.modules));
  ui.id=ui.report.id;
  ui.section=ui.report.sections.some(s=>s.id===ui.section)?ui.section:ui.report.sections[0]?.id;
  return ui;
}

export function renderDocumentStudio(config){
  const ui=reportSession(config);
  return reportView(ui.report,ui,config);
}

export function mountDocumentStudio(root,config){
  if(!root)return;
  const ui=reportSession(config);
  let before=null;
  const paint=(focus)=>{
    if(!ui.report.sections.some(section=>section.id===ui.section))ui.section=ui.report.sections[0]?.id;
    root.innerHTML=reportView(ui.report,ui,config);
    if(focus)root.querySelector(focus)?.focus({preventScroll:true});
    attach();
  };
  ui.paintAi=()=>{
    if(!root.isConnected||ui.tab!=='ai')return;
    const panel=root.querySelector('.doc-assets');
    if(!panel)return;
    const template=document.createElement('template');
    template.innerHTML=reportView(ui.report,ui,config);
    panel.replaceWith(template.content.querySelector('.doc-assets'));
  };
  function resetAi(){
    ui.aiJob?.abort();
    ui.aiJob=null;ui.aiBusy=false;ui.aiText='';ui.aiSections=[];ui.aiError='';ui.aiNote='';
  }
  const active=()=>ui.report.sections.find(s=>s.id===ui.section);
  function backup(report){
    ui.undo.push(structuredClone(report));ui.undo=ui.undo.slice(-20);ui.redo=[];
  }
  function save(){
    const report=ui.report,reports=config.read();
    if(!report.title.trim()){ui.pending=report;ui.saveStatus='제목을 입력하면 저장됩니다.';}
    else {
      const value={...report,revision:(report.revision||0)+1,updatedAt:new Date().toISOString(),status:report.status==='초안'?'작성 중':report.status};
      const next=reports.some(r=>r.id===value.id)?reports.map(r=>r.id===value.id?value:r):[...reports,value];
      if(config.write(next)){ui.report=value;ui.pending=null;ui.saveStatus='자동 저장됨';}
      else {ui.pending=report;ui.saveStatus='저장 실패 · 이 화면의 편집 내용을 보관 중입니다.';}
    }
    if([...sessions.values()].some(session=>session.pending))window.addEventListener('beforeunload',warnUnsaved);
    else window.removeEventListener('beforeunload',warnUnsaved);
    const status=root.querySelector('[data-doc-status]');if(status)status.textContent=ui.saveStatus;
  }
  function mutate(fn){
    backup(ui.report);
    ui.report=structuredClone(ui.report);fn();save();paint();
  }
  function open(report){
    resetAi();
    ui.report=editReport(report);ui.id=report.id;ui.section=report.sections[0]?.id;ui.block=null;ui.pending=null;ui.undo=[];ui.redo=[];ui.saveStatus='';ui.preview=false;paint();
  }
  const dialog=(title,body)=>{
    config.dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${e(title)}</h2>${command('닫기','close')}</div><div class="doc-dialog">${body}</div>`;
    config.dialog.onclick=event=>{const button=event.target.closest('[data-doc-command]');if(button)void perform(button).catch(error=>config.toast(error.message));};
    if(!config.dialog.open)config.dialog.showModal();
  };
  function blockAt(id){return active()?.blocks.find(b=>b.id===(id||ui.block))||active()?.blocks[0];}
  function move(items,index,by){
    const target=index+by;if(index>=0&&target>=0&&target<items.length)[items[index],items[target]]=[items[target],items[index]];
  }
  function attach(){
    root.querySelectorAll('details[data-doc-settings]').forEach(node=>node.ontoggle=()=>{ui.settings=node.open;});
  }
  root.onclick=event=>{
    const outline=event.target.closest('[data-doc-outline]');
    if(outline){event.preventDefault();ui.section=outline.dataset.docOutline;ui.preview=false;paint('[data-section-title]');return;}
    const button=event.target.closest('[data-doc-command]');
    if(button)void perform(button).catch(error=>config.toast(error.message));
  };
  root.onfocusin=event=>{
    const b=event.target.closest('[data-block]');
    if(b){ui.block=b.dataset.block;root.querySelectorAll('[data-block]').forEach(node=>node.classList.toggle('doc-selected',node.dataset.block===ui.block));}
    before=structuredClone(ui.report);
  };
  root.oninput=event=>{
    const field=event.target;
    if(event.isComposing)return;
    if(!field.matches('[data-block-text],[data-section-title],[data-setting]'))return;
    if(before){backup(before);before=null;}
    if(field.hasAttribute('data-section-title'))active().title=field.value;
    else if(field.hasAttribute('data-block-text')){
      const block=blockAt(field.closest('[data-block]').dataset.block);
      if(block)block.text=field.value;
    }else {
      const key=field.dataset.setting;
      const value=field.type==='checkbox'?field.checked:field.type==='number'?field.valueAsNumber:field.value;
      if(Object.hasOwn(documentDefaults,key)) {
        if(field.type==='number'&&!field.validity.valid)return;
        ui.report.settings[key]=typeof value==='string'?value.slice(0,200):value;
      }else if(['title','subtitle','type','status'].includes(key))ui.report[key]=String(value).slice(0,120);
    }
    save();
    if(field.hasAttribute('data-section-title')){
      const entry=[...root.querySelectorAll('[data-doc-command=section]')].find(b=>b.dataset.key===active().id);
      if(entry)entry.textContent=sectionLabel(active(),ui.report.sections.indexOf(active()),ui.report.sections);
    }
  };
  root.addEventListener('compositionend',event=>root.oninput(event));
  root.onchange=event=>{
    const field=event.target;
    if(field.matches('[data-block-style]'))mutate(()=>{
      const block=blockAt();if(!block)return;
      block[field.dataset.blockStyle]=field.type==='number'?field.valueAsNumber:field.value;
      if(field.dataset.blockStyle==='level')block.type='heading';
    });
    if(field.matches('[data-setting]'))paint();
  };
  attach();

  async function perform(button){
    const cmd=button.dataset.docCommand,id=button.dataset.key;
    if(cmd==='close'){config.dialog.close();return;}
    if(cmd==='library'){
      const saved=config.read();
      const versions=ui.report.versions.map(v=>`<li>버전 ${v.version} · ${e(v.at)} ${command('다운로드','version-word',v.version)} ${command('복원','restore',v.version)} ${config.drive?command('Drive 저장','version-drive',v.version):''}</li>`).reverse().join('');
      dialog('저장된 보고서',`<ul>${saved.map(r=>`<li>${command(e(r.title),'open',r.id)} ${command('복제','copy',r.id)} ${command('삭제','delete',r.id)}</li>`).join('')||'<li>저장된 보고서가 없습니다.</li>'}</ul><h3>현재 보고서의 버전 기록</h3><ul>${versions||'<li>저장한 버전이 없습니다.</li>'}</ul>
        ${config.budget?.reports?.length?`<h3>기존 예산 스냅샷</h3><ul>${config.budget.reports.map(r=>`<li>${e(r.at)} ${command('Word 다운로드','legacy',r.id)} ${command('편집본으로 열기','legacy-open',r.id)}</li>`).join('')}</ul>`:''}${config.budget?command('배분 CSV','csv'):''}`);
      return;
    }
    if(cmd==='new'){
      const types={blank:'빈 문서',...(config.budget?{budget:'정책 예산 보고서'}:{}),...Object.fromEntries(Object.entries(reportTemplates).map(([key,[label]])=>[key,label]))};
      dialog('새 보고서',`<label>제목<input id="new-doc-title" maxlength="120" value="${e(config.project.title+' 보고서')}"></label><label>유형<select id="new-doc-type">${Object.entries(types).map(([type,label])=>`<option value="${type}" ${(config.budget?'budget':ui.report.type)===type?'selected':''}>${e(label)}</option>`).join('')}</select></label>${command('보고서 만들기','create')}`);
      return;
    }
    if(cmd==='create'){
      const title=config.dialog.querySelector('#new-doc-title').value.trim(),type=config.dialog.querySelector('#new-doc-type').value;
      if(!title){config.toast('보고서 제목을 입력하세요.');return;}
      if(ui.pending){config.toast('현재 편집본을 먼저 저장하세요.');return;}
      open(createDocument(config.project,type,title,config.modules,type==='blank'));save();config.dialog.close();return;
    }
    if(['copy','open','delete'].includes(cmd)){
      const reports=config.read(),report=reports.find(r=>r.id===id);if(!report)return;
      if(ui.pending){config.toast('현재 편집본을 먼저 저장하세요.');return;}
      if(cmd==='open')open(report);
      if(cmd==='copy'){open({...report,id:crypto.randomUUID(),title:report.title+' 복제본',versions:[],revision:0});save();}
      if(cmd==='delete'){
        if(!confirm('이 보고서를 삭제할까요?'))return;
        const next=reports.filter(r=>r.id!==id);
        if(!config.write(next))return;
        if(ui.id===id)open(next.at(-1)||createDocument(config.project,defaultType(config),config.project.title+' 보고서',config.modules));
      }
      config.dialog.close();return;
    }
    if(cmd==='legacy'||cmd==='csv'){config.legacy(cmd,id);return;}
    if(cmd==='legacy-open'){
      if(ui.pending){config.toast('현재 편집본을 먼저 저장하세요.');return;}
      const item=config.budget?.reports.find(r=>r.id===id);if(!item)return;
      const existing=config.read().find(r=>r.legacyId===id);
      open(existing||{...createDocument(config.project,'budget','예산 편성 검토',config.modules),legacyId:id,createdAt:item.at,
        sections:item.sections.map(row=>({...newReportSection(row.heading),blocks:[newBlock('paragraph',{text:(row.lines||[]).join('\n')}),...(row.rows?.length?[newBlock('table',{text:row.rows.map(r=>r.join('\t')).join('\n')})]:[])]}))});
      if(!existing)save();config.dialog.close();return;
    }
    if(cmd==='print'){
      ui.preview=true;paint();root.querySelector('.document-studio').classList.add('doc-printing');
      window.print();return;
    }
    if(cmd==='word'){config.export(ui.report);return;}
    if(cmd.startsWith('version-')||cmd==='restore'){
      const version=ui.report.versions.find(v=>v.version===Number(id));if(!version)return;
      if(cmd==='restore'){
        if(!confirm('현재 내용을 버전으로 보존하고 이 버전을 복원할까요?'))return;
        mutate(()=>{ui.report.versions.push(snapshotDocument(ui.report));Object.assign(ui.report,{title:version.title,type:version.type,settings:{...documentDefaults,...version.settings},sections:editReport(version).sections});ui.section=ui.report.sections[0]?.id;});
        config.dialog.close();
      }else config.export(editReport(version),cmd==='version-drive');
      return;
    }
    if(cmd==='save'){mutate(()=>ui.report.versions.push(snapshotDocument(ui.report)));return;}
    if(cmd==='undo'||cmd==='redo'){
      const from=ui[cmd],to=ui[cmd==='undo'?'redo':'undo'];if(!from.length)return;
      to.push(structuredClone(ui.report));ui.report=from.pop();save();paint();return;
    }
    if(cmd==='validate'){
      const warnings=validateDocument(ui.report,config.stale);
      dialog('보고서 검토',warnings.length?`<ul>${warnings.map(item=>`<li>${command(e(item.title),'section',item.id)} ${e(item.message)}</li>`).join('')}</ul>`:'<p>빈 섹션이나 변경된 근거를 발견하지 못했습니다. 본문의 수치와 해석은 원본에서 확인하세요.</p>');
      return;
    }
    if(cmd==='section'){if(config.dialog.open)config.dialog.close();if(ui.section!==id)resetAi();ui.section=id;ui.preview=false;ui.block=null;paint('[data-section-title]');return;}
    if(cmd==='edit'||cmd==='preview'){ui.preview=cmd==='preview';paint();return;}
    if(cmd==='tab'){ui.tab=id;ui.resources=true;paint();return;}
    if(cmd==='resources'||cmd==='outline'){ui[cmd]=!ui[cmd];paint();return;}
    if(cmd==='focus'){const visible=!ui.outline&&!ui.resources;ui.outline=visible;ui.resources=visible;paint();return;}
    if(cmd.startsWith('zoom-')){ui.zoom=cmd==='zoom-reset'?100:Math.max(70,Math.min(140,ui.zoom+(cmd==='zoom-in'?10:-10)));paint();return;}
    if(cmd==='insert'){ui.preview=false;paint('[data-doc-add]');return;}
    if(cmd==='section-add'){mutate(()=>{const section={...newReportSection(),blocks:[newBlock()]};ui.report.sections.push(section);ui.section=section.id;ui.preview=false;});return;}
    if(cmd.startsWith('section-')){
      mutate(()=>{
        const items=ui.report.sections,index=items.indexOf(active());
        if(index<0)return;
        if(cmd==='section-copy'){const section={...structuredClone(items[index]),id:crypto.randomUUID()};items.splice(index+1,0,section);ui.section=section.id;}
        if(cmd==='section-delete'){items.splice(index,1);ui.section=(items[index]||items.at(-1))?.id;}
        if(cmd==='section-up'||cmd==='section-down')move(items,index,cmd==='section-up'?-1:1);
      });return;
    }
    if(!active())return;
    if(cmd==='block-add'){
      const type=root.querySelector('[data-doc-add]').value;
      if(type==='image'){dialog('이미지 삽입','<input type="file" id="doc-image" accept="image/png,image/jpeg">'+command('삽입','image'));return;}
      mutate(()=>{const block=newBlock(type);active().blocks.push(block);ui.block=block.id;});
      return;
    }
    if(cmd==='image'){
      const file=config.dialog.querySelector('#doc-image').files[0];
      if(!file||!['image/png','image/jpeg'].includes(file.type)||file.size>600000){config.toast('600 KB 이하 PNG 또는 JPEG 파일을 선택하세요.');return;}
      const section=ui.section,report=ui.id;
      const bitmap=await createImageBitmap(file).catch(()=>{throw Error('이미지 파일을 읽을 수 없습니다.');});
      const ratio=bitmap.height/bitmap.width;bitmap.close();
      const image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
      if(!root.isConnected||section!==ui.section||report!==ui.id||!validImage(image))return;
      mutate(()=>active().blocks.push(newBlock('image',{image,ratio,text:file.name})));config.dialog.close();return;
    }
    if(cmd==='evidence'){
      const ref=config.evidence.find(item=>item.id===id);if(!ref)return;
      const format=button.closest('.doc-resource').querySelector('select').value;
      mutate(()=>{active().blocks.push(newBlock('evidence',{ref:structuredClone(ref),format,...(format==='map'?reportMap(ref.rows):{})}));ui.preview=false;});return;
    }
    if(cmd==='refresh'){
      const block=blockAt(id),next=config.evidence.find(ref=>ref.id===block?.ref?.id);
      if(!next||config.stale(next)){config.toast('원본에서 다시 계산한 결과를 확보하세요.');return;}
      const excerpt=ref=>e(JSON.stringify(ref.rows||ref.lines).slice(0,2000));
      dialog('분석 근거 변경 확인',`<h3>기존 · ${e(block.ref.version)}</h3><p>${excerpt(block.ref)}</p><h3>최신 · ${e(next.version)}</h3><p>${excerpt(next)}</p>${command('이 블록 갱신','refresh-apply',id)}`);
      return;
    }
    if(cmd==='refresh-apply'){
      const next=config.evidence.find(r=>r.id===blockAt(id)?.ref?.id);
      if(next&&!config.stale(next))mutate(()=>{
        ui.report.versions.push(snapshotDocument(ui.report));
        const block=blockAt(id);block.ref=structuredClone(next);
        if(block.format==='map')Object.assign(block,{image:'',text:''},reportMap(next.rows));
      });
      config.dialog.close();return;
    }
    if(cmd==='ai'){
      if(ui.aiBusy)return;
      resetAi();
      const job=new AbortController(),section=active(),report=ui.report;
      const outline=report.sections.map(item=>item.id);
      ui.aiJob=job;
      ui.aiMode=root.querySelector('[data-ai-mode]')?.value;ui.aiBusy=true;ui.paintAi();
      try{
        const response=await config.ai(report,section,ui.aiMode,job.signal);
        if(ui.aiJob===job&&ui.id===report.id&&ui.section===section.id){
          const currentOutline=ui.report.sections.map(item=>item.id);
          ui.aiSections=(response.sections||[]).filter(item=>outline[item.index]&&outline[item.index]===currentOutline[item.index]);
          ui.aiText=ui.aiSections.length?ui.aiSections.map(item=>ui.report.sections[item.index].title+'\n'+item.text).join('\n\n'):response.text;
          if(ui.report.revision!==report.revision)ui.aiNote='요청 후 본문이 변경됐습니다. 현재 내용과 초안을 비교해 적용하세요.';
        }
      }catch(error){if(ui.aiJob===job)ui.aiError=error.message||'초안 요청 중 오류가 발생했습니다.';}
      finally{if(ui.aiJob===job){ui.aiJob=null;ui.aiBusy=false;ui.paintAi();}}
      return;
    }
    if(cmd==='ai-cancel'){resetAi();ui.aiNote='초안 요청을 취소했습니다.';ui.paintAi();return;}
    if(cmd==='ai-chat-draft'){
      const text=config.chatDraft()?.slice(0,12000);
      if(!text){config.toast('이 프로젝트의 AI Chat에서 작성 초안을 요청하세요.');return;}
      resetAi();ui.aiText=text;ui.paintAi();return;
    }
    if(cmd==='ai-clear'){ui.aiText='';ui.aiSections=[];paint();return;}
    if(cmd==='ai-new'){
      if(!ui.aiSections?.length||ui.pending)return;
      const report={...structuredClone(ui.report),id:crypto.randomUUID(),title:(ui.report.title+' · AI 초안').slice(0,120),versions:[],revision:0};
      for(const item of ui.aiSections)report.sections[item.index].blocks.push(newBlock('ai',{text:item.text}));
      open(report);save();return;
    }
    if(cmd==='ai-add'||cmd==='ai-apply'){if(!ui.aiText)return;
      mutate(()=>{
        if(cmd==='ai-apply'){
          ui.report.versions.push(snapshotDocument(ui.report));
          const block=blockAt();
          if(block&&['paragraph','ai'].includes(block.type)){block.type='ai';block.text=ui.aiText;}
          else active().blocks.push(newBlock('ai',{text:ui.aiText}));
        }else active().blocks.push(newBlock('ai',{text:ui.aiText}));
        ui.aiText='';ui.preview=false;
      });return;
    }
    if(cmd.startsWith('block-')||cmd==='style'){
      mutate(()=>{
        const block=blockAt(cmd==='style'?'':id),items=active().blocks,index=items.indexOf(block);if(index<0)return;
        if(cmd==='style'){
          if(['bold','italic','underline'].includes(id))block[id]=!block[id];
          if(['left','center','right'].includes(id))block.align=id;
        }
        if(cmd==='block-delete')items.splice(index,1);
        if(cmd==='block-copy')items.splice(index+1,0,{...structuredClone(block),id:crypto.randomUUID()});
        if(cmd==='block-up'||cmd==='block-down')move(items,index,cmd==='block-up'?-1:1);
      });
    }
  }
}
