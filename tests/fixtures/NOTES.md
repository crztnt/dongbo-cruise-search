# 수집 메모 (2026-12-14, scripts/capture-fixtures.mjs)
- au.ponant.com 에 폴고갱 항해가 나온다: 선박 필터 `cruise_name_ship: ["PGC_PG"]` 로 21건, product.ship = "Le Paul Gauguin". (확인됨)
- Ponant 요청: `POST /api/prediggo/search`, 본문 `{page, filters, prediggoApiRegion:"aud_au_en_au_AU", sortingCode:"MY_SELECTION", endpoint:"simplePageContent", resultsPerPage:12, pageId:3}`. resultsPerPage 는 12 로 고정(50/100을 줘도 12건) → `page` 로 페이징, `totalPages` 확인.
- Ponant 필터 키: 월 `periode:["2027_03"]`, 박수 `pred-facet-length:["less_7_nights"|"8_to_10_nights"|"11_to_13_nights"|"more_14_nights"]`, 지역 `pred-facet-destination:[코드]`, 선박 `cruise_name_ship:[코드]`. 모두 실제 동작 확인.
- Ponant 상품: price(실제 판매가, 문자열 AUD), standardPrice(정가), dates.start, duration(문자열), ship, from/to, itemUrl, otherDates[].data{price, departure_date, itemUrl}.
- HAL/SBN 요청: `/search/{hal|sbn}cruisesearch?start&rows&country=global&language=en&fq=...&fl=...` 응답 `response.docs`, HAL 은 itineraryId 로 collapse + `expanded`, SBN 은 entityId 로 collapse(출발 1건씩).
