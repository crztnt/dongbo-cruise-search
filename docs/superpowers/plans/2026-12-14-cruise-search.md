# 크루즈 통합 검색 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 소비자가 출발 월·지역·선박·선사·박수로 검색하면 4개 선사(홀랜드아메리카, 씨번, 포낭, 폴고갱) 공식 사이트 결과를 모아 한글로 보여 주는 웹페이지를 만든다.

**Architecture:** Node.js 서버가 `/api/search`(SSE)로 선사별 어댑터를 동시에 실행하고, 먼저 끝난 선사부터 화면에 흘려보낸다. 어댑터는 Playwright로 공식 페이지를 열어 그 페이지가 받는 JSON 응답을 읽고 표준 결과(`CruiseResult`)로 변환한다. 실패·타임아웃·미지원 선사와 제외 선사(MSC, 디즈니, 익스플로라)는 "공식 사이트에서 직접 검색" 링크 카드로 표시한다.

**Tech Stack:** Node.js 24, Express, Playwright(Chromium), 내장 `node:test`, 순수 HTML/JS 프런트엔드.

**Spec:** `docs/superpowers/specs/2026-12-14-cruise-search-design.md`

## Global Constraints
- 실시간 조회 대상은 4개: 홀랜드아메리카(`hal`), 씨번(`sbn`), 포낭(`ponant`), 폴고갱(`pg`). MSC, 디즈니, 익스플로라저니스는 링크 안내만(조회 금지).
- 봇 탐지·캡차·접근 제한을 우회하는 코드(스텔스 플러그인, 지문 위장, 캡차 풀이)는 작성하지 않는다. 차단·실패 시 해당 선사를 링크 카드로 전환한다.
- 검색 조건은 출발 월, 지역, 선박, 선사, 박수뿐. 박수 구간: 1~7박, 8~10박, 11~13박, 14박 이상. 가격 정렬·비교·가격 필터·"최저가" 표시 없음.
- 검색 결과 각 상품에 요금을 반드시 표시한다. 통화 환산 없음. 홀랜드·씨번 USD, 포낭·폴고갱 AUD(`au.ponant.com`).
- 홀랜드아메리카는 BASEPRICE(코드 NHA) 가격, 씨번은 FLEXIBLE(코드 NH1) 가격. 환불 불가 RESTRICTED(QA 계열)는 쓰지 않는다. 코드가 다르거나 필드가 없으면 다른 유형으로 대체하지 않고 "요금 확인 필요" 표시.
- 폴고갱은 `au.ponant.com`에서 선박 "Paul Gauguin"으로 구분하고, 포낭 카드는 그 선박을 제외한다.
- 선사별 타임아웃 20초, 같은 조건 결과 메모리 캐시 약 30분.
- 한글화는 선박·항구·지역명만. 일정 설명 문구는 원문. 검색 입력은 선택 항목.
- 모바일에서도 사용 가능한 화면.

## Review Focus
- 출발 날짜 문자열이 `2028-05-25T00:00:00Z`처럼 UTC 자정: 한국 시간대에서 하루 밀려 보이면 안 됨(날짜는 UTC 기준 `YYYY-MM-DD`로 고정).
- 매진(`soldOut: true`) 상품: 결과에 나오지 않아야 함.
- 가격 필드 누락 또는 요금 코드 불일치 상품: 크래시 없이 "요금 확인 필요"로 표시.
- 외부 사이트 문자열(상품명·항구명)에 `<script>`가 있어도 화면에서 실행되지 않음(텍스트로만 삽입).
- 포낭/폴고갱 이중 표시: 같은 상품이 두 카드에 나오지 않음. 결과 0건인 선사는 오류가 아니라 "조건에 맞는 크루즈 없음"으로 표시.

---

