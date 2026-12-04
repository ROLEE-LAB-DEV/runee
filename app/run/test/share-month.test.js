import test from 'node:test';
import assert from 'node:assert/strict';
import { runTotals } from '../../core/record-summary.js';
import { buildShareData, pickTemplate, shareDesign } from '../lib/share-card.js';
import { photoTextBounds, renderDesign, runnerBox, shareLayerOrder } from '../lib/share-design.js';
import { monthForRun, seenShareSuggestions, shareSuggestions } from '../lib/share-history.js';
import { ACCENT, INK, PAPER_TEXT, SHARE_PANELS, sharePanels } from '../lib/share-rules.js';
import { MONTH_TEMPLATES, monthMarkBounds, safeArea, TEMPLATES } from '../lib/share-templates.js';
import { jobs, monthSample } from '../../../tools/share-lab/render.mjs';

const story = [1080, 1920];
const storeOf = runs => ({ get: key => key === 'runs' ? runs : undefined });
const summaryOf = (runs, options) => monthForRun(storeOf(runs), runs.at(-1), options);

test('한 달은 기록에 적힌 현지 날짜로 나누고 내 기록 화면과 같은 거리와 횟수를 센다', () => {
  const runs = monthSample('보통');
  const extra = [
    { ...runs[0], source: 'sample', applied: true, distanceM: 99000 },
    { ...runs[0], source: 'manual', applied: false, distanceM: 470 },
    { ...runs[0], startedAt: '2025-12-01T02:00:00Z', utcOffsetMinutes: -360, distanceM: 1200 },
    { ...runs[0], startedAt: '2025-11-30T23:00:00Z', utcOffsetMinutes: 540, distanceM: 2200 },
  ];
  const last = { ...runs.at(-1), startedAt: '2025-12-01T03:00:00Z', utcOffsetMinutes: -300 };
  const records = [...runs.slice(0, -1), ...extra, last];
  const month = summaryOf(records);
  const totals = runTotals(records, new Date('2025-11-30T00:00:00Z'));
  assert.equal(month.meters, totals.monthDistance);
  assert.equal(month.count, totals.monthCount);
  assert.equal(month.month, 11);
  assert.equal(month.currentDay, '2025-11-30');
  assert.deepEqual([month.days[0].column, month.days[1].column, month.days.at(-1).column], [5, 6, 6]);
  assert.equal(month.days.length, 30);
  const twice = month.days[11];
  assert.equal(twice.count, 2);
  assert.equal(twice.meters, 6100);
  assert.equal(twice.longest.distanceM, 3700);
  assert.equal(month.days[2].meters, 3570);
});

test('같은 날의 나중 기록과 다음 달 기록을 빼고 올바른 말일까지 채운다', () => {
  const runs = monthSample('보통');
  const last = runs.at(-1);
  const future = [{ ...last, startedAt: '2025-11-29T21:00:00+09:00' },
    { ...last, startedAt: '2025-12-01T00:00:00+09:00' }];
  const month = monthForRun(storeOf([...runs, ...future]), last);
  assert.equal(month.count, 9);
  assert.equal(month.meters, 52400);
  assert.equal(month.days[28].count, 1);
  assert.equal(month.days.at(-1).count, 0);
  const february = { startedAt: '2028-02-06T00:00:00+09:00' };
  assert.equal(summaryOf([february]).days.at(-1).date, '2028-02-29');
  assert.equal(summaryOf([{ startedAt: '날짜 없음' }]), null);
});

test('가입 전 기록은 기본값으로 합계에 들어가고 끄면 날짜만 남는다', () => {
  const runs = monthSample('가입전포함');
  assert.deepEqual(runs, monthSample('가입전제외'));
  const month = summaryOf(runs);
  assert.deepEqual(month, summaryOf(runs, { includePast: true }));
  const excluded = summaryOf(runs, { includePast: false });
  assert.equal(month.count, 11);
  assert.equal(excluded.count, 3);
  assert.equal(excluded.meters, runs.filter(run => !run.past).reduce((sum, run) => sum + run.distanceM, 0));
  assert.equal(excluded.days[1].count, 0);
  assert.equal(excluded.days[1].longest, null);
  assert.equal(month.days[1].longest.past, true);
});

