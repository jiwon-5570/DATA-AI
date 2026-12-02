import {datasetRowCount,legacyPreview} from './analysis/dataset-model.js';
import {sourceMapping} from './data.js';

export const policyModules = {
  welfare:{label:'사회복지',title:'고령층 복지시설 확충',unitLabel:'신규 시설 수',beneficiaryLabel:'신규 수혜 가능 인구',fields:[
    ['budget','총 가용 예산','원',1,1000000000000,300000000],['years','사업 시행 기간','년',1,10,3],['target','정책 대상 인구','명',1,1000000,10000],
    ['units','신규 시설 수','곳',0,100,3],['installCost','시설당 설치 비용','원',0,10000000000,45000000],['operatingCost','시설당 연간 운영 비용','원',0,1000000000,8000000],
    ['capacity','시설당 수용 인원','명',1,10000,120],['radius','서비스 반경','m',100,10000,800],['currentAccess','기존 서비스 접근률','%',0,100,42]
  ]},
  transport:{label:'교통 및 주차',title:'공영주차장 공급 확대',unitLabel:'신규 주차면 수',beneficiaryLabel:'신규 주차 공급량',fields:[
    ['budget','총 가용 예산','원',1,1000000000000,500000000],['years','사업 시행 기간','년',1,10,2],['target','정책 대상 차량','대',1,1000000,6000],
    ['units','신규 주차면 수','면',0,5000,80],['installCost','주차면당 조성 비용','원',0,1000000000,6000000],['operatingCost','주차면당 연간 운영 비용','원',0,100000000,300000],
    ['capacity','주차면당 공급량','면',1,1,1],['radius','서비스 반경','m',100,10000,600],['currentAccess','기존 주차 수급률','%',0,100,55]
  ]},
  youth:{label:'청년정착',title:'청년 정착 지원',unitLabel:'지원 대상 인원',beneficiaryLabel:'지원 가능 인원',fields:[
    ['budget','총 가용 예산','원',1,1000000000000,300000000],['years','지원 기간','개월',1,60,12],['target','대상 청년 인구','명',1,1000000,5000],
    ['units','지원 대상 인원','명',0,100000,200],['installCost','1인당 초기 지원 비용','원',0,100000000,500000],['operatingCost','1인당 월별 지원금','원',0,10000000,700000],
    ['capacity','1인당 수혜 인원','명',1,1,1],['radius','대상 연령 상한','세',19,50,39],['currentAccess','기존 지원율','%',0,100,8]
  ]},
  regeneration:{label:'도시재생 및 빈집',title:'빈집 정비 및 활용',unitLabel:'정비 대상 빈집 수',beneficiaryLabel:'확보 가능 활용 공간',fields:[
    ['budget','총 가용 예산','원',1,1000000000000,800000000],['years','사업 시행 기간','년',1,10,3],['target','정비 필요 빈집','동',1,100000,300],
    ['units','정비 대상 빈집 수','동',0,10000,12],['installCost','건축물당 정비 비용','원',0,10000000000,55000000],['operatingCost','건축물당 연간 관리비','원',0,1000000000,3000000],
    ['capacity','건축물당 활용 공간','㎡',1,10000,85],['radius','생활권 반경','m',100,10000,1000],['currentAccess','기존 정비율','%',0,100,12]
  ]},
  climate:{label:'환경 및 기후',title:'폭염 대응시설 확충',unitLabel:'신규 공급시설 수',beneficiaryLabel:'시설 접근 가능 인구',fields:[
    ['budget','총 가용 예산','원',1,1000000000000,300000000],['years','운영 기간','년',1,10,3],['target','폭염 취약 대상 인구','명',1,1000000,12000],
    ['units','무더위쉼터·그늘막 수','곳',0,500,10],['installCost','시설당 설치 비용','원',0,10000000000,22000000],['operatingCost','시설당 연간 운영 비용','원',0,1000000000,2500000],
    ['capacity','시설당 접근 가능 인구','명',1,100000,180],['radius','서비스 반경','m',100,10000,500],['currentAccess','기존 서비스 접근률','%',0,100,38]
  ]},
  safety:{label:'도시안전 및 재난',title:'생활안전시설 확충',unitLabel:'안전시설 설치 수',beneficiaryLabel:'취약지역 서비스 대상',fields:[
    ['budget','총 가용 예산','원',1,1000000000000,400000000],['years','유지관리 기간','년',1,10,3],['target','취약지역 대상 인구','명',1,1000000,15000],
    ['units','안전시설 설치 수','곳',0,1000,20],['installCost','시설당 설치 비용','원',0,10000000000,15000000],['operatingCost','시설당 연간 유지관리비','원',0,1000000000,1200000],
    ['capacity','시설당 서비스 인구','명',1,100000,250],['radius','서비스 반경','m',100,10000,400],['currentAccess','기존 안전시설 커버리지','%',0,100,35]
  ]}
};