## File Structure
- `package.json`, `.gitignore`
- `src/types.js` — JSDoc 타입(`SearchQuery`, `CruiseResult`, `Adapter`, `BrandEvent`)과 `BRANDS` 상수
- `src/conditions.js` — 박수 구간, 지역 목록, 월 검증
- `src/ko.js` — 선박·항구·지역 한글 대응표와 `toKo(kind, original)`
- `src/cache.js` — TTL 캐시
- `src/browser.js` — Playwright 브라우저 재사용(`getBrowser()`, `closeBrowser()`)
- `src/orchestrator.js` — 어댑터 동시 실행, 타임아웃, 링크 카드 전환, 캐시
- `src/adapters/carnival.js` — hal/sbn 공용(파서 `parseCarnivalDocs`, 조회 `searchCarnival`)
- `src/adapters/ponant.js` — ponant/pg 공용(`parsePonantHits`, `searchPonant`)
- `src/adapters/linkout.js` — 제외 선사와 실패 시 공식 사이트 검색 링크
- `src/server.js` — Express, `GET /api/search`(SSE), 정적 파일
- `public/index.html`, `public/app.js`, `public/styles.css`
- `scripts/capture-fixtures.mjs` — 실제 응답을 `tests/fixtures/`에 저장
- `tests/*.test.js`, `tests/fixtures/*.json`

### Task 1: 프로젝트 골격, 타입, 검색 조건

**Files:** Create `package.json`, `.gitignore`, `src/types.js`, `src/conditions.js`, `tests/conditions.test.js`

**Interfaces:**
- Produces (`src/types.js`): `BRANDS = ['hal','sbn','ponant','pg']`; typedefs
  `SearchQuery = { months: string[] /* 'YYYY-MM' */, region: string|null, ship: string|null, brands: BrandId[], nights: NightsBucket|null }`,
  `NightsBucket = 'N1_7'|'N8_10'|'N11_13'|'N14_PLUS'`,
  `CruiseResult = { brand: BrandId, id: string, name: string, ship: string, embark: string, disembark: string, nights: number, departures: {date: string /* YYYY-MM-DD */, price: number|null}[], currency: 'USD'|'AUD', priceNote: string|null, url: string, fetchedAt: string }`,
  `Adapter = { brand: BrandId, label: string, search(query: SearchQuery, ctx: {signal: AbortSignal}): Promise<CruiseResult[]>, unsupported(query: SearchQuery): string[] }`.
- Produces (`src/conditions.js`): `nightsInBucket(nights: number, bucket: NightsBucket|null): boolean`, `isValidMonth(s: string): boolean`, `REGIONS: {key: string, ko: string}[]`, `parseQuery(params: URLSearchParams): SearchQuery` (잘못된 값은 `Error('invalid-query')`).

- [ ] **Step 1: Write the failing test** `tests/conditions.test.js`: `nightsInBucket(7,'N1_7')===true`, `(8,'N1_7')===false`, `(10,'N8_10')`, `(13,'N11_13')`, `(14,'N14_PLUS')`, `(30,'N14_PLUS')`, `(5,null)===true`; `isValidMonth('2027-03')===true`, `'2027-13'`/`'abc'`은 false; `parseQuery` 가 `months=2027-01,2027-02&nights=N8_10&brands=hal,pg` 를 객체로 변환하고 `nights=XX` 에 `invalid-query` 를 던짐, `brands` 미지정이면 4개 전부.
- [ ] **Step 2: Run** `node --test tests/conditions.test.js` — Expected: FAIL (module not found)
- [ ] **Step 3: Implement** 위 시그니처를 `src/conditions.js`, `src/types.js` 에 구현. `REGIONS` 는 알래스카, 카리브해, 지중해, 북유럽, 남태평양·타히티, 남극, 아시아, 호주·뉴질랜드, 중남미, 기타(키는 영문 slug, `ko` 는 한글). `package.json` 은 `"type":"module"`, `scripts.test="node --test"`, 의존성 `express`, `playwright`.
- [ ] **Step 4: Run** `npm install` 후 `npm test` — Expected: PASS
- [ ] **Step 5: Commit** `git init` (저장소가 없으면) 후 `git add -A && git commit -m "feat: scaffold, query model, night buckets"`

### Task 2: TTL 캐시와 오케스트레이터

**Files:** Create `src/cache.js`, `src/orchestrator.js`, `tests/orchestrator.test.js`