test('판 목록에서 한 달은 한 주 다음이고 견본을 빼고 한 번이라도 달리면 열린다', () => {
  const [run] = monthSample('1번');
  const sample = { ...run, source: 'sample', applied: true };
  const real = { ...run, past: true, applied: false };
  const route = { pts: [{ lat: 37.5, lon: 126.9 }, { lat: 37.52, lon: 126.9 }], totalM: 300 };
  const monthSummary = monthForRun(storeOf([sample, real]), sample);
  const empty = monthForRun(storeOf([sample]), sample);
  assert.equal(monthSummary.count, 1);
  assert.deepEqual(sharePanels({ route, weekSummary: { count: 1 }, monthSummary, stack: { count: 2 } }),
    ['passing', 'route', 'week', 'month', 'then-now']);
  assert.deepEqual(sharePanels({ monthSummary: empty, stack: { count: 1 } }), ['passing']);
  assert.equal(pickTemplate({ remembered: 'month', monthSummary }), 'month');
  assert.equal(pickTemplate({ remembered: 'month', monthSummary: empty }), 'passing');
  assert.equal(buildShareData({ template: 'month', monthSummary: empty }).template, 'passing');
});

test('한국 시간 말일 17시부터 한 달을 먼저 하나만 권하고 그날은 한 주를 다시 띄우지 않는다', () => {
  const run = { id: '이번 기록', startedAt: '2026-11-30T05:00:00Z', applied: true, distanceM: 5000 };
  const last = { ...run, id: '마지막 기록', startedAt: '2026-11-30T07:55:00Z', distanceM: 3000 };
  const sample = { ...run, id: '견본', startedAt: '2026-11-30T07:58:00Z', source: 'sample' };
  const state = { runs: [last, run, sample], settings: {} };
  const store = { get: key => state[key] };
  const offer = at => shareSuggestions(store, run, null, new Date(at));
  assert.deepEqual(offer('2026-11-30T07:59:59Z'), []);
  const at = new Date('2026-11-30T08:00:00Z');
  const shown = offer(at);
  assert.deepEqual(shown, [{ template: 'month', key: '2026-11', run: last }]);
  state.settings = seenShareSuggestions(state.settings, shown, at);
  assert.deepEqual(state.settings.shareSuggestionsSeen.month, ['2026-11']);
  assert.deepEqual(offer('2026-11-30T09:00:00Z'), []);
  assert.deepEqual(offer('2026-12-02T01:00:00Z'), []);
});

test('새달 첫 인증이 1일보다 늦어도 지난달을 한 번 권하고 추천을 끄면 나오지 않는다', () => {
  const run = { id: '새달', startedAt: '2027-01-03T03:00:00Z', applied: true, distanceM: 5000 };
  const last = { ...run, id: '지난달', startedAt: '2027-01-01T03:00:00Z', utcOffsetMinutes: -480 };
  const sample = { ...last, id: '견본', startedAt: '2027-01-01T04:00:00Z', source: 'sample' };
  const state = { runs: [last, sample, run], settings: { shareSuggest: false } };
  const store = { get: key => state[key] };
  const now = new Date('2027-01-03T04:00:00Z');
  const offer = () => shareSuggestions(store, run, null, now);
  assert.deepEqual(offer(), []);
  state.settings.shareSuggest = true;
  const shown = offer();
  assert.deepEqual(shown, [{ template: 'month', key: '2026-12', run: last }]);
  assert.equal(monthForRun(store, shown[0].run).currentDay, '2026-12-31');
  state.settings = seenShareSuggestions(state.settings, shown, now);
  assert.deepEqual(offer(), []);
});

test('달력이 있는 판은 날짜를 배경에 두고 달린 날에만 표시를 찍는다', () => {
  const monthSummary = summaryOf(monthSample('보통'));
  for (const template of MONTH_TEMPLATES) {
    const { layers } = template.make({ monthSummary }, story);
    for (const day of monthSummary.days) {
      const daily = layers.filter(layer => layer.monthDay === day.day);
      assert.ok(daily.every(layer => shareLayerOrder(layer) === 0));
      if (template.letter === 'A' && day.count) {
        assert.equal(daily.length, 1);
        assert.equal(daily[0].kind, 'ink-stamp');
      } else {
        assert.equal(daily[0].text, String(day.day));
        assert.equal(daily.length > 1, day.count > 0);
      }
      assert.equal(daily.some(layer => [layer.color, layer.fill, layer.arrival?.color].includes(ACCENT)),
        day.date === monthSummary.currentDay);
    }
    const sparse = summaryOf(monthSample('적게'));
    const sparseDate = template.make({ monthSummary: sparse }, story).layers.find(layer => layer.cell);
    if (['A', 'E'].includes(template.letter)) {
      assert.equal(sparseDate, undefined);
      continue;
    }
    const normalDate = layers.find(layer => layer.monthDay === 1);
    if (['B', 'C'].includes(template.letter)) assert.deepEqual(sparseDate.cell, normalDate.cell);
    else assert.ok(sparseDate.cell.w < normalDate.cell.w);
  }
});

