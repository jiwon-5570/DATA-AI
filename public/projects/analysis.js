import {escapeHtml as e} from '../core/ui.js';
import {profileRows} from '../analysis/profiling.js';
import {workCard,workTable} from './budget-views.js';
import {datasetColumns,legacyPreview,datasetRange} from '../analysis/dataset-model.js';

const schemas={
  population:[['region','지역','동명'],['year','연도','연도'],['total','전체 인구','인구수'],['senior','고령인구','65세이상']],
  migration:[['region','지역','동명'],['year','연도','연도'],['in','전입','전입'],['out','전출','전출']],
  projection:[['region','지역','동명'],['year','기준연도','연도'],['total','인구','인구수']],
  welfare:[['region','지역','동명'],['senior','고령인구','65세이상'],['supply','시설 수 또는 공급 정원','시설수']],
  accessibility:[['name','대상지·시설 이름','시설명'],['lat','위도','위도'],['lng','경도','경도'],['type','구분 (수요·시설·후보)','구분']],
  commerce:[['area','상권','상권'],['period','기간 (YYYY-MM)','기간'],['category','업종','업종'],['sales','매출','매출'],['visits','유동인구','유동인구']],
  vacancy:[['area','상권','상권'],['status','점포 상태 (영업·공실·폐업)','상태']],
  safety:[['region','지역','동명'],['exposure','위험요인 수치','위험'],['vulnerability','취약성 수치','취약성']]
};
export const analysisSections=new Set([...Object.keys(schemas),'statistics']);
export const analysisFields=section=>(schemas[section]||[]).map(([key])=>key);
export function compatibleAnalyses(source,ids) {
  if(legacyPreview(source)) return [];
  const keys=new Set(datasetColumns(source).map(key=>key.replaceAll(' ','').toLowerCase()));
  return ids.filter(id=>schemas[id]?.every(([key, ,guess])=>(id==='population'&&key==='senior')||keys.has(guess.toLowerCase())||keys.has(key.toLowerCase())));
}
const positive=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
const n=value=>value==null||String(value).trim()===''?null:Number(String(value).replaceAll(',',''));
const str=value=>String(value??'').trim();
export const validPopulationRecord=(year,total)=>/^\d{4}$/.test(str(year))&&positive(n(total));
const group=(rows,key)=>Map.groupBy(rows,key);
const percent=(next,before)=>before>0?(next-before)/before*100:null;
export const formatAnalysisValue=value=>value==null?'자료 없음':typeof value==='number'?value.toLocaleString('ko-KR',{maximumFractionDigits:3}):value;
export function distanceMeters(a,b) {
  const rad=Math.PI/180;
  const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lng-a.lng)*rad/2)**2;
  return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function groupedSpecialist(section,limit=Infinity) {
  const aggregate=new Map();
  let used=0,characters=0;
  function entry(key) {
    if(!aggregate.has(key)) {
      characters+=key.length;
      if(aggregate.size>=limit||Number.isFinite(limit)&&characters>2000000) throw new Error('저장 가능한 분석 그룹 크기를 초과했습니다. 지역이나 기간 조건을 좁혀 주세요.');
      aggregate.set(key,[0,0,0]);
    }
    return aggregate.get(key);
  }
  return {
    add(row) {
      const area=str(row.area);
      if(section==='commerce') {
        const category=str(row.category),period=str(row.period),sales=n(row.sales),visits=n(row.visits);
        if(!area||!category||!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)||!positive(sales)||!positive(visits)) return;
        const group=entry(JSON.stringify([area,period,category]));
        group[0]+=sales;group[1]+=visits;group[2]++;
      } else {
        const status=str(row.status);
        if(!area||!['영업','공실','폐업'].includes(status)) return;
        const group=entry(area);
        group[0]++;group[1]+=Number(status==='공실');group[2]+=Number(status==='폐업');
      }
      used++;
    },
    result() {
      if(section==='commerce') return {used,headers:['상권','기간','업종','총 매출','유동인구 집계','유효 행','전년 동월 매출 변화 (%)'],
        rows:[...aggregate].map(([key,values])=>{
          const [area,period,category]=JSON.parse(key),before=(Number(period.slice(0,4))-1)+period.slice(4);
          return [area,period,category,...values,percent(values[0],aggregate.get(JSON.stringify([area,before,category]))?.[0])];
        }),note:'유동인구는 원본 측정 단위의 합이며 중복 방문을 제거한 고유 인원으로 해석할 수 없습니다.'};
      return {used,headers:['상권','확인 점포','공실','폐업','공실률 (%)','폐업 상태 비율 (%)'],
        rows:[...aggregate].map(([area,[count,empty,closed]])=>[area,count,empty,closed,count>closed?100*empty/(count-closed):null,100*closed/count]),
        note:'한 행은 점포 한 곳으로 가정합니다. 폐업 상태 비율은 기간 폐업률과 구분됩니다.'};
    }
  };
}
export function analyzeRows(section,sources,mapping,options={}) {
  const source=sources.find(item=>item.id===mapping.source);
  if (!source) throw new Error('분석할 연결 자료를 선택하세요.');
  if(legacyPreview(source)) throw new Error('이전 미리보기 등록본은 전체 분석에 사용할 수 없습니다.');
  if (section==='statistics') {
    const p=profileRows(source.rows);
    return {headers:['컬럼','유형','결측','고유 값','최솟값','최댓값','합계','평균'],rows:p.columns.map(c=>[c.name,c.type,c.missing,c.unique,c.min,c.max,c.sum,c.average]),note:`${p.rowCount}행 · 중복 ${p.duplicates}행 · 결측 ${p.missing}개`,provenance:[source]};
  }
  const fields=schemas[section];
  const sourceById=new Map(sources.map(item=>[item.id,item]));
  const second=sourceById.get(mapping.secondary);
  const wantsJoin=section==='welfare'&&second&&second!==source;
  if(wantsJoin&&legacyPreview(second)) throw new Error('이전 미리보기 등록본은 결합에 사용할 수 없습니다.');
  if (wantsJoin&&(!mapping.key||!mapping.secondaryKey)) throw new Error('결합에 사용할 양쪽 지역 키를 선택하세요.');
  const keysBySource=new Map([[source.id,new Set(datasetColumns(source))]]);
  if (wantsJoin) keysBySource.set(second.id,new Set(datasetColumns(second)));
  for (const [key] of fields) {
    if (key==='senior'&&section==='population'&&!mapping[key]) continue;
    const owner=wantsJoin&&key==='supply'?second:source;
    if (!keysBySource.get(owner.id).has(mapping[key])) throw new Error('필수 열 매핑을 확인하세요.');
  }
  if (wantsJoin&&(!keysBySource.get(source.id).has(mapping.key)||!keysBySource.get(second.id).has(mapping.secondaryKey))) throw new Error('결합 키가 원본 열에 없습니다.');
  const secondGroups=wantsJoin?group(second.rows,row=>str(row[mapping.secondaryKey])):null;
  const rows=source.rows.map(raw=>Object.fromEntries(fields.map(([key])=>{
    if (wantsJoin&&key==='supply') {
      const lookup=str(raw[mapping.key]);
      const matches=lookup?secondGroups.get(lookup):null;
      const values=(matches||[]).map(row=>n(row[mapping[key]]));
      return [key,values.length&&values.every(positive)?values.reduce((a,b)=>a+b,0):null];
    }
    return [key,raw[mapping[key]]];
  })));
  let headers, output=[], note='';
  const byRegion=group(rows.filter(r=>str(r.region)),r=>str(r.region));
  if (section==='population'||section==='projection') {
    const projection=section==='projection';
    const rate=options.rate===''||options.rate==null?null:Number(options.rate);
    const years=Number(options.years||5);
    if (projection&&(!Number.isInteger(years)||years<1||years>50||(rate!==null&&(!Number.isFinite(rate)||rate<=-100||rate>100)))) throw new Error('전망 기간과 변화율을 확인하세요.');
    headers=projection?['지역','기준연도','기준 인구','연 변화율 (%)','전망연도','예상 인구']:['지역','기준연도','인구','고령인구 비율 (%)','전년 대비 변화율 (%)'];
    for (const [region,items] of byRegion) {
      const totals=[...group(items.filter(r=>validPopulationRecord(r.year,r.total)),r=>Number(r.year))].sort((a,b)=>a[0]-b[0]);
      const unique=totals.filter(([,entries])=>entries.length===1).map(([year,[r]])=>[year,n(r.total),n(r.senior)]);
      const levels=new Map(unique.map(([y,total])=>[y,total]));
      if (projection) {
        if (!unique.length) continue;
        const [end,base]=unique.at(-1), [start,first]=unique[0];
        const growth=rate??(unique.length>=2&&first>0&&base>0?((base/first)**(1/(end-start))-1)*100:null);
        const forecast=growth==null?null:Math.round(base*(1+growth/100)**years);
        output.push([region,end,base,growth,end+years,Number.isSafeInteger(forecast)?forecast:null]);
      } else output.push(...unique.map(([year,total,senior])=>[region,year,total,positive(senior)&&senior<=total&&total>0?senior/total*100:null,percent(total,levels.get(year-1))]));
    }
    note=projection?'연복리 추세 또는 입력 가정을 적용한 전망입니다. 기초 자료가 부족하면 추세를 추정하지 않습니다.':'지역·연도 중복 행은 합산하지 않습니다. 전년 대비는 연속 연도 자료만 비교합니다.';
  } else if (section==='migration') {
    headers=['지역','연도','전입','전출','순이동'];
    output=rows.filter(r=>str(r.region)&&/^\d{4}$/.test(str(r.year))&&positive(n(r.in))&&positive(n(r.out))).map(r=>[r.region,r.year,n(r.in),n(r.out),n(r.in)-n(r.out)]);
  } else if (section==='welfare') {
    headers=['지역','고령인구','공급량','고령인구 1천 명당 공급'];
    output=[...byRegion].filter(([,items])=>items.length===1).map(([region,[r]])=>[region,n(r.senior),n(r.supply),n(r.senior)>0&&positive(n(r.supply))?n(r.supply)/n(r.senior)*1000:null]);
    note='공급 열에 선택한 단위를 일관되게 사용하세요. 같은 지역의 수요 레코드가 중복되면 집계에서 제외합니다.';
  } else if (section==='accessibility') {
    headers=['수요 지점','기존 최단거리 (m)','후보 포함 최단거리 (m)','기준 거리 초과'];
    const radius=Number(options.radius||1000);
    if (!Number.isFinite(radius)||radius<=0) throw new Error('기준 거리를 확인하세요.');
    const valid=rows.map(r=>({...r,lat:n(r.lat),lng:n(r.lng)})).filter(r=>r.lat!=null&&r.lng!=null&&Math.abs(r.lat)<=90&&Math.abs(r.lng)<=180);
    const nearest=(r,sites)=>sites.reduce((best,s)=>Math.min(best,distanceMeters(r,s)),Infinity);
    const facilities=valid.filter(r=>str(r.type)==='시설'), candidates=valid.filter(r=>str(r.type)==='후보');
    output=valid.filter(r=>str(r.type)==='수요').map(r=>{
      const current=nearest(r,facilities), projected=nearest(r,[...facilities,...candidates]);
      return [r.name,Number.isFinite(current)?current:null,Number.isFinite(projected)?projected:null,!Number.isFinite(current)?'시설 자료 없음':current>radius?'초과':'범위 내'];
    });
    note='직선거리 기준입니다. 후보 포함 수치는 모든 후보를 포함한 가정이며 도로망 통행시간은 별도 자료가 필요합니다.';
  } else if (section==='commerce'||section==='vacancy') {
    const calculator=groupedSpecialist(section);
    rows.forEach(row=>calculator.add(row));
    return {...calculator.result(),provenance:[source]};
  } else {
    const weight=Number(options.weight??50);
    if (!Number.isFinite(weight)||weight<0||weight>100) throw new Error('위험 가중치는 0~100으로 입력하세요.');
    const valid=rows.filter(r=>str(r.region)&&positive(n(r.exposure))&&positive(n(r.vulnerability)));
    const maxima=valid.reduce(([a,b],r)=>[Math.max(a,n(r.exposure)),Math.max(b,n(r.vulnerability))],[0,0]);
    headers=['지역','위험요인','취약성','우선 검토 점수'];
    output=valid.map(r=>[r.region,n(r.exposure),n(r.vulnerability),(maxima[0]?n(r.exposure)/maxima[0]*weight:0)+(maxima[1]?n(r.vulnerability)/maxima[1]*(100-weight):0)]).sort((a,b)=>b[3]-a[3]);
    note='자료 범위 내 최댓값 기준 상대 점수입니다. 공식 위험 등급이나 사고 확률이 아닙니다.';
  }
  return {headers,rows:output,note:note||'지표에 필요한 값이 빠진 행은 계산에서 제외합니다.',provenance:[source,...(wantsJoin?[second]:[])]};
}

