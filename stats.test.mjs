// Run: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayJst, dayNum, dateFromNum, totalMinutes, minutesByDate, summarize, lessonsFromHistory, lessonDate, dmmToday, streak, periodMinutes, dwmReview, topArticles, byMonth, heatLevel, monthlyChartSvg, addMonths, calendarMonthHtml, calendarMonthsByYear, countryCounts, countryPieSvg, dedupeRecords, teacherNameLeaks, milestones, nextMilestone, milestoneCardsHtml, olderThanPublished } from './stats.js';

const L = (date, duration_min = 25) => ({ date, material_title: 't', material_title_ja: null, duration_min });

test('todayJst uses Tokyo time', () => {
  assert.equal(todayJst(new Date('2026-10-12T16:00:00Z')), '2026-10-13');
});

test('dayNum / dateFromNum round trip across a month end', () => {
  assert.equal(dateFromNum(dayNum('2026-09-30') + 1), '2026-10-01');
});

test('null minutes count as 0', () => {
  const ls = [L('2026-10-01', 25), L('2026-10-01', null)];
  assert.equal(totalMinutes(ls), 25);
  assert.equal(minutesByDate(ls).get('2026-10-01'), 25);
});

test('summarize keeps only public totals and the newest 20', () => {
  const ls = Array.from({ length: 25 }, (_, i) => L(dateFromNum(dayNum('2026-01-01') + i)));
  ls.push(L('2026-01-01', null));
  const s = summarize(ls);
  assert.equal(s.count, 26);
  assert.equal(s.total_min, 25 * 25);
  assert.equal(s.minutes_by_date['2026-01-01'], 25);
  assert.equal(s.recent.length, 20);
  assert.equal(s.recent[0].date, '2026-01-25');
  assert.deepEqual(Object.keys(s.recent[0]), ['date', 'material_title', 'duration_min']);
});

test('lessonsFromHistory drops private fields and keeps untitled lessons', () => {
  const payload = { schema_version: 1, records: [
    { timestamp: '2026-10-14T20:30:00', teacher_en: 'Secret', material_title: 'A', duration_min: 25 },
    { timestamp: '2026-10-15T07:00:00', teacher_en: 'Secret' },
  ] };
  const s = summarize(lessonsFromHistory(payload));
  assert.equal(s.count, 2);
  assert.equal(s.recent[0].material_title, null);
  assert.ok(!JSON.stringify(s).includes('Secret'));
  assert.throws(() => lessonsFromHistory([]), /unknown export format/);
});

test('DMM lessons up to 25:30 belong to the previous day', () => {
  assert.equal(lessonDate({ timestamp: '2026-10-01T01:30:00' }), '2026-09-30');
  assert.equal(lessonDate({ timestamp: '2026-10-01T00:00:00', source: 'dmm' }), '2026-09-30');
  assert.equal(lessonDate({ timestamp: '2026-10-01T02:00:00' }), '2026-10-01');
  assert.equal(lessonDate({ timestamp: '2026-10-01T00:30:00', source: 'nativecamp' }), '2026-10-01');
});

test('streak counts back from today, or from yesterday if today is empty', () => {
  const m = new Map([['2026-10-10', 25], ['2026-10-12', 0], ['2026-10-13', 50], ['2026-10-14', 25]]);
  assert.deepEqual(streak(m, '2026-10-14'), { days: 3, since: '2026-10-12' });
  assert.deepEqual(streak(m, '2026-10-15'), { days: 3, since: '2026-10-12' });
  assert.deepEqual(streak(m, '2026-10-16'), { days: 0, since: null });
});

test('dmmToday stays on the previous day until 01:30 JST', () => {
  assert.equal(dmmToday(new Date('2026-10-14T16:20:00Z')), '2026-10-14'); // 01:20 JST on the 15th
  assert.equal(dmmToday(new Date('2026-10-14T16:40:00Z')), '2026-10-15'); // 01:40 JST
});

test('summarize records the export day for the streak', () => {
  assert.equal(summarize([L('2026-10-18')], '2026-10-18').as_of, '2026-10-18');
});