test('B는 보이는 길을 칸 가운데에 맞추고 길이 없거나 가려지면 점 하나를 찍는다', () => {
  const template = MONTH_TEMPLATES.find(item => item.id === 'month-route');
  const monthSummary = summaryOf(monthSample('보통'));
  const { layers } = template.make({ monthSummary }, story);
  const route = layers.find(item => item.id === 'month-day-29-mark');
  const date = layers.find(item => item.id === 'month-day-29');
  assert.equal(route.kind, 'route');
  assert.equal(route.color, PAPER_TEXT);
  assert.equal(route.arrival.color, ACCENT);
  assert.ok(route.width >= 4 && route.width <= 5);
  assert.ok(Math.abs(route.arrival.radius * 2 - 9) < .2);
  for (const mark of layers.filter(item => item.kind === 'route')) {
    const { cell } = layers.find(item => item.cell && item.monthDay === mark.monthDay);
    const [box] = monthMarkBounds(mark);
    assert.ok(box.left >= cell.x + 6 && box.right <= cell.x + cell.w - 6, mark.id);
    assert.ok(box.top >= cell.y + 6 && box.bottom <= cell.y + cell.h - 6, mark.id);
    assert.ok(Math.abs(mark.x + mark.w / 2 - (cell.x + cell.w / 2)) < .01, mark.id);
    assert.ok(Math.abs(mark.y + mark.h / 2 - (cell.y + cell.h / 2)) < .01, mark.id);
  }
  assert.equal(layers.find(item => item.id === 'month-day-16-mark').kind, 'route');
  for (const part of route.projected) for (const point of part) {
    assert.ok(point.x >= route.arrival.radius && point.x <= route.w - route.arrival.radius);
    assert.ok(point.y >= route.arrival.radius && point.y <= route.h - route.arrival.radius);
    assert.ok(route.x + point.x < date.cell.x + date.cell.w && route.y + point.y < date.cell.y + date.cell.h);
  }
  assert.equal(layers.find(item => item.id === 'month-day-21-mark').kind, 'day-dot');
  const hidden = template.make({ monthSummary, routePrivacy: { hideAll: true } }, story);
  assert.equal(hidden.layers.some(item => item.kind === 'route'), false);
  const past = template.make({ monthSummary: summaryOf(monthSample('가입전포함')) }, story);
  assert.equal(past.layers.find(item => item.id === 'month-day-2-mark').kind, 'day-dot');
});

test('A와 B의 제목, 큰 숫자와 요일은 각각 판 높이의 2.5% 이상 떨어져 있다', () => {
  for (const sample of ['보통', '적게', '많이', '6줄']) {
    for (const template of MONTH_TEMPLATES.filter(item => ['A', 'B'].includes(item.letter))) {
      const { layers } = template.make({ monthSummary: summaryOf(monthSample(sample)) }, story);
      const [title, number, weekday] = ['month-title', 'distance', 'month-weekday-0']
        .map(id => layers.find(item => item.id === id)).map(layer => layer && photoTextBounds(layer)[0]);
      assert.ok(number.top - title.bottom >= story[1] * .025);
      if (weekday) assert.ok(weekday.top - number.bottom >= story[1] * .025);
      else assert.ok(template.letter === 'A' && sample === '적게');
      if (template.letter === 'B') assert.equal(layers.find(item => item.id === 'distance').unit, '번');
    }
  }
});

test('A는 격자 없이 쉰 날의 날짜만 흐리게 쓰고 제목에는 달과 횟수를 적는다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'A');
  const monthSummary = summaryOf(monthSample('보통'));
  for (const [tone, color] of [['밝은', INK], ['어두운', PAPER_TEXT]]) {
    const { layers } = template.make({ monthSummary, tone }, story);
    const find = id => layers.find(item => item.id === id);
    assert.equal(find('month-title').text, '11월 · 9번');
    assert.equal(find('distance').value, '52.4');
    assert.equal(find('distance').unit, 'km');
    assert.equal(layers.some(item => item.kind === 'badge'), false);
    assert.equal(find('month-day-3-mark').color, color);
    assert.equal(find('month-day-29-mark').color, ACCENT);
    const date = find('month-day-1');
    const weekday = find('month-weekday-0');
    assert.ok(date.alpha >= .25 && date.alpha <= .30);
    assert.ok(weekday.size < date.size && weekday.alpha <= .36);
    assert.equal(find('month-day-3-mark').caption, 'km · 11.03');
  }
});

