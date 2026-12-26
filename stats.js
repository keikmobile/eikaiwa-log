// Pure functions for the page. Dates are "YYYY-MM-DD" strings in JST.

const DAY_MS = 86400000;

export function todayJst(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(now);
}

export function dayNum(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function dateFromNum(n) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

// Exact minutes of one lesson: from duration_sec when the export has it (NativeCamp gives MM:SS),
// else duration_min. Can be a fraction, so sums are rounded once at the end. null → 0.
export function lessonMinutes(l) {
  return l.duration_sec != null ? l.duration_sec / 60 : (l.duration_min || 0);
}

// Minutes per date (rounded per day). A lesson with no duration counts as a lesson day with 0 minutes.
export function minutesByDate(lessons) {
  const map = new Map();
  for (const l of lessons) map.set(l.date, (map.get(l.date) || 0) + lessonMinutes(l));
  for (const [d, m] of map) map.set(d, Math.round(m));
  return map;
}

export function totalMinutes(lessons) {
  return Math.round(lessons.reduce((s, l) => s + lessonMinutes(l), 0));
}

// The only data that gets published. The raw export stays on the local machine.
// asOf: the DMM day of the export, so the streak does not break just because publish.sh has not run yet.
export function summarize(lessons, asOf) {
  return {
    as_of: asOf,
    total_min: totalMinutes(lessons),
    count: lessons.length,
    minutes_by_date: Object.fromEntries(minutesByDate(lessons)),
    by_month: byMonth(lessons),
    milestones: milestones(lessons),
    recent: [...lessons].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20)
      .map(({ date, material_title, duration_min }) => ({ date, material_title, duration_min })),
  };
}

// The day each hourStep of total hours was first reached (100h, 200h, …), oldest first.
// Minutes are added day by day (lesson dates, so the 25:30 rule applies). A null duration adds 0.
export function milestones(lessons, { hourStep = 100 } = {}) {
  const mins = minutesByDate(lessons);
  const hours = [];
  let total = 0;
  for (const date of [...mins.keys()].sort()) {
    total += mins.get(date);
    while (total >= (hours.length + 1) * hourStep * 60) hours.push({ n: (hours.length + 1) * hourStep, date });
  }
  return { hours };
}

// The next step of total hours, the hours left, and a rough date from the pace of the last paceDays days up to asOf.
// mins: Map of date → minutes. date is null when there were no lessons in that span.
export function nextMilestone(totalMin, mins, asOf, { step = 500, paceDays = 30 } = {}) {
  const n = (Math.floor(totalMin / 60 / step) + 1) * step;
  const leftMin = n * 60 - totalMin;
  const end = dayNum(asOf);
  let recent = 0;
  for (let d = end - paceDays + 1; d <= end; d++) recent += mins.get(dateFromNum(d)) || 0;
  const perDay = recent / paceDays;
  return { n, left_min: leftMin, per_day: Math.round(perDay), date: perDay > 0 ? dateFromNum(end + Math.ceil(leftMin / perDay)) : null };
}

// Milestone cards: "next" first, then every bigStep (newest first) with the date and the days since the previous one.
// hours: summary.milestones.hours. next: nextMilestone(). Returns an HTML string ('' when there is nothing to show).
export function milestoneCardsHtml(hours, next, { bigStep = 500 } = {}) {
  const big = (hours || []).filter(h => h.n % bigStep === 0);
  const cards = big.map((h, i) => {
    const gap = i > 0 ? `+${dayNum(h.date) - dayNum(big[i - 1].date)}日` : '';
    return `<div class="stat ms"><div class="v">${h.n}h ★</div><div class="k">${esc(h.date)}</div><div class="k">${gap}</div></div>`;
  }).reverse();
  if (next) {
    const left = Math.ceil(next.left_min / 60);
    cards.unshift(`<div class="stat ms next"><div class="k">next / 次</div><div class="v">${next.n}h</div>`
      + `<div class="k">あと ${left}h / ${left}h left</div><div class="k">${next.date ? `~${esc(next.date)}?` : ''}</div></div>`);
  }
  return cards.join('');
}

// DMM counts a lesson that starts up to 25:30 (01:30 the next morning) as the previous day.
export function lessonDate(r) {
  const date = r.timestamp.slice(0, 10);
  if (r.source === 'nativecamp' || r.timestamp.slice(11, 16) > '01:30') return date;
  return dateFromNum(dayNum(date) - 1);
}

