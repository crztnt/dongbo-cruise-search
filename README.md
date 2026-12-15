# 크루즈 일정 한눈에 검색

홀랜드아메리카라인·씨번·포낭·폴고갱크루즈 공식 사이트의 일정을 **매일 자동 수집**해 두고, 소비자가 출발 월·지역·박수·선박·선사로 걸러 보는 정적 웹페이지입니다. MSC·디즈니·익스플로라는 공식 사이트 검색 링크로 안내합니다. 서버 없이 GitHub Actions + GitHub Pages 로만 운영합니다.

## 구조

- `scripts/collect.mjs`: Playwright 로 선사별·월별(기본 18개월)·지역별 조회 → `public/data/*.json`
- `scripts/collect-itineraries.mjs`: 상품 상세 페이지에서 지도 이미지·일정표(기항지)를 상품당 한 번만 읽어 `public/data/itineraries/*.json` 에 저장(이미 받은 상품은 건너뜀). 화면에서는 카드의 "일정·지도 보기"로 펼쳐 보며, 기항지는 한글·영어 병기, 설명문은 영어 원문입니다.
- GitHub Actions(`.github/workflows/site.yml`): 매일 05:00 KST 수집 → 데이터 커밋 → Pages 배포. 코드를 push 하면 수집 없이 배포만 합니다.
- `public/`: 화면. 브라우저에서 데이터 파일을 읽어 조건에 맞게 거릅니다.
- 어떤 월 수집이 실패하면 이전 수집분을 유지하고 "일부만 표시" 안내가 뜹니다. 한 번도 성공하지 못한 선사·월은 공식 사이트 링크 카드로 대체됩니다.
- 접근 제한·봇 탐지를 우회하는 기능은 없습니다.

## 배포(처음 한 번)

1. GitHub 저장소를 만들어 이 코드를 `main` 에 올립니다.
2. 저장소 Settings → Pages → Source 를 **GitHub Actions** 로 설정합니다.
3. Actions 탭 → `collect-and-deploy` → **Run workflow** 로 첫 수집·배포를 실행합니다(선사당 5~10분, 전체 20~40분).
4. 공개 주소(`https://<계정>.github.io/<저장소>/`)가 나오면 Imweb 코드 위젯에 `docs/imweb-embed.html` 의 iframe 을 그 주소로 바꿔 붙입니다(`?embed=1` 유지).

## 로컬에서 확인

```powershell
npm install
npx playwright install chromium
npm run collect -- --months=2 --brands=hal,pg
npm run preview
```

`npm test` 로 테스트를 실행합니다.

## 요금 표시 규칙

- 홀랜드아메리카: BASEPRICE, 요금 코드 NHA/NH1/NH2 (환불 불가 QA 계열 사용 안 함). USD.
- 씨번: FLEXIBLE, 요금 코드 NH1·NN1. 그 외 코드면 "요금 확인 필요". USD.
- 포낭·폴고갱: 사이트 판매가, AUD(au.ponant.com).
- 통화 환산, 가격 정렬·비교는 하지 않습니다.

## 알아둘 점

- GitHub 서버 IP 를 선사 사이트가 막으면 그 선사 수집이 실패합니다. 첫 실행 후 `public/data/manifest.json` 의 `failedMonths` 로 확인하세요.
- 표시 데이터는 마지막 수집 시점 기준이며 화면 하단에 갱신 시각이 표시됩니다.
- `src/server.js` 는 이전 실시간 조회 방식의 코드로, 화면은 더 이상 사용하지 않습니다.