test('A는 1~3번 달리면 빈 날짜를 빼고 큰 도장을 날짜순으로 나란히 놓는다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'A');
  const runs = monthSample('적게');
  const third = { ...runs[0], startedAt: '2025-11-04T19:00:00+09:00' };
  const sameDay = { ...runs[0], startedAt: '2025-11-09T07:00:00+09:00' };
  for (const records of [monthSample('1번'), runs, [third, ...runs], [sameDay, ...runs]]) {
    const monthSummary = summaryOf(records);
    const dates = monthSummary.days.filter(day => day.count);
    for (const size of [story, [1080, 1350], [1080, 1080]]) {
      const { layers } = template.make({ monthSummary }, size);
      assert.equal(layers.some(item => item.calendar || item.cell), false);
      const stamps = layers.filter(item => item.kind === 'ink-stamp');
      assert.deepEqual(stamps.map(item => item.monthDay), dates.map(day => day.day));
      assert.ok(stamps.every(item => item.radius * 2 === 1080 * .26 && item.y === stamps[0].y));
      assert.ok(stamps.every((item, i) => !i || item.x - stamps[i - 1].x > item.radius * 2));
      assert.equal(stamps.at(-1).color, ACCENT);
    }
  }
});

test('A의 가입 전 기록만 있는 날은 옅은 홑테 도장이고 가입 뒤 기록이 섞이면 두 겹 테다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'A');
  const runs = monthSample('가입전포함');
  const mixedDay = { ...runs[0], past: false, startedAt: '2026-11-02T21:00:00+09:00', distanceM: 1000 };
  const stamps = (records, options) => template.make({ monthSummary: summaryOf(records, options) }, story)
    .layers.filter(item => item.kind === 'ink-stamp');
  const included = stamps(runs);
  assert.equal(included.filter(item => item.singleRing).length, 8);
  assert.ok(included.filter(item => item.singleRing).every(item => item.alpha < .5 && item.color === INK));
  const mixed = stamps([mixedDay, ...runs]).find(item => item.monthDay === 2);
  assert.equal(mixed.singleRing, false);
  assert.equal(mixed.alpha, 1);
  assert.equal(mixed.value, '4.8');
  const excluded = stamps(runs, { includePast: false });
  assert.deepEqual(excluded.map(item => item.monthDay), [23, 27, 30]);
  assert.ok(excluded.every(item => !item.singleRing));
});

test('D는 달린 날만 날짜를 굵게 쓰고 6픽셀 밑줄을 긋는다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'D');
  const monthSummary = summaryOf(monthSample('보통'));
  const { layers } = template.make({ monthSummary }, story);
  for (const day of monthSummary.days) {
    const [date, mark] = layers.filter(item => item.monthDay === day.day);
    assert.equal(date.weight, day.count ? 800 : 500);
    assert.equal(mark?.h, day.count ? 6 : undefined);
  }
});

test('E는 월 거리와 가장 길게 달린 날을 쓰고 격자 없이 굵은 길을 그린다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'E');
  const runs = monthSample('보통');
  const monthSummary = summaryOf(runs);
  const { layers } = template.make({ monthSummary }, story);
  const find = id => layers.find(item => item.id === id);
  const { monthDistance } = runTotals(runs, new Date('2025-11-01T00:00:00Z'));
  assert.equal(find('month-title').text, '11월 · 9번');
  assert.equal(find('distance').value, (monthDistance / 1000).toFixed(1));
  assert.equal(find('distance').unit, 'km');
  assert.equal(find('distance').typeface, 'record');
  assert.equal(find('month-longest').text, '가장 길게 · 11.16 · 21.1 km');
  assert.equal(layers.some(item => item.kind === 'badge' || item.id.endsWith('-km')), false);
  assert.equal(find('month-day-16-mark').kind, 'route');
  const shorter = monthSummary.days[11];
  const single = { ...monthSummary, days: monthSummary.days.map(day => day === shorter ? { ...day, count: 1,
    meters: day.longest.distanceM } : day) };
  const singlePath = template.make({ monthSummary: single }, story).layers.find(item => item.id === 'month-day-12-mark');
  assert.deepEqual(find('month-day-12-mark').projected, singlePath.projected);
  const comparison = template.make({ monthSummary, monthDistanceLabels: true }, story);
  assert.equal(comparison.layers.find(item => item.id === 'month-day-12-mark-km').text, '6.1 km');
  assert.equal(comparison.layers.filter(item => item.id.endsWith('-km')).length, 8);
  assert.equal(monthSummary.rows, 5);
  const cells = layers.filter(item => item.cell).map(item => item.cell);
  assert.ok(Math.abs(Math.min(...cells.map(cell => cell.x)) - story[0] * .07) < .01);
  assert.ok(Math.abs(Math.max(...cells.map(cell => cell.x + cell.w)) - story[0] * .93) < .01);
  assert.ok(cells.every(cell => cell.h / cell.w >= .8 && cell.h / cell.w <= 1.2));
});

