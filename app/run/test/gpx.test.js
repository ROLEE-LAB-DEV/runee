import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseGpx, parseCsv, parseRouteFile, readRouteFile } from '../lib/gpx.js';
import { prepareRoute } from '../lib/geo.js';

async function sample(file) {
  const text = await readFile(new URL(`../samples/${file}`, import.meta.url), 'utf8');
  const parsed = parseRouteFile(file, text);
  assert.equal(parsed.ok, true, parsed.message);
  return prepareRoute(parsed.points);
}

test('견본 3개 거리와 도심 GPX·CSV의 일치', async () => {
  const [riverside, park, downtown, csv] = await Promise.all(
    ['강변왕복-5km.gpx', '공원순환-3km.gpx', '도심-10km.gpx', '도심-10km.csv'].map(sample));
  for (const [route, expected] of [[riverside, 5010], [park, 3020], [downtown, 10090]]) {
    assert.ok(Math.abs(route.totalM - expected) < 25, String(route.totalM));
  }
  assert.deepEqual(csv, downtown);
});

test('이름, 높이, 시간대 없는 시각, 구간 사이 거리 제외', () => {
  const xml = `<g:gpx><g:trk><g:name>강 &amp; 길</g:name><g:trkseg>
    <g:trkpt lon='127' lat='37'><g:ele>32.5</g:ele><g:time>2026-11-18T08:00:00</g:time></g:trkpt>
    <g:trkpt lat="37.001" lon="127"><g:time>2026-11-18T08:01:00Z</g:time></g:trkpt>
    </g:trkseg><g:trkseg><g:trkpt lat="38" lon="127"><g:time>2026-11-18T08:02:00Z</g:time></g:trkpt>
    <g:trkpt lat="38.001" lon="127"><g:time>2026-11-18T08:03:00Z</g:time></g:trkpt>
    </g:trkseg></g:trk></g:gpx>`;
  const parsed = parseGpx(xml);
  assert.equal(parsed.name ?? parsed.title, '강 & 길');
  assert.equal(parsed.points[0].ele, 32.5);
  assert.equal(parsed.points[0].t, Date.parse('2026-11-18T08:00:00Z') / 1000);
  assert.deepEqual(parsed.segBreaks, [2]);
  const route = prepareRoute(parsed.points);
  assert.equal(route.pts[1].d, route.pts[2].d);
  assert.equal(route.durationSec, 180);
});

test('rtept, CSV 머리글, 시간 없는 경로', () => {
  const parsed = parseGpx('<gpx><rte><rtept lat="37" lon="127"/><rtept lat="38" lon="127"/></rte></gpx>');
  assert.equal(parsed.points.length, 2);
  const csv = parseCsv('\uFEFF# 주석\n"위도","경도","초"\n37,127\n38,127,');
  const points = csv.points ?? csv;
  assert.deepEqual(points, parsed.points);
  assert.equal(prepareRoute(points).durationSec, null);
});

const unsupported = '아직 읽지 못하는 형식이에요. GPX로 내보내 주세요.';

test('GPX는 정해진 트랙과 경로의 점만 읽고 metadata와 extensions의 점은 무시한다', () => {
  const fake = '<trk><trkseg><trkpt lat="10" lon="20"><time>잘못된 시간</time></trkpt></trkseg></trk>';
  const metadata = `<metadata><rtept lat="10" lon="20"/>${fake}</metadata>`;
  const xml = `<gpx>${metadata}<trk><trkseg>
    <trkpt lat="37" lon="127"/><extensions>${fake}</extensions><trkpt lat="37.001" lon="127"/>
    </trkseg></trk><rte><rtept lat="38" lon="127"/></rte></gpx>`;
  const parsed = parseGpx(xml);
  assert.deepEqual(parsed.points.map(({ lat }) => lat), [37, 37.001, 38]);
  assert.deepEqual(parsed.segBreaks, [2]);
  assert.deepEqual(parseRouteFile('run.gpx', `<gpx>${metadata}</gpx>`), {
    ok: false, message: '이 파일에서 달린 길을 찾지 못했어요. GPX 파일(.gpx)인지 확인해 주세요.',
  });
});

