# AI 데이터 스튜디오 구조

## 실행 흐름

1. `scripts/dev.mjs`가 로컬 HTTP 서버를 시작합니다.
2. `worker/index.js`가 정적 자산과 `/api/*` 요청을 라우팅합니다.
3. 브라우저는 `public/app.js`를 진입점으로 사용합니다.
4. 화면은 계정별 `localStorage`와 IndexedDB 캐시에서 상태를 즉시 읽습니다. 별도의 비동기 동기화 관리자가 변경된 파일만 개인 Drive로 보냅니다.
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
| `public/storage/account-cache.js` | 기존 저장소에서 해당 소유자 자료만 계정 캐시로 복사 |
| `public/storage/storage-provider.js`, `google-drive-provider.js` | 저장소 오류, 파일 한도, Google Drive 파일 및 버전 API, 브라우저 분할 업로드 |
| `public/storage/workspace-records.js`, `sync-manager.js` | 범위별 JSON 레코드, 비교·복원, 재시도 및 충돌 감지 |
| `public/storage/storage-view.js` | 저장 방식, 용량, 파일 작업, Google Picker |
| `public/analysis/tabular-worker.js`, `tabular-engine.js` | 브라우저 작업자, 스트리밍 CSV·TSV, 필터·페이지·집계·결합 |
| `public/analysis/xlsx-reader.js`, `tabular-view.js` | XLSX 시트·범위 읽기, 압축 검사, 분석 창 및 취소 |
| `worker/cloud-api.js`, `cloud-google.js`, `cloud-schema.sql` | OAuth 상태 및 연결, 암호화, Drive 파일 관리, 버전 인덱스 |

## 개인 클라우드 저장 흐름

```mermaid
flowchart LR
    A[편집 및 파일 선택] --> B[계정별 브라우저 캐시]
    B --> C[변경된 레코드와 SHA-256 계산]
    C --> D[Worker 세션 확인 및 업로드 준비]
    D --> E[(메타데이터 DB)]
    D --> F[Drive 재개 업로드 URL]
    F --> G[브라우저에서 Drive로 직접 업로드]
    G --> H[Worker 해시 검증 및 버전 조건부 갱신]
    H --> E
    G --> I[(사용자 Google Drive)]
    I --> J[다운로드·무결성 검증 후 새 기기 복원]
    J --> B
```

루트는 `AI Data Studio`입니다. `workspace.json`은 동기화 범위와 고유 ID의 목록입니다. 프로필과 프로젝트 하위에 각각 `profile.json`, `project.json`이 생성됩니다. 프로필의 공유 원본과 프로젝트 상태·보고서는 각각 별도의 레코드입니다. 이전 버전은 사용자 Drive에 다른 파일 ID로 남으며 서버가 최신 포인터를 조건부 갱신합니다. 앱 DB에는 원본 데이터나 생성 문서 본문을 보관하지 않습니다. 폴더 이름은 최초 생성 시 사용하고 연결과 이후 저장은 서버의 안정적인 폴더 ID로 처리합니다.

동기화는 캐시의 SHA-256을 마지막 확인 버전 및 원격 인덱스와 비교합니다. 복사된 자식 파일은 재시도에서 다시 올리지 않습니다. 작업공간 목록은 자식 레코드 뒤에 게시하고, 복원 전에 참조 파일과 해시를 확인합니다. 기기 사본은 IndexedDB에 먼저 백업합니다. 양측에서 같은 파일을 수정했거나 Drive에서 현재 파일을 편집·휴지통으로 옮긴 경우 자동 덮어쓰기를 중단합니다. 외부 변경 여부는 명시적 확인, 읽기 및 갱신 시 검증합니다. 서버 인덱스가 유실된 경우 Drive 파일을 자동 탐색해 재구성하는 기능은 없으므로 운영 DB와 암호화 키를 별도로 보존합니다.