test('E는 날짜 아래에서 칸 여백 8픽셀을 지키며 길을 같은 비율로 최대한 키운다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'E');
  const monthSummary = summaryOf(monthSample('보통'));
  const plain = template.make({ monthSummary }, story).layers;
  for (const monthDistanceLabels of [false, true]) {
    const { layers } = template.make({ monthSummary, monthDistanceLabels }, story);
    const shares = [];
    for (const mark of layers.filter(item => item.kind === 'route')) {
      const date = layers.find(item => item.cell && item.monthDay === mark.monthDay);
      const { cell } = date;
      const [box] = monthMarkBounds(mark);
      const label = layers.find(item => item.id === mark.id + '-km');
      assert.ok(box.left >= cell.x + 8 && box.right <= cell.x + cell.w - 8, mark.id);
      assert.ok(box.top >= Math.max(cell.y + 8, photoTextBounds(date)[0].bottom), mark.id);
      assert.ok(box.bottom <= Math.min(cell.y + cell.h - 8, label?.y ?? Infinity), mark.id);
      assert.equal(mark.width, 6.5);
      assert.equal(mark.arrival.radius * 2, 11);
      shares.push(Math.max(box.right - box.left, box.bottom - box.top) / cell.w);

      const original = plain.find(item => item.id === mark.id).projected.flat();
      const points = mark.projected.flat();
      const span = (path, axis) => Math.max(...path.map(point => point[axis])) - Math.min(...path.map(point => point[axis]));
      const width = span(points, 'x');
      const height = span(points, 'y');
      assert.ok(Math.abs(width * span(original, 'y') - height * span(original, 'x')) < .001, mark.id);
      assert.ok(Math.min(mark.w - width, mark.h - height) <= 13.01, mark.id);
    }
    assert.ok(Math.max(...shares) >= .8 && Math.max(...shares) < .9);
  }
});

test('E의 요일 머리글은 큰 거리보다 3% 이상 아래에 있고 가장 길게는 마지막 줄에 붙는다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'E');
  for (const sample of ['보통', '많이', '6줄']) {
    const { layers } = template.make({ monthSummary: summaryOf(monthSample(sample)) }, story);
    const find = id => layers.find(item => item.id === id);
    const [distance] = photoTextBounds(find('distance'));
    const [weekday] = photoTextBounds(find('month-weekday-0'));
    const bottom = Math.max(...layers.filter(item => item.cell).map(({ cell }) => cell.y + cell.h));
    const details = find('month-longest');
    assert.ok(weekday.top - distance.bottom >= story[1] * .03, sample);
    assert.ok(bottom <= story[1] * .64 + .01, sample);
    assert.ok(Math.abs(details.y - bottom - story[1] * .025) < .01, sample);
    assert.equal(details.x, story[0] * .93);
    assert.equal(details.align, 'right');
  }
});

test('E는 경로가 없거나 가입 전이거나 모두 가린 날에 거리별 세 크기의 원을 찍는다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'E');
  const monthSummary = summaryOf(monthSample('보통'));
  const hidden = template.make({ monthSummary, routePrivacy: { hideAll: true } }, story);
  const dots = hidden.layers.filter(item => item.kind === 'day-dot');
  assert.equal(hidden.layers.some(item => item.kind === 'route'), false);
  assert.ok(dots.every(item => item.filled));
  assert.deepEqual([...new Set(dots.map(item => item.radius * 2))].sort((a, b) => a - b), [16, 22, 28]);
  assert.equal(dots.find(item => item.monthDay === 12).radius * 2, 22);
  const past = template.make({ monthSummary: summaryOf(monthSample('가입전포함')) }, story);
  assert.equal(past.layers.find(item => item.id === 'month-day-2-mark').kind, 'day-dot');
  const ordinary = template.make({ monthSummary }, story);
  assert.equal(ordinary.layers.find(item => item.id === 'month-day-21-mark').kind, 'day-dot');
});