// Lessons from the extension's auto-export ({ schema_version: 1, records }). timestamp is JST.
export function lessonsFromHistory(payload) {
  if (payload?.schema_version !== 1 || !Array.isArray(payload.records)) throw new Error('unknown export format');
  return payload.records.map(r => ({
    date: lessonDate(r),
    material_title: r.material_title ?? null,
    duration_min: r.duration_min ?? null,
    duration_sec: r.duration_sec ?? null,
    source: r.source,
  }));
}

// The same lesson can appear twice in an export; keep the first of each lesson_id
// (source + JST minute, so seconds don't matter). Old records without lesson_id use source + timestamp.
export function dedupeRecords(records) {
  const seen = new Set();
  return records.filter(r => { const k = r.lesson_id ?? `${r.source}|${r.timestamp}`; return !seen.has(k) && seen.add(k); });
}

// Lessons and minutes per month, split by school. Keys are "YYYY-MM".
export function byMonth(lessons) {
  const out = {};
  for (const l of lessons) {
    const m = out[l.date.slice(0, 7)] ||= { dmm: 0, nc: 0, min: 0 };
    m[l.source === 'nativecamp' ? 'nc' : 'dmm']++;
    m.min += lessonMinutes(l);
  }
  for (const m of Object.values(out)) m.min = Math.round(m.min);
  return out;
}

// DMM's day ends at 25:30, so until 01:30 it is still the previous day.
export function dmmToday(now = new Date()) {
  return todayJst(new Date(now.getTime() - 90 * 60000));
}

// Consecutive lesson days ending today, or yesterday if there is no lesson yet today.
// mins: Map of date → minutes (a day with 0 minutes still counts).
export function streak(mins, today) {
  let end = dayNum(today);
  if (!mins.has(today)) end--;
  let days = 0;
  while (mins.has(dateFromNum(end - days))) days++;
  return { days, since: days ? dateFromNum(end - days + 1) : null };
}

// Minutes this week (Sun–Sat), month and year up to asOf, each paired with the same span of the previous period.
export function periodMinutes(mins, asOf) {
  const sum = (from, to) => {
    let t = 0;
    for (let n = from; n <= to; n++) t += mins.get(dateFromNum(n)) || 0;
    return t;
  };
  const [y, m, d] = asOf.split('-').map(Number);
  const end = dayNum(asOf);
  const week = end - new Date(end * DAY_MS).getUTCDay();
  const month = dayNum(`${asOf.slice(0, 7)}-01`);
  const prevMonth = Date.UTC(y, m - 2, 1) / DAY_MS;
  const year = dayNum(`${y}-01-01`);
  const prevYear = dayNum(`${y - 1}-01-01`);
  return {
    week: [sum(week, end), sum(week - 7, end - 7)],
    month: [sum(month, end), sum(prevMonth, Math.min(prevMonth + d - 1, month - 1))],
    year: [sum(year, end), sum(prevYear, Math.min(prevYear + end - year, year - 1))],
  };
}

// Daily News lessons from exactly 1, 7 and 30 days before today (JST), oldest first. Takes raw export records.
// The date is timestamp.slice(0, 10), not lessonDate(): the review spec uses the plain JST date.
export function dwmReview(records, today) {
  const labels = new Map([[1, '1日前'], [7, '1週間前'], [30, '1ヶ月前']]
    .map(([n, label]) => [dateFromNum(dayNum(today) - n), label]));
  return records
    .filter(r => r.lesson_type?.includes('デイリーニュース') && labels.has(r.timestamp.slice(0, 10)))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    .map(r => ({
      label: labels.get(r.timestamp.slice(0, 10)),
      date: r.timestamp.slice(0, 10),
      source: r.source,
      title: r.material_title ?? r.lesson_type,
    }));
}

// Daily News titles taken most often for one source, top n. Ties: title order. Lessons without a title are skipped.
export function topArticles(records, source, n = 15) {
  const c = new Map();
  for (const r of records) {
    if (r.source === source && r.lesson_type?.includes('デイリーニュース') && r.material_title) {
      c.set(r.material_title, (c.get(r.material_title) || 0) + 1);
    }
  }
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n)
    .map(([title, count]) => ({ title, count }));
}

