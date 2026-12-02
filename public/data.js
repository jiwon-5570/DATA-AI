import {canUseInline,datasetColumns,legacyPreview} from './analysis/dataset-model.js';

export const topics = {
  aging: {label:'고령인구 비율', unit:'%', action:'복지 거점 추가', cost:45000000, description:'65세 이상 인구 ÷ 전체 인구 × 100', color:'#219D92'},
  heat: {label:'폭염 취약도', unit:'점', action:'무더위쉼터 추가', cost:22000000, description:'폭염 노출과 쉼터 접근성을 나타내는 예시 지표 (0~100)', color:'#EF8B48'},
  care: {label:'돌봄 공백도', unit:'점', action:'생활 돌봄 거점 추가', cost:38000000, description:'복지시설 접근성과 돌봄 수요를 나타내는 예시 지표 (0~100)', color:'#536BDB'}
};

export const districts = [
 ['이천동', 10700, 2429, 45, 48, 2, 128.599, 35.854, '296,29 375,37 414,79 378,121 300,111 275,76', 346,77],
 ['봉덕1동', 11420, 3003, 56, 49, 2, 128.598, 35.844, '300,111 378,121 409,161 367,190 304,177 276,140', 345,152],
 ['봉덕2동', 12830, 3631, 62, 64, 2, 128.608, 35.841, '378,121 414,79 479,101 493,170 444,196 409,161', 437,144],
 ['봉덕3동', 16640, 4426, 58, 57, 3, 128.602, 35.833, '367,190 409,161 444,196 493,170 528,233 485,283 421,301 362,248', 429,227],
 ['대명1동', 8910, 2468, 55, 58, 2, 128.575, 35.844, '158,130 212,124 235,160 216,200 152,194 133,160', 182,166],
 ['대명2동', 10720, 2508, 53, 51, 3, 128.589, 35.851, '223,49 296,29 275,76 300,111 276,140 212,124 203,85', 248,96],
 ['대명3동', 13130, 3401, 66, 66, 2, 128.574, 35.854, '142,52 223,49 203,85 212,124 158,130 126,103', 170,91],
 ['대명4동', 11030, 3552, 78, 76, 2, 128.567, 35.846, '78,82 142,52 126,103 158,130 133,160 74,152 54,118', 103,116],
 ['대명5동', 8700, 2236, 51, 54, 2, 128.590, 35.841, '235,160 276,140 304,177 291,219 242,235 216,200', 260,188],
 ['대명6동', 11450, 3366, 74, 71, 2, 128.561, 35.834, '74,152 133,160 152,194 126,237 69,248 42,205', 99,198],
 ['대명9동', 13980, 4138, 69, 68, 2, 128.577, 35.828, '152,194 216,200 242,235 291,219 362,248 421,301 375,343 274,349 203,305 126,237', 235,275],
 ['대명10동', 8130, 2756, 82, 83, 1, 128.559, 35.841, '54,118 74,152 42,205 18,184 20,139', 43,155],
 ['대명11동', 8920, 2664, 72, 75, 1, 128.555, 35.826, '42,205 69,248 126,237 203,305 155,328 92,302 30,257 18,184', 104,266]
].map(([name,population,senior,heat,care,facilities,lng,lat,shape,x,y])=>({name,population,senior,heat,care,facilities,lng,lat,shape,x,y}));

export const sampleSources = [
  {id:'sample-pop',name:'남구 행정동별 인구현황', provider:'시연용 샘플', type:'CSV', category:'인구·가구', rows:districts.map(({name,population,senior})=>({동명:name,인구수:population,'65세이상':senior})), sample:true},
  {id:'sample-care',name:'남구 생활 돌봄 시설현황', provider:'시연용 샘플', type:'JSON', category:'복지', rows:districts.map(({name,facilities,care})=>({동명:name,시설수:facilities,돌봄공백도:care})), sample:true},
  {id:'sample-heat',name:'남구 폭염 취약도', provider:'시연용 샘플', type:'직접 입력', category:'재난·안전', rows:districts.map(({name,heat})=>({동명:name,폭염취약도:heat})), sample:true}
];