test('가져오기에서 읽기 전 파일 크기와 파싱 중 점 수를 확인하고 50km 초과 튐을 제외한다', async () => {
  const bytes = 5 * 1024 * 1024;
  for (const name of ['run.GPX', 'run.csv']) {
    const file = { name, size: bytes + 1, text: () => assert.fail('큰 파일을 열면 안 돼요') };
    assert.deepEqual(await readRouteFile(file), { ok: false, message: '파일이 너무 커요. 5MB 이하 파일만 읽을 수 있어요.' });
  }
  const csv = '37,127\n'.repeat(19_999) + '37.001,127\n';
  const open = await readRouteFile({ name: 'run.csv', size: bytes, text: async () => csv });
  assert.equal(open.points.length, 20_000);
  const track = count => '<gpx><rte>' + '<rtept lat="37" lon="127"/>'.repeat(count - 1) +
    '<rtept lat="37.001" lon="127"/></rte></gpx>';
  assert.equal(parseRouteFile('run.gpx', track(20_000)).points.length, 20_000);
  for (const [name, text] of [['run.csv', csv + '37,127\n'], ['run.gpx', track(20_001)]]) {
    assert.deepEqual(parseRouteFile(name, text), { ok: false, message: '기록된 위치가 너무 많아요. 더 짧은 기록으로 시도해 주세요.' });
  }
  const prepareCsv = text => prepareRoute(parseRouteFile('run.csv', text).points);
  const spike = prepareCsv('37,127\n38,127\n37.001,127');
  const longLeg = prepareCsv('37,127\n37.001,127\n38,127');
  for (const route of [spike, longLeg]) {
    assert.ok(route.totalM > 110 && route.totalM < 112, String(route.totalM));
  }
  assert.deepEqual(spike.pts.map(({ lat }) => lat), [37, 37.001]);
  assert.equal(longLeg.pts.at(-1).segBreak, true);
});
for (const [description, name, contents, message] of [
  ['KML', 'run.kml', '<kml/>', unsupported],
  ['FIT', 'run.fit', '', unsupported],
  ['GPX 내용 없음', 'run.gpx', '<gpx><trk/></gpx>', '이 파일에서 달린 길을 찾지 못했어요. GPX 파일(.gpx)인지 확인해 주세요.'],
  ['점 부족', 'run.csv', '37,127,0', '기록된 위치가 너무 적어요.'],
  ['좌표 뒤바뀜', 'run.csv', '127,37,0\n127,38,60', '위도와 경도가 바뀐 것 같아요.'],
  ['시간 역행', 'run.csv', '37,127,60\n38,127,0', '시간이 거꾸로 가는 곳이 있어요.'],
  ['좌표 숫자 오류', 'run.gpx', '<gpx><rte><rtept lat="x" lon="127"/><rtept lat="38" lon="127"/></rte></gpx>', /^위도와 경도를 (?:숫자로 )?읽을 수 없어요\./],
  ['시간 형식 오류', 'run.csv', '37,127,2026-02-30T08:00:00\n38,127,0', /^시간을 읽을 수 없어요\./],
]) {
  test(`잘못된 파일 안내 · ${description}`, () => {
    const result = parseRouteFile(name, contents);
    assert.equal(result.ok, false);
    if (typeof message === 'string') assert.equal(result.message, message);
    else assert.match(result.message, message);
  });
}


// ---- 개발 5차 마: 기록 읽기의 세 값 ----
import { runCadenceShare, RUN_CADENCE_SPM } from '../lib/gpx.js';
import * as engine from '../../../engine/index.js';
import { buildRun } from '../lib/geo.js';