test('E의 1~3회 시안은 달력 없이 길과 큰 원을 날짜순으로 나란히 놓는다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'E');
  const runs = monthSample('적게');
  const past = { ...monthSample('가입전포함')[1], startedAt: '2025-11-04T19:00:00+09:00' };
  for (const records of [runs.slice(0, 1), runs, [past, ...runs]]) {
    const monthSummary = summaryOf(records);
    const { layers } = template.make({ monthSummary }, story);
    assert.equal(layers.some(item => item.calendar || item.cell), false);
    assert.equal(layers.some(item => item.id === 'month-longest'), false);
    const marks = layers.filter(item => item.monthDay && ['route', 'day-dot'].includes(item.kind));
    const labels = layers.filter(item => item.id.endsWith('-label'));
    assert.equal(marks.length, records.length);
    assert.equal(labels.length, records.length);
    assert.ok(marks.every((mark, i) => monthMarkBounds(mark)[0].bottom < labels[i].y));
    assert.ok(labels.every((label, i) => !i || label.x > labels[i - 1].x));
    assert.ok(labels.some(item => item.text === '11.09 · 5.4 km'));
    assert.equal(marks.at(-1).arrival.color, ACCENT);
    assert.equal(layers.find(item => item.id === 'distance').value, (monthSummary.meters / 1000).toFixed(1));
    if (records.length === 3) {
      assert.equal(marks[0].kind, 'day-dot');
      assert.equal(marks[0].radius * 2, 66);
      assert.equal(labels[0].text, '11.04 · 7.6 km');
    }
  }
  const excluded = template.make({ monthSummary: summaryOf(monthSample('가입전제외'), { includePast: false }) }, story);
  assert.equal(excluded.layers.filter(item => item.kind === 'route').length, 3);
  assert.equal(excluded.layers.some(item => item.calendar || item.monthDay === 2), false);
});

test('세 비율에서 6줄 달력이 판 안에 들어가고 큰 글은 읽는 구역에 놓인다', () => {
  const six = summaryOf(monthSample('6줄'));
  const many = summaryOf(monthSample('많이'));
  assert.equal(six.rows, 6);
  assert.equal(six.days.at(-1).row, 5);
  assert.ok(many.count >= 22);
  assert.equal(many.days.filter(day => day.meters === 42200).length, 1);
  for (const size of [story, [1080, 1350], [1080, 1080]]) {
    const safe = safeArea(size);
    for (const template of MONTH_TEMPLATES) {
      const { layers } = template.make({ monthSummary: six }, size);
      for (const { cell } of layers.filter(layer => layer.cell)) {
        assert.ok(cell.x >= safe.left && cell.x + cell.w <= safe.right + .01);
        assert.ok(cell.y >= safe.top && cell.y + cell.h <= safe.h * .8);
      }
      for (const box of layers.filter(layer => !layer.calendar && layer.id !== 'month-longest').flatMap(photoTextBounds)) {
        assert.ok(box.top >= safe.top && box.bottom <= safe.bottom);
      }
    }
  }
});

test('도장은 두 글줄을 안쪽 테의 80% 폭 안에 맞추고, 기울기와 잉크를 재현한다', () => {
  const template = MONTH_TEMPLATES.find(item => item.letter === 'A');
  const stamps = (sample, size) => template.make({ monthSummary: summaryOf(monthSample(sample)) }, size)
    .layers.filter(layer => layer.kind === 'ink-stamp');
  const draw = stamp => {
    const operations = [];
    const noop = () => {};
    const ctx = {
      globalAlpha: 1, save: noop, restore: noop, scale: noop, translate: noop, clearRect: noop,
      beginPath: noop, moveTo: noop, fill: noop,
      rotate(angle) { operations.push(angle); },
      arc(...args) { operations.push(args); },
      stroke() { operations.push(this.lineWidth, this.globalAlpha); },
      measureText(value) { return { width: value.length * parseFloat(this.font.split(' ')[1]) * .61 }; },
      fillText(value, x, y) { operations.push({ value, x, y, width: this.measureText(value).width }); },
    };
    renderDesign(ctx, { size: story, background: { kind: 'none' }, layers: [stamp] });
    return operations;
  };
  for (const size of [story, [1080, 1350], [1080, 1080]]) {
    const many = stamps('많이', size);
    assert.equal(new Set(many.map(stamp => stamp.rotation)).size, many.length);
    assert.ok(many.every(stamp => Math.abs(stamp.rotation) <= 10 * Math.PI / 180));
    assert.deepEqual(many, stamps('많이', size));
    for (const [sample, value] of [['많이', '42.2'], ['많이', '10.4'], ['보통', '21.1']]) {
      const stamp = stamps(sample, size).find(item => item.value === value);
      assert.ok(stamp, value);
      const drawing = draw(stamp);
      assert.deepEqual(draw({ ...stamp }), drawing);
      assert.equal(drawing[0], stamp.rotation);
      const [number, unit] = drawing.slice(-2);
      assert.equal(number.value, value);
      assert.ok(number.width <= 2 * stamp.innerRadius * .8);
      assert.ok(unit.width <= 2 * stamp.innerRadius * .8);
      assert.equal(unit.value, stamp.caption);
      assert.ok(unit.y > number.y && unit.x === number.x);
    }
  }
  const monthSummary = summaryOf(monthSample('보통'));
  const rim = template.make({ monthSummary, monthStampRim: true }, story)
    .layers.find(item => item.id === 'month-day-3-mark');
  const curved = draw(rim);
  const lines = curved.filter(item => item && typeof item.value === 'string').map(item => item.value);
  assert.deepEqual(lines.slice(0, 2), ['3.1', 'km']);
  assert.equal(lines.slice(2).join(''), 'RUNEE · 2025.11.03');
  assert.ok(curved.filter(item => typeof item === 'number' && item < 0).length > 1);
  const past = stamps('가입전포함', story).find(item => item.monthDay === 2);
  const rings = stamp => draw(stamp).filter(item => Array.isArray(item) && item[0] === 0 && item[1] === 0);
  assert.equal(rings(past).length, 52);
  assert.equal(rings(rim).length, 104);
});

