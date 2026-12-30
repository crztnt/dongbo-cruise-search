import test from 'node:test';
import assert from 'node:assert/strict';
import { interpret, recommend, buildSearchIndex } from '../src/ai-search.js';
import { REGIONS } from '../src/conditions.js';
import { SEASONS, THEMES, TIERS } from '../public/curation-content.js';

const months = [];
for (let y = 2026; y <= 2029; y += 1) for (let m = 1; m <= 12; m += 1) if (y > 2026 || m === 12) months.push(`${y}-${String(m).padStart(2, '0')}`);
const items = (o) => Object.fromEntries(Object.entries(o).map(([id, ports]) => [id, { stops: ports.map((portKo) => ({ portKo })) }]));
const index = buildSearchIndex({
  hal: items({ a: ['시애틀, 워싱턴(미국)', '해상 항해', '주노, 알래스카(미국)'], b: ['피레우스(아테네), 그리스', '산토리니(그리스)', '미코노스, 그리스'], j: ['도쿄, 일본', '부산(대한민국)'], r: ['로테르담, 네덜란드', '베르겐, 노르웨이'] }),
  ponant: items({ n: ['베네치아, 이탈리아', '두브로브니크, 크로아티아'] }),
  disney: items({ d: ['포트커내버럴, 플로리다(미국)', '나소, 바하마', '크리스마스 섬', '코스(그리스)'] }),
});
const ctx = {
  now: new Date('2026-12-30T00:00:00Z'), months, index, regions: REGIONS, seasons: SEASONS, themes: THEMES, tiers: TIERS,
  brands: [
    { id: 'hal', label: '홀랜드아메리카라인', ships: [{ name: 'Rotterdam', ko: '로테르담' }, { name: 'Westerdam', ko: '웨스터담' }], embarks: [] },
    { id: 'ponant', label: '포낭', ships: [{ name: 'Le Boreal', ko: '르 보레알' }], embarks: [] },
    { id: 'pg', label: '폴고갱크루즈', ships: [{ name: 'Paul Gauguin', ko: '폴 고갱' }], embarks: [] },
    { id: 'sbn', label: '씨번', ships: [{ name: 'Seabourn Quest', ko: '씨번 퀘스트' }], embarks: [] },
    { id: 'disney', label: '디즈니크루즈라인', ships: [{ name: 'Disney Wish', ko: '디즈니 위시' }], embarks: [] },
  ],
};
const read = (t) => interpret(t, ctx);

test('시기: 계절, 달, 해, 달의 초·중순·말을 읽는다', () => {
  assert.deepEqual(read('여름에 알래스카').ranges, [['07-01', '09-14']]);
  assert.deepEqual(read('2027년 7월 지중해').months, ['2027-07']);
  assert.deepEqual(read('내년 6월부터 8월 사이').months, ['2027-06', '2027-07', '2027-08']);
  assert.deepEqual(read('27년 6~7월').months, ['2027-06', '2027-07']);
  assert.deepEqual(read('10월에 출발').months, ['2027-10', '2028-10', '2029-10']);
  assert.deepEqual(read('5월 초 지중해').ranges, [['05-01', '05-10']]);
  assert.equal(read('2028년 지중해').months.length, 12);
  assert.deepEqual(read('다음 달 카리브해').months, ['2027-01']);
  assert.deepEqual(read('가족이 함께 해봄직한 여행').ranges, [], '낱말 속의 "봄"은 계절이 아니다');
});

test('박수: 7박, 7박 8일, 7~10박, 이상·이하, 일주일을 읽는다', () => {
  const n = (t) => { const x = read(t).nights; return x && [x.min, x.max]; };
  assert.deepEqual(n('7박'), [7, 7]);
  assert.deepEqual(n('7박 8일 알래스카'), [7, 7]);
  assert.deepEqual(n('7~10박'), [7, 10]);
  assert.deepEqual(n('10박 이상'), [10, Infinity]);
  assert.deepEqual(n('10박 이내'), [1, 10]);
  assert.deepEqual(n('일주일 정도 지중해'), [6, 8]);
  assert.deepEqual(n('2주 일정'), [13, 15]);
  assert.deepEqual(n('짧은 크루즈'), [1, 5]);
  assert.equal(n('지중해'), null);
});

test('지역·나라·기항지: 별명과 조사를 이해하고, 흔한 낱말을 지명으로 오해하지 않는다', () => {
  assert.deepEqual(read('타히티 여행').regions, ['south-pacific']);
  assert.deepEqual(read('유럽 크루즈').regions, ['mediterranean', 'northern-europe']);
  assert.deepEqual(read('북유럽 크루즈').regions, ['northern-europe']);
  assert.deepEqual(read('산토리니랑 미코노스 가는 일정').places, ['산토리니', '미코노스']);
  assert.deepEqual(read('그리스 가고 싶어').places, ['그리스']);
  assert.deepEqual(read('나소에 들르는 일정').places, ['나소']);
  assert.deepEqual(read('좋은 코스 추천해줘').places, []);
  assert.deepEqual(read('크리스마스에 떠나는 카리브해').places, []);
  assert.deepEqual(read('크리스마스에 떠나는 카리브해').ranges, [['12-15', '12-31']]);
});

