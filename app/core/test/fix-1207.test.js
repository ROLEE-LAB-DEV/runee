// 2026-12-07 내부 테스트 점검에서 나온 고침의 계산 부분(화면 없이 확인할 수 있는 것)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gainsLine } from '../growth-batch.js';
import { recordTimeText } from '../kst.js';
import { DOC_LAYOUT_WIDTH, docScale, embedUrl } from '../legal-view.js';
import { notificationStatus } from '../native-track.js';
import { LEGAL } from '../release.js';
import { release as REL } from '../../copy/release.js';
import { track as TRACK } from '../../copy/track.js';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const STATS = { cardio: { name: '심폐' }, tempo: { name: '템포' }, endurance: { name: '지구력' } };

test('처리방침·약관은 앱 안 창에서 열고 문서 주소 뒤에 embedded=true를 붙이며 문의 메일은 메일 앱으로 연다', () => {
  assert.equal(embedUrl(LEGAL.privacyUrl), LEGAL.privacyUrl + '?embedded=true');
  assert.equal(embedUrl('https://x.test/a?b=1'), 'https://x.test/a?b=1&embedded=true');
  assert.equal(embedUrl(''), '');
  assert.equal(docScale(328), 328 / DOC_LAYOUT_WIDTH);
  assert.equal(docScale(DOC_LAYOUT_WIDTH + 100), 1, '넓은 화면에서는 줄이지 않는다');
  assert.equal(docScale(0), 1);
  assert.ok(REL.docClose && REL.docOutside);
  const settings = read('screens/settings.js');
  const onboarding = read('screens/onboarding.js');
  assert.match(settings, /openLegalDoc\(label, url, toast\)/);
  assert.match(settings, /openLink\('mailto:' \+ url\)/);
  assert.match(onboarding, /openLegalDoc\(REL\.privacy, LEGAL\.privacyUrl/);
  assert.doesNotMatch(onboarding, /openLink/);
});

test('처음 설정 헬스 커넥트 단계는 처리방침을 글자 링크로 두고 큰 주황 단추는 한 번에 하나만 둔다', () => {
  const onboarding = read('screens/onboarding.js');
  assert.match(onboarding, /class: 'rn-textlink'/);
  assert.match(onboarding, /nextBtn\.classList\.toggle\('rn-btn--primary', connected \|\| !readBtn\)/);
  assert.match(onboarding, /readBtn\.classList\.toggle\('rn-btn--primary', !connected\)/);
  assert.match(read('core/health-ui.js'), /go\.dataset\.role = 'health-go'/);
});

test('기록 시각은 기록에 적힌 시간대로 오전·오후 12시간 표기로 쓴다', () => {
  assert.equal(recordTimeText({ startedAt: '2026-12-07T19:32:00+09:00' }), '오후 7:32');
  assert.equal(recordTimeText({ startedAt: '2026-12-07T00:05:00+09:00' }), '오전 12:05');
  assert.equal(recordTimeText({ startedAt: '2026-12-07T12:00:00+09:00' }), '오후 12:00');
  assert.equal(recordTimeText({ startedAt: '2026-12-07T07:09:00Z', utcOffsetMinutes: 480 }), '오후 3:09', '기록의 시간대 우선');
  assert.equal(recordTimeText({ startedAt: '없음' }), '');
});

test('오른 능력치 한 줄은 반영 직후 목록과 같은 모양이고 오른 게 없으면 빈 글이다', () => {
  assert.equal(gainsLine({ cardio: 1.24, tempo: 0, endurance: 0.4, speed: 3 }, STATS), '심폐 +1.2 · 지구력 +0.4');
  assert.equal(gainsLine({ cardio: 0 }, STATS), '');
  assert.equal(gainsLine(undefined, STATS), '');
});

test('알림 허용 여부는 안드로이드 폰 앱에서만 읽고 못 읽으면 null이다', async () => {
  const phone = (platform, plugin) => ({ Capacitor: { isNativePlatform: () => platform !== 'web', getPlatform: () => platform, registerPlugin: () => plugin } });
  assert.equal(await notificationStatus(phone('android', { notificationStatus: async () => ({ enabled: true }) })), true);
  assert.equal(await notificationStatus(phone('android', { notificationStatus: async () => ({ enabled: false }) })), false);
  assert.equal(await notificationStatus(phone('android', { notificationStatus: async () => { throw new Error('없음'); } })), null);
  assert.equal(await notificationStatus(phone('android', { notificationStatus: async () => ({}) })), null);
  assert.equal(await notificationStatus(phone('ios', { notificationStatus: async () => ({ enabled: true }) })), null, '아이폰은 읽지 않는다');
  assert.equal(await notificationStatus(phone('web', {})), null, '브라우저는 읽지 않는다');
  const plugin = read('../mobile/android/app/src/main/java/app/runee/game/RuneeTrackPlugin.java');
  assert.match(plugin, /public void notificationStatus\(PluginCall call\)[\s\S]*?areNotificationsEnabled\(\)/);
  assert.match(plugin, /import androidx\.core\.app\.NotificationManagerCompat;/);
});

test('설정 권한 안내는 폰 앱에서 "폰 앱에서 쓸 수 있어요"를 붙이지 않고 허용 말투를 한 가지로 쓴다', () => {
  const copy = read('copy/permission-text.js');
  assert.doesNotMatch(copy, /heartRate: \[[^\]]*폰 앱에서 쓸 수 있어요/);
  assert.match(copy, /webSoon: '폰 앱에서 쓸 수 있어요'/);
  const settings = read('screens/settings.js');
  assert.match(settings, /granted: '허용했어요', denied: '허용하지 않았어요'/);
  assert.doesNotMatch(settings, /허락/);
  assert.doesNotMatch(settings, /ui\.soon\('폰 앱에서 쓸 수 있어요'\)/);
  assert.match(settings, /if \(!phoneApp\) return ui\.soon\(PERMISSION_COPY\.webSoon\)/);
  assert.match(settings, /notificationStatus\(\)\.then/);
  assert.match(settings, /storeAnswer\(s\.heartRate\)/);
});

test('기록 알림의 작은 아이콘은 앱 아이콘 모양의 흰색 그림이고 알림 만들 때 쓴다', () => {
  const res = '../mobile/android/app/src/main/';
  const icon = read(res + 'res/drawable/ic_stat_runee.xml');
  assert.doesNotMatch(icon.replace(/<!--[\s\S]*?-->/g, ''), /--/, 'XML 주석 밖에 --가 없다');
  assert.match(icon, /<vector [\s\S]*android:width="24dp"[\s\S]*android:height="24dp"/);
  assert.equal([...icon.matchAll(/(?:strokeColor|fillColor)="(#[0-9A-Fa-f]+)"/g)].map(m => m[1].toUpperCase()).join(), '#FFFFFFFF,#FFFFFFFF', '모양만 쓰므로 흰색 한 가지');
  assert.match(icon, /M40,75 V55 c0,-9 7,-16 16,-16 h9/, '앱 아이콘(길 r)과 같은 획');
  const service = read(res + 'java/app/runee/game/RuneeTrackService.java');
  assert.match(service, /\.setSmallIcon\(R\.drawable\.ic_stat_runee\)/);
  assert.doesNotMatch(service, /setSmallIcon\(getApplicationInfo\(\)\.icon\)/);
});

test('달리기 탭 제목 문구와 저장 창 단추 순서는 점검 결과를 따른다', () => {
  assert.equal(TRACK.trainingToday, '오늘의 훈련');
  assert.equal(TRACK.trainingOn(11, 29), '11월 29일의 훈련');
  const run = read('run/index.js');
  assert.match(run, /button\(TRACK\.shortSave, \(\) => save\(run, notices, \{ fromTrack: trackId \}\), 'primary'\)/);
  assert.doesNotMatch(run, /TRACK\.shortDiscard, async[\s\S]{0,400}'primary'\);/);
});