**Interfaces:**
- Consumes: `Adapter`, `SearchQuery`, `CruiseResult` (Task 1).
- Produces: `createCache(ttlMs: number, now?: () => number): {get(key): any|undefined, set(key, value): void}`; `queryKey(query: SearchQuery): string`(월 정렬 등 정규화); `runSearch(query: SearchQuery, adapters: Adapter[], opts: {timeoutMs?: number /*기본 20000*/, cache: Cache, linkFor(brand: string, query: SearchQuery): string}, emit: (e: BrandEvent) => void): Promise<void>`; `BrandEvent = {brand: string, status: 'ok'|'empty'|'error'|'timeout'|'unsupported'|'linkout', results?: CruiseResult[], link?: string, notice?: string}`.
- `runSearch` 는 어댑터마다 독립 실행하고 끝나는 대로 `emit`. 항상 `msc`,`disney`,`explora` 를 `status:'linkout'` 으로 즉시 emit. 어댑터가 빈 배열이면 `empty`, 예외면 `error`+`link`, 20초 초과면 `timeout`+`link`(어댑터에 abort 신호 전달). `adapter.unsupported(query)` 가 비어 있지 않으면 조회하지 않고 `unsupported`+`notice` 로 emit.

- [ ] **Step 1: Write failing tests**: (a) 느린 어댑터(`timeoutMs:50` 에 200ms)는 `timeout`+link, 빠른 어댑터는 `ok` — 한쪽 실패가 다른 쪽을 막지 않음; (b) 예외 어댑터 → `error`; (c) 같은 조건 두 번째 호출은 어댑터 `search` 를 다시 부르지 않음(호출 횟수 1); 캐시 만료는 가짜 `now` 로 검증; (d) 빈 배열 → `empty`; (e) `unsupported` 선사는 `search` 미호출; (f) 항상 3개 `linkout` 이벤트 존재; (g) 실패·타임아웃 결과는 캐시하지 않음.
- [ ] **Step 2: Run** `node --test tests/orchestrator.test.js` — Expected: FAIL
- [ ] **Step 3: Implement** `Promise.race` + `AbortController` 로 타임아웃. 캐시 키는 `brand + ':' + queryKey`.
- [ ] **Step 4: Run** same — Expected: PASS
- [ ] **Step 5: Commit** `feat: orchestrator with per-brand timeout, cache, link fallback`

### Task 3: 실제 응답 수집 스크립트와 브라우저 헬퍼

**Files:** Create `src/browser.js`, `scripts/capture-fixtures.mjs`, `tests/fixtures/{hal,sbn,ponant,pg}.json`

**Interfaces:** Produces `getBrowser(): Promise<Browser>`(헤드리스 Chromium 하나를 재사용), `closeBrowser(): Promise<void>`. 스크립트는 안티탐지 설정 없이 기본 Playwright 로 아래 페이지를 열어 JSON 응답을 저장한다: `https://www.hollandamerica.com/en/find-a-cruise`(`/search/halcruisesearch`), `https://www.seabourn.com/en/find-a-cruise`(`/search/sbncruisesearch`), `https://au.ponant.com/cruises`(`POST /api/prediggo/search`, **요청 본문도 함께 저장**), 폴고갱은 같은 au.ponant.com 에서 선박 필터를 Paul Gauguin 으로 선택한 결과.

- [ ] **Step 1: Write** `scripts/capture-fixtures.mjs` 를 구현하고 `src/browser.js` 작성.
- [ ] **Step 2: Run** `node scripts/capture-fixtures.mjs` — Expected: 4개 픽스처 파일이 생기고 각 파일에 최소 1개 상품이 있음(hal/sbn 은 `response.docs[0]`, ponant/pg 는 응답 본문과 요청 본문). 한 곳이라도 403/차단이면 그 선사를 구현하지 말고 사용자에게 보고(우회 시도 금지).
- [ ] **Step 3: 확인** 포낭 `au.ponant.com` 응답에 폴고갱 항해가 실제로 포함되는지 확인하고 결과를 `tests/fixtures/NOTES.md` 에 한 줄로 기록. 없으면 멈추고 사용자에게 상의.
- [ ] **Step 4: Commit** `chore: capture live response fixtures`

### Task 4: Carnival 파서 (홀랜드·씨번)

**Files:** Create `src/adapters/carnival.js` (파서 부분), `tests/carnival.parse.test.js`