// Heatmap color level 1–4 for a day's minutes (CSS --h1 … --h4).
export function heatLevel(min) {
  return min >= 75 ? 4 : min >= 50 ? 3 : min >= 25 ? 2 : 1;
}

// ---- Monthly trend and calendar. HTML strings for innerHTML; colors match the extension's report.

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 90 → "1h30m", 60 → "1h", 25 → "25m", 0 → ""
const fmtMin = min => {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return h > 0 ? `${h}h${m > 0 ? m + 'm' : ''}` : `${m}m`;
};

// One stacked bar per month (DMM dark green, NC light green; heatmap colors). Under each January: year and yearly total.
// 'YYYY-MM' moved by n months (n can be negative).
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

// from / to: 'YYYY-MM' range to show ('' = no limit). zoom: bar width multiplier (1 = fit `width`). minBar: narrowest bar (px). height: chart height; text grows with it.
// today: for this year's per-day average.
export function monthlyChartSvg(byMonth, { from = '', to = '', zoom = 1, width = 720, height = 100, minBar = 10, today = dmmToday() } = {}) {
  const keys = Object.keys(byMonth).sort();
  if (keys.length === 0) return '';
  // Every month from the first to the last, so a month without lessons keeps its slot as a 0 bar.
  const all = [];
  let [y, m] = keys[0].split('-').map(Number);
  for (let ym = keys[0]; ym <= keys.at(-1); ym = `${y}-${String(m).padStart(2, '0')}`) {
    all.push(ym);
    if (++m > 12) { y++; m = 1; }
  }
  byMonth = Object.fromEntries(all.map(ym => [ym, byMonth[ym] ?? { dmm: 0, nc: 0, min: 0 }]));
  // Yearly totals use all months, so a zoomed chart still shows the full-year total.
  const yCount = {}, yMin = {};
  for (const ym of all) {
    const y = ym.slice(0, 4);
    yCount[y] = (yCount[y] || 0) + byMonth[ym].dmm + byMonth[ym].nc;
    yMin[y] = (yMin[y] || 0) + byMonth[ym].min;
  }
  if (from && to && from > to) [from, to] = [to, from];
  const months = all.filter(ym => (!from || ym >= from) && (!to || ym <= to));
  if (months.length === 0) return '';
  const counts = months.map(m => byMonth[m].dmm + byMonth[m].nc);
  const H = height;
  const pad = { l: 4, r: 4 };
  const W = Math.max(240, months.length * Math.round(Math.max(minBar, 1, Math.floor(width / months.length)) * zoom) + pad.l + pad.r); // ≥minBar px per bar; fewer months → wider bars
  const maxC = Math.max(...counts);
  const slotW = (W - pad.l - pad.r) / months.length;
  // Text grows with the height, but a yearly label (~80px at k = 1) must fit in 12 month slots so neighbours never overlap.
  const k = Math.min(1.6, H / 100, (slotW * 12) / 80);
  Object.assign(pad, { t: 8 * k, b: 31 * k });
  const barW = Math.max(1, slotW - 2);
  const plotH = H - pad.t - pad.b;
  const bars = months.map((m, i) => {
    const x = (pad.l + i * slotW).toFixed(1);
    const dmmH = maxC > 0 ? (byMonth[m].dmm / maxC) * plotH : 0;
    const ncH = maxC > 0 ? (byMonth[m].nc / maxC) * plotH : 0;
    return `<rect x="${x}" y="${(H - pad.b - dmmH).toFixed(1)}" width="${barW.toFixed(1)}" height="${dmmH.toFixed(1)}" style="fill:var(--dmm)"/>`
      + `<rect x="${x}" y="${(H - pad.b - dmmH - ncH).toFixed(1)}" width="${barW.toFixed(1)}" height="${ncH.toFixed(1)}" style="fill:var(--nc)"/>`;
  }).join('');
  const labels = months.map((m, i) => {
    if (!m.endsWith('-01')) return '';
    const y = m.slice(0, 4);
    const x = (pad.l + i * slotW + slotW / 2).toFixed(1);
    // Per-day average: Jan 1 to Dec 31, or to today in this year. Today always counts (monthly data can't tell if today has a lesson yet).
    const days = Math.max(1, Math.min(dayNum(`${y}-12-31`), dayNum(today)) - dayNum(`${y}-01-01`) + 1);
    const avg = fmtMin(Math.round(yMin[y] / days));
    const t = (dy, fill, size, s) => `<text x="${x}" y="${H - dy * k}" text-anchor="middle" fill="${fill}" font-size="${size * k}" font-family="sans-serif">${esc(s)}</text>`;
    return t(20, '#999', 10, y) + t(10, '#bbb', 8, `${yCount[y]}回 / ${Math.floor(yMin[y] / 60)}h`) + (avg ? t(1, '#bbb', 8, `(${avg}/日)`) : '');
  }).join('');
  const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Lessons per month">${bars}${labels}</svg>`;
  // Always a scroll box (charts are ~730px+, wider than a phone); direction:rtl starts it at the right end (newest month).
  return `<div style="overflow-x:auto;direction:rtl;padding-bottom:4px;"><div style="direction:ltr;display:inline-block;">${svg}</div></div>`;
}