export const defaultVariables = type => Object.fromEntries(policyModules[type].fields.map(([key,,,,,value])=>[key,value]));

export function calculatePolicy(type,variables) {
  const module=policyModules[type];
  if (!module) throw new Error('지원하지 않는 정책 분야입니다.');
  const v=Object.fromEntries(module.fields.map(([key])=>[key,Number(variables[key])]));
  if (Object.values(v).some(value=>!Number.isFinite(value)||value<0)) throw new Error('정책 변수의 숫자 값을 확인해 주세요.');
  const installation=Math.round(v.units*v.installCost);
  const operations=Math.round(v.units*v.operatingCost*v.years);
  const total=installation+operations;
  const remaining=Math.round(v.budget-total);
  const beneficiaries=Math.min(v.target,Math.round(v.units*v.capacity));
  const before=Math.min(100,v.currentAccess);
  const added=v.target?beneficiaries/v.target*100:0;
  const after=Math.min(100,before+added);
  const perBeneficiary=beneficiaries?Math.round(total/beneficiaries):null;
  return {installation,operations,total,remaining,beneficiaries,before,after,change:after-before,perBeneficiary,
    feasible:remaining>=0,method:'확정적 계산 + 사용자 조건 기반 시나리오 추정',calculatedAt:new Date().toISOString()};
}

export function readiness(type,sources) {
  const usable=sources.filter(source=>!legacyPreview(source));
  const hasRows=usable.some(source=>datasetRowCount(source)>0);
  const hasRegion=usable.some(source=>sourceMapping(source).name||source.sample);
  const hasPopulation=usable.some(source=>sourceMapping(source).population||source.sample);
  const required=[['분석 가능한 행',hasRows],['지역 식별 항목',hasRegion],['대상 인구 항목',hasPopulation]];
  const met=required.filter(([,ok])=>ok).length;
  return {status:met===3?'분석 가능':met>=1?'제한적 분석 가능':'추가 데이터 필요',required,limited:type!=='welfare'&&type!=='climate'};
}

export function policyTargetEvidence(record,index) {
  if(!record?.result?.scope||!Number.isSafeInteger(index)||index<0) return null;
  const {headers,rows,provenance}=record.result;
  if(headers[0]!=='지역'||headers[1]!=='고령인구') return null;
  const [region,value]=rows[index]||[];
  if(typeof region!=='string'||!Number.isSafeInteger(value)||value<1||value>1000000) return null;
  return {region,value,index,at:record.at,provenance};
}

export function parsePolicyRequest(text) {
  const normalized=String(text||'').trim();
  const type=/주차|교통/.test(normalized)?'transport':/청년/.test(normalized)?'youth':/빈집|재생/.test(normalized)?'regeneration':/폭염|그늘막|무더위/.test(normalized)?'climate':/안전|재난|cctv/i.test(normalized)?'safety':'welfare';
  const variables=defaultVariables(type);
  const eok=normalized.match(/([\d,.]+)\s*억\s*원?/);
  const won=normalized.match(/([\d,]+)\s*원/);
  if (eok) variables.budget=Math.round(Number(eok[1].replaceAll(',',''))*100000000);
  else if (won) variables.budget=Number(won[1].replaceAll(',',''));
  return {type,variables,title:policyModules[type].title,request:normalized};
}