서버는 Google OAuth `drive.file` 권한을 사용하고 상태 난수와 PKCE를 앱 로그인 세션에 결합합니다. Refresh Token은 AES-256-GCM으로 암호화합니다. Picker가 필요할 때만 Access Token을 앱 메모리로 전달합니다. 파일 접근은 세션과 연결 공간으로 제한하고 업로드 메타데이터와 파일명·크기를 검사합니다. 서버 파이프는 고정된 Google URL만 호출하므로 사용자가 임의의 서버 목적지를 지정할 수 없습니다. 브라우저 캐시는 OS와 브라우저 프로필에 의존하며 로그인 세션이 확인된 경우에만 앱에서 열립니다.

OneDrive, Dropbox 및 기관 전용 저장소는 새 어댑터에서 연결 상태, 객체 목록, 버전 조건을 포함한 업로드, 다운로드, 원본 검사, 휴지통 및 버전 이력을 구현하면 같은 동기화 관리자를 사용할 수 있습니다. 공급자별 OAuth 범위, 무결성 판정 및 업로드 방법은 Worker 어댑터에서 처리합니다.

## V4 파일 분석과 용량

CSV·TSV는 브라우저 작업자에서 바이트를 읽고 행 단위로 필터, 매핑, 집계와 페이지를 계산합니다. 메인 스레드에는 열 목록, 통계와 한 페이지의 행만 전달합니다. 페이지를 바꿀 때 입력을 다시 순회합니다. 결합은 오른쪽 파일의 고유 키와 선택 열을 제한된 인덱스에 유지합니다. 작업 취소와 분석 창 닫기는 작업자를 종료합니다.

XLSX는 브라우저 작업자에서 ZIP의 중앙 디렉터리와 필요한 XML 항목을 읽습니다. Drive에서 가져온 XLSX는 ZIP 임의 접근을 위해 작업자에서 파일 바이트를 버퍼링합니다. ZIP 항목의 압축 해제 크기와 CRC를 검사하고 워크시트 경로를 제한합니다. 파일에는 차트와 스타일이 있을 수 있으며 분석에는 셀 값만 사용합니다.

가상·처리 데이터셋에는 원본 파일 식별자, 버전, 열, 시트, 범위, 필터, 집계, 결합과 계산 시간을 기록합니다. Drive 상태와 전문 분석에서 참조한 버전을 비교해 원본 변경 후 재분석 상태를 표시합니다. 앱에 등록한 새 Drive 원본은 프로필 단위 SHA-256과 형식으로 재사용하고 프로젝트에는 참조 키를 저장합니다.

## V4.2 데이터 접근

데이터셋은 Source 레코드에 `dataset.schemaVersion`과 스키마, 범위, 원본·결합 참조를 포함합니다. 가상 데이터셋 및 Drive 처리본은 `source.rows`를 비워 둡니다. 명시적 표본, 집계, 소형 및 API 등록본은 인라인 행 어댑터를 사용합니다. 이전 페이지 등록본은 식별해 기존 레코드를 보존하고 전문 분석 및 지역 집계 입력에서 제외합니다.

`dataset-access.js`는 현재 프로필의 데이터셋을 조회하고 원본 참조 종류를 Worker 입력으로 변환합니다. 중첩 결합은 저장된 버전과 순환을 검사합니다. Drive는 기존 계정 세션과 파일 키를 사용하고, 로컬은 계정·프로필 키로 분리된 IndexedDB Blob을 읽습니다. 분석에 필요한 행 순회와 미리보기 생성은 서로 다른 경로입니다. 메인 스레드에는 범위·품질·미리보기와 분석 결과를 반환합니다.