test('한 달 러너는 지지발을 읽는 구역에 두고 달린 날 표시를 피한다', t => {
  const previousCanvas = globalThis.OffscreenCanvas;
  t.after(() => { globalThis.OffscreenCanvas = previousCanvas; });
  globalThis.OffscreenCanvas = class {
    getContext() {
      return { drawImage() {}, getImageData: (_x, _y, w, h) => ({ data: new Uint8Array(w * h * 4).fill(255) }) };
    }
  };
  // 실험실 러너 그림의 투명 여백을 뺀 크기다.
  const character = { run: { width: 488, height: 890 } };
  for (const sample of ['보통', '많이', '적게', '6줄']) {
    const monthSummary = summaryOf(monthSample(sample));
    for (const template of MONTH_TEMPLATES) {
      const layers = template.make({ monthSummary, character }, story).layers;
      const figure = layers.find(item => item.kind === 'character');
      assert.ok(figure, `${template.letter} · ${sample}`);
      const { left, right, top, bottom } = runnerBox(figure);
      const label = `${template.letter} · ${sample}`;
      assert.ok(figure.y <= 1920 * .8 && bottom <= 1920 * .8 && left >= 0 && right <= 1080, label);
      if (['A', 'E'].includes(template.letter)) {
        assert.ok(left >= 1080 * .07 - .01 && right <= 1080 * .93 + .01, label);
      }
      assert.equal(figure.align, 'foot');
      assert.equal(figure.footShadow, true);
      const marks = layers.filter(item => item.monthDay && !item.cell);
      const covered = marks.filter(mark => monthMarkBounds(mark).some(box => left < box.right && right > box.left
        && top < box.bottom && bottom > box.top));
      if (sample !== '많이' || ['C', 'D', 'E'].includes(template.letter)) assert.deepEqual(covered.map(mark => mark.id), [], label);
      assert.ok(covered.every(mark => mark.monthDay !== Number(monthSummary.currentDay.slice(-2))), label);
      if (template.letter === 'E') {
        assert.ok(figure.height <= 1920 * .28, label);
        if (monthSummary.count > 3) {
          const details = layers.find(item => item.id === 'month-longest');
          const [box] = photoTextBounds(details);
          const bottomOfCalendar = Math.max(...layers.filter(item => item.cell).map(({ cell }) => cell.y + cell.h));
          assert.ok(Math.abs(details.y - bottomOfCalendar - story[1] * .025) < .01, label);
          assert.ok(bottomOfCalendar <= story[1] * .64 + .01, label);
          assert.equal(details.align, sample === '6줄' ? 'left' : 'right', label);
          assert.equal(details.x, story[0] * (details.align === 'left' ? .07 : .93), label);
          assert.ok(box.right <= left || box.left >= right || box.bottom <= top || box.top >= bottom, label);
        }
      }
      const mayShrink = ['A', 'B'].includes(template.letter) && ['많이', '6줄'].includes(sample);
      assert.ok(figure.height + .01 >= 1920 * (mayShrink ? .245 * .60 : template.letter === 'D' ? .26 : .24), label);
      assert.ok(figure.height <= 1920 * .30, label);
      if (template.letter !== 'B') continue;
      const cells = layers.filter(item => item.cell).map(item => item.cell);
      assert.ok(cells[0].y > 1920 * .338);
      assert.ok(Math.min(...cells.map(cell => cell.x)) >= 1080 * .07);
      assert.ok(Math.max(...cells.map(cell => cell.x + cell.w)) <= 1080 * .93 + .01);
      assert.ok(Math.max(...cells.map(cell => cell.y + cell.h)) >= 1920 * .79);
    }
  }
  const ink = MONTH_TEMPLATES.find(item => item.letter === 'A');
  for (const size of [story, [1080, 1350], [1080, 1080]]) {
    const safe = safeArea(size);
    for (const sample of ['보통', '많이', '적게', '1번', '6줄', '가입전포함', '가입전제외']) {
      const monthSummary = summaryOf(monthSample(sample), { includePast: sample !== '가입전제외' });
      const data = buildShareData({ template: 'month', monthSummary, character: { img: character.run } });
      const app = shareDesign(data, size);
      assert.deepEqual(app, ink.make(data, size));
      const { layers } = app;
      const figure = layers.find(item => item.kind === 'character');
      assert.ok(figure, `${sample} · ${size}`);
      const runner = runnerBox(figure);
      assert.ok(runner.left >= safe.left - .01 && runner.right <= safe.right + .01);
      assert.ok(figure.y <= safe.h * .80 && runner.bottom <= safe.h * .80);
      const marks = layers.filter(item => item.kind === 'ink-stamp');
      for (const mark of marks) {
        const [box] = monthMarkBounds(mark);
        assert.ok(box.left >= safe.left - .01 && box.right <= safe.right + .01);
        assert.ok(box.top >= safe.top && box.bottom <= safe.h * .8);
        const overlaps = box.left < runner.right && box.right > runner.left
          && box.top < runner.bottom && box.bottom > runner.top;
        if (sample !== '많이' || mark.color === ACCENT) assert.equal(overlaps, false, `${sample} · ${size} · ${mark.id}`);
      }
    }
  }
});