const fields = {
  name: ['동명','행정동','행정동명','읍면동','읍면동명','행정기관','행정기관명','지역명','지역','지점명','시설명','district','dong','name','행정동코드','읍면동코드','지역코드'],
  population: ['인구수','총인구','총인구수','총인구수(명)','전체인구','인구합계','계(명)','population','total_population'],
  senior: ['65세이상','65세이상인구','65세이상인구수','65세이상(명)','고령인구','고령인구수','노인인구','senior','senior_population'],
  heat: ['폭염취약도','heat'],
  care: ['돌봄공백도','care'],
  facilities: ['시설수','시설개수','facilities'],
  date: ['기준년월','기준연월','기준일','기준일자','통계기준일','데이터기준일자','date'],
  lng: ['경도','longitude','lng','lon'],
  lat: ['위도','latitude','lat']
};
export const fieldLabels = {name:'행정동명',population:'총인구',senior:'고령인구',heat:'폭염 취약도',care:'돌봄 공백도',facilities:'시설 수',date:'통계 기준일',lng:'경도',lat:'위도'};
const normalize = value => String(value).replace(/[\s_\-]/g,'').toLowerCase();
export const csvQuote = value => {
  const serialized = String(value ?? '');
  return '"' + (/^[=+\-@\t\r]/.test(serialized) && !Number.isFinite(Number(serialized)) ? "'" : '') + serialized.replaceAll('"','""') + '"';
};

export function columnFor(key) {
  return Object.keys(fields).find(field=>fields[field].some(alias=>normalize(alias)===normalize(key)));
}
export function columns(rows) {
  const keys=new Set();
  for (const row of rows) for (const key of Object.keys(row)) keys.add(key);
  return [...keys].map(key=>({key,label:fieldLabels[columnFor(key)]}));
}

export function parseCsv(text, delimiter = ',') {
  const records = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/\r/g,'\n');
  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i+1] === '"') { cell += '"'; i++; }
      else if (quoted || cell === '') quoted = !quoted;
      else cell += char;
    } else if (!quoted && (char === delimiter || char === '\n' || char === undefined)) {
      row.push(cell); cell = '';
      if (char !== delimiter) {
        if (row.some(value=>value.trim())) records.push(row);
        row = [];
      }
    } else if (char !== undefined) cell += char;
  }
  if (quoted) throw new Error('CSV 값의 따옴표가 닫히지 않았습니다.');
  const headers = records.shift()?.map(header=>header.trim());
  if (!headers?.length || headers.some(header=>!header) || new Set(headers).size !== headers.length) throw new Error('CSV의 첫 줄에 서로 다른 열 이름을 넣어 주세요.');
  if (records.some(record=>record.length!==headers.length)) throw new Error('CSV의 각 행은 첫 줄과 같은 수의 열이 필요합니다.');
  return records.map(record=>Object.fromEntries(headers.map((header,index)=>[header,record[index]])));
}

function tabularArray(value, depth=0) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value!=='object' || depth>=6) return undefined;
  for (const key of ['data','items','results','response','body','item','records']) {
    if (!Object.hasOwn(value,key)) continue;
    const child=value[key];
    const rows=tabularArray(child,depth+1);
    if (rows) return rows;
    if (key==='item' && child && typeof child==='object') return [child];
  }
}

export function decodeTable(buffer, encoding = 'auto') {
  if (encoding === 'cp949') return new TextDecoder('euc-kr').decode(buffer);
  try { return new TextDecoder('utf-8',{fatal:true}).decode(buffer); }
  catch {
    if (encoding === 'utf8') throw new Error('UTF-8 형식으로 다시 저장하거나 문자 인코딩을 자동 감지로 바꿔 주세요.');
    return new TextDecoder('euc-kr',{fatal:true}).decode(buffer);
  }
}

export function parseRows(text, format, path = '') {
  let rows;
  if (format === 'CSV' || format === 'TSV') rows = parseCsv(text,format==='TSV'?'\t':',');
  else if (format==='XML') {
    if (/<!DOCTYPE/i.test(text)) throw new Error('DOCTYPE이 포함된 XML 파일은 처리할 수 없습니다.');
    const document=new DOMParser().parseFromString(text,'application/xml');
    if (document.getElementsByTagName('parsererror').length) throw new Error('XML 형식을 확인해 주세요.');
    const items=[...document.getElementsByTagNameNS('*','item')];
    rows=items.map(item=>Object.fromEntries([...item.children].map(child=>[child.localName,child.textContent])));
  } else {
    let value = JSON.parse(text.replace(/^\uFEFF/,''));
    if (path.trim()) value = path.trim().split('.').reduce((node,key)=>Object.hasOwn(node??{},key)?node[key]:undefined,value);
    if (value?.type === 'FeatureCollection' || value?.type === 'Feature') {
      const features=value.type==='Feature'?[value]:value.features;
      rows=features?.map(({properties,geometry})=>({...properties,__geometry:geometry}));
    } else {
      rows=tabularArray(value);
      if (!rows && path.trim() && value && typeof value==='object') rows=[value];
    }
  }
  if (!Array.isArray(rows) || rows.length===0 || rows.some(row=>!row || typeof row!=='object' || Array.isArray(row))) {
    throw new Error('표 형태의 데이터 행을 찾지 못했습니다. 파일 머리글이나 JSON 배열 경로를 확인해 주세요.');
  }
  if (rows.length>10000) throw new Error('한 번에 10,000행까지 등록할 수 있습니다.');
  if (rows.some(row=>Object.keys(row).length>100)) throw new Error('열은 최대 100개까지 등록할 수 있습니다.');
  return rows;
}