const DOW = ['日', '月', '火', '水', '木', '金', '土'];

// One month grid (Sun–Sat). ym: "2026-10", mins: summary.minutes_by_date, today: todayJst()
export function calendarMonthHtml(ym, mins, today) {
  const [yr, mo] = ym.split('-').map(Number); // mo: 1–12
  const isCur = today.startsWith(ym);
  const todayD = isCur ? Number(today.slice(8, 10)) : -1;
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const firstDow = new Date(Date.UTC(yr, mo - 1, 1)).getUTCDay();
  let total = 0, days = 0; // days: elapsed days, plus today once it has a lesson
  const dayCells = Array.from({ length: daysInMonth }, (_, i) => {
    const d = i + 1;
    const m = mins[`${ym}-${String(d).padStart(2, '0')}`] || 0;
    total += m;
    const isToday = d === todayD;
    const isPast = isCur ? d < todayD : today > ym; // future months: no "—"
    if (isPast || m > 0) days++;
    const bg = isToday ? 'background:#fff5f5;outline:1px solid #f0a0a0;' : '';
    let inner = `<div style="font-size:9px;color:${isToday ? '#d62b2b' : '#bbb'};">${d}</div>`;
    if (m > 0) inner += `<div style="font-size:9px;color:var(--h${heatLevel(m)});font-weight:600;line-height:1.2;">${fmtMin(m)}</div>`;
    else if (isPast) inner += '<div style="font-size:8px;color:#eee;line-height:1.2;">—</div>';
    return `<div style="text-align:center;padding:2px 1px;border-radius:3px;${bg}">${inner}</div>`;
  }).join('');
  const dowCells = DOW.map((d, i) =>
    `<div style="text-align:center;font-size:9px;color:${i === 0 ? '#e08080' : i === 6 ? '#8090d8' : '#bbb'};padding-bottom:2px;">${d}</div>`).join('');
  const totalLabel = total ? `<span style="font-weight:400;color:#bbb;margin-left:5px;">${fmtMin(total)} (${fmtMin(Math.round(total / days))}/日)</span>` : '';
  return `<div style="margin-bottom:16px;">
    <div style="font-size:12px;color:#666;font-weight:600;text-align:center;margin-bottom:6px;">${yr}年${mo}月${totalLabel}</div>
    <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:1px;margin-bottom:2px;">${dowCells}</div>
    <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:1px;">${'<div></div>'.repeat(firstDow)}${dayCells}</div>
  </div>`;
}

// Months that have lessons, grouped by year. Months oldest first.
export function calendarMonthsByYear(mins) {
  const byYear = {};
  for (const ym of [...new Set(Object.keys(mins).map(d => d.slice(0, 7)))].sort()) {
    (byYear[ym.slice(0, 4)] ||= []).push(ym);
  }
  return byYear;
}

