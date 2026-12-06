import {newReportSection,reportTemplates} from '../workspace/studio-model.js';

const amountUnits={원:1,만원:10000,억원:100000000};
export const documentDefaults={author:'',organization:'',date:'',size:'A4',direction:'portrait',margin:20,font:'Malgun Gothic',fontSize:11,lineHeight:1.6,unit:'원',header:'',footer:'',pageNumbers:true,cover:true};
export const blockTypes={paragraph:'본문',heading:'하위 제목',bullet:'글머리 기호',numbered:'번호 목록',checklist:'체크리스트',quote:'인용문',rule:'구분선',break:'페이지 나누기',table:'직접 입력 표',image:'이미지',evidence:'분석 자료',ai:'AI 초안'};
export const newBlock=(type='paragraph',fields={})=>({id:crypto.randomUUID(),type,text:'',...fields});

export function editReport(report) {
  return {...report,settings:{...documentDefaults,...report.settings},versions:report.versions||[],
    sections:report.sections.map(section=>({...section,blocks:section.blocks||[
      ...(section.body?[newBlock('paragraph',{text:section.body})]:[]),
      ...(section.evidence||[]).map(ref=>newBlock('evidence',{ref,format:'full'})),
      ...(section.references?[newBlock('paragraph',{text:section.references})]:[])
    ]}))};
}

export function createDocument(project,type,title,modules,blank=false) {
  const budget=['핵심 요약','분석 배경 및 목적','재정 현황 분석','정책사업 현황','예산 배분 개선안','시나리오 비교','기대효과 및 검증','결론 및 제언'];
  const generic=['핵심 요약','분석 배경 및 목적',...modules.filter(m=>m.requiredData?.length).map(m=>m.label),'결론 및 제언'];
  const headings=blank?['본문']:type==='budget'?budget:type==='general'?generic:['핵심 요약',...(reportTemplates[type]||reportTemplates.general)[1]];
  return editReport({id:crypto.randomUUID(),projectId:project.id,profileId:project.profileId,title,type,status:'초안',
    createdAt:new Date().toISOString(),revision:0,sections:[...new Set(headings)].map(title=>({...newReportSection(title),blocks:[newBlock()]})),versions:[]});
}

export const snapshotDocument=report=>({title:report.title,type:report.type,settings:structuredClone(report.settings),sections:structuredClone(report.sections),at:new Date().toISOString(),version:(report.versions.at(-1)?.version||0)+1});
export const documentReferences=report=>report.sections.flatMap(section=>section.blocks.flatMap(block=>block.ref?[block.ref]:[]));
export function sectionLabel(section,index,sections=[]){
  if(section.title==='핵심 요약')return section.title;
  const preceding=sections.slice(0,index).filter(item=>item.title==='핵심 요약').length;
  return `${String(index+1-preceding).padStart(2,'0')}. ${section.title}`;
}
const signedNumber=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:4});
export function displayRows(rows,unit='원'){
  const divisor=amountUnits[unit]||1,headers=rows[0]||[];
  return rows.map((row,i)=>row.map((cell,j)=>{
    if(!i||!j)return typeof cell==='string'?cell.replace(/\(원\)/g,'('+unit+')'):cell;
    return divisor!==1&&typeof cell==='number'&&(/\(원\)/.test(headers[j])||/\(원\)/.test(row[0]))?signedNumber.format(cell/divisor):cell;
  }));
}
export const sourceLines=ref=>[...(ref.lines||[]),...(ref.provenance||[]).flatMap(source=>{
  const official=source.officialSource;
  return [[official?.officialTitle||source.name,'v'+(source.version??'?'),source.range,official?.officialProvider,official?.officialId,official?.officialDetail,official?.officialCheckedAt,source.sample?'시연 자료':''].filter(Boolean).join(' · ')];
})];
export function mappedPoints(rows=[]){
  const header=rows[0]||[];
  const lat=header.findIndex(v=>/^(위도|lat|latitude)$/i.test(v));
  const lon=header.findIndex(v=>/^(경도|lon|lng|longitude)$/i.test(v));
  if(lat<0||lon<0)return [];
  return rows.slice(1).flatMap(row=>{
    if(row[lat]==null||row[lon]==null||row[lat]===''||row[lon]==='')return [];
    const y=Number(row[lat]),x=Number(row[lon]);
    return Number.isFinite(y)&&Number.isFinite(x)&&Math.abs(x)<=180&&Math.abs(y)<=90?[{x,y}]:[];
  });
}
export function validateDocument(report,stale){
  return report.sections.flatMap(section=>{
    const issues=[];
    if(!section.blocks.some(b=>b.ref||b.image||b.text?.trim()))issues.push('본문이 비어 있습니다.');
    if(section.blocks.some(b=>b.ref&&stale(b.ref)))issues.push('삽입한 근거가 변경되었거나 현재 접근할 수 없습니다.');
    if(section.blocks.some(b=>b.ref&&!sourceLines(b.ref).length))issues.push('삽입 자료에 출처 또는 산출 시점이 없습니다.');
    if(section.blocks.some(b=>b.ref?.provenance?.some(p=>p.officialSource?.officialId&&!p.officialSource?.officialDetail)))issues.push('공식 데이터 식별자에 연결된 상세 URL이 없습니다.');
    const figures=section.blocks.flatMap(block=>{
      const rows=block.ref?.rows||[],header=rows[0]||[];
      if(header.length!==2||!String(header[1]).includes('(원)'))return [];
      return rows.slice(1).filter(([label,amount])=>typeof label==='string'&&Number.isFinite(amount));
    });
    const notes=section.blocks.filter(b=>!b.ref).map(b=>b.text||'').join('\n');
    const unchecked=/\d[\d,.]*\s*(?:억원|만원|원|%|명)/.test(notes);
    if(!figures.length&&unchecked)issues.push('본문에 적은 수치를 이 섹션의 근거와 대조하세요.');
    for(const [label,amount] of figures){
      const start=notes.indexOf(label);
      if(start<0)continue;
      const value=notes.slice(start+label.length).match(/^\s*[:：]?\s*([\d,.]+)\s*(억\s*원|만\s*원|원)/);
      if(!value)continue;
      const shown=Number(value[1].replaceAll(',',''))*amountUnits[value[2].replace(/\s/g,'')];
      if(Number.isFinite(shown)&&Math.abs(shown-amount)>.5)issues.push(label+' 항목의 본문 금액과 저장된 표 수치가 다릅니다.');
    }
    if(section.blocks.some(b=>b.type==='ai'))issues.push('AI 문단의 수치와 인과관계를 원본에서 확인하세요.');
    return issues.map(message=>({id:section.id,title:section.title,message}));
  });
}
