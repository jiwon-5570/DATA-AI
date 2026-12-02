# AI 데이터 스튜디오 구조

## 실행 흐름

1. `scripts/dev.mjs`가 로컬 HTTP 서버를 시작합니다.
2. `worker/index.js`가 정적 자산과 `/api/*` 요청을 라우팅합니다.
3. 브라우저는 `public/app.js`를 진입점으로 사용합니다.
4. 화면 상태는 메모리에, 프로필·프로젝트 메타데이터와 프로젝트별 설정은 `localStorage`에, 프로필별 등록 데이터는 IndexedDB에 저장합니다.
5. Claude가 설정되지 않았거나 호출에 실패하면 로컬 요약·추천 로직을 사용합니다.

## 모듈 책임

- `public/workspace/project-templates.js`와 `module-registry.js`는 프로젝트 유형별 기본 기능, 업무 순서, 실제 메뉴, 레거시 URL 해석을 관리합니다.
- `public/projects/budget.js`는 원 단위 재정·배분, 제약 검사, 사업 시뮬레이션, 휴리스틱 배분을 계산합니다. `budget-views.js`는 동일한 프로젝트별 모델로 재정·사업·배분·검토를 편집하고 시나리오 및 보고서 스냅샷을 생성합니다.
- `public/projects/analysis.js`는 연결 원본과 열 매핑으로 전문 지표를 계산합니다. 분석 결과는 원본 ID·버전, 매핑, 조건과 함께 보존합니다.
- `worker/auth.js`는 이메일·비밀번호 인증, 요청 제한 및 HttpOnly 세션을 담당합니다. 로컬은 SQLite 어댑터를 사용하고 배포본은 `AUTH_DB` 바인딩을 사용합니다. 정적 자산과 인증 모듈은 기존 Sites 빌드 산출물에 포함됩니다.

| 경로 | 책임 |
| --- | --- |
| `public/app.js` | 화면 조합, 라우팅, 사용자 이벤트, 기능 간 오케스트레이션 |
| `public/core/ui.js` | 공통 아이콘, HTML 이스케이프, DOM 조회 |
| `public/core/storage.js` | 설정 저장과 등록 데이터의 IndexedDB/localStorage 폴백 |
| `public/core/router.js` | `profileId`와 `projectId`를 보존하는 해시 라우팅 |
| `public/core/migration.js` | 단일 프로필·기존 과제를 v2 작업공간으로 멱등 이전 |
| `public/workspace/models.js` | Profile·Project 생성, 검증, 참조 범위 관리 |
| `public/samples/daegu-profile.js` | 변경 불가능한 예시 템플릿과 독립 게스트 인스턴스 생성 |
| `public/analysis/profiling.js` | DOM과 분리된 범용 데이터 프로파일 계산 |
| `public/data.js` | CSV·JSON·GeoJSON·XML 파싱, 필드 매핑, 지역 지표 집계 |
| `public/discovery.js` | 자료 설명, 결합 가능성 검사, 로컬 과제 추천 |
| `public/research.js` | 조사 단계 상태, 결합 근거, 조사 문서 생성 |
| `public/map.js` | SVG 폴백 지도와 네이버 지도 표시 |
| `public/welcome.js` | 시작·회원·설정 화면 템플릿 |
| `worker/index.js` | 정적 자산 제공, 환경 설정 노출, Claude 요청 검증·프록시 |
| `scripts/assets.mjs` | 로컬/배포 서버가 공유하는 정적 자산 명세 |

## 변경 원칙

- 계산 가능한 로직은 `app.js`가 아니라 해당 도메인 모듈에 둡니다.
- 사용자 입력을 HTML 문자열에 넣을 때는 `escapeHtml`을 거칩니다.
- 새 `public` 파일은 `scripts/assets.mjs`에 반드시 등록합니다. `npm run check`가 누락을 검사합니다.
- 저장 형식 v2는 `city-twin-workspace-v2`, `city-twin-project:{projectId}:*`, IndexedDB의 `sources:{profileId}` 키를 사용합니다. 기존 `city-twin-*` 자료는 `기존 작업공간`으로 보존하며 마이그레이션은 반복 실행해도 중복되지 않습니다.
- 예시 프로젝트 ID와 원본 연결을 유지하며 기존 샘플을 V3 유형으로 한 번 이행합니다. 이행 이후 사용자 모듈 선택을 유지합니다. 실무 모델은 `budget-model`, 전문 결과는 `analysis-results`에 저장하고 AI 대화는 프로젝트 또는 프로필 키로 나눕니다.
- 대구 남구 시연 자료는 `sample` 프로필에서만 자동 노출합니다. 일반 프로필은 명시적으로 등록하거나 연결한 자료만 봅니다.
- 브라우저 저장 범위 분리는 서버 인증·권한 또는 계정 동기화를 의미하지 않습니다.
- API 비밀 값은 브라우저 코드나 빌드 결과에 넣지 않고 서버 환경 변수로만 전달합니다.

## 검증

- `npm run check`: 모든 JavaScript 문법과 정적 자산 명세를 검사합니다.
- `npm test`: 기존 회귀 테스트와 프로필/프로젝트 분리, 마이그레이션, 라우팅, 예시 인스턴스, 범용 프로파일, 프로젝트별 저장 테스트를 실행합니다.
- `npm run build`: `dist/server/index.js` 배포 파일을 만듭니다.
- `npm run verify`: 위 세 단계를 순서대로 모두 실행합니다.
