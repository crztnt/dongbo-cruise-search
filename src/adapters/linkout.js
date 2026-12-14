import { LINKOUT_BRANDS } from '../types.js';
export { LINKOUT_BRANDS };

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const LINKS = {
  hal: 'https://www.hollandamerica.com/en/find-a-cruise',
  sbn: 'https://www.seabourn.com/en/find-a-cruise',
  ponant: 'https://au.ponant.com/cruises',
  pg: 'https://www.pgcruises.com/cruises',
  msc: 'https://www.msccruises.com/',
  explora: 'https://explorajourneys.com/en',
};

const DISNEY_LIST = 'https://disneycruise.disney.go.com/cruises-destinations/list/';

/**
 * 선사 공식 사이트의 검색 페이지 링크. (실시간 조회 실패·제외 선사용)
 * @param {string} brand
 * @param {import('../types.js').SearchQuery} query
 */
export function linkFor(brand, query) {
  if (brand === 'disney') {
    // 디즈니는 해시에 월 조건을 넣을 수 있다: #january-2027,february-2027
    const months = (query.months ?? []).map((m) => {
      const [y, mm] = m.split('-');
      return `${MONTH_NAMES[Number(mm) - 1]}-${y}`;
    });
    return months.length ? `${DISNEY_LIST}#${months.join(',')}` : DISNEY_LIST;
  }
  if (!LINKS[brand]) throw new Error('unknown-brand');
  return LINKS[brand];
}
