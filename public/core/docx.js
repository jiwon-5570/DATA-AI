const encoder=new TextEncoder();
const escapeXml=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));

function crc32(bytes) {
  let crc=0xffffffff;
  for (const byte of bytes) {
    crc^=byte;
    for (let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^0xffffffff)>>>0;
}
const u16=value=>new Uint8Array([value&255,(value>>>8)&255]);
const u32=value=>new Uint8Array([value&255,(value>>>8)&255,(value>>>16)&255,(value>>>24)&255]);
const join=parts=>{const size=parts.reduce((n,p)=>n+p.length,0),out=new Uint8Array(size);let offset=0;for(const part of parts){out.set(part,offset);offset+=part.length;}return out;};

function zip(files) {
  const local=[],central=[];let offset=0;
  for (const [name,content] of Object.entries(files)) {
    const filename=encoder.encode(name),data=typeof content==='string'?encoder.encode(content):content,crc=crc32(data);
    const header=join([u32(0x04034b50),u16(20),u16(0),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(filename.length),u16(0),filename]);
    local.push(header,data);
    central.push(join([u32(0x02014b50),u16(20),u16(20),u16(0),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(filename.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),filename]));
    offset+=header.length+data.length;
  }
  const directory=join(central),body=join(local);
  return new Blob([body,directory,join([u32(0x06054b50),u16(0),u16(0),u16(central.length),u16(central.length),u32(directory.length),u32(body.length),u16(0)])],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}

const paragraph=(text,style='')=>`<w:p>${style?`<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`:''}<w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
const reportLine=line=>{
  const point=String(line??'').match(/^\s*(?:([-*•])|(\d+[.)]))\s+(.+)$/);
  return point?`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${point[1]?1:2}"/></w:numPr></w:pPr>
    <w:r><w:t xml:space="preserve">${escapeXml(point[3])}</w:t></w:r></w:p>`:paragraph(line);
};
const table=rows=>`<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders></w:tblPr>${rows.map(row=>`<w:tr>${row.map(cell=>`<w:tc><w:p><w:r><w:t>${escapeXml(cell)}</w:t></w:r></w:p></w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;

export function createWorkspaceDocx(title,sections,{subtitle='',date=''}={}) {
  return packageDocument(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraph(title,'Title')}${subtitle?paragraph(subtitle,'Subtitle'):''}${date?paragraph('작성일 '+date):''}${sections.map(({heading,level,lines=[],rows})=>paragraph(heading,level===2?'Heading2':'Heading1')+lines.map(reportLine).join('')+(rows?.length?table(rows):'')).join('')}<w:sectPr/></w:body></w:document>`);
}

export function createStudioDocx(report) {
  const {settings,parts}=report,files={},relations=[];
  const word='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const relationship='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const relate=(type,target,external=false)=>{
    const id='rId'+(relations.length+3);
    relations.push(`<Relationship Id="${id}" Type="${relationship}/${type}" Target="${escapeXml(target)}"${external?' TargetMode="External"':''}/>`);
    return id;
  };
  function styled(part){
    const align=['left','center','right'].includes(part.align)?part.align:'left';
    const size=Math.min(32,Math.max(8,Number(part.size)||settings.fontSize||11))*2;
    const color=/^#[\da-f]{6}$/i.test(part.color||'')?'<w:color w:val="'+part.color.slice(1)+'"/>':'';
    const style=part.style?`<w:pStyle w:val="${escapeXml(part.style)}"/>`:'';
    const numbered=part.list?`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${part.list==='numbered'?2:1}"/></w:numPr>`:'';
    const sizeXml=part.style&&!part.size?'':`<w:sz w:val="${Math.round(size)}"/>`;
    const contents=`<w:r><w:rPr>${part.bold?'<w:b/>':''}${part.italic?'<w:i/>':''}${color}${sizeXml}${part.underline?'<w:u w:val="single"/>':''}</w:rPr><w:t xml:space="preserve">${escapeXml(part.text)}</w:t></w:r>`;
    const target=/^https:\/\/\S+$/.test(part.text||'')?relate('hyperlink',part.text,true):null;
    return `<w:p><w:pPr>${style}${numbered}<w:spacing w:line="${Math.round((settings.lineHeight||1.6)*240)}" w:lineRule="auto"/><w:jc w:val="${align}"/></w:pPr>${target?`<w:hyperlink r:id="${target}">${contents}</w:hyperlink>`:contents}</w:p>`;
  }
  function image(part){
    const match=/^data:image\/(png|jpeg);base64,([a-z0-9+/]+=*)$/i.exec(part.image||'');
    if(!match)return '';
    const number=relations.length+1,ext=match[1]==='png'?'png':'jpg',name='media/figure-'+number+'.'+ext;
    files['word/'+name]=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));
    const rel=relate('image',name),ratio=Number(part.ratio)>0?Number(part.ratio):.56;
    const cx=Math.round(Math.min(4600000,6200000/ratio)),cy=Math.round(cx*ratio);
    return `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${number}" name="Figure ${number}" descr="${escapeXml(part.text)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${number}" name="${escapeXml(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }
  const body=parts.map(part=>part.pageBreak?'<w:p><w:r><w:br w:type="page"/></w:r></w:p>':part.rule?
    '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4"/></w:pBdr></w:pPr></w:p>':part.rows?table(part.rows):part.image?image(part)+paragraph(part.text):styled(part)).join('');
  let [width,height]=settings.size==='Letter'?[12240,15840]:[11906,16838];
  if(settings.direction==='landscape')[width,height]=[height,width];
  const margin=Math.round(Math.min(35,Math.max(8,Number(settings.margin)||20))*56.693);
  const repeated=[];
  if(settings.header||settings.sample){
    files['word/header.xml']=`<w:hdr xmlns:w="${word}">${paragraph([settings.header,settings.sample?'시연 자료 포함':''].filter(Boolean).join(' · '))}</w:hdr>`;
    repeated.push(`<w:headerReference w:type="default" r:id="${relate('header','header.xml')}"/>`);
  }
  if(settings.footer||settings.pageNumbers){
    files['word/footer.xml']=`<w:ftr xmlns:w="${word}">${paragraph(settings.footer)}${settings.pageNumbers?'<w:p><w:fldSimple w:instr="PAGE"/></w:p>':''}</w:ftr>`;
    repeated.push(`<w:footerReference w:type="default" r:id="${relate('footer','footer.xml')}"/>`);
  }
  const doc=`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${word}" xmlns:r="${relationship}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}<w:sectPr>${repeated.join('')}
    <w:pgSz w:w="${width}" w:h="${height}"${settings.direction==='landscape'?' w:orient="landscape"':''}/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}"/></w:sectPr></w:body></w:document>`;
  return packageDocument(doc,{files,relations,styleFont:settings.font==='serif'?'Batang':settings.font==='sans-serif'?'Arial':'Malgun Gothic'});
}