| 경로 | 계산 입력 |
| --- | --- |
| 범용 통계와 상권·공실 | 전체 조건에서 스트리밍한 행 및 제한된 그룹·고유값 |
| 인구·전망·복지 | 전체 조건을 순회한 지역·연도 버킷. 복지의 보조 공급은 제한된 열과 행을 읽음 |
| 인구 이동·도시 안전·시설 접근성 | 매핑 열만 읽은 완전한 제한 범위. 한도 초과 시 오류를 반환 |
| 지도·정책 | 지표를 지역·최신 기준일별로 집계. 복지 정책 변수에 사용자가 선택한 분석 근거를 저장 |
| AI 추천·질의 | 스키마·품질 메타데이터와 승인된 읽기 전용 도구의 집계값. 행 단위 결합 통계는 별도 결합 작업공간에서 계산 |
| 대시보드·Word | 저장된 확정 분석, 계산 범위, 출처 및 갱신 상태 |

원본과 분석 결과의 연결을 보존하기 위해 프로젝트 범위 동기화·내보내기에 종속 데이터셋을 포함합니다. 사용자 기기에만 있는 파일 바이너리는 계정 동기화 메타데이터와 별도로 관리합니다. 모의 클라우드 복원은 현재 서버 인덱스를 사용하며, 인덱스 유실 시의 소유권 유지 및 Drive 복구 매니페스트는 후속 작업입니다.

대용량 처리는 브라우저에서 실행합니다. Worker는 8 KiB 이하의 파일 작업 메타데이터를 받고 Drive 원본 읽기를 스트리밍합니다. 업로드는 브라우저가 Google resumable URL에 4 MiB 조각을 보냅니다. D1에는 세션, 암호화된 연결, 앱 파일 인덱스와 업로드 상태를 저장합니다. 운영 시 Worker의 128 MB 격리 메모리와 플랜별 CPU·요청 한도, D1의 2 MB 행 한도를 확인합니다. [Workers 한도](https://developers.cloudflare.com/workers/platform/limits/) [D1 한도](https://developers.cloudflare.com/d1/platform/limits/)

## 변경 원칙

- 계산 가능한 로직은 `app.js`가 아니라 해당 도메인 모듈에 둡니다.
- 사용자 입력을 HTML 문자열에 넣을 때는 `escapeHtml`을 거칩니다.
- 새 `public` 파일은 `scripts/assets.mjs`에 반드시 등록합니다. `npm run check`가 누락을 검사합니다.
- 저장 형식 v2의 논리 키는 유지합니다. 기기에서는 `data-ai:account:<id>:` 또는 `data-ai:guest:`로 범위를 나눕니다. 기존 `city-twin-*`과 IndexedDB 원본은 보존하며 이미 같은 캐시에 담긴 값은 이전 작업이 다시 써버리지 않습니다.
- 예시 프로젝트 ID와 원본 연결을 유지하며 기존 샘플을 V3 유형으로 한 번 이행합니다. 이행 이후 사용자 모듈 선택을 유지합니다. 실무 모델은 `budget-model`, 전문 결과는 `analysis-results`에 저장하고 AI 대화는 프로젝트 또는 프로필 키로 나눕니다.
- 대구 남구 시연 자료는 `sample` 프로필에서만 자동 노출합니다. 일반 프로필은 명시적으로 등록하거나 연결한 자료만 봅니다.
- 계정 로그인과 Drive 동기화는 별도입니다. 로그아웃 또는 권한 철회 후에도 기기 자료 및 기존 Drive 파일을 보존합니다.
- API 비밀 값은 브라우저 코드나 빌드 결과에 넣지 않고 서버 환경 변수로만 전달합니다.

## 검증

- `npm run check`: 모든 JavaScript 문법과 정적 자산 명세를 검사합니다.
- `npm test`: 기존 회귀 테스트와 프로필/프로젝트 분리, 마이그레이션, 라우팅, 예시 인스턴스, 범용 프로파일, 프로젝트별 저장 테스트를 실행합니다.
- `npm run build`: `dist/server/index.js` 배포 파일을 만듭니다.
- `npm run verify`: 위 세 단계를 순서대로 모두 실행합니다.