// DMM writes countries in Japanese, NC in English. Japanese names become English so one country is counted once.
// shortcut: common DMM countries only; publish.sh warns about names still in Japanese, add them here.
const JA = `フィリピン=Philippines,セルビア=Serbia,ボスニア・ヘルツェゴビナ=Bosnia and Herzegovina,モンテネグロ=Montenegro,クロアチア=Croatia,
スロベニア=Slovenia,北マケドニア=North Macedonia,マケドニア=North Macedonia,アルバニア=Albania,コソボ=Kosovo,ブルガリア=Bulgaria,ルーマニア=Romania,
モルドバ=Moldova,ウクライナ=Ukraine,ロシア=Russia,ベラルーシ=Belarus,ジョージア=Georgia,アルメニア=Armenia,アゼルバイジャン=Azerbaijan,
ポーランド=Poland,チェコ=Czech Republic,スロバキア=Slovakia,ハンガリー=Hungary,ラトビア=Latvia,リトアニア=Lithuania,エストニア=Estonia,
ギリシャ=Greece,トルコ=Turkey,イギリス=United Kingdom,アイルランド=Ireland,フランス=France,ドイツ=Germany,イタリア=Italy,スペイン=Spain,
ポルトガル=Portugal,オランダ=Netherlands,ベルギー=Belgium,スイス=Switzerland,オーストリア=Austria,スウェーデン=Sweden,ノルウェー=Norway,
デンマーク=Denmark,フィンランド=Finland,アメリカ=United States,カナダ=Canada,メキシコ=Mexico,ブラジル=Brazil,アルゼンチン=Argentina,
ペルー=Peru,コロンビア=Colombia,チリ=Chile,ベネズエラ=Venezuela,ジャマイカ=Jamaica,トリニダード・トバゴ=Trinidad and Tobago,
南アフリカ=South Africa,ジンバブエ=Zimbabwe,ケニア=Kenya,セーシェル=Seychelles,ナイジェリア=Nigeria,ウガンダ=Uganda,タンザニア=Tanzania,ガーナ=Ghana,コートジボワール=Côte d'Ivoire,
カメルーン=Cameroon,ザンビア=Zambia,ボツワナ=Botswana,ナミビア=Namibia,エチオピア=Ethiopia,ルワンダ=Rwanda,エジプト=Egypt,モロッコ=Morocco,
チュニジア=Tunisia,オーストラリア=Australia,ニュージーランド=New Zealand,日本=Japan,韓国=South Korea,中国=China,台湾=Taiwan,香港=Hong Kong,
モンゴル=Mongolia,ベトナム=Vietnam,タイ=Thailand,マレーシア=Malaysia,シンガポール=Singapore,インドネシア=Indonesia,インド=India,
パキスタン=Pakistan,バングラデシュ=Bangladesh,スリランカ=Sri Lanka,ネパール=Nepal,カザフスタン=Kazakhstan,ウズベキスタン=Uzbekistan,
キルギス=Kyrgyzstan,イラン=Iran,イスラエル=Israel,レバノン=Lebanon,ヨルダン=Jordan,
ベネズエラ・ボリバル共和国=Venezuela,北マケドニア共和国=North Macedonia,モルドバ共和国=Moldova,ロシア連邦=Russia,アメリカ合衆国=United States,
ボリビア多民族国=Bolivia,エスワティニ王国=Eswatini,レソト=Lesotho,スリナム=Suriname,ベリーズ=Belize,マラウイ=Malawi,ガイアナ=Guyana,
コンゴ民主共和国=DR Congo,タジキスタン=Tajikistan,セントルシア=Saint Lucia,バルバドス=Barbados,アルジェリア=Algeria,エクアドル=Ecuador,
ホンジュラス=Honduras,アフガニスタン=Afghanistan,アンゴラ=Angola,シエラレオネ=Sierra Leone,チャド=Chad,ドミニカ共和国=Dominican Republic,
ニカラグア=Nicaragua,パナマ=Panama,パプアニューギニア=Papua New Guinea,ブルンジ=Burundi,ミャンマー=Myanmar,リベリア=Liberia,
アラブ首長国連邦=United Arab Emirates,ウルグアイ=Uruguay,エルサルバドル=El Salvador,カーボベルデ=Cape Verde,カタール=Qatar,カンボジア=Cambodia,
グレナダ=Grenada,コスタリカ=Costa Rica,サウジアラビア=Saudi Arabia,スーダン=Sudan,セネガル=Senegal,ソマリア=Somalia,ハイチ=Haiti,
ブータン=Bhutan,ベナン=Benin`;
const COUNTRY_EN = new Map(JA.split(',').map(p => p.trim().split('=')));

// Lessons per teacher country, top n plus the rest. year: "2026" or null for all time. Records without a country are skipped.
// Only country names go out; teacher names stay on the Mac.
export function countryCounts(records, year = null, n = 10) {
  const c = new Map();
  for (const r of records) {
    const raw = r.teacher_country?.trim();
    const k = COUNTRY_EN.get(raw) ?? raw;
    if (k && (!year || r.timestamp.startsWith(year))) c.set(k, (c.get(k) || 0) + 1);
  }
  const all = [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count }));
  const top = all.slice(0, n);
  return { total: all.reduce((s, x) => s + x.count, 0), countries: all.length, top, other: all.slice(n).reduce((s, x) => s + x.count, 0) };
}