**Interfaces:**
- Consumes: Task 3 픽스처 `hal.json`, `sbn.json`; `nightsInBucket`.
- Produces: `parseCarnivalDocs(brand: 'hal'|'sbn', docs: object[], query: SearchQuery, fetchedAt: string): CruiseResult[]`. 가격 규칙: `hal` 은 `price_USD_BASEPRICE` 이고 `fare_USD_BASEPRICE === 'NHA'` 일 때만, `sbn` 은 `price_USD_FLEXIBLE` 이고 `fare_USD_FLEXIBLE === 'NH1'` 일 때만; 아니면 `price:null` 과 `priceNote:'요금 확인 필요'`. `soldOut===true` 제외. 선박·항구명의 `#@#` 뒤 코드(예 `Eurodam#@#ED`)는 제거. 같은 `itineraryId` 의 `expanded` 출발일은 하나의 결과로 묶어 `departures` 에 날짜별 가격을 넣는다. 날짜는 `departDate` 앞 10자리(UTC 날짜).

- [ ] **Step 1: Write failing tests** 픽스처로: 첫 상품(홀랜드 "10-Day Classic Denali D7L", 출발 `2028-05-25`)의 가격이 `2864`(RESTRICTED 2724 아님), 선박이 `Eurodam`, 항구에 `#@#` 없음; 씨번 가격이 `fare_USD_FLEXIBLE==='NH1'` 인 FLEXIBLE 값; 코드를 `XXX` 로 바꾼 복사본은 `price:null`+`priceNote`; `soldOut:true` 복사본 제외; `nights` 필터(`N8_10` 이면 `duration` 11 제외); 날짜가 `T00:00:00Z` 일 때 `TZ=Asia/Seoul` 에서도 같은 `YYYY-MM-DD`.
- [ ] **Step 2: Run** `node --test tests/carnival.parse.test.js` — Expected: FAIL
- [ ] **Step 3: Implement** 위 규칙으로 `parseCarnivalDocs`.
- [ ] **Step 4: Run** same — Expected: PASS
- [ ] **Step 5: Commit** `feat: carnival response parser with NHA/NH1 rate rules`

### Task 5: Carnival 실조회 (홀랜드·씨번)

**Files:** Modify `src/adapters/carnival.js`; Create `tests/carnival.adapter.test.js`

**Interfaces:** Produces `createCarnivalAdapter(brand: 'hal'|'sbn', deps?: {fetchDocs}): Adapter`. 조건→Solr `fq` 변환 `buildCarnivalFq(query): string[]` (출발 월→`departDate:[YYYY-MM-01T00:00:00Z TO …]`, 박수 구간→`duration`, 선박→`shipId`, 지역→`destinationIds`; 실제 필드 값은 Task 3 픽스처의 `facets` 에서 읽어 `src/adapters/carnival.js` 의 매핑 상수로 둔다). `unsupported(query)` 는 이 선사가 매핑하지 못하는 조건 이름 배열.
`fetchDocs` 기본 구현: `getBrowser()` 로 `find-a-cruise` 페이지를 열고, 페이지 안에서 같은 출처의 검색 주소를 `rows=50` 과 위 `fq` 로 `fetch` 해 JSON 을 받는다(페이지 컨텍스트 사용, 헤더 위장 없음). `ctx.signal` 로 취소.

- [ ] **Step 1: Write failing tests** `fetchDocs` 를 가짜로 주입해: `buildCarnivalFq` 가 `months:['2027-03']` 에 3월 범위 `fq` 를 만들고, `nights:'N11_13'` 에 duration 11~13 범위를 만듦; 어댑터가 가짜 docs 를 `parseCarnivalDocs` 로 변환해 반환; `unsupported` 가 매핑 없는 선박에 그 이름을 돌려줌.
- [ ] **Step 2: Run** `node --test tests/carnival.adapter.test.js` — Expected: FAIL
- [ ] **Step 3: Implement** 위 시그니처.
- [ ] **Step 4: Run** same — Expected: PASS
- [ ] **Step 5: Live check** `node -e` 로 `createCarnivalAdapter('hal')` 에 `{months:['2027-03'],…}` 를 실제 호출 — Expected: 결과 1건 이상, 가격이 NHA 기준. 차단되면 중단하고 사용자에게 보고(우회 금지).
- [ ] **Step 6: Commit** `feat: carnival live adapter (hal, sbn)`