test('실험실 시안 다섯 안과 둘레글 견본을 유지하고 앱의 한 달은 날짜 글을 쓴다', () => {
  const monthSummary = summaryOf(monthSample('보통'));
  assert.ok(TEMPLATES.some(item => item.id === 'month'));
  const app = shareDesign(buildShareData({ template: 'month', monthSummary, monthStampRim: true }), story);
  assert.ok(app.layers.filter(layer => layer.kind === 'ink-stamp').every(layer => !layer.rim && layer.caption.startsWith('km · ')));
  for (const template of MONTH_TEMPLATES) {
    assert.equal(TEMPLATES.some(item => item.id === template.id), false);
    assert.equal(SHARE_PANELS.includes(template.id), false);
    for (const [sticker, color] of [['white', PAPER_TEXT], ['ink', INK]]) {
      const design = template.make({ monthSummary, sticker }, story);
      assert.equal(design.background.kind, 'none');
      const title = design.layers.find(layer => layer.id === 'month-title');
      assert.equal(title.color, color);
      assert.equal(Boolean(title.shadow), sticker === 'white');
      if (template.letter === 'E') {
        const mark = design.layers.find(layer => layer.kind === 'route');
        assert.equal(Boolean(mark.shadow), sticker === 'white');
        assert.equal(mark.arrival.shadow, false);
      }
    }
  }
  const monthJobs = jobs().filter(job => job.file.startsWith('한달/'));
  assert.deepEqual(MONTH_TEMPLATES.map(item => item.letter), ['A', 'B', 'C', 'D', 'E']);
  assert.equal(monthJobs.length, 48);
  assert.equal(new Set(monthJobs.map(job => job.file)).size, 48);
  const inkJobs = monthJobs.filter(job => job.file.startsWith('한달/A-'));
  assert.deepEqual(inkJobs.map(job => job.file), [
    '한달/A-밝은-보통.png', '한달/A-어두운-보통.png', '한달/A-스티커-흰.png', '한달/A-스티커-먹.png',
    '한달/A-밝은-많이.png', '한달/A-밝은-적게.png', '한달/A-밝은-6줄.png',
    '한달/A-밝은-가입전포함.png', '한달/A-밝은-가입전제외.png', '한달/A-밝은-1번.png',
    '한달/A-밝은-4x5.png', '한달/A-밝은-1x1.png', '한달/A-밝은-보통-둘레글.png',
  ]);
  assert.equal(inkJobs.find(job => job.file.endsWith('4x5.png')).args[2], 'feed');
  assert.equal(inkJobs.find(job => job.file.endsWith('1x1.png')).args[2], 'square');
  assert.equal(inkJobs.find(job => job.file.endsWith('둘레글.png')).args.at(-1).monthStampRim, true);
  assert.deepEqual(monthJobs.find(job => job.file.endsWith('견줌판-잉크도장.png')).args, ['month-ink']);
  assert.deepEqual(monthJobs.filter(job => job.file.startsWith('한달/E-')).map(job => job.file), [
    '한달/E-밝은-보통.png', '한달/E-어두운-보통.png', '한달/E-스티커-흰.png', '한달/E-스티커-먹.png',
    '한달/E-어두운-많이.png', '한달/E-어두운-적게.png', '한달/E-어두운-6줄.png',
    '한달/E-어두운-가입전포함.png', '한달/E-어두운-가입전제외.png', '한달/E-어두운-보통-거리글.png',
  ]);
  assert.equal(monthJobs.find(job => job.file.endsWith('보통-거리글.png')).args.at(-1).monthDistanceLabels, true);
  assert.ok(monthJobs.some(job => job.method === 'board' && job.args[0] === 'month'));
});
