export const examples = [
  {label:'대구 남구 폭염 쉼터', question:'대구 남구에서 어르신이 폭염 쉼터에 가기 어려운 곳을 찾고 싶어요.', title:'폭염 취약 지역의 쉼터 접근성 점검', missing:['행정동별 고령인구와 폭염 취약도','무더위쉼터 위치와 운영시간','보행로와 경사 정보'], how:'고령인구 분포와 쉼터까지의 도보 시간을 비교해 현장 확인이 필요한 지역을 고릅니다.', output:'행정동별 접근성 지도와 현장 점검 목록', local:true},
  {label:'대학생 통학 연구', question:'대학생의 통학 시간이 수업 지각에 어떤 관련이 있는지 알아보고 싶어요.', title:'통학 여건에 따른 수업 도착 시간 비교', missing:['익명 통학 시간·교통수단 설문','수업 시작 시간과 지각 빈도','학년과 거주 유형'], how:'같은 수업 시간대에서 통학 시간 구간별 지각 빈도를 비교하고 교통수단과 거주 유형에 따른 차이를 확인합니다.', output:'통학 시간 구간별 비교표와 추가 검증 항목'},
  {label:'소상공인 입지 분석', question:'소형 카페를 열 후보 상권 두 곳을 데이터로 비교하고 싶어요.', title:'두 후보 상권의 카페 입지 조건 비교', missing:['시간대별 유동인구','기존 카페와 경쟁 점포 분포','임대료와 영업일·시간'], how:'같은 거리 범위와 기간으로 후보 상권을 맞춰 유동인구와 경쟁 점포 밀도를 비교한 뒤 고정비를 검토합니다.', output:'후보 상권 비교표와 현장 조사 목록'}
];

export function starterPlan(question) {
  if (/싱크\s*홀|땅꺼짐|지반\s*(?:침하|함몰)/i.test(question)) {
    return {
      title:'싱크홀 위험 구간의 점검 우선순위 정하기',
      missing:['지반침하 신고 위치와 발생일, 과거 지하공동 조사 결과','상·하수관 위치, 설치 연도, 파손·보수 이력','굴착 공사 위치와 기간, 침수 이력과 지반 정보'],
      how:'도로 구간별로 과거 신고와 관로·굴착 이력을 겹쳐 점검 후보를 고릅니다. 이전 기간의 이력으로 순위를 만든 뒤, 이후 실제 신고와 비교하고 현장 조사로 확인합니다.',
      output:'현장 점검 후보 지도와 확인 항목. 발생 위치나 시점을 확정하려면 현장 조사와 추가 검증이 필요합니다.',
      reference:{label:'국토교통부 지반침하 예방 점검 자료',href:'https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95090197'}
    };
  }
  return {
    title:'질문을 검증할 데이터부터 정리하기',
    missing:['문제의 크기를 측정할 핵심 지표','비교 대상별 현황 자료','자료의 기준 기간과 수집 조건'],
    how:'질문을 관측할 수 있는 지표로 바꾸고, 동일한 조건의 대상과 기간을 정해 값의 차이를 비교합니다.',
    output:'데이터 수집 목록과 비교 계획'
  };
}

export const cityTwinProject = {
  id:'sample-daegu-namgu',
  title:'CITY TWIN AI',
  subtitle:'대구광역시 남구 · 공공행정',
  description:'지역 데이터를 기반으로 행정 문제를 발견하고, AI와 함께 분석 및 정책 프로젝트를 발전시키는 공공행정 특화 워크스페이스입니다.',
  region:'대구광역시 남구'
};