### Task 6: Ponant/폴고갱 파서와 어댑터

**Files:** Create `src/adapters/ponant.js`, `tests/ponant.test.js`

**Interfaces:**
- Consumes: Task 3 의 `ponant.json`, `pg.json`(요청 본문 포함).
- Produces: `parsePonantHits(brand: 'ponant'|'pg', body: object, query: SearchQuery, fetchedAt: string): CruiseResult[]`(통화 `AUD`, 폴고갱은 선박이 Paul Gauguin 인 항해만, 포낭은 그 선박 제외, 날짜는 `YYYY-MM-DD`); `buildPonantRequest(brand, query): object`(Task 3 에서 저장한 요청 본문 형식을 기준으로 월·박수·지역·선박 조건 반영); `createPonantAdapter(brand: 'ponant'|'pg', deps?: {fetchHits}): Adapter`. 기본 `fetchHits` 는 `getBrowser()` 로 `https://au.ponant.com/cruises` 를 열고 페이지 컨텍스트에서 `POST /api/prediggo/search` 를 보낸다(`ctx.signal` 취소).

- [ ] **Step 1: Write failing tests** 픽스처로: 포낭 결과에 Paul Gauguin 선박이 없음, 폴고갱 결과는 전부 Paul Gauguin 선박; 같은 상품이 두 선사 결과에 중복되지 않음; 통화 `AUD`, 가격은 `AU$` 표기 숫자; 박수 필터; 가격 없는 항목은 `price:null`+`priceNote`; `buildPonantRequest` 가 `months:['2027-03']` 를 요청 본문의 날짜 조건으로 변환.
- [ ] **Step 2: Run** `node --test tests/ponant.test.js` — Expected: FAIL
- [ ] **Step 3: Implement** 위 시그니처.
- [ ] **Step 4: Run** same — Expected: PASS
- [ ] **Step 5: Live check** 포낭과 폴고갱을 실제 호출해 결과 1건 이상 — 안 나오면 사용자에게 보고.
- [ ] **Step 6: Commit** `feat: ponant/paul gauguin adapters on au.ponant.com`

### Task 7: 링크 카드와 한글화

**Files:** Create `src/adapters/linkout.js`, `src/ko.js`, `tests/linkout.test.js`, `tests/ko.test.js`

**Interfaces:** Produces `linkFor(brand: 'hal'|'sbn'|'ponant'|'pg'|'msc'|'disney'|'explora', query: SearchQuery): string`(각 선사 공식 검색 페이지 주소; 디즈니는 `https://disneycruise.disney.go.com/cruises-destinations/list/#<월-년도>,…` 형식으로 월 조건을 붙임, 월 표기는 `january-2027` 형식); `LINKOUT_BRANDS = ['msc','disney','explora']`; `toKo(kind: 'ship'|'port'|'region', original: string): string`(대응표에 없으면 원문 그대로 반환). 대응표에는 최소한 4개 선사 선박(예: Eurodam→유로담, Paul Gauguin→폴 고갱)과 픽스처에 나온 항구·지역을 넣는다.

- [ ] **Step 1: Write failing tests** 각 브랜드 `linkFor` 가 `https://` 로 시작; 디즈니 링크에 `january-2027` 형식 포함; `toKo('ship','Eurodam')==='유로담'`; 모르는 값은 원문 반환; 픽스처의 모든 선박명이 대응표에 있음(누락 시 실패해 표를 채우게 함).
- [ ] **Step 2: Run** `node --test tests/linkout.test.js tests/ko.test.js` — Expected: FAIL
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** same — Expected: PASS
- [ ] **Step 5: Commit** `feat: link-out cards and Korean name tables`

### Task 8: 서버 (SSE)

**Files:** Create `src/server.js`, `tests/server.test.js`