export function analysisView(section,sources,saved) {
  sources=sources.filter(source=>!legacyPreview(source));
  if (!sources.length) return workCard('자료 연결 필요','<p>먼저 데이터 및 근거자료에서 파일 또는 API 자료를 등록하세요.</p>');
  const source=sources.find(s=>s.id===saved?.mapping?.source)||sources.find(s=>s.id.startsWith('demo-'))||
    sources.find(s=>s.dataset?.kind!=='sample')||sources[0];
  const second=sources.find(s=>s.id===saved?.mapping?.secondary);
  const options=(items,value)=>items.map(([id,name])=>`<option value="${e(id)}" ${id===value?'selected':''}>${e(name)}</option>`).join('');
  const columnOptions=(item,value)=>options([['','선택'],...datasetColumns(item).map(key=>[key,key])],value);
  const sourceOptions=sources.map(s=>[s.id,s.name+' · '+(s.sample?'시연':datasetRange(s))]);
  const settings={projection:[['years','전망 기간 (년)',5,1,50],['rate','연 변화율 가정 (%)','',-99,100]],accessibility:[['radius','기준 직선거리 (m)',1000,1,100000]],safety:[['weight','위험요인 가중치 (%)',50,0,100]]};
  const fields=(schemas[section]||[]).map(([key,label,guess])=>{
    const owner=key==='supply'&&second?second:source;
    const match=datasetColumns(owner).find(name=>[guess,key].includes(name));
    return `<label>${label}<select name="map-${key}">${columnOptions(owner,saved?.mapping?.[key]??match??'')}</select></label>`;
  }).join('');
  const keys=section==='welfare'?`<label>공급 자료 (선택)<select name="secondary" data-analysis-picker>${options([['','같은 자료'],...sourceOptions.filter(([id])=>id!==source.id)],second?.id||'')}</select></label>${second?`<label>수요 자료 결합 키<select name="map-key">${columnOptions(source,saved?.mapping?.key??'동명')}</select></label><label>공급 자료 결합 키<select name="map-secondaryKey">${columnOptions(second,saved?.mapping?.secondaryKey??'동명')}</select></label>`:''}`:'';
  const result=saved?.result;
  return workCard('원본 자료 및 열 매핑',`<form class="form work-form" data-analysis-form><div class="work-fields"><label>원본 자료<select name="source" data-analysis-picker>${options(sourceOptions,source.id)}</select></label>${keys}${fields}${(settings[section]||[]).map(([key,label,value,min,max])=>`<label>${label}<input name="opt-${key}" type="number" step="any" min="${min}" max="${max}" value="${e(saved?.options?.[key]??value)}"></label>`).join('')}</div><div class="form-actions"><button class="btn primary">분석 실행 및 저장</button><button class="btn" type="button" data-analysis-stop hidden>작업 취소</button></div><p role="status" data-analysis-status></p></form>`)+
    (result?.scope?workCard('분석 범위 및 근거',workTable(['데이터셋','범위','원본 범위','입력','필터 제외','처리 제외','원본 버전','열'],result.provenance.map(ref=>[
      e(ref.name),e(ref.range),e(ref.rootRows),e(ref.rowCount),e(ref.filteredRows),e(ref.excludedRows),e(ref.originalVersion||ref.version),e(ref.columns?.join(', '))
    ]))+`<p class="note">실행 ${e(saved.at)} · 처리된 입력 ${e(result.scope.inputRows)}행${result.scope.used==null?'':' · 계산에 사용 '+e(result.scope.used)+'행'} · 결과 ${e(result.rows.length)}행</p>`):'')+
    (result?workCard('저장된 분석 결과',`<p class="note">${e(result.note)} · ${e(result.provenance.map(s=>s.name+' v'+(s.version||1)).join(', '))}</p>${result.provenance.some(ref=>!sources.some(s=>s.id===ref.id&&(s.version||1)===(ref.version||1)))?'<p class="form-error">원본이 변경되었습니다. 분석을 다시 실행하세요.</p>':''}${workTable(result.headers,result.rows.slice(0,300).map(row=>row.map(value=>e(formatAnalysisValue(value)))))}<button type="button" class="btn" data-action="analysis-export">결과 CSV</button>`):'');
}