test('periodMinutes compares with the same span of the previous period', () => {
  const m = new Map([
    ['2026-03-01', 25], ['2026-03-03', 50],            // this week (Sun 3/1 – Tue 3/3) and this month
    ['2026-02-22', 25], ['2026-02-25', 25],            // last week: only Sun–Tue counts, so 2/25 (Wed) is out
    ['2026-02-01', 30], ['2026-02-04', 30],            // last month: only days 1–3 count
    ['2025-01-01', 60], ['2025-03-03', 60], ['2025-03-04', 60], // last year up to the same day of year (62)
  ]);
  const p = periodMinutes(m, '2026-03-03');
  assert.deepEqual(p.week, [75, 25]);
  assert.deepEqual(p.month, [75, 30]);
  assert.deepEqual(p.year, [75 + 25 + 25 + 30 + 30, 120]);
});

test('periodMinutes wraps January back to December', () => {
  const p = periodMinutes(new Map([['2025-12-31', 25], ['2025-12-01', 10]]), '2026-01-31');
  assert.deepEqual(p.month, [0, 35]);
});

test('dwmReview picks Daily News from exactly 1, 7 and 30 days ago, oldest first', () => {
  const DN = 'オリジナル教材 - デイリーニュース';
  const R = (timestamp, lesson_type = DN, source = 'dmm', material_title = 'T') => ({ timestamp, lesson_type, source, material_title });
  const records = [
    R('2026-10-21T08:30:00', DN, 'dmm', null),
    R('2026-10-20T08:30:00'),
    R('2026-10-15T23:00:00', 'デイリーニュース', 'nativecamp', 'NC'),
    R('2026-10-15T07:00:00', 'フリートーク'),
    R('2026-10-15T06:00:00', null),
    R('2026-09-22T08:00:00', DN, 'dmm', 'M'),
    R('2026-09-21T08:00:00'),
  ];
  assert.deepEqual(dwmReview(records, '2026-10-22'), [
    { label: '1ヶ月前', date: '2026-09-22', source: 'dmm', title: 'M' },
    { label: '1週間前', date: '2026-10-15', source: 'nativecamp', title: 'NC' },
    { label: '1日前', date: '2026-10-21', source: 'dmm', title: DN },
  ]);
  assert.deepEqual(dwmReview([], '2026-10-22'), []);
});

test('topArticles counts Daily News per source, most first, ties by title, top n', () => {
  const R = (source, material_title, lesson_type = 'デイリーニュース') => ({ source, material_title, lesson_type });
  const records = [
    R('dmm', 'B'), R('dmm', 'B'), R('dmm', 'A'), R('dmm', 'C'), R('dmm', 'A'), R('dmm', 'Z'),
    R('dmm', 'X', 'フリートーク'), R('dmm', null), R('nativecamp', 'B'),
  ];
  assert.deepEqual(topArticles(records, 'dmm', 3), [{ title: 'A', count: 2 }, { title: 'B', count: 2 }, { title: 'C', count: 1 }]);
  assert.deepEqual(topArticles(records, 'nativecamp'), [{ title: 'B', count: 1 }]);
});

const LS = (date, source = 'dmm', duration_min = 25) => ({ date, source, duration_min });

test('byMonth: splits DMM and NC, sums minutes', () => {
  assert.deepEqual(byMonth([LS('2026-10-01'), LS('2026-10-02', 'nativecamp', 20), LS('2026-11-01')]), {
    '2026-10': { dmm: 1, nc: 1, min: 45 },
    '2026-11': { dmm: 1, nc: 0, min: 25 },
  });
});

test('byMonth: null minutes count as a lesson with 0 minutes', () => {
  assert.deepEqual(byMonth([LS('2026-10-01', 'dmm', null)]), { '2026-10': { dmm: 1, nc: 0, min: 0 } });
});

test('byMonth: DMM 10-01 00:30 counts in September (01:30 rule)', () => {
  const lessons = lessonsFromHistory({ schema_version: 1, records: [{ timestamp: '2026-10-01T00:30:00', source: 'dmm', duration_min: 25 }] });
  assert.deepEqual(Object.keys(byMonth(lessons)), ['2026-09']);
});

