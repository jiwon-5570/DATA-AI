import {columns, columnFor, dataset, metric, sourceMapping} from './data.js';
import {canUseInline,datasetColumns,datasetRange,datasetRowCount} from './analysis/dataset-model.js';

const region = '대구광역시 남구';
export const questions = {who:'누가', what:'무엇을', when:'언제', where:'어디서', why:'왜', how:'어떻게'};

const plans = [
  {
    id:'heat', specificity:2, topic:'heat', keywords:/폭염|쉼터|무더위|기온|온열/, fields:['heat','senior'],
    title:'폭염 취약 지역의 쉼터 접근성 개선', who:'폭염에 취약한 주민과 재난안전 담당 부서',
    what:'폭염 취약도가 높고 고령인구가 많은 동의 쉼터 여건을 점검',
    when:'동일 기준연도로 비교하고 폭염 기간에 운영 현황 확인',
    why:'폭염 노출과 주민 구성으로 현장 점검 대상을 좁힐 수 있습니다.',
    how:'행정동별 폭염 취약도를 비교하고 고령인구와 쉼터 위치·운영시간을 겹쳐 점검 대상을 고릅니다.',
    missing:['쉼터 위치 및 운영시간','보행망'], output:'행정동별 취약도 지도와 쉼터 점검 목록',
    action:'이용이 어려운 지역에서 쉼터 운영시간 연장이나 추가 개방을 비교합니다.'
  },
  {
    id:'care', topic:'care', keywords:/돌봄|복지|복지시설|시설수|고령/, fields:['care','facilities','senior'],
    title:'생활 돌봄 공백 지역의 서비스 확충', who:'돌봄이 필요한 주민과 복지 담당 부서',
    what:'돌봄 공백도가 높거나 수요 대비 시설이 부족한 동을 확인',
    when:'동일 기준연도로 비교하고 시범 운영 전후 이용률과 대기 시간을 확인',
    why:'인구와 시설 현황을 함께 보면 서비스 공급을 우선 확인할 동을 고를 수 있습니다.',
    how:'행정동별로 돌봄 공백도와 시설 수를 비교하고, 수용 가능 인원과 대기 수요로 점검 후보를 검증합니다.',
    missing:['시설별 정원 및 운영시간','이용자 수와 대기 현황'], output:'돌봄 공백 지도와 거점 검토 목록',
    action:'기존 시설의 운영시간 확대와 생활 돌봄 거점 추가를 비교합니다.'
  },
  {
    id:'aging', topic:'aging', keywords:/고령|어르신|노인|인구|복지/, fields:['population','senior'],
    title:'고령인구 분포를 활용한 복지 거점 검토', who:'65세 이상 주민과 복지 담당 부서',
    what:'고령인구 비율과 고령인구 규모가 큰 동을 찾아 서비스 여건을 확인',
    when:'전체 인구와 고령인구의 기준일을 맞춘 뒤 최신 자료로 비교',
    why:'고령인구 비율과 인원수를 함께 보면 인구 규모 차이를 고려해 후보를 검토할 수 있습니다.',
    how:'행정동별 65세 이상 인구를 전체 인구로 나눈 뒤 시설 위치나 정원과 함께 비교합니다.',
    missing:['복지시설 위치 및 정원'], output:'고령인구 비율 지도와 복지시설 점검 후보',
    action:'기존 복지시설의 수용 인원 확대와 신규 거점 설치를 비교합니다.'
  },
  {
    id:'transit', specificity:4, keywords:/버스|정류장|대중교통|보행|경사|교통/, fields:['senior'],
    title:'고령층의 버스정류장 접근성 개선', who:'고령 주민과 교통 담당 부서',
    what:'정류장까지 거리가 길거나 경사가 가파른 보행 경로 후보를 점검',
    when:'인구와 교통 자료의 기준 시점을 맞추고 현장 확인 후 개선 전후를 비교',
    why:'같은 거리라도 우회와 경사에 따라 주민이 겪는 이동 부담이 달라질 수 있습니다.',
    how:'행정동 또는 격자 인구를 보행망에 연결하고 정류장까지의 경로별 거리와 경사를 계산합니다.',
    missing:['버스정류장 위치','경사 정보가 있는 보행망','격자 단위 고령인구'], output:'보행 접근성 지도와 우선 현장 점검 경로',
    action:'보행로 개선과 정류장 위치 조정의 접근성 변화를 비교합니다.'
  }
];

