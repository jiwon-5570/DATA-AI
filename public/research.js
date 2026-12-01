export const stages = [
  {id:'data', label:'데이터 결합', detail:'공통 키와 일치 범위'},
  {id:'investigate', label:'정밀 조사', detail:'확인 항목과 조사 기록'},
  {id:'solve', label:'해결안 설계', detail:'조사 결과와 실행 대안'},
  {id:'verify', label:'검증·보고', detail:'검증 기준과 검토 기록'}
];

export const solutionFields = {
  target:'우선 대상과 범위', proposal:'실행할 조치', alternative:'비교할 대안',
  indicator:'성과를 확인할 지표', criteria:'측정 시점과 판단 기준', constraints:'제약과 추가 확인 사항'
};

export function researchState(plan) {
  const missing=[...new Set((plan.missing??[]).filter(Boolean))];
  const defaults=[
    {id:'coverage',title:'문제가 나타나는 지역과 대상을 좁히기', detail:plan.what},
    {id:'quality',title:'기준일·단위·중복·결측 확인', detail:'각 자료의 조사 시점과 행의 의미를 기록하고, 같은 지역을 나타내는 키의 실제 일치 범위를 확인합니다.'},
    {id:'method',title:'후보 지역이나 시설을 정할 기준 검증', detail:plan.how},
    ...missing.map((detail,index)=>({id:'needed-'+index,title:detail+' 확보 또는 확인',detail:'자료의 존재 여부와 대상 지역, 갱신 시점, 사용 조건을 기록합니다.'})),
    {id:'field',title:'현장 점검 및 담당 부서 확인', detail:'자료에서 추린 후보를 확인하고 예외 사례와 정책 실행 제약을 기록합니다.'}
  ].map(task=>({...task,done:false,note:''}));
  return {...{tasks:defaults,solution:{},checked:false,pair:null,draft:null},...plan.research};
}

function indexedKeys(source,column) {
  const counts=new Map();
  let blanks=0;
  for (const row of source.rows) {
    const value=row[column];
    const key=typeof value==='string'||typeof value==='number'?String(value).trim():'';
    if (!key) {blanks++;continue;}
    counts.set(key,(counts.get(key)??0)+1);
  }
  return {counts,blanks};
}

export function joinEvidence(left,right,a,b) {
  const l=indexedKeys(left,a), r=indexedKeys(right,b);
  let overlap=0, leftOnly=0, rightOnly=0, duplicates=0, pairs=0;
  const preview=[];
  for (const [key,leftCount] of l.counts) {
    const rightCount=r.counts.get(key);
    if (rightCount===undefined) {leftOnly++;continue;}
    overlap++;
    pairs+=leftCount*rightCount;
    if (leftCount>1||rightCount>1) duplicates++;
    if (preview.length<8) preview.push({key,leftCount,rightCount});
  }
  for (const key of r.counts.keys()) if (!l.counts.has(key)) rightOnly++;
  return {overlap,leftOnly,rightOnly,duplicates,pairs,leftBlank:l.blanks,rightBlank:r.blanks,preview};
}

export function stageStatus(plan, selectedSources, evidence) {
  const research=researchState(plan);
  const done=research.tasks.filter(task=>task.done).length;
  const hasSolution=Boolean(research.solution.proposal?.trim());
  const ready=Boolean(hasSolution&&research.solution.indicator?.trim()&&research.solution.criteria?.trim());
  const twoOrMore=selectedSources.length>=2;
  return [
    {text:twoOrMore?evidence?evidence.overlap+'개 키 일치':'결합 기준 확인':selectedSources.length?'단일 자료':'자료 연결 필요',complete:twoOrMore?Boolean(evidence?.overlap):selectedSources.length===1},
    {text:done+' / '+research.tasks.length+'개 확인',complete:done===research.tasks.length},
    {text:hasSolution?'해결안 작성됨':research.draft?'초안 생성됨':'해결안 작성',complete:hasSolution},
    {text:research.checked&&ready?'검토 완료':ready?'검토 가능':'검증 기준 작성',complete:research.checked&&ready}
  ];
}

export function draftSolution(plan,research,evidence,priority=[]) {
  const confirmed=research.tasks.filter(task=>task.done&&task.note.trim()).map(task=>({title:task.title,note:task.note}));
  return {
    proposed:plan.action,
    target:research.solution.target?.trim()||(priority.length?'지표 상위 후보 · '+priority.join(', '):plan.where),
    confirmed,
    open:research.tasks.filter(task=>!task.done).map(task=>task.title),
    evidence:evidence?{overlap:evidence.overlap,duplicates:evidence.duplicates}:null
  };
}

export function researchMarkdown(plan,sourceNames,evidence) {
  const research=researchState(plan);
  const out=['# '+plan.title,'','## 조사 목적',plan.what,'','## 데이터 결합',
    ...sourceNames.map(name=>'- '+name)];
  if (evidence) out.push('- 일치 '+evidence.overlap+'개, 왼쪽만 '+evidence.leftOnly+'개, 오른쪽만 '+evidence.rightOnly+'개, 중복 일치 키 '+evidence.duplicates+'개');
  out.push('','## 정밀 조사',...research.tasks.flatMap(task=>[
    '- ['+(task.done?'x':' ')+'] '+task.title,...(task.note.trim()?['  - 기록: '+task.note.replaceAll('\n',' ')] : [])
  ]),'','## 해결안 및 검증 계획');
  for (const [key,label] of Object.entries(solutionFields)) out.push('- '+label+': '+(research.solution[key]?.trim()||'미작성'));
  out.push('','검토 상태: '+(research.checked?'검토 완료로 표시됨':'검토 중'));
  return out.join('\n')+'\n';
}