const cachedMappings=new WeakMap();
export function sourceMapping(source) {
  if (cachedMappings.has(source)) return cachedMappings.get(source);
  const detected={};
  const keys=new Map(datasetColumns(source).map(key=>[normalize(key),key]));
  for (const [field,aliases] of Object.entries(fields)) {
    const key=aliases.map(normalize).find(alias=>keys.has(alias));
    if (key) detected[field]=keys.get(key);
  }
  const mapping={...detected,...source.mapping};
  cachedMappings.set(source,mapping);
  return mapping;
}

function numeric(value, signed=false) {
  if (typeof value!=='string' && typeof value!=='number') return undefined;
  const text = String(value).trim().replaceAll(',','');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?%?$/.test(text)) return undefined;
  const number=Number(text.replace(/%$/,''));
  return Number.isFinite(number) && (signed || number>=0) ? number : undefined;
}

export function numericColumns(source) {
  const keys=new Set();
  for (const row of source.rows) {
    for (const [key,value] of Object.entries(row)) {
      if (!['date','lng','lat','name'].includes(columnFor(key)) && numeric(value,true)!==undefined) keys.add(key);
    }
  }
  return [...keys];
}

const districtNames=new Map(districts.map(district=>[normalize(district.name),district]));
function regionName(value) {
  if (typeof value!=='string' && typeof value!=='number') return '';
  const name=String(value).trim().replace(/\s+/g,' ').slice(0,100);
  const trailing=name.split(' ').at(-1);
  const isNamgu=!name.includes(' ') || /^대구(?:광역시)?(?: 남구)? /.test(name) || /^남구 /.test(name);
  return isNamgu?districtNames.get(normalize(trailing))?.name||name:name;
}

function period(value) {
  const text=String(value??'').trim().replace(/[년월.\/]/g,'-').replace(/일$/,'').replace(/-$/,'');
  const parts=/^(\d{4})(?:-?(\d{1,2})(?:-?(\d{1,2}))?)?$/.exec(text);
  return parts ? parts.slice(1).filter(Boolean).map((part,index)=>index?part.padStart(2,'0'):part).join('-') : '';
}

function coord(position) {
  if (!Array.isArray(position) || position.length<2) return null;
  const lng=numeric(position[0],true),lat=numeric(position[1],true);
  return Math.abs(lng)<=180 && Math.abs(lat)<=90 ? [lng,lat] : null;
}

function geometryPoints(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];
  const {type,coordinates}=geometry;
  if (type==='Point') return [coord(coordinates)].filter(Boolean);
  if (type==='LineString' || type==='MultiPoint') return coordinates.map(coord).filter(Boolean);
  if (type==='Polygon' || type==='MultiLineString') return coordinates.flatMap(ring=>Array.isArray(ring)?ring.map(coord).filter(Boolean):[]);
  if (type==='MultiPolygon') return coordinates.flatMap(polygon=>geometryPoints({type:'Polygon',coordinates:polygon}));
  return [];
}