const steps = [
  ['무엇을 하고 싶으신가요?', '가장 먼저 해보고 싶은 일을 골라 주세요.'],
  ['어떤 분야에서 활동하고 계신가요?', '현재 활동에 해당하는 항목을 모두 선택할 수 있어요.'],
  ['어떤 분야에 관심이 있나요?', '관심 분야와 세부 주제를 골라 맞춤 탐색의 출발점을 정해 보세요.'],
  ['어디에 작업공간을 저장할까요?', '개인 클라우드를 선택하면 마이페이지에서 Google Drive 연결과 이전 범위를 설정할 수 있습니다.'],
  ['무엇을 이루고 싶으신가요?', '아직 구체적인 계획이 없어도 괜찮아요.'],
  ['데이터를 어떻게 활용하고 계신가요?', '데이터 경험과 보유 자료, 원하는 AI 작업 방식을 알려 주세요.'],
  ['나만의 작업공간을 시작할 준비가 됐어요', '입력한 설정을 확인하고 통합 대시보드로 이동하세요.']
];
const areas = {
  '교육·연구':['학습 성과','학생 생활','실험 데이터','설문 분석'],
  '비즈니스·창업':['시장 조사','고객 분석','제품 기획','상권·입지'],
  '도시·공공':['교통·보행','복지·돌봄','재난·안전','지역 정책'],
  '환경·에너지':['기후·폭염','대기·수질','에너지 사용','자원 순환'],
  '기술·공학':['AI·소프트웨어','로봇·자동화','제조·설비','품질 관리'],
  '사회·문화':['인구·가구','문화·관광','노동·고용','지역 커뮤니티']
};

export const welcomeTopics = selected => Object.fromEntries(Object.entries(areas).filter(([name])=>selected.includes(name)));