export function describeSource(source) {
  return {
    id:source.id, name:source.name.slice(0,100), category:source.category.slice(0,50),
    sample:Boolean(source.sample), rows:datasetRowCount(source),
    columns:datasetColumns(source).slice(0,35).map(key=>key.slice(0,55)),
    range:datasetRange(source),quality:source.dataset?.qualityProfile?{
      missing:source.dataset.qualityProfile.missing?.slice(0,35),duplicateCount:source.dataset.qualityProfile.duplicateCount
    }:undefined
  };
}

function joinColumns(source) {
  const regionKey=sourceMapping(source).name;
  return columns(source.rows).filter(({key})=>key===regionKey || columnFor(key)==='name' ||
    /동코드|^동명$|지역코드|지역명|행정구역|시설코드|시설ID|정류장ID|격자ID|^id$|^code$|district|region|grid.?id/i.test(key));
}
const normalizeKey = (key,source) => key===sourceMapping(source).name || columnFor(key)==='name'?'행정동':key.replace(/[\s_-]/g,'').toLowerCase();
function keyValues(source, key) {
  return new Set(source.rows.map(row=>row[key])
    .filter(value=>typeof value==='number'||typeof value==='string')
    .map(value=>String(value).trim()).filter(Boolean));
}

export function inspectJoins(sources) {
  sources=sources.filter(canUseInline);
  const columnsBySource = sources.map(joinColumns);
  const joins = [];
  for (const [index, left] of sources.entries()) {
    for (let j=index+1;j<sources.length;j++) {
      const right=sources[j];
      for (const {key:a} of columnsBySource[index]) {
        const match=columnsBySource[j].find(({key})=>normalizeKey(a,left)===normalizeKey(key,right));
        if (!match) continue;
        const b=match.key, av=keyValues(left,a), bv=keyValues(right,b);
        const count=[...av].filter(value=>bv.has(value)).length;
        joins.push({leftId:left.id,rightId:right.id,a,b,count,total:av.size+bv.size-count,
          duplicated:left.rows.length!==av.size || right.rows.length!==bv.size});
      }
    }
  }
  return joins.sort((a,b)=>b.count-a.count).slice(0,12);
}

export function priorityDistricts(sources, topic) {
  if (!topic || !sources.length || sources.some(source=>Boolean(source.sample)!==Boolean(sources[0].sample))) return [];
  const mode=sources[0].sample?'sample':'custom';
  const custom=topic.startsWith('custom-');
  const indicator=custom?sources.find(source=>source.indicator&&'custom-'+source.id===topic):undefined;
  if (custom&&!indicator) return [];
  if (!custom && !['aging','heat','care'].includes(topic)) return [];
  const required=topic==='aging'?['population','senior']:[topic];
  if (!custom && !required.every(field=>sources.some(source=>sourceMapping(source)[field]))) return [];
  return dataset(sources,mode,indicator).map(row=>({name:row.name,value:metric(row,topic)}))
    .filter(row=>row.value!==null).sort((a,b)=>b.value-a.value);
}

function baselinePlan(plan, sources, question) {
  const relevant = sources.filter(source=>{
    const keys=datasetColumns(source);
    return plan.fields.some(field=>sourceMapping(source)[field]) || plan.keywords.test([source.name,...keys].join(' '));
  });
  const usable = relevant.filter(source=>!source.sample);
  const picked = usable.length ? usable : relevant;
  const names = picked.map(source=>source.name);
  const place = names.length ? region+' · 자료에 포함된 행정동 또는 시설' : region+' · 사용자가 지정한 대상지 확인';
  const missing=plan.missing.filter(name=>{
    if (plan.id==='transit' && name==='버스정류장 위치') return !picked.some(source=>/정류장/.test(source.name) && columns(source.rows).some(({key})=>/위도|latitude|^lat$/i.test(key)) && columns(source.rows).some(({key})=>/경도|longitude|^lng$|^lon$/i.test(key)));
    return true;
  });
  const available=new Set(picked.flatMap(source=>Object.entries(sourceMapping(source)).filter(([,key])=>key).map(([field])=>field)));
  const needed={population:'행정동별 전체 인구',senior:'행정동별 65세 이상 인구',heat:'행정동별 폭염 취약도',care:'행정동별 돌봄 공백도',facilities:'행정동별 돌봄시설 수'};
  missing.unshift(...plan.fields.filter(field=>!available.has(field)).map(field=>needed[field]));
  return {
    title:plan.title, topic:plan.topic, sourceIds:picked.map(source=>source.id),
    who:plan.who, what:plan.what, when:plan.when, where:place, why:plan.why, how:plan.how,
    missing, output:plan.output, action:plan.action,
    scope:names.length?'선택된 자료의 지표와 범위에서 검토를 시작합니다. 시설 접근성과 정책 효과는 추가 자료와 현장 확인이 필요합니다.':
      (question?'입력한 상황을 검증하기 위한 분석 계획입니다. 비교할 자료부터 등록해 주세요.':'필요한 데이터를 등록한 뒤 검토할 수 있습니다.')
  };
}