test('monthlyChartSvg: empty → ""', () => {
  assert.equal(monthlyChartSvg({}), '');
});

test('monthlyChartSvg: January gets year and yearly total', () => {
  const html = monthlyChartSvg({ '2026-01': { dmm: 3, nc: 0, min: 90 }, '2026-02': { dmm: 2, nc: 0, min: 60 } });
  assert.ok(html.includes('>2026<'));
  assert.ok(html.includes('5回 / 2h'));
  assert.ok(html.includes('fill:var(--dmm)') && html.includes('fill:var(--nc)')); // DMM dark, NC light green
});

test('monthlyChartSvg: yearly label shows the per-day average', () => {
  const data = { '2024-01': { dmm: 1, nc: 0, min: 366 * 80 }, '2025-01': { dmm: 1, nc: 0, min: 365 * 60 }, '2026-01': { dmm: 1, nc: 0, min: 300 } };
  const html = monthlyChartSvg(data, { today: '2026-01-10' });
  assert.ok(html.includes('(1h20m/日)')); // 2024: full leap year, 366 days
  assert.ok(html.includes('(1h/日)')); // 2025: full year, 365 days
  assert.ok(html.includes('(30m/日)')); // 2026: Jan 1 to today = 10 days
  assert.ok(!monthlyChartSvg({ '2026-01': { dmm: 1, nc: 0, min: 0 } }, { today: '2026-01-10' }).includes('/日')); // no minutes → no average
});

test('monthlyChartSvg: months without lessons keep their slot, across a year end', () => {
  const html = monthlyChartSvg({ '2025-11': { dmm: 1, nc: 0, min: 25 }, '2026-02': { dmm: 1, nc: 0, min: 25 } });
  assert.equal(html.split('<rect').length - 1, 4 * 2); // Nov, Dec, Jan, Feb × (DMM + NC)
  assert.ok(html.includes('>2026<')); // the empty January still gets its label
});

test('monthlyChartSvg: zoom shows only the latest N months, labels keep the full-year total', () => {
  const data = {};
  for (let m = 1; m <= 12; m++) data[`2025-${String(m).padStart(2, '0')}`] = { dmm: 1, nc: 0, min: 60 };
  for (let m = 1; m <= 3; m++) data[`2026-0${m}`] = { dmm: 1, nc: 0, min: 60 };
  data['2026-03'].dmm = 5; // 2026 total: 1 + 1 + 5 = 7 lessons, 3h
  const html = monthlyChartSvg(data, { from: '2025-10' }); // 2025-10 .. 2026-03
  assert.equal(html.split('<rect').length - 1, 6 * 2);
  assert.ok(html.includes('7回 / 3h'));
  assert.ok(!html.includes('>2025<')); // 2025-01 is out of view
  assert.equal(monthlyChartSvg(data, { from: '2026-02', to: '2025-12' }).split('<rect').length - 1, 3 * 2); // reversed range is swapped
  assert.equal(monthlyChartSvg(data, { from: '2030-01' }), ''); // nothing in range
  const w = h => Number(h.match(/<svg width="(\d+)"/)[1]);
  assert.ok(w(monthlyChartSvg(data, { zoom: 3 })) > w(monthlyChartSvg(data)) * 2.5); // slider widens the chart
});

test('monthlyChartSvg: big view grows text, but yearly labels never overlap', () => {
  const data = {};
  for (let i = 0; i < 120; i++) data[addMonths('2016-01', i)] = { dmm: 30, nc: 30, min: 1500 }; // 10 years: "720回 / 300h"
  const fonts = h => [...h.matchAll(/font-size="([\d.]+)"/g)].map(m => Number(m[1]));
  const xs = h => [...h.matchAll(/<text x="([\d.]+)"[^>]*fill="#999"/g)].map(m => Number(m[1])); // year labels
  assert.deepEqual([...new Set(fonts(monthlyChartSvg(data)))], [10, 8]); // normal view unchanged
  for (const width of [400, 720, 1120]) {
    const html = monthlyChartSvg(data, { width, height: 600 });
    const label = Math.max(...fonts(html)) * 8; // ~80px wide at font 10
    const x = xs(html);
    assert.ok(x[1] - x[0] >= label, `width ${width}: labels ${x[1] - x[0]}px apart, label ~${label}px`);
  }
  assert.ok(Math.max(...fonts(monthlyChartSvg(data, { from: '2025-01', width: 1120, height: 600 }))) <= 16); // capped at 1.6×
  const svgW = h => Number(h.match(/<svg width="(\d+)"/)[1]);
  assert.equal(svgW(monthlyChartSvg(data, { width: 920 })), 1208); // default: 10px minimum per bar, so it scrolls
  assert.ok(svgW(monthlyChartSvg(data, { width: 920, minBar: 1 })) <= 920 + 8); // big view: 120 months fit the dialog
});

