import {createStudioDocx} from '../core/docx.js';
import {displayRows,documentReferences,sectionLabel,sourceLines,mappedPoints} from './document-model.js';
import {userRows} from './document-view.js';

function chartImage(rows){
  const series=(rows||[]).slice(1).filter(row=>typeof row[1]==='number'&&Number.isFinite(row[1])).slice(0,16);
  if(!series.length)return null;
  const canvas=document.createElement('canvas');
  canvas.width=920;canvas.height=60+series.length*42;
  const ctx=canvas.getContext('2d'),peak=Math.max(1,...series.map(r=>Math.abs(r[1])));
  ctx.fillStyle='#f1f6fa';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.font='18px Malgun Gothic';
  for(const [i,[label,value]] of series.entries()){
    const y=40+i*42;
    ctx.fillStyle='#1b3955';ctx.fillText(String(label),20,y,235);ctx.fillText(String(value),740,y,160);
    ctx.fillStyle='#2773a5';ctx.fillRect(270,y-17,440*Math.abs(value)/peak,16);
  }
  return {image:canvas.toDataURL(),ratio:canvas.height/canvas.width,text:'분석 결과 차트'};
}
export function reportMap(rows){
  const points=mappedPoints(rows);
  if(!points.length)return {};
  const canvas=document.createElement('canvas');canvas.width=880;canvas.height=460;
  const ctx=canvas.getContext('2d'),xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const xmin=Math.min(...xs),ymin=Math.min(...ys),xmax=Math.max(...xs),ymax=Math.max(...ys);
  const xspan=Math.max(.001,xmax-xmin),yspan=Math.max(.001,ymax-ymin);
  ctx.fillStyle='#f1f6fa';ctx.fillRect(0,0,880,460);
  ctx.strokeStyle='#c6d8e6';ctx.strokeRect(50,28,780,370);
  ctx.fillStyle='#206ca4';
  for(const {x,y} of points){
    ctx.beginPath();ctx.arc(65+750*(x-xmin)/xspan,382-340*(y-ymin)/yspan,6,0,2*Math.PI);ctx.fill();
  }
  const caption=`저장 자료의 좌표 ${points.length}개 · 경도 ${xmin.toFixed(3)}~${xmax.toFixed(3)} · 위도 ${ymin.toFixed(3)}~${ymax.toFixed(3)}`;
  ctx.font='18px Malgun Gothic';ctx.fillText(caption,50,433);
  return {image:canvas.toDataURL(),ratio:460/880,text:caption};
}
const textParts=(text,options={})=>String(text||'').split(/\r?\n/).filter(Boolean).map(line=>({text:line,...options}));
function refParts(ref){
  return sourceLines(ref).flatMap(line=>{
    const pieces=line.split(' · '),url=pieces.find(p=>/^https:\/\/\S+$/.test(p));
    return url?[{text:pieces.filter(p=>p!==url).join(' · ')},{text:url}]:[{text:line}];
  });
}
export function documentDocx(report,sample=false){
  const {settings,sections}=report,parts=[];
  const references=new Map(documentReferences(report).map(ref=>[ref.id+':'+ref.version,ref]));
  parts.push({text:report.title,style:'Title'},...textParts(report.subtitle,{style:'Subtitle'}));
  if(settings.cover){
    parts.push(...textParts([settings.author,settings.organization,settings.date].filter(Boolean).join(' · ')),{text:'문서 목차',style:'Heading1'},
      ...sections.map((section,i)=>({text:sectionLabel(section,i,sections)})),{pageBreak:true});
  }
  for(const [index,section] of sections.entries()){
    parts.push({text:sectionLabel(section,index,sections),style:'Heading1'});
    for(const block of section.blocks){
      const {type,text,ref,format}=block;
      if(ref){
        parts.push({text:ref.title,style:'Heading2'});
        if(['full','summary','source'].includes(format))parts.push(...refParts(ref));
        if(['full','table','metrics','sample'].includes(format)&&ref.rows?.length)parts.push({rows:displayRows(format==='metrics'?ref.rows.slice(0,5):ref.rows,settings.unit)});
        if(format==='chart'){const figure=chartImage(ref.rows);if(figure)parts.push(figure);}
        if(format==='map'&&block.image)parts.push({image:block.image,ratio:block.ratio,text});
      }else if(type==='image'&&block.image)parts.push({image:block.image,text,ratio:block.ratio});
      else if(type==='rule'||type==='break')parts.push(type==='rule'?{rule:true}:{pageBreak:true});
      else if(type==='table'){const rows=userRows(text);if(rows.length)parts.push({rows});}
      else {
        if(type==='ai')parts.push({text:'AI 초안 · 검토 필요',italic:true});
        const {bold,italic,underline,color,align,size}=block;
        parts.push(...textParts(text,{bold,italic,underline,color,align,size,
          ...(type==='heading'?{style:'Heading'+(['1','2','3'].includes(String(block.level))?block.level:2)}:{}),
          ...(['bullet','numbered','checklist'].includes(type)?{list:type}:{}),
          ...(type==='quote'?{italic:true}:{})}));
      }
    }
    if(index<sections.length-1)parts.push({pageBreak:true});
  }
  if(references.size)parts.push({pageBreak:true},{text:'부록. 데이터 출처 및 산출 근거',style:'Heading1'},
    ...[...references.values()].flatMap(ref=>[{text:ref.title,style:'Heading2'},...refParts(ref)]));
  return createStudioDocx({settings:{...settings,sample:sample||[...references.values()].some(ref=>ref.lines?.some(line=>line.includes('시연 자료'))||ref.provenance?.some(p=>p.sample))},parts});
}