export function suggestLocally(mode, question, sources, joins) {
  const signal = sources.map(source=>[source.name,...datasetColumns(source)].join(' ')).join(' ');
  const candidates = plans.map(plan=>{
    const fit=plan.fields.filter(field=>sources.some(source=>sourceMapping(source)[field])).length;
    return {plan, score:(plan.keywords.test(question)?10+(plan.specificity??0):0)+(plan.keywords.test(signal)?4:0)+fit};
  }).filter(item=>mode==='problem'?item.score>=10:item.score>=4).sort((a,b)=>b.score-a.score).slice(0,3);
  const baseline=candidates.map(({plan})=>baselinePlan(plan,sources,question));
  if (mode==='data') {
    for (const source of sources.filter(source=>source.indicator)) {
      const topic='custom-'+source.id, label=source.indicator.label;
      const measured=priorityDistricts([source],topic);
      if (!measured.length) continue;
      baseline.unshift({
        title:label+' 지역별 현황과 점검 대상 파악',topic,sourceIds:[source.id],
        who:'해당 지표를 관리하는 부서와 영향을 받는 주민',what:'지역별 '+label+' 값과 우선 확인할 지역을 파악',
        when:'등록 자료의 기준 시점에 해당하며, 다음 조사 또는 변경 전후에 같은 기준으로 비교합니다.',
        where:'등록 자료에서 지역이나 위치가 식별된 범위',why:'관측값 차이가 큰 지역을 먼저 검토할 수 있습니다.',
        how:'설정한 지역 열과 집계 방식으로 값을 계산하고, 낮거나 높은 값의 원인 후보를 다른 자료와 현장에서 확인합니다.',
        missing:['지표별 기준 또는 목표값','정책 결정에 필요한 비교 기간과 배경 자료'],
        scope:'현재 자료에서 '+measured.length+'개 지역·지점의 '+label+' 값을 집계했습니다.',
        output:label+' 지역별 비교표 및 위치 자료가 있는 지점의 지도',action:'현장 점검 우선순위를 정하고 개선 전후의 같은 지표를 비교합니다.'
      });
    }
  }
  if (baseline.length) return baseline.slice(0,3);
  const join=joins.find(item=>item.count>0);
  return [{
    title:mode==='problem'?'입력한 상황의 현황과 우선 점검 대상 파악':join?'공통 기준별 자료 차이와 현장 점검 후보 확인':'보유 자료의 지역·시점별 현황 파악',
    who:'문제의 영향을 받는 주민과 관련 업무 담당자',
    what:mode==='problem'?question:'보유 자료에서 지역별·시점별로 비교할 수 있는 항목과 확인이 필요한 구간을 찾습니다.',
    when:'각 자료의 기준 시점을 확인하고 겹치는 기간을 먼저 비교합니다.',
    where:'자료가 실제로 포함하는 행정구역 또는 시설',
    why:'동일한 관측 단위에서 비교하면 먼저 확인할 대상을 정할 수 있습니다.',
    how:join?'실제로 일치한 공통 키를 사용하되 단위를 맞추고, 한 키에 여러 행이 있으면 집계 기준을 정합니다.':
      '지역·시점으로 구분할 열과 측정값을 확인합니다. 결합 기준이 확보되면 같은 단위로 집계해 비교합니다.',
    sourceIds:sources.map(source=>source.id),
    missing:join?['자료별 기준일 및 측정 단위 확인']:['지역 또는 시설을 연결할 공통 식별자','비교할 기간 정보와 문제를 측정할 지표'],
    scope:join?'선택한 자료에서 실제로 겹치는 키를 확인했습니다. 지표의 의미와 인과관계는 별도 확인이 필요합니다.':
      '기초 검토 계획입니다. 비교 가능한 열이나 공통 식별자를 확인하면 과제를 구체화할 수 있습니다.',
    output:'자료 대조표와 현장 확인 목록', action:'누락·불일치 항목부터 확인하고, 지표가 확보되면 우선 개입 후보를 정합니다.'
  }];
}