test('출발지, 선사, 선박, 카테고리, 예산을 읽는다', () => {
  assert.deepEqual(read('부산 출발 크루즈').embark, ['부산']);
  assert.deepEqual(read('부산 출발 크루즈').places, [], '출발지는 기항지로 다시 세지 않는다');
  assert.deepEqual(read('일본에서 출발하는 일정').embark, ['일본']);
  assert.deepEqual(read('포낭으로 지중해').brands, ['ponant']);
  assert.deepEqual(read('울트라 럭셔리').brands, ['sbn']);
  assert.deepEqual(read('럭셔리 크루즈').brands, ['ponant', 'pg']);
  assert.deepEqual(read('웨스터담 일정').ships, ['웨스터담']);
  assert.deepEqual(read('로테르담에 가는 배').ships, [], '도시와 이름이 같은 배는 "호"를 붙였을 때만 배로 본다');
  assert.deepEqual(read('로테르담에 가는 배').places, ['로테르담']);
  assert.deepEqual(read('로테르담호').ships, ['로테르담']);
  assert.deepEqual(read('3천 달러 이하').price, { max: 3000, currency: 'USD' });
  assert.deepEqual(read('$2,500 이하 알래스카').price, { max: 2500, currency: 'USD' });
  const won = read('300만원으로 알래스카');
  assert.equal(won.price, null);
  assert.match(won.notes.join(), /원화/);
  assert.equal(read('저렴한 알래스카').sort, 'price');
  assert.equal(read('싸고 좋은 크루즈').sort, 'price');
  assert.equal(read('할인하는 상품').discount, true);
});

test('테마: 함께 가는 사람과 목적을 읽고, 직접 말한 조건을 테마보다 먼저 따른다', () => {
  const honey = read('신혼여행 추천');
  assert.equal(honey.theme, 'honeymoon');
  assert.deepEqual(honey.brands, ['hal', 'disney', 'ponant', 'pg'].filter((b) => TIERS.filter((t) => t.key !== 'ultra').some((t) => t.brands.includes(b))));
  assert.deepEqual([honey.nights.min, honey.nights.max], [7, 10]);
  assert.deepEqual(read('초등학생 아이랑 갈만한 크루즈').brands, ['disney']);
  assert.deepEqual(read('아이와 알래스카 홀랜드').brands, ['hal']);
  const parents = read('부모님 모시고 14박 이상 지중해');
  assert.equal(parents.theme, 'three-generations');
  assert.deepEqual(parents.regions, ['mediterranean']);
  assert.equal(parents.nights.min, 14);
});

test('묻는 말: 어디·언제·어느 선사', () => {
  assert.deepEqual(read('여름에 가면 좋은 지역은 어디야?').asks, ['where']);
  assert.deepEqual(read('알래스카는 언제 가는게 좋아?').asks, ['when']);
  assert.deepEqual(read('알래스카 가는 선사는 어디야?').asks, ['which']);
  assert.deepEqual(read('알래스카 7박').asks, []);
});

test('한 문장에서 선사와 지역을 함께 물을 수 있고, 테마 이름이 없어도 가까운 테마를 고른다', () => {
  const q = read('아이들 데리고 가족끼리 크루즈 여행을 하려고해 어떤 선사가 좋아 또는 어느지역이 좋아?');
  assert.equal(q.theme, 'with-children');
  assert.deepEqual(q.asks, ['which', 'where']);
  assert.equal(read('부모님이랑 아이들이랑 다같이').theme, 'three-generations');
  assert.equal(read('가족여행 추천해줘').theme, 'three-generations');
  const couple = read('부부가 갈만한 크루즈');
  assert.equal(couple.theme, null);
  assert.deepEqual(couple.maybe, ['honeymoon', 'retirement'], '부부는 허니문과 은퇴 여행 둘 다');
  assert.equal(couple.labels.theme, '크루즈 허니문 또는 은퇴 기념 여행');
  assert.deepEqual([couple.nights, couple.regions, couple.brands.includes('sbn')], [null, [], false], '둘 중 하나에라도 맞으면 남긴다');
  assert.equal(read('신혼부부 여행').theme, 'honeymoon');
  assert.equal(read('부부 은퇴여행').theme, 'retirement');
  assert.equal(read('부부와 아이들').theme, 'with-children');
  assert.equal(read('결혼기념일 여행').theme, 'honeymoon');
});