**Interfaces:** Consumes `parseQuery`, `runSearch`, 어댑터 팩토리들, `createCache(30*60*1000)`. Produces `createApp(deps?: {adapters, cache, linkFor}): express.Express`; `GET /api/search?months=&region=&ship=&brands=&nights=` 가 `text/event-stream` 으로 `BrandEvent` 를 `data: <json>\n\n` 로 보내고 마지막에 `event: done`. 잘못된 조건은 400. 결과의 한글 변환(`toKo`)은 서버에서 적용. 정적 파일은 `public/`. 종료 시 `closeBrowser()`.

- [ ] **Step 1: Write failing tests** 가짜 어댑터로 `createApp` 을 띄워: 정상 요청이 `done` 으로 끝나고 3개 linkout 이벤트 포함; `nights=XX` 는 400; 선박명이 한글로 변환됨; 어댑터 하나가 예외여도 응답이 끝남.
- [ ] **Step 2: Run** `node --test tests/server.test.js` — Expected: FAIL
- [ ] **Step 3: Implement**; 기본 실행은 `PORT`(기본 3000) 에서 `node src/server.js`.
- [ ] **Step 4: Run** same — Expected: PASS
- [ ] **Step 5: Commit** `feat: SSE search endpoint`

### Task 9: 화면

**Files:** Create `public/index.html`, `public/app.js`, `public/styles.css`, `tests/render.test.js`

**Interfaces:** Produces `renderCard(result: CruiseResult): HTMLElement` 와 `renderStatus(event: BrandEvent): HTMLElement`(순수 DOM 생성, `textContent` 만 사용), `app.js` 의 `startSearch(formData)` 가 `EventSource` 로 `/api/search` 를 열어 도착하는 대로 선사 섹션에 추가. 폼: 출발 월(여러 개 선택 가능), 지역, 선사(체크박스), 선박(선사 선택에 따라 목록), 박수 구간. 카드: 상품명, 선박, 출발항→도착항, 박수, 출발일별 요금(통화 표기, 가격 없으면 "요금 확인 필요"), 공식 사이트 링크, 조회 시각, "요금은 공식 사이트 기준이며 변동될 수 있습니다". 선사 섹션 상태: 조회 중/완료/없음("조건에 맞는 크루즈가 없습니다")/실패(링크 카드)/미지원 안내. 정렬·가격 필터 UI 없음. 모바일 우선 단일 열.

- [ ] **Step 1: Write failing tests** (`node:test` + `jsdom` 개발 의존성): `renderCard` 에 `name:'<img src=x onerror=alert(1)>'` 를 넣어도 `innerHTML` 에 실제 `<img>` 요소가 생기지 않음; `price:null` 이면 "요금 확인 필요" 텍스트; 통화 `USD`→`$2,864`, `AUD`→`AU$8,370`; 링크가 `target="_blank" rel="noopener"`.
- [ ] **Step 2: Run** `node --test tests/render.test.js` — Expected: FAIL
- [ ] **Step 3: Implement** 화면.
- [ ] **Step 4: Run** same — Expected: PASS
- [ ] **Step 5: Commit** `feat: Korean search UI`

### Task 10: 실제 동작 검증과 실행 안내

**Files:** Create `README.md`

- [ ] **Step 1:** `npm test` 전체 통과 확인 — Expected: 모든 테스트 PASS.
- [ ] **Step 2:** `node src/server.js` 후 내장 브라우저로 `http://localhost:3000` 을 열어 월 하나를 선택해 검색 — Expected: 4개 선사 섹션이 도착 순서대로 채워지고, 한글 선박명·요금(홀랜드 USD NHA, 씨번 USD NH1, 포낭·폴고갱 AUD)이 보이며, MSC·디즈니·익스플로라는 링크 카드. 휴대폰 폭(375px)에서도 확인.
- [ ] **Step 3:** 한 선사를 일부러 실패시켜(잘못된 주소로 바꿔 실행) 나머지가 정상 표시되고 그 선사가 링크 카드로 바뀌는지 확인 후 원복.
- [ ] **Step 4:** `README.md` 에 설치(`npm install`, `npx playwright install chromium`), 실행, 호스팅 시 Chromium 이 필요함, 차단 시 링크 카드로 전환되는 동작을 적는다.
- [ ] **Step 5: Commit** `docs: run instructions and live verification`
