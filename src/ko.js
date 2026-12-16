import { REGIONS } from './conditions.js';
import { embarkCity } from './snapshot.js';
import EXTRA_PORTS from './ports-ko.json' with { type: 'json' };

// 선박·항구·지역 한글 대응표. 홀랜드 선박명은 미국식 발음(웨스터담·뉴 암스테르담 등)으로 쓴다. 없는 이름은 원문 그대로 보여 준다.
const SHIPS = {
  // 홀랜드아메리카라인
  'Nieuw Amsterdam': '뉴 암스테르담', Eurodam: '유로담', Oosterdam: '오스터담', Westerdam: '웨스터담',
  Koningsdam: '코닝스담', Zaandam: '잔담', 'Nieuw Statendam': '뉴 스타텐담', Rotterdam: '로테르담',
  Zuiderdam: '자이더담', Noordam: '노르담', Volendam: '볼렌담',
  // 씨번
  'Seabourn Ovation': '씨번 오베이션', 'Seabourn Venture': '씨번 벤처', 'Seabourn Quest': '씨번 퀘스트',
  'Seabourn Encore': '씨번 앙코르', 'Seabourn Pursuit': '씨번 퍼슈트',
  // 포낭·폴고갱
  'Le Lapérouse': '르 라페루즈', 'Le Champlain': '르 샹플랭', "Le Dumont d'Urville": '르 뒤몽 뒤르빌',
  'Le Boréal': '르 보레알', "L'Austral": '로스트랄', 'Le Bougainville': '르 부갱빌', 'Le Bellot': '르 벨로',
  'Le Soléal': '르 솔레알', 'Le Lyrial': '르 리리알', 'Le Commandant Charcot': '르 코망당 샤르코',
  'Le Jacques Cartier': '르 자크 카르티에', 'Le Ponant': '르 포낭', 'Le Paul Gauguin': '폴 고갱',
};

const SEARCH_PORTS = {
  'Days at Sea': '해상 항해', 'Days At Sea': '해상 항해', 'Day at Sea': '해상 항해', 'At Sea': '해상 항해',
  'Benoa, Bali (Indonesia)': '베노아, 발리(인도네시아)',
  'Cairns (Australia)': '케언스(호주)',
  'Colón (Panama)': '콜론(파나마)',
  'Copenhagen, Denmark': '코펜하겐(덴마크)',
  'Dakar (Senegal)': '다카르(세네갈)',
  'Darwin (Australia)': '다윈(호주)',
  'Dover (London), England, UK': '도버(런던), 영국',
  'Dunedin (New Zealand)': '더니든(뉴질랜드)',
  'Durban (South Africa)': '더반(남아프리카공화국)',
  'Fairbanks, Alaska': '페어뱅크스, 알래스카',
  'Fort-de-France (Martinique)': '포르드프랑스(마르티니크)',
  'Helsinki (Finland)': '헬싱키(핀란드)',
  'Kemi (Finland)': '케미(핀란드)',
  'Lautoka, Viti Levu Island (Fiji)': '라우토카, 비티레부섬(피지)',
  'Marigot (Saint Martin)': '마리고(생마르탱)',
  'Miami, Florida, US': '마이애미, 플로리다',
  'Montreal, Quebec, Canada': '몬트리올, 퀘벡(캐나다)',
  'Nosy Be (Madagascar)': '노시베(마다가스카르)',
  'Papeete, French Polynesia': '파페에테, 프랑스령 폴리네시아',
  'Papeete, Tahiti Island (French Polynesia)': '파페에테, 타히티섬(프랑스령 폴리네시아)',
  'Pointe-à-Pitre (Guadeloupe)': '푸앙타피트르(과들루프)',
  'Puntarenas (Costa Rica)': '푼타레나스(코스타리카)',
  'Singapore (Singapore)': '싱가포르',
  'Sydney, Australia': '시드니(호주)',
  'Tokyo, Japan': '도쿄(일본)',
  'Ushuaia (Argentina)': '우수아이아(아르헨티나)',
  'Vancouver, B.C., CA': '밴쿠버, 브리티시컬럼비아(캐나다)',
};

// 검색 결과용으로 손으로 정리한 항구명이 일정표용 대량 사전보다 우선한다.
const PORTS = { ...EXTRA_PORTS, ...SEARCH_PORTS };

const TABLES = { ship: SHIPS, port: PORTS, region: Object.fromEntries(REGIONS.map((r) => [r.key, r.ko])) };

/**
 * @param {'ship'|'port'|'region'} kind
 * @param {string} original
 */
export function toKo(kind, original) {
  return TABLES[kind]?.[original] ?? original;
}

// 영어 도시명 -> 한글 도시명. 사전의 '도시, 국가' 항목에서 뽑고, 같은 영어 도시가 서로 다른 한글로 연결되면(모호) 쓰지 않는다.
const CITY_KO = (() => {
  const map = new Map();
  const hasLatin = (s) => /[A-Za-z]/.test(s);
  for (const [en, ko] of Object.entries(PORTS)) {
    const ec = embarkCity(en);
    const kc = embarkCity(ko);
    if (!ec || !kc || !hasLatin(ec) || hasLatin(kc)) continue;
    map.set(ec, map.has(ec) && map.get(ec) !== kc ? null : kc);
  }
  return map;
})();

/**
 * 항구명을 한글로. 정확히 일치하는 항목이 없으면 도시 이름만 사전에서 찾아 한글 도시명으로 바꾼다
 * (예: 'Barcelona (Spain)' -> '바르셀로나'). 찾지 못하면 원문 그대로.
 */
export function toKoPortLoose(name) {
  const exact = toKo('port', name);
  if (exact !== name) return exact;
  return CITY_KO.get(embarkCity(name)) ?? name;
}