function location(row, mapping) {
  const direct=coord([row[mapping.lng],row[mapping.lat]]);
  if (direct) return direct;
  const points=geometryPoints(row.__geometry);
  if (!points.length) return null;
  const bounds=points.reduce(([west,south,east,north],[lng,lat])=>[Math.min(west,lng),Math.min(south,lat),Math.max(east,lng),Math.max(north,lat)],
    [Infinity,Infinity,-Infinity,-Infinity]);
  return [(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2];
}

export const metricFields=['population','senior','facilities','heat','care'];

export function districtAccumulator(source,maxDistricts=Infinity) {
  const mapping=sourceMapping(source);
  const districts=new Map();
  const fields=source.indicator?[...metricFields,'value']:metricFields;
  let unnamed=0, invalid=0, conflicts=0;
  function add(row) {
    const point=location(row,mapping);
    const name=regionName(row[mapping.name]) || (point?point.map(value=>value.toFixed(6)).join(', '):'');
    if (!name) {unnamed++;return;}
    if(Number.isFinite(maxDistricts)&&name.length>512) throw new Error('지역 식별 값은 512자 이하여야 합니다.');
    if(!districts.has(name)&&districts.size>=maxDistricts) throw new Error('지도 집계의 지점 수가 너무 많습니다. 지역 또는 기간 범위를 좁혀 주세요.');
    const entry=districts.get(name)??{name,point,entries:{}};
    if (!entry.point && point) entry.point=point;
    const date=period(row[mapping.date]);
    for (const field of fields) {
      const key=field==='value'?source.indicator.key:mapping[field];
      if (!key) continue;
      const value=numeric(row[key],field==='value');
      if (value===undefined || (['heat','care'].includes(field) && value>100)) {
        if (row[key]!=null && String(row[key]).trim()) invalid++;
        continue;
      }
      const old=entry.entries[field];
      if(!old||date>old.date) entry.entries[field]={first:value,sum:value,count:1,date,conflict:false};
      else if(date===old.date) {old.sum+=value;old.count++;old.conflict||=value!==old.first;}
    }
    districts.set(name,entry);
  }
  function result() {
    conflicts=0;
    const rows=[...districts.values()].map(({name,point,entries})=>{
      const spatial=districtNames.get(normalize(name));
      const values={name,lat:point?.[1],lng:point?.[0],shape:spatial?.shape,x:spatial?.x,y:spatial?.y,dates:{},conflicts:[]};
      for(const [field,data] of Object.entries(entries)) {
        const mode=field==='value'?source.indicator.aggregation:source.aggregation;
        values.dates[field]=data.date;
        if(mode!=='sum'&&mode!=='average'&&data.conflict) {conflicts++;values.conflicts.push(field);continue;}
        values[field]=mode==='sum'?data.sum:mode==='average'?data.sum/data.count:data.first;
      }
      return values;
    });
    return {rows,unnamed,invalid,conflicts};
  }
  return {add,result};
}

const cachedSourceData=new WeakMap();
export function getSourceData(source) {
  if(source.geoSummary&&!legacyPreview(source)) return source.geoSummary;
  if(!canUseInline(source)) return {rows:[],unnamed:0,invalid:0,conflicts:0};
  if (cachedSourceData.has(source)) return cachedSourceData.get(source);
  const accumulator=districtAccumulator(source);
  source.rows.forEach(accumulator.add);
  const result=accumulator.result();
  cachedSourceData.set(source,result);
  return result;
}

export function dataset(sources, input, indicatorSource) {
  if (input==='sample') return districts;
  if (indicatorSource) return getSourceData(indicatorSource).rows;
  const merged=new Map();
  for (const source of sources.filter(source=>!source.sample&&source.dataset?.kind!=='sample').toReversed()) {
    for (const row of getSourceData(source).rows) {
      const target=merged.get(row.name)??{name:row.name,shape:row.shape,x:row.x,y:row.y,dates:{}};
      if (Number.isFinite(row.lat)) {target.lat=row.lat;target.lng=row.lng;}
      for (const field of metricFields) {
        if (row.conflicts.includes(field)) {
          if (!target.dates[field] || row.dates[field]>=target.dates[field]) {delete target[field];target.dates[field]=row.dates[field];}
        } else if (row[field]!==undefined && (!target.dates[field] || row.dates[field]>=target.dates[field])) {
          target[field]=row[field];
          target.dates[field]=row.dates[field];
        }
      }
      merged.set(row.name,target);
    }
  }
  return [...merged.values()];
}

export function metric(district, topic) {
  if (!district) return null;
  if (topic==='aging') {
    const {population,senior,dates}=district;
    if (dates?.population && dates.senior && dates.population!==dates.senior) return null;
    if (population>0 && senior>=0 && senior<=population) return senior/population*100;
    return null;
  }
  return district[topic.startsWith('custom-')?'value':topic] ?? null;
}
const numberFormatter=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
export const formatNumber = number => number===null || number===undefined ? '자료 없음' : numberFormatter.format(number);