test('디즈니는 허니문과 미성년 자녀 가족 여행에만 추천한다', () => {
  const has = (t) => read(t).brands.includes('disney');
  assert.deepEqual(['신혼여행', '아이와 함께', '부부 여행'].map(has), [true, true, true]);
  assert.deepEqual(['부모님과 여행', '은퇴 여행', '친구들과 여행', '프리미엄 은퇴 여행'].map(has), [false, false, false, false]);
  assert.deepEqual(read('디즈니로 은퇴 여행').brands, ['disney'], '직접 말하면 보여 준다');
  const none = recommend([r('disney', 'only', 4, ['caribbean'], '마이애미', [['2027-07-20', 1200]])], read('은퇴 여행 카리브해'), ctx);
  assert.deepEqual(none.list, [], '조건을 풀 때도 다시 넣지 않는다');
});

test('아무 조건도 읽지 못하면 empty', () => {
  assert.equal(read('안녕하세요').empty, true);
  assert.equal(read('').empty, true);
  assert.equal(read('여름').empty, false);
});

const r = (brand, id, nights, regions, embark, deps, currency = 'USD', ship = 'S') =>
  ({ brand, id, name: id, ship, embark, disembark: embark, nights, regions, currency, departures: deps.map(([date, price, discount]) => ({ date, price, ...(discount ? { discount } : {}) })) });
const results = [
  r('hal', 'a', 7, ['alaska'], '시애틀, 워싱턴(미국)', [['2027-05-01', 1500], ['2027-07-10', 2000], ['2027-08-10', 900, { pct: 10 }]]),
  r('hal', 'b', 10, ['mediterranean'], '피레우스(아테네), 그리스', [['2027-07-02', 3000]]),
  r('hal', 'j', 14, ['asia'], '도쿄, 일본', [['2027-10-02', 2500]]),
  r('ponant', 'n', 7, ['mediterranean'], '베네치아, 이탈리아', [['2027-06-20', 6000]], 'AUD'),
  r('disney', 'd', 4, ['caribbean'], '포트커내버럴, 플로리다(미국)', [['2027-07-20', 1200]]),
];
const find = (t) => recommend(results, read(t), ctx);
const ids = (t) => find(t).list.map((x) => x.id);

test('조건에 맞는 일정만, 맞는 출발일만 남긴다', () => {
  const out = find('여름 알래스카');
  assert.deepEqual(out.list.map((x) => x.departures.map((d) => d.date)), [['2027-07-10', '2027-08-10']]);
  assert.deepEqual(out.dropped, []);
  assert.deepEqual(ids('산토리니'), ['b']);
  assert.deepEqual(ids('일본 출발'), ['j']);
  assert.deepEqual(ids('부산 가는 배'), ['j']);
  const city = recommend([r('hal', 'k', 5, ['asia'], '부산', [['2027-04-01', 900]])], read('한국에서 출발하는 크루즈'), ctx);
  assert.deepEqual(city.list.map((x) => x.id), ['k'], '출발지에 도시 이름만 있어도 나라로 찾는다');
  assert.deepEqual(find('1000달러 이하 알래스카').list[0].departures.map((d) => d.price), [900]);
  assert.deepEqual(find('할인 알래스카').list[0].departures.length, 1);
});

test('여러 기항지는 모두 들르는 일정을, "이나"로 이으면 하나라도 들르는 일정을 찾는다', () => {
  assert.deepEqual(ids('산토리니랑 미코노스'), ['b']);
  assert.deepEqual(ids('산토리니나 두브로브니크'), ['n', 'b']);
});

test('꼭 맞는 일정이 없으면 조건을 풀고, 무엇을 풀었는지 알려 준다', () => {
  const out = find('7박 산토리니');
  assert.deepEqual(out.list.map((x) => x.id), ['b']);
  assert.deepEqual(out.dropped, ['7박']);
  const none = find('겨울 남극');
  assert.deepEqual(none.list, []);
  assert.ok(!none.dropped.includes('남극'), '지역은 풀지 않는다');
});

test('저렴한 순은 선사 안에서만 요금순으로 놓는다', () => {
  const cheap = recommend([r('hal', 'x', 7, ['alaska'], '시애틀', [['2027-07-01', 3000]]), ...results], read('저렴한 알래스카'), ctx);
  assert.deepEqual(cheap.list.map((x) => x.id), ['a', 'x']);
});

test('색인: 바다 위의 날과 영어 이름, 일차 표시는 지명으로 넣지 않는다', () => {
  const i = buildSearchIndex({ hal: items({ z: ['해상 항해', '3일차(항해)', 'Molde, Norway', '파나마 운하 크루징', '괌'] }) });
  assert.deepEqual(Object.keys(i.places).sort(), ['괌']);
});
