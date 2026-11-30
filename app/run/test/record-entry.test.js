// 달리기 진입과 경로 없는 워치 인증 (2026-11-24, 기록 방 필수 5) + 보존·복구 화면 연결(필수 1)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { track as TRACK } from '../../copy/track.js';

const read = f => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8');
const index = read('../index.js');

test('달리기 탭: "워치 기록 가져오기"와 "이 폰으로 기록하기"가 먼저, 견본·파일 가져오기는 "더 보기" 안에 있다', () => {
  const layout = index.slice(index.indexOf("const samplePicker = card("));
  const watch = layout.indexOf('TRACK.watchTitle'), phone = layout.indexOf('TRACK.phoneTitle'), more = layout.indexOf('TRACK.moreTitle');
  assert.ok(watch > 0 && phone > watch, '워치 → 폰 순서');
  assert.ok(layout.indexOf('<details') < 0 && layout.indexOf("h('details'") > 0);
  const detailsAt = layout.indexOf("h('details'");
  assert.ok(detailsAt < watch, 'details 정의가 있고');
  // 견본·파일은 details 안(정의)에 들어 있고, 화면에는 details가 맨 끝에 놓인다
  assert.ok(layout.includes("recovery, status,") && /\n    more\);\n\}/.test(layout));
  assert.ok(layout.includes("h('h3', { class: 'rn-item__title' }, 'GPX 파일 불러오기')") && layout.includes('samplePicker,'));
  assert.ok(TRACK.moreHint.includes('견본') && TRACK.moreHint.includes('GPX'));
});

test('경로가 없는 기록 문구는 추측하지 않는다("이 기록에는 경로가 없어요")', () => {
  assert.equal(TRACK.noRoute, '이 기록에는 경로가 없어요.');
  assert.ok(index.includes('const noRoute = TRACK.noRoute;'));
  assert.ok(!/실내 달리기/.test(index));
});

test('끝내기는 두 번 눌러야 하고(오터치 방지), 정지·종료 전에 마지막 점을 가져온다', () => {
  assert.ok(index.includes('TRACK.stopAsk') && index.includes('Date.now() - stopArmed > 3000'));
  assert.ok(index.includes('await recorder.flush();'));
  assert.equal(TRACK.stopAsk, '한 번 더 누르면 끝내요');
});

test('폰 앱은 화면이 꺼져도 멈추지 않고, 화면을 옮겨도 기록이 이어진다', () => {
  assert.ok(index.includes('if (geo?.background) return;'));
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
