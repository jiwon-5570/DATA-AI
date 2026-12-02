import {criteria,evaluateBudget,budgetScore,money,optimizeBudget,sum,simulateProgram} from './budget.js';
import {escapeHtml as e} from '../core/ui.js';

const fmt=value=>value==null?'—':Number(value).toLocaleString('ko-KR');
const field=(label,key,value='',type='text',attr='')=>`<label>${label}<input name="${key}" type="${type}" value="${e(value)}" ${attr}></label>`;
const number=(label,key,value=0,max=1e14)=>field(label,key,value,'number',`min="0" max="${max}" step="1" required`);
const select=(label,key,options,value)=>`<label>${label}<select name="${key}">${options.map(([id,text])=>`<option value="${e(id)}" ${id===value?'selected':''}>${e(text)}</option>`).join('')}</select></label>`;
const button=(label,action,id='')=>`<button type="button" class="btn" data-budget-action="${action}" data-key="${e(id)}">${label}</button>`;
const form=(key,body,label='저장',id='')=>`<form class="form work-form" data-budget-form="${key}" data-key="${e(id)}"><div class="work-fields">${body}</div><button class="btn primary">${label}</button></form>`;
export const workCard=(title,body)=>`<section class="card work-card"><h2>${title}</h2>${body}</section>`;
export const workTable=(headers,rows)=>rows.length?`<div class="table-wrap"><table><thead><tr>${headers.map(item=>`<th>${e(item)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(item=>`<td>${item}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<p class="note">등록된 항목이 없습니다.</p>';
const cells=values=>values.map(value=>e(value));
const list=items=>items.length?`<ul>${items.map(item=>`<li>${e(item)}</li>`).join('')}</ul>`:'<p>확인된 항목이 없습니다.</p>';
const renderMoney=(value,unit)=>value==null?'—':(value/unit).toLocaleString('ko-KR',{maximumFractionDigits:8})+({'1':'원','10000':'만 원','1000000':'백만 원','100000000':'억 원'}[unit]||'원');
export function budgetView(section,model,project,sources,href) {
  const result=evaluateBudget(model), {fiscal,programs,scenarios}=model;
  const m=value=>renderMoney(value,model.unit||1);
  const unit=form('unit',select('표시 단위','unit',[[1,'원'],[10000,'만 원'],[1000000,'백만 원'],[100000000,'억 원']],model.unit||1),'적용');
  const moneyTable=(title,values)=>workCard(title,workTable(['항목','금액'],Object.entries(values).map(([name,value])=>cells([name,m(value)]))));
  const chart=(title,values)=>workCard(title,Object.entries(values).length?`<div class="work-chart">${Object.entries(values).map(([name,value])=>`<label><span>${e(name)} · ${m(value)}</span><meter min="0" max="${Math.max(1,...Object.values(values))}" value="${value}"></meter></label>`).join('')}</div>`:'<p class="note">집계할 자료가 없습니다.</p>');
  const warnings=()=>workCard('재정·제약 검증',list([...result.violations,...result.warnings]));
  const programFields=p=>[
    field('사업명','name',p.name,'text','required maxlength="120"'),field('분야','sector',p.sector,'text','required'),field('담당 부서','department',p.department),
    select('사업 구분','kind',[['new','신규'],['continued','계속']],p.kind||'new'),field('대상 지역','region',p.region),field('목적','purpose',p.purpose),
    number('요구액 (원)','request',p.request),number('최소 (원)','min',p.min),number('최대 (원)','max',p.max),
    number('단위 설치비 (원)','unitCost',p.unitCost),number('연간 운영비 (원)','annual',p.annual),number('사업 기간 (년)','years',p.years??1,40),
    number('단위당 정원','capacity',p.capacity,1000000),number('최소 사업량','minimumUnits',p.minimumUnits,1000000),field('성과지표','indicator',p.indicator),
    field('위도','lat',p.lat,'number','step="any" min="-90" max="90"'),field('경도','lng',p.lng,'number','step="any" min="-180" max="180"'),
    field('산출 근거 / 원본 행','evidence',p.evidence),select('연결 원본','sourceId',[['','선택 안 함'],...sources.map(s=>[s.id,s.name])],p.sourceId||''),
    select('선행 사업','dependsOn',[['','해당 없음'],...programs.filter(item=>item.id!==p.id&&!item.archived).map(item=>[item.id,item.name])],p.dependsOn||''),
    select('동시 채택 불가','excludes',[['','해당 없음'],...programs.filter(item=>item.id!==p.id&&!item.archived).map(item=>[item.id,item.name])],p.excludes||''),
    `<label><input type="checkbox" name="mandatory" ${p.mandatory?'checked':''}> 필수 사업</label>`,
    ...criteria.map((c,i)=>field(c+' (0~100점)','score'+i,p.scores?.[i]??'','number','min="0" max="100"'))
  ].join('');
  const notice=model.sample?'<p class="sample-notice">가상 예산·사업 시연 자료 · 공식 재정 통계가 아닙니다.</p>':'';
  let content;
  switch(section) {
    case 'dashboard':
      content=workCard('편성 현황',fiscal.funds.length?workTable(['총 재원','기확정·의무 지출','일반 가용 재원','용도제한 포함 가용','배분','미배분','초과','사업'],[cells([m(result.total),m(result.committed),m(result.unrestricted),m(result.available),m(result.allocated),m(result.remaining),m(result.excess),result.lines.length])]):`<p class="note">정책사업과 재원을 등록하면 편성 현황을 계산합니다.</p><a class="btn" href="${href('finance')}">재정 자료 등록</a>`)+`<div class="work-charts">${chart('분야별 배정',result.sectors)}${chart('재원별 사용액',Object.fromEntries(result.funds.map(f=>[f.name,result.used[f.id]||0])))}${chart('연도별 운영 부담',result.future)}</div>`+workCard('사업별 요구액 및 배정액',workTable(['사업','요구액','배정액','우선순위'],result.lines.map(l=>cells([l.name,m(l.request),m(l.amount),l.score===null?'미평가':l.score.toFixed(1)]))))+warnings();break;
    case 'finance':
      content=workCard('회계 범위',form('fiscal',number('회계연도','year',fiscal.year,2200)+field('회계 구분','account',fiscal.account)+field('출처','source',fiscal.source)+field('기준일','asOf',fiscal.asOf,'date')))+
        workCard('재원과 가용금액',workTable(['재원','유형','총액','차감','가용','용도 제한','매칭률'],result.funds.map(f=>cells([f.name,f.type||'자체',m(f.amount),m(f.committed),m(f.available),f.restriction||'없음',f.match?f.match+'%':'—'])))+form('fund',field('재원명','name','','text','required')+select('유형','type',[['자체','자체'],['이전','이전']],'자체')+number('가용 전 총액 (원)','amount')+field('허용 분야 (빈칸은 전체)','restriction')+number('보조금 대비 매칭률 (%)','match',0,1000),'재원 추가'))+
        workCard('기확정·의무 지출',workTable(['항목 ID','유형','지출'],fiscal.commitments.map(c=>cells([c.id,c.kind,m(c.amount)])))+form('commitment',field('지출 항목 ID','id','','text','required')+select('재원','fundId',fiscal.funds.map(f=>[f.id,f.name]),'')+select('구분','kind',[['기확정','기확정'],['의무','의무']],'기확정')+number('지출 (원)','amount'),'지출 저장'))+
        moneyTable('연도별 운영비 한도',fiscal.limits)+workCard('한도 설정',form('limit',number('연도','year',fiscal.year+1,2240)+number('운영비 한도 (원)','amount')))+
        workCard('예산·결산 이력',workTable(['연도','회계','예산 기준','예산액','집행액','집행률','이월액','불용액','출처'],(model.history||[]).map(r=>cells([r.year,r.account,r.basis,m(r.budget),m(r.spent),r.budget?(100*r.spent/r.budget).toFixed(1)+'%':'—',m(r.carry),m(r.unused),r.source])))+
          form('finance-history',number('기준연도','year',fiscal.year,2200)+field('회계','account',fiscal.account,'text','required')+select('예산 기준','basis',[['당초','당초'],['최종','최종']], '최종')+number('기준 예산 (원)','budget')+number('실제 집행 (원)','spent')+number('이월 (원)','carry')+number('불용 (원)','unused')+field('원본 출처','source','','text','required'),'연도 기록 저장'));break;
    case 'programs':
      content=workCard('등록 사업',`<label>사업 검색 <input data-work-filter placeholder="사업명·부서·분야"></label>`+workTable(['사업명','분야','부서','요구액','배정액','평가','편집'],programs.filter(p=>!p.archived).map(p=>[...cells([p.name,p.sector,p.department,m(p.request),m(result.lines.find(l=>l.id===p.id)?.amount),budgetScore(p,model.weights)?.toFixed(1)??'미평가']),`<details><summary>상세 편집</summary>${form('program',programFields(p),'사업 저장',p.id)}${button('복제','clone-program',p.id)}${button('보관','archive-program',p.id)}</details>`]))+form('program',programFields({}),'사업 추가')+form('import',field('사업 CSV (name,sector,request,min,max)','file','','file','accept=".csv" required'),'사업 CSV 가져오기'));break;
    case 'allocation':
      content=workCard('사업별 배분액',`<form data-budget-form="allocation">${workTable(['사업','요구액',...result.funds.map(f=>f.name),'현재 배정액'],result.lines.map(line=>[
        ...cells([line.name,m(line.request)]),...result.funds.map(f=>`<input aria-label="${e(line.name+' '+f.name)}" name="${e(line.id+'/'+f.id)}" type="number" min="0" max="100000000000000" step="1" value="${line.funding[f.id]||0}" required>`),e(m(line.amount))
      ]))}<p class="note" data-allocation-total>${m(result.allocated)} · 미배분 ${m(result.remaining)}</p><button class="btn primary">배분 저장</button></form>`)+warnings();break;
    case 'scenarios':
      content=workCard('배분안 비교',workTable(['시나리오','연도 / 버전','배분','미배분','운영 부담 합계','수용 정원 합계','위반','작업'],scenarios.map(s=>[...cells([s.name,`${s.year} / ${s.revision}`,m(s.result.allocated),m(s.result.remaining),m(sum(Object.values(s.result.future))),sum(s.result.lines.map(l=>l.capacity||0)),s.result.violations.length]),button('불러오기','load-scenario',s.id)+button('복제','clone-scenario',s.id)+button('검토안 선택','select-scenario',s.id)]))+form('scenario',field('현재 배분안 이름','name','','text','required')+field('검토 의견','note'),'스냅샷 저장')+(model.selected?`<p>선택된 검토안: ${e(scenarios.find(s=>s.id===model.selected)?.name)} · ${e(model.selectionReason||'')}</p>`:''));break;
    case 'simulation': {
      const s=model.programSimulation;
      content=workCard('배분안 기반 사업 시뮬레이션',result.lines.length?form('program-simulation',select('사업','id',result.lines.map(l=>[l.id,l.name]),s?.id||'')+number('설치비 인상 (%)','costChange',s?.settings.costChange??0,100)+number('운영비 인상 (%)','operationChange',s?.settings.operationChange??0,100)+number('예상 이용률 (%)','utilization',s?.settings.utilization??100,100)+number('검토 기간 (년)','years',s?.settings.years??0,40),'계산 및 저장')+'<p class="note">기간이 0이면 등록된 사업 기간을 사용합니다.</p>':'<p>정책사업을 등록하고 배분액을 입력하세요.</p>');
      if(s) content+=workCard('사업량과 재정 부담',`<p>${e(s.name)} · 배정액 ${m(s.amount)} · 자료 버전 ${s.revision}${s.revision!==model.revision?' · 조건이 변경되어 재계산 필요':''}</p>`+workTable(['조건','설치비','기간 운영비','총사업비','사업량','예상 수혜','판정'],[[...cells(['기준',m(s.base.installation),m(s.base.operations),m(s.base.total),s.base.units??'—',s.base.beneficiaries??'—',s.base.feasible?'가용':'비용·입력 확인'])],[...cells(['변경',m(s.result.installation),m(s.result.operations),m(s.result.total),s.result.units??'—',s.result.beneficiaries??'—',s.result.feasible?'가용':'비용·입력 확인'])]]));
      break;
    }
    case 'optimization':
      content=workCard('제약 기반 배분 추천',`<p>필수 배정 후 사용자 평가 점수 순으로 배정하는 휴리스틱입니다.</p>`+form('weights',criteria.map((c,i)=>number(c,'w'+i,model.weights[i],100)).join(''),'가중치 저장')+button('추천 배분 계산','optimize')+(model.suggestion?.revision===model.revision&&model.suggestion.allocations?workTable(['사업','추천액'],evaluateBudget(model,model.suggestion.allocations).lines.map(l=>cells([l.name,m(l.amount)])))+button('추천안을 현재 배분에 적용','apply-suggestion'):'')+(model.suggestion?.revision===model.revision&&model.suggestion.reason?`<p class="form-error">${e(model.suggestion.reason)}</p>`:''))+warnings();break;
    case 'regional-impact':
      content=moneyTable('사업 위치별 예산',result.regions)+workCard('사업량과 수용 정원',workTable(['지역','사업','배정','예상 사업량','예상 정원'],result.lines.map(l=>cells([l.region,l.name,m(l.amount),l.units??'자료 필요',l.capacity??'자료 필요']))));break;
    case 'review':
      content=warnings()+workCard('담당자 검토',form('review',Object.entries({need:'사업 필요성',procedure:'사전절차 및 지침',field:'현장 검증',opinion:'종합 의견'}).map(([key,label])=>field(label,key,model.review[key])).join('')));break;
    case 'reports':
      content=workCard('편집 가능한 보고서',`<p>현재 배분 및 근거의 스냅샷을 저장합니다.</p>`+button('Word 보고서 생성','docx')+button('배분 CSV','csv')+workTable(['저장 시점','버전','작업'],model.reports.map(r=>[...cells([r.at,r.revision]),button('Word 다운로드','report-download',r.id)])));break;
  }
  return notice+unit+(content||'');
}

export function updateBudget(model,action,formData,id='') {
  const text=key=>String(formData?.get(key)||'').trim(), n=key=>money(text(key));
  const newId=()=>crypto.randomUUID();
  const revision=()=>{model.revision++;model.selected=null;};
  if (action==='unit') {model.unit=Number(text('unit'));return;}
  if (action==='program-simulation') {
    const p=model.programs.find(p=>p.id===text('id')&&!p.archived);
    if (!p) throw new Error('사업을 선택하세요.');
    const amount=sum(Object.values(model.allocations[p.id]||{}));
    const settings={costChange:n('costChange'),operationChange:n('operationChange'),utilization:n('utilization'),years:n('years')||p.years};
    model.programSimulation={id:p.id,name:p.name,amount,settings,revision:model.revision,at:new Date().toISOString(),base:simulateProgram(p,amount),result:simulateProgram(p,amount,settings)};
    return;
  }
  if (action==='finance-history') {
    const entry={year:n('year'),account:text('account'),basis:text('basis'),budget:n('budget'),spent:n('spent'),carry:n('carry'),unused:n('unused'),source:text('source')};
    if (entry.year<1900||entry.year>2200||!entry.account||!entry.source||!['당초','최종'].includes(entry.basis)) throw new Error('연도, 회계 범위 및 원본 출처를 확인하세요.');
    model.history=(model.history||[]).filter(r=>r.year!==entry.year||r.account!==entry.account||r.basis!==entry.basis).concat(entry).sort((a,b)=>a.year-b.year);
    return;
  }
  if (action==='fiscal') {
    const year=n('year');
    if (year<1900||year>2200) throw new Error('회계연도를 확인하세요.');
    Object.assign(model.fiscal,{year,account:text('account'),source:text('source'),asOf:text('asOf')});
  } else if (action==='fund') {
    if (!text('name')) throw new Error('재원명을 입력하세요.');
    model.fiscal.funds.push({id:newId(),name:text('name'),amount:n('amount'),restriction:text('restriction'),match:n('match'),type:text('type')});
  } else if (action==='commitment') {
    if (!text('id')||!model.fiscal.funds.some(f=>f.id===text('fundId'))) throw new Error('지출 ID와 재원을 확인하세요.');
    model.fiscal.commitments=model.fiscal.commitments.filter(c=>c.id!==text('id')).concat({id:text('id'),fundId:text('fundId'),amount:n('amount'),kind:text('kind')});
  } else if (action==='limit') {
    if (n('year')<=model.fiscal.year) throw new Error('회계연도 이후의 한도를 입력하세요.');
    model.fiscal.limits[n('year')]=n('amount');
  } else if (action==='program') {
    const p=Object.fromEntries(['name','sector','department','kind','region','purpose','indicator','evidence','sourceId','dependsOn','excludes'].map(key=>[key,text(key)]));
    for (const key of ['request','min','max','unitCost','annual','years','capacity','minimumUnits']) p[key]=n(key);
    if (!p.name||!p.sector||p.min>p.max||p.years<1) throw new Error('사업명, 분야, 배정 범위와 기간을 확인하세요.');
    p.id=id||newId();
    for (const [coordinate,limit] of [['lat',90],['lng',180]]) {
      if (!text(coordinate)) continue;
      const value=Number(text(coordinate));
      if (!Number.isFinite(value)||Math.abs(value)>limit) throw new Error('좌표의 범위를 확인하세요.');
      p[coordinate]=value;
    }
    if ((p.lat===undefined)!==(p.lng===undefined)) throw new Error('지도 표시에는 위도와 경도가 모두 필요합니다.');
    p.mandatory=formData.has('mandatory');
    p.scores=criteria.map((_,i)=>text('score'+i)===''?null:n('score'+i));
    model.programs=model.programs.filter(item=>item.id!==p.id).concat(p);
  } else if (action==='clone-program') {
    const p=model.programs.find(item=>item.id===id);
    model.programs.push({...p,id:newId(),name:p.name+' 복사본',mandatory:false,kind:'new'});
  } else if (action==='archive-program') {
    model.programs.find(p=>p.id===id).archived=true;
  } else if (action==='allocation') {
    model.allocations=Object.fromEntries(model.programs.filter(p=>!p.archived).map(p=>[p.id,Object.fromEntries(model.fiscal.funds.map(f=>[f.id,n(p.id+'/'+f.id)]))]));
  } else if (action==='weights') {
    const weights=criteria.map((_,i)=>n('w'+i));
    if (!sum(weights)) throw new Error('한 개 이상의 가중치가 필요합니다.');
    model.weights=weights;
  } else if (action==='optimize') {
    model.suggestion={...optimizeBudget(model),revision:model.revision};return;
  } else if (action==='apply-suggestion') {
    if (model.suggestion?.revision!==model.revision||!model.suggestion.allocations) throw new Error('현재 조건으로 추천안을 다시 계산하세요.');
    model.allocations=model.suggestion.allocations;
  } else if (action==='scenario') {
    if (!text('name')) throw new Error('배분안 이름을 입력하세요.');
    model.scenarios.push({id:newId(),name:text('name'),note:text('note'),year:model.fiscal.year,revision:model.revision,at:new Date().toISOString(),allocations:structuredClone(model.allocations),result:evaluateBudget(model)});return;
  } else if (action==='review') {
    model.review=Object.fromEntries(['need','procedure','field','opinion'].map(key=>[key,text(key)]));return;
  } else {
    const scenario=model.scenarios.find(s=>s.id===id);
    if (!scenario) return;
    if (action==='clone-scenario') {model.scenarios.push({...structuredClone(scenario),id:newId(),name:scenario.name+' 복사본'});return;}
    if (scenario.year!==model.fiscal.year) throw new Error('다른 회계연도의 배분안입니다.');
    if (action==='select-scenario') {
      const evaluated=evaluateBudget(model,scenario.allocations);
      if (evaluated.violations.length) throw new Error('현재 자료 기준으로 제약을 충족한 배분안만 선택할 수 있습니다.');
      if (!text('reason')) throw new Error('검토안 선택 이유를 입력하세요.');
      model.allocations=structuredClone(scenario.allocations);
      model.revision++;
      model.selected=id;model.selectionReason=text('reason');
      return;
    }
    if (action==='load-scenario') model.allocations=structuredClone(scenario.allocations);
  }
  revision();
}