export function createPolicyDocx({title,region,module,variables,result,sources,scenarioName}) {
  const money=value=>new Intl.NumberFormat('ko-KR').format(value)+'원';
  const document=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    ${paragraph('CITY TWIN AI','Title')}${paragraph(title,'Title')}${paragraph(`${region} · ${scenarioName}`)}${paragraph('정책 시뮬레이션 보고서','Subtitle')}
    ${paragraph('1. 사업 개요','Heading1')}${paragraph(`정책 분야: ${module.label}`)}${paragraph(`분석 일시: ${new Date(result.calculatedAt).toLocaleString('ko-KR')}`)}
    ${paragraph('2. 정책 변수','Heading1')}${table(module.fields.map(([key,label,unit])=>[label,new Intl.NumberFormat('ko-KR').format(variables[key])+unit]))}
    ${paragraph('3. 예산 편성안 및 산출 근거','Heading1')}${table([['항목','산출식','금액'],['초기 설치비',`${variables.units} × ${money(variables.installCost)}`,money(result.installation)],['전체 운영비',`${variables.units} × ${money(variables.operatingCost)} × ${variables.years}`,money(result.operations)],['총 사업비','설치비 + 운영비',money(result.total)],['잔여 예산','가용 예산 - 총 사업비',money(result.remaining)]])}
    ${paragraph('4. 정책 시행 전후 예상 결과','Heading1')}${table([['지표','시행 전','시행 후 예상','변화'],['서비스 접근률',result.before.toFixed(1)+'%',result.after.toFixed(1)+'%',result.change.toFixed(1)+'%p'],[module.beneficiaryLabel,'-',new Intl.NumberFormat('ko-KR').format(result.beneficiaries)+'명','시나리오 추정']])}
    ${paragraph('5. 사용 데이터','Heading1')}${sources.length?sources.map(source=>paragraph(`${source.name} · ${source.provider} · ${source.rows.length}행`)).join(''):paragraph('연결된 데이터 없음')}
    ${paragraph('6. 분석 방법 및 한계','Heading1')}${paragraph(result.method)}${paragraph('본 결과는 사용자 입력 조건과 연결 데이터에 따른 시나리오 결과이며 실제 정책 효과를 보장하지 않습니다. 시설 위치, 도로망 접근성, 법적 제약 및 공식 단가는 별도 검증이 필요합니다.')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`;
  return packageDocument(document);
}

function packageDocument(document,{files={},relations=[],styleFont='Malgun Gothic'}={}) {
  const styles=[['Normal','Normal',22,false],['Title','Title',46,true],['Subtitle','Subtitle',27,false],['Heading1','heading 1',30,true],['Heading2','heading 2',25,true],['Heading3','heading 3',23,true]];
  return zip({
    '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>'.replace('</Types>',`<Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>${Object.keys(files).filter(name=>/^word\/(header|footer)\.xml$/.test(name)).map(name=>`<Override PartName="/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${name.slice(5,-4)}+xml"/>`).join('')}</Types>`),
    '_rels/.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/_rels/document.xml.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>'.replace("</Relationships>",relations.join("")+"</Relationships>"),
    'word/numbering.xml':`<?xml version="1.0" encoding="UTF-8"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      ${[['bullet','•'],['decimal','%1.']].map(([format,marker],index)=>`<w:abstractNum w:abstractNumId="${index}"><w:multiLevelType w:val="singleLevel"/>
        <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${marker}"/><w:lvlJc w:val="left"/>
        <w:pPr><w:tabs><w:tab w:val="num" w:pos="720"/></w:tabs><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>`).join('')}
      <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
    'word/styles.xml':`<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${styles.map(([id,name,size,bold])=>
      `<w:style w:type="paragraph" w:styleId="${id}"${id==='Normal'?' w:default="1"':''}><w:name w:val="${name}"/>${id==='Normal'?'':'<w:basedOn w:val="Normal"/>'}
      ${id.startsWith('Heading')?`<w:pPr><w:keepNext/><w:outlineLvl w:val="${Number(id.at(-1))-1}"/></w:pPr>`:''}
      <w:rPr><w:rFonts w:ascii="${escapeXml(styleFont)}" w:hAnsi="${escapeXml(styleFont)}" w:eastAsia="${escapeXml(styleFont)}"/>${bold?'<w:b/>':''}<w:sz w:val="${size}"/></w:rPr></w:style>`).join('')}</w:styles>`,
    'word/document.xml':document,...files
  });
}