export function welcomeViews({escape, icon, action}) {
  const brand = '<a class="welcome-brand" href="#home"><span class="brand-icon">'+icon('city',23)+'</span>AI 데이터 스튜디오</a>';
  const workspaceLabel = '내 작업공간 가기';
  const choice = (name, values, current, multiple=false) => '<div class="welcome-choices">'+values.map(value=>`<label><input type="${multiple?'checkbox':'radio'}" name="${name}" value="${escape(value)}" ${(multiple?current?.includes(value):current===value)?'checked':''}><span>${escape(value)}</span></label>`).join('')+'</div>';
  const field = (label, content) => `<fieldset><legend>${label}</legend>${content}</fieldset>`;
  const tag = value => '<span>'+escape(value)+'</span>';
  const summary = profile => [
    ['사용 목적',profile.purpose],['활동 유형',profile.roles?.join(' · ')],
    ['관심 분야',[...new Set([...Object.values(areas).flat().filter(name=>profile.details?.includes(name)),...Object.keys(areas).filter(name=>profile.interests?.includes(name)&&!areas[name].some(detail=>profile.details?.includes(detail))),profile.custom])].filter(Boolean).join(' · ')],
    ['목표',profile.goal],['데이터 경험',profile.experience],
    ['보유 자료',profile.materials?.join(' · ')],['AI와 함께할 작업',profile.workflow?.join(' · ')]
  ];
  function home({demo}) {
    return `<div class="welcome-header">${brand}<div><a class="btn" href="#account">${workspaceLabel}</a></div></div>
      <div class="welcome-content">
        <section class="welcome-hero">
          <div class="welcome-intro">
            <h1><span>데이터의 연결을 넘어,</span><strong>새로운 가능성의 발견으로</strong></h1>
            <p>질문이나 아이디어를 입력하면 AI가 필요한 데이터와 분석 방법을 제안해요. 보유한 자료를 연결해 해결할 수 있는 과제를 찾고, 분석 결과를 바탕으로 다음 단계를 정해 보세요.</p>
            <a class="welcome-secondary" href="#account">${workspaceLabel}</a>
          </div>
          <div class="welcome-demo card">
            <div class="form-actions">${action('보유 데이터에서 시작','welcome-data-start')}<a class="btn" href="#projects">기존 프로젝트 이어서</a></div>
            <form id="welcome-demo" class="welcome-form">
              <label for="welcome-question">${icon('ai',21)} 어떤 문제를 해결하고 싶나요?</label>
              <textarea id="welcome-question" name="question" rows="3" ${demo.busy?'readonly':''} maxlength="1000" required placeholder="예: 대학생의 통학 시간이 수업 지각과 관련 있는지 알아보고 싶어요.">${escape(demo.question)}</textarea>
              <div class="welcome-examples" aria-label="체험 예시">${examples.map((example,index)=>`<button class="btn" type="button" data-welcome-example="${index}" ${demo.busy?'disabled':''}>${escape(example.label)}</button>`).join('')}</div>
              <div class="welcome-demo-footer"><span>${demo.busy?'AI 제안을 요청하고 있어요.':'무료 체험'}</span><button class="btn primary" type="submit" ${demo.busy?'disabled':''}>${demo.busy?'탐색 중…':'AI 탐색하기'}</button></div>
            </form>
          </div>
        </section>
        <div class="welcome-result" id="welcome-result" aria-live="polite" tabindex="-1">${demo.result?result(demo):''}</div>
        <section class="welcome-paths" aria-label="탐색 방식">
          <article><span class="tile blue">${icon('search',20)}</span><div><h2>질문에서 시작</h2><p>필요한 데이터와 검증 방법을 정리해 조사 계획을 만듭니다.</p></div></article>
          <article><span class="tile teal">${icon('database',20)}</span><div><h2>보유 데이터에서 시작</h2><p>파일이나 API를 연결하고 현재 자료로 조사할 수 있는 과제를 찾습니다.</p></div></article>
          <article><span class="tile violet">${icon('map',20)}</span><div><span class="badge violet">예시 프로필</span><h2>CITY TWIN AI</h2><small>대구광역시 남구 · 공공행정</small><p>지역 데이터를 기반으로 행정 문제를 발견하고, AI와 함께 분석 및 정책 프로젝트를 발전시키는 공공행정 특화 워크스페이스입니다.</p>${action('예시 프로필 보기','open-sample-profile')}</div></article>
        </section>
      </div>`;
  }
  function account(auth={mode:'login',busy:false,error:'',user:null}) {
    const signup=auth.mode==='signup';
    return `<div class="welcome-header">${brand}<div><a class="btn" href="#home">홈으로 돌아가기</a></div></div>
      <section class="card setup-card welcome-account" aria-labelledby="account-title">
        <h1 id="account-title" tabindex="-1">${signup?'회원가입':'로그인'}</h1>
        <p>${signup?'계정을 만들고 나만의 프로젝트 작업공간을 시작하세요.':'내 계정으로 프로젝트 작업공간을 계속 이용하세요.'}</p>
        <div class="auth-tabs" role="tablist"><button type="button" data-action="auth-login" aria-pressed="${!signup}">로그인</button><button type="button" data-action="auth-signup" aria-pressed="${signup}">회원가입</button></div>
        <form id="${signup?'signup-form':'login-form'}" class="welcome-form auth-form">
          ${signup?'<label>이름<input name="name" autocomplete="name" required minlength="2" maxlength="50" placeholder="이름을 입력하세요"></label>':''}
          <label>이메일<input type="email" name="email" autocomplete="email" required maxlength="254" placeholder="name@example.com"></label>
          <label>비밀번호<input type="password" name="password" autocomplete="${signup?'new-password':'current-password'}" required minlength="8" maxlength="128" placeholder="8자 이상 입력하세요"></label>
          ${signup?'<label>비밀번호 확인<input type="password" name="confirmPassword" autocomplete="new-password" required minlength="8" maxlength="128"></label>':''}
          <p class="form-error" role="alert">${escape(auth.error||'')}</p>
          <button class="btn primary" ${auth.busy?'disabled':''}>${auth.busy?'처리 중…':signup?'계정 만들기':'로그인'}</button>
        </form>
      </section>`;
  }
  function projects(items=[],auth={}) {
    const choices = items.map(item=>`<li><a class="project-choice" href="${escape(item.href)}"><strong>${escape(item.title)}</strong><small>${escape(item.objective||'목표를 설정해 주세요.')}</small></a></li>`).join('');
    return `<div class="welcome-header"><a class="welcome-brand" href="#projects"><span class="brand-icon">${icon('layers',23)}</span>내 작업공간</a>
      <div>${auth.user?action('로그아웃','auth-logout'):'<a class="btn" href="#account">로그인 · 회원가입</a>'}<a class="btn" href="#home">홈으로 돌아가기</a></div></div>
      <section class="card setup-card" aria-labelledby="projects-title">
        <h1 id="projects-title" tabindex="-1">프로젝트 선택</h1>
        <p>AI 데이터 스튜디오에서 만들거나 저장한 프로젝트를 선택하세요.</p>
        <button type="button" class="project-featured" data-project-id="${cityTwinProject.id}">
          <span class="project-featured-icon">${icon('city',25)}</span>
          <span class="project-featured-copy"><span class="project-kicker">예시 프로필 · 공공행정 워크스페이스</span><strong>${cityTwinProject.title}</strong><small>${cityTwinProject.subtitle}</small><em>${cityTwinProject.description}</em></span>
          <span class="project-open">예시 프로필 보기 ${icon('chevron',14)}</span>
        </button>
        ${choices?`<ul class="project-list">${choices}</ul>`:''}
        ${action('새 프로젝트 시작','new-blank-project',{primary:true})}
      </section>`;
  }
  function result(demo) {
    const plan=demo.result;
    return `<section class="card welcome-plan"><div class="welcome-plan-title"><span>${demo.engine}</span><h2>${escape(plan.title)}</h2></div>
      <div class="welcome-plan-grid"><div><h3>찾아볼 데이터</h3><ul>${plan.missing.map(item=>'<li>'+escape(item)+'</li>').join('')}</ul></div>
      <div><h3>분석 방법</h3><p>${escape(plan.how)}</p></div><div><h3>만들 결과물</h3><p>${escape(plan.output)}</p></div></div>
      ${demo.status?'<p class="note">'+escape(demo.status)+'</p>':''}
      ${plan===demo.starter&&plan.reference?`<p class="note"><a href="${escape(plan.reference.href)}" target="_blank" rel="noopener noreferrer">${escape(plan.reference.label)}</a></p>`:''}
      ${demo.draft?`<details><summary>핵심 질문과 검증할 가정</summary><ul>${[...demo.draft.questions,...demo.draft.assumptions].map(item=>'<li>'+escape(item)+'</li>').join('')}</ul></details>
      <div class="welcome-plan-footer">${action('프로젝트 초안 검토','welcome-project-draft')}${demo.local?action('CITY TWIN AI 프로젝트 열기','welcome-map'):''}</div>`:''}</section>`;
  }
  function setup(draft,index,editing) {
    const [title,description]=steps[index];
    const controls=[
      ()=>field('사용 목적',choice('purpose',['분석하고 의사결정을 내리고 싶어요','아이디어를 구체화하고 싶어요','보유 데이터로 새 과제를 찾고 싶어요','리포트나 시각화를 만들고 싶어요'],draft.purpose)),
      ()=>field('활동 유형',choice('roles',['대학생·대학원생','연구자·교육자','창업가·소상공인','기업·기관 실무자','공공기관·지자체','개인 사용자'],draft.roles,true)),
      ()=>field('관심 분야',choice('interests',Object.keys(areas),draft.interests,true))+
        Object.entries(areas).filter(([name])=>draft.interests?.includes(name)).map(([name,items])=>field(escape(name)+' 세부 분야',choice('details',items,draft.details,true))).join('')+
        `<label class="welcome-field">직접 입력 <input name="custom" value="${escape(draft.custom)}" maxlength="100" placeholder="예: 로봇 센서 실험"></label>`,
      ()=>field('저장 방식',choice('storageMode',['개인 클라우드에 저장할래요','현재 기기에만 저장할래요','나중에 설정할래요'],draft.storageMode||'나중에 설정할래요'))+'<p class="note">권장 클라우드 · Google Drive. OneDrive와 Dropbox는 지원 예정입니다.</p>',
      ()=>`<label class="welcome-field">나의 목표 <textarea rows="4" name="goal" maxlength="500" placeholder="${draft.roles?.includes('대학생·대학원생')?'예: 팀 프로젝트에 쓸 데이터를 찾고 연구 질문을 정리하고 싶어요.':'예: 보유한 자료로 고객이 많은 시간대를 알고 싶어요.'}">${escape(draft.goal)}</textarea></label>`,
      ()=>field('데이터 활용 경험',choice('experience',['처음이에요','엑셀·스프레드시트를 사용해요','데이터 분석 도구를 사용해요'],draft.experience))+
        field('보유하거나 연결할 자료',choice('materials',['CSV·스프레드시트','공공데이터·오픈 API','직접 수집한 데이터','아직 없어요'],draft.materials,true))+
        field('AI와 함께하고 싶은 작업',choice('workflow',['필요한 데이터 추천','분석 계획 만들기','차트·지도 시각화','리포트 정리'],draft.workflow,true)),
      ()=>`<dl class="welcome-summary">${summary(draft).filter(([,value])=>value).map(([label,value])=>`<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><p class="note">설정은 이 브라우저에 저장되며 마이페이지에서 수정할 수 있어요.</p>`
    ];
    return `<div class="welcome-header">${brand}<div><a class="btn" href="${editing?'#profile':'#home'}">${editing?'마이페이지로 돌아가기':'홈으로 돌아가기'}</a></div></div>
      <section class="card setup-card">
        <div class="welcome-step"><span>사용자 초기 설정</span><span>STEP ${String(index+1).padStart(2,'0')} / 07</span></div>
        <progress aria-label="초기 설정 진행률" value="${index+1}" max="7"></progress>
        <h1 tabindex="-1" id="setup-title">${title}</h1><p>${description}</p>
        <form id="welcome-setup" class="welcome-form">${controls[index]()}<p id="setup-error" class="form-error" role="alert"></p>
          <div class="welcome-step-actions">${index?action('이전','welcome-back'):''}<button class="btn primary">${index===6?(editing?'변경사항 저장':'내 작업공간 열기'):'계속하기'}</button></div>
        </form>
      </section>`;
  }
  function profileView(profile,assistant={enabled:true,creditLabel:'∞ 무제한'},auth={user:null}) {
    return `<div class="page-head"><div><h1>마이페이지</h1><p>작업공간에 사용할 초기 설정을 확인하고 수정할 수 있어요.</p></div><a class="btn primary" href="#setup">${profile?'초기 설정 수정':'초기 설정 시작'}</a></div>
      <section class="card account-summary"><div><span class="tile blue">${icon('users',20)}</span><div><h2>${auth.user?escape(auth.user.name):'게스트 사용 중'}</h2><p>${auth.user?escape(auth.user.email):'로그인하면 계정 세션으로 작업공간에 접근할 수 있어요.'}</p></div></div>${auth.user?action('로그아웃','auth-logout'):'<a class="btn" href="#account">로그인</a>'}</section>
      <section class="card assistant-preferences"><div><span class="tile violet">${icon('ai',20)}</span><div><h2>AI Chat</h2><p>모든 작업 화면에서 데이터, 데이터 통합과 다음 작업을 이어서 질문할 수 있어요.</p></div></div><label class="assistant-toggle"><input id="assistant-enabled" type="checkbox" ${assistant.enabled?'checked':''}><span>오른쪽 아래 챗 버튼 표시</span></label><div class="assistant-credit"><span>AI 코인</span><strong>${escape(assistant.creditLabel)}</strong><small>테스트 기간에는 사용량과 관계없이 차감되지 않습니다.</small></div></section>
      ${profile?`<div class="card welcome-profile"><dl class="welcome-summary">${summary(profile).map(([label,value])=>`<div><dt>${label}</dt><dd>${escape(value||'미설정')}</dd></div>`).join('')}</dl></div>`:''}`;
  }
  function dashboardIntro(profile) {
    if (!profile) return '';
    const interests=profile.interests?.concat(profile.details??[],profile.custom||[]).filter(Boolean)??[];
    const first=profile.purpose?.startsWith('보유')?'#data':'#discover';
    return `<section class="card welcome-dashboard"><div><h2>${escape(profile.purpose||'내 작업공간')}</h2>${profile.goal?`<p>${escape(profile.goal)}</p>`:''}<div class="welcome-tags">${[...(profile.roles??[]),...interests].slice(0,8).map(tag).join('')}</div></div>
      ${first==='#data'?'<a class="btn primary" href="#data">데이터 연결하기</a>':action('분석 과제 찾기','welcome-discover',{primary:true})}</section>`;
  }
  return {home,account,projects,setup,profileView,dashboardIntro};
}
