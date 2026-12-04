// 달리기 진입과 경로 없는 워치 인증 (2026-11-24, 기록 방 필수 5) + 보존·복구 화면 연결(필수 1)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { track as TRACK } from '../../copy/track.js';

const read = f => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8');
const index = read('../index.js');

test('달리기 탭: 시작·워치 가져오기 아래의 더 보기에 견본과 파일을 둔다', () => {
  const layout = index.slice(index.indexOf("const samplePicker = card("), index.indexOf('function routePrivacyMessage('));
  const more = layout.slice(layout.indexOf("h('details'"), layout.indexOf('const startControls'));
  assert.ok(more.includes('TRACK.moreTitle') && more.includes('TRACK.moreHint'));
  assert.ok(more.includes('samplePicker,') && more.includes('TRACK.fileTitle'));
  assert.match(TRACK.fileTitle, /GPX·CSV/);
  assert.match(layout, /j4-run-secondary' \}, watch, more\)/);
  assert.match(layout, /card\(\.\.\.startControls, hint\), status, watch, more\);/);
  assert.ok(TRACK.moreHint.includes('견본') && TRACK.moreHint.includes('GPX'));
});

test('경로가 없는 기록 문구는 추측하지 않는다("이 기록에는 경로가 없어요")', () => {
  assert.equal(TRACK.noRoute, '이 기록에는 경로가 없어요.');
  assert.ok(index.includes('const noRoute = TRACK.noRoute;'));
  assert.ok(!/실내 달리기/.test(index));
});

test('기록 화면의 일시 정지와 종료가 마지막 점을 가져온 뒤 기록기를 멈춘다', () => {
  const stop = index.slice(index.indexOf('async function stop()'), index.indexOf('  const recovery ='));
  assert.match(stop, /await recorder\.flush\(\);[\s\S]*?recorder\.stop\(\)/);
  assert.match(stop, /mountLiveScreen\(ctx, signal, liveRun, \{[\s\S]*?await recorder\.flush\(\); recorder\.pause\(\);/);
  assert.doesNotMatch(index, /stopArmed|stopAsk/);
});

test('폰 앱은 화면이 꺼져도 멈추지 않고, 화면을 옮겨도 기록이 이어진다', () => {
  assert.match(read('../lib/live-screen.js'), /if \(!native && document\.hidden && state\.status === 'recording'\)/);
  assert.ok(index.includes("if (!['recording', 'paused'].includes(recorder.state.status) && !savable) { recorder.stop({ check: false });"));
  assert.ok(index.includes('sharedRecorder ??= createRecorder('));
});

test('남은 달리기: 이어 달리기 / 저장 / 버리기, 저장을 마친 뒤에만 점 파일을 지운다, 배터리 안내는 처음 한 번', () => {
  for (const part of ['checkRecovery()', 'recorder.restore(args)', 'TRACK.recoverContinue', 'TRACK.recoverSave', 'TRACK.recoverDiscard', 'if (opts.fromTrack) void discardTrack(', 'batteryAsked', 'void batteryOnce()']) assert.ok(index.includes(part), part);
  const saveAt = index.indexOf('function save(run');
  assert.ok(index.indexOf('if (result.error)', saveAt) < index.indexOf('if (opts.fromTrack) void discardTrack(', saveAt));   // 저장 실패면 지우지 않는다
  assert.ok(index.includes('geo.openBatterySettings()') && !index.includes('REQUEST_IGNORE'));   // 설정 화면만 열고 강제로 요청하지 않는다
  assert.equal(TRACK.batteryHow('xiaomi').includes('제한 없음'), true);
});