test('addMonths: across year ends, both directions', () => {
  assert.equal(addMonths('2026-11', -11), '2025-12');
  assert.equal(addMonths('2025-12', 1), '2026-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
});

test('heatLevel: same steps as the heatmap', () => {
  assert.deepEqual([0, 24, 25, 49, 50, 74, 75, 200].map(heatLevel), [1, 1, 2, 2, 3, 3, 4, 4]);
});

test('calendarMonthHtml: minutes use the heatmap color', () => {
  assert.ok(calendarMonthHtml('2026-03', { '2026-03-09': 90 }, '2026-10-27').includes('color:var(--h4)'));
});

test('calendarMonthHtml: shows minutes and month total', () => {
  const html = calendarMonthHtml('2026-03', { '2026-03-09': 90 }, '2026-10-27');
  assert.ok(html.includes('2026年3月'));
  assert.ok(html.includes('1h30m'));
});

test('calendarMonthHtml: daily average over elapsed days', () => {
  assert.ok(calendarMonthHtml('2026-03', { '2026-03-09': 93 }, '2026-10-27').includes('(3m/日)')); // 93 / 31
  assert.ok(calendarMonthHtml('2026-11', { '2026-11-01': 120 }, '2026-11-02').includes('(2h/日)')); // today has no lesson yet
});

test('calendarMonthHtml: no "—" after today in the current month', () => {
  const html = calendarMonthHtml('2026-10', {}, '2026-10-02');
  assert.equal(html.split('—').length - 1, 1); // only 10-01
});

test('calendarMonthsByYear: groups months by year', () => {
  assert.deepEqual(calendarMonthsByYear({ '2025-03-01': 25, '2026-03-09': 25, '2026-01-02': 25 }),
    { 2025: ['2025-03'], 2026: ['2026-01', '2026-03'] });
});

test('countryCounts: top n, rest in other, year filter, no country skipped', () => {
  const R = (timestamp, teacher_country) => ({ timestamp, teacher_country });
  const rs = [R('2025-05-01T10:00:00', 'セルビア'), R('2026-01-01T10:00:00', 'フィリピン'), R('2026-01-02T10:00:00', 'フィリピン'),
    R('2026-01-03T10:00:00', 'ケニア'), R('2026-01-04T10:00:00', null), R('2026-01-05T10:00:00', ' ')];
  assert.deepEqual(countryCounts(rs, null, 2), { total: 4, countries: 3, top: [{ name: 'Philippines', count: 2 }, { name: 'Kenya', count: 1 }], other: 1 });
  assert.deepEqual(countryCounts(rs, '2025'), { total: 1, countries: 1, top: [{ name: 'Serbia', count: 1 }], other: 0 });
});

test('countryCounts: Japanese names become English, unknown names stay', () => {
  const R = teacher_country => ({ timestamp: '2026-01-01T10:00:00', teacher_country });
  assert.deepEqual(countryCounts([R('フィリピン'), R('Philippines'), R('ボスニア・ヘルツェゴビナ'), R('どこか')]).top,
    [{ name: 'Philippines', count: 2 }, { name: 'Bosnia and Herzegovina', count: 1 }, { name: 'どこか', count: 1 }]);
});

test('countryPieSvg: empty, one country, slices with other', () => {
  assert.equal(countryPieSvg({ total: 0, top: [], other: 0 }), '');
  const one = countryPieSvg({ total: 3, top: [{ name: 'A', count: 3 }], other: 0 });
  assert.match(one, /<circle/);
  assert.doesNotMatch(one, /<path/);
  const many = countryPieSvg({ total: 10, top: [{ name: 'A', count: 6 }, { name: '<B>', count: 3 }], other: 1 });
  assert.equal(many.match(/<path/g).length, 3);
  assert.match(many, /A60,60 0 1 1/); // 60% slice uses the large arc
  assert.match(many, /&lt;B&gt;/);
});

test('dedupeRecords keeps the first of each source + timestamp', () => {
  const rs = [
    { source: 'dmm', timestamp: '2026-11-01T20:00:00', material_title: 'A' },
    { source: 'dmm', timestamp: '2026-11-01T20:00:00', material_title: 'B' },
    { source: 'nativecamp', timestamp: '2026-11-01T20:00:00' },
    { source: 'dmm', timestamp: '2026-11-02T20:00:00' },
  ];
  const out = dedupeRecords(rs);
  assert.equal(out.length, 3);
  assert.equal(out[0].material_title, 'A');
});

test('dedupeRecords uses lesson_id, so different seconds count once', () => {
  const rs = [
    { lesson_id: 'dmm_20260101_0900', source: 'dmm', timestamp: '2026-01-01T09:00:05', material_title: 'A' },
    { lesson_id: 'dmm_20260101_0900', source: 'dmm', timestamp: '2026-01-01T09:00:42', material_title: 'B' },
    { lesson_id: 'nativecamp_20260101_0900', source: 'nativecamp', timestamp: '2026-01-01T09:00:05' },
    { source: 'dmm', timestamp: '2026-01-02T09:00:00' }, // old record, no lesson_id
    { source: 'dmm', timestamp: '2026-01-02T09:00:00' },
  ];
  const out = dedupeRecords(rs);
  assert.equal(out.length, 3);
  assert.equal(out[0].material_title, 'A');
});

test('teacherNameLeaks finds teacher names outside titles, not countries, titles or parts of words', () => {
  const recs = [
    { teacher_en: 'Ann', teacher_ja: 'アンナ', teacher_country: 'Serbia', teacher_url: 'https://example.com/t/1' },
    { teacher_en: 'May' },
    { teacher: 'Bo' },
  ];
  assert.equal(teacherNameLeaks(recs, [{ top: [{ name: 'Serbia', count: 1 }] }, { title: 'Annual report: Norway May Ban', note: 'by Bo' }]), 0);
  assert.equal(teacherNameLeaks(recs, { recent: [{ material_title: 'Ann and May', material_title_ja: 'アンナ' }] }), 0);
  assert.equal(teacherNameLeaks(recs, { note: 'Talk with Ann' }), 1);
  assert.equal(teacherNameLeaks(recs, { top: [{ name: 'アンナ' }] }), 1);
  assert.equal(teacherNameLeaks(recs, { Ann: 3 }), 1);
  assert.equal(teacherNameLeaks([], { note: 'Ann' }), 0);
});

test('milestones: first day the running total reaches each 100h', () => {
  // 3000 min = 50h per day → 100h on day 2, 200h on day 4; a null day adds 0.
  const ls = [L('2026-01-03', 3000), L('2026-01-01', 3000), L('2026-01-02', 3000), L('2026-01-02', null), L('2026-01-04', 2999)];
  assert.deepEqual(milestones(ls).hours, [{ n: 100, date: '2026-01-02' }]);
  ls.push(L('2026-01-04', 1));
  assert.deepEqual(milestones(ls).hours, [{ n: 100, date: '2026-01-02' }, { n: 200, date: '2026-01-04' }]);
  // One big day can pass two steps at once.
  assert.deepEqual(milestones([L('2026-01-01', 12000)]).hours, [{ n: 100, date: '2026-01-01' }, { n: 200, date: '2026-01-01' }]);
  assert.deepEqual(milestones([]).hours, []);
});

test('summarize adds milestones with only numbers and dates', () => {
  const s = summarize([L('2026-01-01', 6000)], '2026-01-01');
  assert.deepEqual(s.milestones, { hours: [{ n: 100, date: '2026-01-01' }] });
});

test('nextMilestone: hours left and a date from the last 30 days pace', () => {
  const mins = new Map([['2026-12-01', 600], ['2026-12-07', 300], ['2026-11-01', 9999]]); // 11-01 is outside the 30 days
  const n = nextMilestone(2490 * 60, mins, '2026-12-07');
  assert.deepEqual(n, { n: 2500, left_min: 600, per_day: 30, date: '2026-12-27' });
  assert.equal(nextMilestone(2500 * 60, mins, '2026-12-07').n, 3000);
  assert.equal(nextMilestone(100, new Map(), '2026-12-07').date, null);
});

test('milestoneCardsHtml: next card first, then 500h cards newest first with days between', () => {
  const hours = [{ n: 100, date: '2017-09-12' }, { n: 500, date: '2022-03-14' }, { n: 1000, date: '2023-06-18' }];
  const html = milestoneCardsHtml(hours, { n: 1500, left_min: 17 * 60 - 30, date: '2026-12-14' });
  assert.ok(html.indexOf('1500h') < html.indexOf('1000h ★') && html.indexOf('1000h ★') < html.indexOf('500h ★'));
  assert.ok(!html.includes('100h ★'));
  assert.ok(html.includes('あと 17h') && html.includes('~2026-12-14?'));
  assert.ok(html.includes(`+${dayNum('2023-06-18') - dayNum('2022-03-14')}日`));
  assert.equal(milestoneCardsHtml([], null), '');
});

test('NC seconds: totals add duration_sec and round once (matches the NC site)', () => {
  const payload = { schema_version: 1, records: [
    { timestamp: '2026-10-01T08:00:00', source: 'nativecamp', duration_min: 24, duration_sec: 1470 },
    { timestamp: '2026-10-01T09:00:00', source: 'nativecamp', duration_min: 24, duration_sec: 1470 },
    { timestamp: '2026-10-02T09:00:00', source: 'dmm', duration_min: 25 },
  ] };
  const ls = lessonsFromHistory(payload);
  assert.equal(totalMinutes(ls), 74);
  assert.equal(minutesByDate(ls).get('2026-10-01'), 49);
  assert.equal(byMonth(ls)['2026-10'].min, 74);
  const s = summarize(ls);
  assert.equal(s.total_min, 74);
  assert.ok(!s.recent.some(r => 'duration_sec' in r));
});

test('old records without duration_sec still use duration_min', () => {
  const ls = lessonsFromHistory({ schema_version: 1, records: [{ timestamp: '2026-10-01T08:00:00', source: 'nativecamp', duration_min: 24 }] });
  assert.equal(totalMinutes(ls), 24);
});

test('olderThanPublished compares exported_at, then as_of', () => {
  const site = { as_of: '2026-12-10', exported_at: '2026-12-10T03:00:00.000Z' };
  assert.match(olderThanPublished(site, '2026-12-10T00:00:00.000Z', '2026-12-10'), /older/);
  assert.equal(olderThanPublished(site, '2026-12-10T03:00:00.000Z', '2026-12-10'), null); // same file again is fine
  assert.equal(olderThanPublished(site, '2026-12-10T06:00:00.000Z', '2026-12-10'), null);
  // site written before exported_at was saved: fall back to the date
  assert.match(olderThanPublished({ as_of: '2026-12-10' }, '2026-12-09T03:00:00.000Z', '2026-12-09'), /as_of/);
  assert.equal(olderThanPublished({ as_of: '2026-12-10' }, '2026-12-10T03:00:00.000Z', '2026-12-10'), null);
  // nothing to compare: never stop
  assert.equal(olderThanPublished(null, '2026-12-10T03:00:00.000Z', '2026-12-10'), null);
  assert.equal(olderThanPublished(site, undefined, undefined), null);
});

test("countryCounts: コートジボワール becomes Côte d'Ivoire", () => {
  const c = countryCounts([{ source: 'dmm', timestamp: '2026-12-26T10:00:00', teacher_country: 'コートジボワール' }]);
  assert.deepEqual(c.top, [{ name: "Côte d'Ivoire", count: 1 }]);
});
