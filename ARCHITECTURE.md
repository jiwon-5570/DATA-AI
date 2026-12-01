# CITY TWIN AI 구조

## 실행 흐름

1. `scripts/dev.mjs`가 로컬 HTTP 서버를 시작합니다.
2. `worker/index.js`가 정적 자산과 `/api/*` 요청을 라우팅합니다.
3. 브라우저는 `public/app.js`를 진입점으로 사용합니다.
4. 화면 상태는 메모리에, 가벼운 설정은 `localStorage`에, 등록 데이터는 IndexedDB에 저장합니다.
5. Claude가 설정되지 않았거나 호출에 실패하면 로컬 요약·추천 로직을 사용합니다.

## 모듈 책임

| 경로 | 책임 |
| --- | --- |
| `public/app.js` | 화면 조합, 라우팅, 사용자 이벤트, 기능 간 오케스트레이션 |
| `public/core/ui.js` | 공통 아이콘, HTML 이스케이프, DOM 조회 |
| `public/core/storage.js` | 설정 저장과 등록 데이터의 IndexedDB/localStorage 폴백 |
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
- 저장 형식 변경 시 기존 `city-twin-*` 키와 IndexedDB `city-twin-data/workspace` 호환성을 유지합니다.
- API 비밀 값은 브라우저 코드나 빌드 결과에 넣지 않고 서버 환경 변수로만 전달합니다.

## 검증

- `npm run check`: 모든 JavaScript 문법과 정적 자산 명세를 검사합니다.
- `npm test`: 파싱, 자료 결합, 로컬 과제 추천, HTML 이스케이프 회귀 테스트를 실행합니다.
- `npm run build`: `dist/server/index.js` 배포 파일을 만듭니다.
- `npm run verify`: 위 세 단계를 순서대로 모두 실행합니다.
