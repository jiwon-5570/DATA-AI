export const criteria=['필요성','긴급성','수혜 효과','비용 효과','지역 형평성','지속가능성','실행 가능성'];
export const money = value=>{
  const amount=Number(value);
  if (!Number.isSafeInteger(amount)||amount<0||amount>1e14) throw new Error('금액은 0~100조 원 범위의 정수로 입력하세요.');
  return amount;
};
export const sum = values=>values.reduce((a,b)=>a+b,0);
export function blankBudget() {
  return {fiscal:{year:new Date().getFullYear(),account:'일반회계',funds:[],commitments:[],limits:{}},programs:[],allocations:{},scenarios:[],review:{},weights:criteria.map(()=>1),revision:0,selected:null,reports:[]};
}
export function sampleBudget() {
  const model=blankBudget();
  model.sample=true;
  model.fiscal={year:2026,account:'일반회계',source:'가상 예산 편성 시연',funds:[{id:'local',name:'자체재원',amount:12000000000}],commitments:[],limits:{2027:300000000}};
  model.programs=[
    {id:'care',name:'생활 돌봄 거점 확충',sector:'복지',region:'대명10동',request:4500000000,min:1500000000,max:4500000000,unitCost:500000000,annual:60000000,years:3,capacity:150,mandatory:true,scores:[95,90,85,75,95,80,85],evidence:'가상 단가 및 수혜 가정'},
    {id:'market',name:'골목상권 환경 개선',sector:'경제',region:'봉덕1동',request:3500000000,min:500000000,max:3500000000,unitCost:250000000,annual:30000000,years:2,capacity:80,scores:[80,70,80,85,70,80,90],evidence:'가상 단가 및 수혜 가정'},
    {id:'safety',name:'보행 안전시설 정비',sector:'안전',region:'대명4동',request:4000000000,min:1000000000,max:4000000000,unitCost:200000000,annual:40000000,years:3,capacity:250,scores:[90,95,85,80,85,85,90],evidence:'가상 단가 및 수혜 가정'}
  ];
  model.allocations={care:{local:4500000000},market:{local:3500000000},safety:{local:4000000000}};
  return model;
}
export function fiscalBalance(fiscal) {
  const seen=new Set(), deductions={};
  for (const item of fiscal.commitments) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    deductions[item.fundId]=(deductions[item.fundId]||0)+money(item.amount);
  }
  const funds=fiscal.funds.map(item=>({...item,committed:deductions[item.id]||0,available:Math.max(0,money(item.amount)-(deductions[item.id]||0))}));
  return {funds,total:sum(funds.map(item=>item.amount)),committed:sum(funds.map(item=>item.committed)),available:sum(funds.map(item=>item.available)),unrestricted:sum(funds.filter(item=>!item.restriction).map(item=>item.available))};
}
export function budgetScore(program,weights) {
  if (program.scores?.length!==criteria.length||program.scores.some(value=>!Number.isFinite(value)||value<0||value>100)) return null;
  const total=sum(weights);
  return total?sum(program.scores.map((value,i)=>value*weights[i]))/total:null;
}
export const eligibleFund=(fund,program)=>!fund.restriction||fund.restriction===program.sector;
export function simulateProgram(program,budget,{costChange=0,operationChange=0,utilization=100,years=program.years}={}) {
  if (![costChange,operationChange,utilization].every(v=>Number.isFinite(v)&&v>=0&&v<=100)||!Number.isInteger(years)||years<1||years>40) throw new Error('사업 기간 및 민감도 입력을 확인하세요.');
  const unit=money(Math.round(program.unitCost*(1+costChange/100)));
  const annual=money(Math.round(program.annual*(1+operationChange/100)));
  const amount=money(budget);
  const units=unit>0?Math.floor(Math.max(0,amount-annual*years)/unit):null;
  const total=units===null?null:units*unit+annual*years;
  return {units,installation:units===null?null:units*unit,annual,operations:annual*years,total,feasible:total!==null&&total<=amount,
    beneficiaries:units!==null&&program.capacity?Math.floor(units*program.capacity*utilization/100):null,years};
}
export function evaluateBudget(model,allocations=model.allocations) {
  const balance=fiscalBalance(model.fiscal),used={},sectors={},regions={},future={},violations=[],warnings=[];
  for (const fund of balance.funds) if (fund.committed>fund.amount) violations.push(`${fund.name}: 기존 지출이 재원을 초과합니다.`);
  const programs=model.programs.filter(p=>!p.archived);
  const lines=programs.map(program=>{
    const funding=allocations[program.id]||{};
    const amount=sum(Object.values(funding).map(money));
    const fail=message=>violations.push(`${program.name}: ${message}`);
    for (const [id,value] of Object.entries(funding)) {
      if (!value) continue;
      const fund=balance.funds.find(item=>item.id===id);
      if (!fund||!eligibleFund(fund,program)) fail('사용할 수 없는 재원입니다.');
      used[id]=(used[id]||0)+value;
      if (fund?.match>0&&amount-value<Math.ceil(value*fund.match/100)) fail('보조재원 매칭 조건이 부족합니다.');
    }
    if ((amount||program.mandatory||program.kind==='continued')&&amount<program.min) fail('최소 필요 예산에 미달했습니다.');
    if (amount>program.max) fail('최대 배정액을 초과했습니다.');
    if (amount&&program.dependsOn&&!Object.values(allocations[program.dependsOn]||{}).some(Boolean)) fail('선행 사업 배정이 필요합니다.');
    if (amount&&program.excludes&&Object.values(allocations[program.excludes]||{}).some(Boolean)) fail('동시 채택할 수 없는 사업입니다.');
    const units=program.unitCost?simulateProgram(program,amount).units:null;
    if (amount&&program.minimumUnits&&(!units||units<program.minimumUnits)) fail('최소 사업량에 미달했습니다.');
    sectors[program.sector]=(sectors[program.sector]||0)+amount;
    const region=program.region||'지역 미배정';
    regions[region]=(regions[region]||0)+amount;
    if (amount&&!program.evidence&&!program.sourceId) warnings.push(`${program.name}: 사업비 근거를 확인하세요.`);
    for (let y=1;amount&&y<program.years;y++) future[model.fiscal.year+y]=(future[model.fiscal.year+y]||0)+(program.annual||0);
    return {id:program.id,name:program.name,amount,request:program.request,units,capacity:units!==null&&program.capacity?units*program.capacity:null,score:budgetScore(program,model.weights),funding,region};
  });
  for (const [id,amount] of Object.entries(used)) {
    const fund=balance.funds.find(item=>item.id===id);
    if (fund&&amount>fund.available) violations.push(`${fund.name}: 재원 한도 초과`);
  }
  for (const [year,amount] of Object.entries(future)) {
    if (model.fiscal.limits[year]!==undefined&&amount>model.fiscal.limits[year]) violations.push(`${year}년: 재정부담 한도 초과`);
    if (model.fiscal.limits[year]===undefined) warnings.push(`${year}년 재정부담 한도 확인 필요`);
  }
  const allocated=sum(lines.map(line=>line.amount));
  if (allocated>balance.available) violations.push('총 배분액이 가용예산을 초과합니다.');
  return {...balance,allocated,remaining:Math.max(0,balance.available-allocated),excess:Math.max(0,allocated-balance.available),used,sectors,regions,future,lines,violations,warnings};
}
export function optimizeBudget(model) {
  const active=model.programs.filter(p=>!p.archived);
  const required=p=>p.mandatory||p.kind==='continued';
  const score=p=>budgetScore(p,model.weights);
  const allocations={}, funds=fiscalBalance(model.fiscal).funds, remaining=Object.fromEntries(funds.map(f=>[f.id,f.available]));
  const ranked=[...active].sort((a,b)=>Number(required(b))-Number(required(a))||(score(b)??-1)-(score(a)??-1)||a.id.localeCompare(b.id));
  function place(p,target) {
    const current=allocations[p.id]||{}, next={...current};
    let left=target-sum(Object.values(current));
    for (const fund of funds.filter(f=>eligibleFund(f,p)).sort((a,b)=>Number(Boolean(b.restriction))-Number(Boolean(a.restriction))||a.id.localeCompare(b.id))) {
      if (left<=0) break;
      const matchLimit=fund.match?Math.floor(target*100/(100+fund.match)):target;
      const amount=Math.min(left,remaining[fund.id],Math.max(0,matchLimit-(current[fund.id]||0)));
      if (amount) {next[fund.id]=(current[fund.id]||0)+amount;left-=amount;}
    }
    if (left>0) return false;
    allocations[p.id]=next;
    for (const [id,amount] of Object.entries(next)) remaining[id]-=amount-(current[id]||0);
    return true;
  }
  const minimum=p=>Math.max(p.min,(p.minimumUnits||0)*(p.unitCost||0));
  for (const p of ranked.filter(required)) {
    if (minimum(p)>p.max||!place(p,minimum(p))) return {allocations:null,reason:`${p.name}의 필수 배정을 충족할 추천안을 찾지 못했습니다.`};
  }
  if (evaluateBudget(model,allocations).violations.length) return {allocations:null,reason:'필수 배정이 재원 또는 사업 제약을 충족하지 않습니다.'};
  for (const p of ranked.filter(p=>score(p)!==null)) {
    for (const target of new Set([Math.min(p.max,p.request),minimum(p)])) {
      if (target<minimum(p)||!target) continue;
      const previous=allocations[p.id], before={...remaining};
      if (!place(p,target)) continue;
      if (!evaluateBudget(model,allocations).violations.length) break;
      if (previous) allocations[p.id]=previous; else delete allocations[p.id];
      Object.assign(remaining,before);
    }
  }
  return {allocations,reason:null};
}