function cadGpx(cads, { zone = '+09:00', type = '' } = {}) {
  const pts = cads.map((cad, i) => {
    const sec = String(i * 10).padStart(2, '0');
    const min = String(Math.floor(i / 6)).padStart(2, '0');
    const s = String((i * 10) % 60).padStart(2, '0');
    return `<trkpt lat="${37 + i * 0.0003}" lon="127"><time>2026-11-18T08:${min}:${s}${zone}</time>` +
      (cad == null ? '' : `<extensions><gpxtpx:TrackPointExtension><gpxtpx:cad>${cad}</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions>`) + '</trkpt>';
  }).join('');
  return `<gpx><trk>${type && `<type>${type}</type>`}<trkseg>${pts}</trkseg></trk></gpx>`;
}

test('발걸음 상수가 엔진과 같다', () => assert.equal(RUN_CADENCE_SPM, engine.RUN_CADENCE_SPM));

test('발걸음 몫: 문턱 이상인 시간의 몫', () => {
  const r = parseRouteFile('a.gpx', cadGpx([170, 170, 170, 170, 100, 100, 100, 100, 100, 100, 100]));
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.runCadenceShare - 0.4) < 1e-9, String(r.runCadenceShare));
});

test('한쪽 발만 세는 기기(값 절반)는 두 배로 본다, 느린 걸음은 그대로', () => {
  const pts = [{ cad: 85, t: 0 }, { cad: 85, t: 10 }, { cad: 85, t: 20 }];
  assert.equal(runCadenceShare(pts, 3), 1); // 빠르게 움직인 기록: 85 → 170
  assert.equal(runCadenceShare(pts, 1.2), 0); // 걷는 속도: 그대로 85
  assert.equal(runCadenceShare([{ cad: 170, t: 0 }, { cad: 170, t: 10 }, { cad: 170, t: 20 }], 3), 1);
});

test('값을 모르면 비워 둔다', () => {
  const r = parseRouteFile('a.gpx', cadGpx([null, null, null, null]));
  assert.equal('runCadenceShare' in r, false);
  assert.equal('activity' in r, false);
  const run = buildRun({ source: 'gpx', startedAt: '2026-11-18T08:00:00.000Z', points: r.points });
  assert.equal('runCadenceShare' in run, false);
  assert.equal('recordingMethod' in run, false);
  assert.equal('utcOffsetMinutes' in run, false);
});

test('시간대: 파일에 적힌 것만, Z는 모름', () => {
  assert.equal(parseRouteFile('a.gpx', cadGpx([1, 1, 1], { zone: '+09:00' })).utcOffsetMinutes, 540);
  assert.equal(parseRouteFile('a.gpx', cadGpx([1, 1, 1], { zone: '-05:30' })).utcOffsetMinutes, -330);
  assert.equal('utcOffsetMinutes' in parseRouteFile('a.gpx', cadGpx([1, 1, 1], { zone: 'Z' })), false);
  const run = buildRun({ source: 'sample', key: 's', startedAt: '2026-11-18T08:00:00+09:00', points: parseRouteFile('a.gpx', cadGpx([1, 1, 1])).points });
  assert.equal(run.utcOffsetMinutes, 540);
});

test('활동 종류: 러닝머신·기타, 모르는 이름은 비움', () => {
  assert.equal(parseRouteFile('a.gpx', cadGpx([1, 1, 1], { type: 'treadmill_running' })).activity, 'treadmill');
  assert.equal(parseRouteFile('a.gpx', cadGpx([1, 1, 1], { type: 'cycling' })).activity, 'other');
  assert.equal('activity' in parseRouteFile('a.gpx', cadGpx([1, 1, 1], { type: 'zumba' })), false);
});

test('엔진: 걸음 속도 발걸음 기록은 성장에 안 들어간다', () => {
  const r = parseRouteFile('a.gpx', cadGpx(Array(12).fill(100)));
  const run = buildRun({ source: 'gpx', startedAt: '2026-11-18T08:00:00+09:00', points: r.points, activity: 'run', runCadenceShare: r.runCadenceShare });
  assert.equal(run.runCadenceShare, 0);
});