// Slice colors in Top 10 order; the 11th (grey) is "Other".
export const PIE_COLORS = ['#216e39', '#40c463', '#1f6feb', '#8250df', '#bf3989', '#cf222e', '#d4a72c', '#e16f24', '#1b7c83', '#6e7781', '#afb8c1'];

// Pie chart of countryCounts(). Slices clockwise from 12 o'clock.
export function countryPieSvg(c) {
  if (!c?.total) return '';
  const slices = c.top.map((x, i) => ({ ...x, color: PIE_COLORS[i] }));
  if (c.other) slices.push({ name: 'Other / その他', count: c.other, color: PIE_COLORS[10] });
  const R = 60, C = 64;
  const pt = a => `${(C + R * Math.sin(a)).toFixed(2)},${(C - R * Math.cos(a)).toFixed(2)}`;
  let a = 0;
  const paths = slices.map(s => {
    const title = `<title>${esc(s.name)}: ${s.count}</title>`;
    // A single 100% slice has no arc to draw.
    if (s.count === c.total) return `<circle cx="${C}" cy="${C}" r="${R}" style="fill:${s.color}">${title}</circle>`;
    const b = a + (s.count / c.total) * 2 * Math.PI;
    const d = `M${C},${C} L${pt(a)} A${R},${R} 0 ${b - a > Math.PI ? 1 : 0} 1 ${pt(b)} Z`;
    a = b;
    return `<path d="${d}" style="fill:${s.color};stroke:var(--bg);stroke-width:1">${title}</path>`;
  }).join('');
  return `<svg width="${C * 2}" height="${C * 2}" viewBox="0 0 ${C * 2} ${C * 2}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Lessons by teacher country">${paths}</svg>`;
}

// Leak check before publishing. Teacher names are every string field whose key starts with "teacher",
// except teacher_country. outputs: the objects written to data/. Titles (keys "title", "material_title",
// "material_title_ja") are skipped: they are public lesson material names, and a name like "May" is also a word there.
// Returns how many names appear in the other strings (0 = safe). Names shorter than 3 characters are skipped;
// ASCII names must match as whole words.
const TITLE_KEYS = new Set(['title', 'material_title', 'material_title_ja']);
export function teacherNameLeaks(records, outputs) {
  const names = new Set();
  for (const r of records || []) {
    for (const [k, v] of Object.entries(r || {})) {
      if (!k.startsWith('teacher') || k === 'teacher_country' || typeof v !== 'string') continue;
      const s = v.trim();
      if (s.length >= 3) names.add(s);
    }
  }
  const strings = [];
  const walk = (x) => {
    if (typeof x === 'string') strings.push(x);
    else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') {
      for (const [k, v] of Object.entries(x)) {
        strings.push(k);
        if (!TITLE_KEYS.has(k)) walk(v);
      }
    }
  };
  walk(outputs);
  const text = strings.join('\n');
  let n = 0;
  for (const s of names) {
    if (/^[\x00-\x7F]+$/.test(s)) {
      const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[^A-Za-z0-9])${esc}([^A-Za-z0-9]|$)`).test(text)) n++;
    } else if (text.includes(s)) n++;
  }
  return n;
}

// Is the input export older than what the site already shows? (keeps the site from going backwards)
// published: the current data/summary.json (or null). exportedAt: exported_at of the input file.
// Compares exported_at when both have it; otherwise the as_of dates (asOf = the input's as_of).
// Returns a reason string when the input is older, else null. A missing or broken value never stops a run.
// 入力のエクスポートが公開中のものより古いか（サイトが巻き戻らないように）。古ければ理由の文字列、そうでなければ null。
export function olderThanPublished(published, exportedAt, asOf) {
  if (!published) return null;
  const a = Date.parse(exportedAt), b = Date.parse(published.exported_at);
  if (!Number.isNaN(a) && !Number.isNaN(b)) {
    return a < b ? `input exported_at ${exportedAt} is older than the site's ${published.exported_at}` : null;
  }
  if (asOf && published.as_of && asOf < published.as_of) return `input as_of ${asOf} is older than the site's ${published.as_of}`;
  return null;
}
