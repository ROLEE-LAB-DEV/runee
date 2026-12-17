// 출시 준비 묶음 (2026-11-24, 사업/출시-앱점검표.md 6장): 출시 빌드 표시, 링크·연락처 자리, 지도 문구·스위치, 자동 백업 끄기, 심사자용 견본.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { RELEASE } from '../release-flag.js';
import { LEGAL, PAID_SHOP_OPEN, moneyFree } from '../release.js';
import { SAMPLE_FRIEND_CODE, addSampleFriend } from '../review-sample.js';
import { parseCode } from '../runner-code.js';
import { read as readFriends } from '../friends.js';
import { release as REL } from '../../copy/release.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const ROOT = join(APP, '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');
const memory = () => { const data = new Map(); return { get: (k, f = null) => (data.has(k) ? structuredClone(data.get(k)) : f), set: (k, v) => (v === undefined ? data.delete(k) : data.set(k, structuredClone(v))), has: k => data.has(k) }; };

test('현재 모든 빌드에서 원화 안내를 감추고 한 곳에서 표시를 다시 켤 수 있다', () => {
  assert.equal(RELEASE, false);
  assert.equal(PAID_SHOP_OPEN, false);
  assert.equal(moneyFree('땀방울 400 또는 상점(6,600원)'), '땀방울 400');
  assert.equal(moneyFree('땀방울 400 또는 상점(6,600원)', false), '땀방울 400 또는 상점(6,600원)');
  assert.equal(moneyFree('땀방울 400 또는 상점(6,600원)', true), '땀방울 400');
  assert.equal(moneyFree('땀방울 400 또는 상점(4,400원)', true), '땀방울 400');
  assert.equal(moneyFree('한 번에 5km 이상 달림', true), '한 번에 5km 이상 달림');
  assert.equal(moneyFree(undefined, true), '');
  const shop = read('app/screens/shop.js');
  assert.ok(shop.includes('PAID_SHOP_OPEN && product.moneyPrice !== undefined'));
  assert.match(read('app/screens/outfit-cards.js'), /PAID_SHOP_OPEN && opts\.onSetTap/);
  assert.match(shop, /h\('summary', \{\}, '곧 열려요'\)/);
  assert.ok(read('app/screens/wardrobe.js').includes('moneyFree(item.how)'));
});

test('출시 빌드 스크립트: AAB·열쇠 서명·출시 표시 켜기·빌드 번호, 열쇠가 없으면 멈춘다, 열쇠는 git에 안 올라간다', () => {
  const script = read('mobile/scripts/build-release.mjs');
  for (const part of ['bundleRelease', 'keystore.properties', "release-flag.js'), 'export const RELEASE = true;", 'versionCode', 'process.exit(2)', 'jarsigner']) assert.ok(script.includes(part), part);
  assert.ok(existsSync(join(ROOT, 'mobile/scripts/make-app-signing-key.mjs')));
  const gradle = read('mobile/android/app/build.gradle');
  assert.ok(gradle.includes('signingConfigs') && gradle.includes('keystore-release/keystore.properties') && gradle.includes('signingConfig signingConfigs.release'));
  const ignore = read('.gitignore');
  assert.ok(ignore.includes('mobile/keystore-release/') && ignore.includes('keystore.properties'));
  assert.match(read('mobile/package.json'), /"build:release": "node scripts\/build-release.mjs"/);
  assert.match(read('mobile/앱ID-바꾸기.md'), /namespace/);
  assert.ok(read("mobile/package.json").includes("\"make:signing-key\": \"node scripts/make-app-signing-key.mjs\""));
  assert.ok(script.includes('adi-registration.properties') && script.includes('store-files'));   // 원스토어 개발자 인증 파일 자리
  assert.ok(ignore.includes('adi-registration.properties'));
  const guide = read('mobile/서명-열쇠-가.md');
  assert.ok(guide.includes('pepk') && guide.includes('keystore-release') && guide.includes('두 곳'));
});

test('자동 백업은 꺼져 있다(allowBackup=false)', () => {
  const manifest = read('mobile/android/app/src/main/AndroidManifest.xml');
  assert.ok(manifest.includes('android:allowBackup="false"') && !manifest.includes('android:allowBackup="true"'));
});

test('처리방침·약관 주소와 문의 메일이 채워져 있고(2026-12-04 게시), 설정에서 열린다', () => {
  const docUrl = /^https:\/\/docs\.google\.com\/document\/d\/e\/[\w-]+\/pub$/;
  assert.match(LEGAL.privacyUrl, docUrl);
  assert.match(LEGAL.termsUrl, docUrl);
  assert.notEqual(LEGAL.privacyUrl, LEGAL.termsUrl);
  assert.match(LEGAL.contactEmail, /^[^@\s]+@[^@\s]+\.[a-z]+$/);
  const settings = read('app/screens/settings.js');
  assert.ok(settings.includes('legalSection()') && settings.includes('REL.privacy') && settings.includes('REL.terms') && settings.includes('REL.contact'));
  assert.ok(settings.includes("'mailto:' + url"));
  assert.ok(read('app/screens/onboarding.js').includes('REL.healthPolicy'));
  assert.match(read('mobile/scripts/apply-permission-copy.mjs'), /policyUrl\(\)/);
});

test('지도 문구는 실제 받는 곳(공개 지도 자료 서버, 해외)으로 말하고, 지도 받기를 끄는 스위치가 있다', () => {
  assert.ok(REL.mapConsent.includes('공개 지도 자료 서버') && REL.mapConsent.includes('해외'));
  assert.ok(!/오픈스트리트맵에 보내요/.test(REL.mapConsent + REL.mapData));
  assert.ok(read('app/run/index.js').includes("mapPolicy(ctx.store.get('settings')"));   // 2026-11-29: 받기 정책(자동·누를 때만·끄기)
  assert.ok(read('app/screens/settings.js').includes('mapSetting()') && REL.mapChoices.off === '끄기');
  // 출처 표시는 지도마다(2026-11-29): 지도에 적힌 출처, 없으면 OSM 문구. 세 곳(오늘의 훈련·지도 그림·인증 카드) 모두 creditOf를 쓴다
  assert.ok(read('app/run/lib/mapdraw.js').includes('© OpenStreetMap contributors') && read('app/run/index.js').includes('creditOf(map)'));
  assert.ok(read('app/run/lib/card.js').includes('creditOf(spec.map)'));
});

test('설정은 창고 주소가 있을 때만 지도 자료 받기 칸을 만든다', () => {
  const settings = read('app/screens/settings.js');
  assert.match(settings, /mapDownloadsOn\(\)\s*\?\s*mapSetting\(\)\s*:\s*null/);
  assert.ok(settings.includes('REL.mapData'));
  // 2026-12-18: 지역 지도 받기가 켜져 있으므로 "앱에 넣어 둔 지도만"이라고 말하지 않는다
  assert.ok(REL.mapData.includes('지역 이름') && REL.mapData.includes('보내지 않아요'));
  assert.ok(!/넣어 둔 지도만/.test(REL.mapData + REL.mapSwitchHint.join(' ')));
});

test('자료 지우기 안내: 폰 앱이면 "이 폰", 브라우저면 "이 브라우저"', () => {
  assert.match(REL.erasePhone, /이 폰/); assert.match(REL.eraseWeb, /이 브라우저/);
  assert.match(REL.erasePhoneConfirm, /이 폰/);
  const settings = read('app/screens/settings.js');
  assert.ok(!/section\('자료 지우기', sub\('이 브라우저/.test(settings));
  assert.ok(settings.includes('native.isNative() ? REL.erasePhone'));
});

test('심사자용 견본: 견본 러너 코드가 읽히고 친선전 상대로 한 번만 들어가며, 설정에서 빌드 번호를 7번 누르면 열린다', () => {
  const parsed = parseCode(SAMPLE_FRIEND_CODE);
  assert.ok(parsed.ok); assert.equal(parsed.data.name, '견본러너'); assert.equal(parsed.data.kind, 'd');
  const store = memory();
  assert.equal(addSampleFriend(store), 'added');
  assert.equal(addSampleFriend(store), 'exists');
  assert.equal(readFriends(store).list.length, 1);
  const settings = read('app/screens/settings.js');
  assert.ok(settings.includes('buildTaps === 7') && settings.includes('reviewHolder') && settings.includes('REL.reviewRuns') && settings.includes('REL.reviewFriend'));
});

test('안드로이드 시험하기 문서의 APK 크기는 낡은 값("약 47MB")이 아니다', () => {
  assert.ok(!read('app/안드로이드-시험하기.md').includes('약 47MB'));
});

test('게임 접속 화면의 등급 표시 자리: 값이 비어 있으면 숨기고, 채우면 이름·번호·날짜를 한 줄로 보인다', async () => {
  const { RATING, ratingText } = await import('../release.js');
  assert.deepEqual(RATING, { label: '', number: '', date: '' });
  assert.equal(ratingText(), '');
  assert.equal(ratingText({ label: '12세이용가' }), '12세이용가');
  assert.equal(ratingText({ label: '12세이용가', number: 'CC-OO-123456', date: '2026.12.01' }), '12세이용가 · 등급분류번호 CC-OO-123456 · 2026.12.01');
  assert.ok(read('app/screens/home.js').includes('ratingText()') && read('app/screens/onboarding.js').includes('ratingText()'));
});

test('위치와 건강 권한 안내에서 처리방침을 열 수 있고, 연결이 없을 때도 권한을 선택할 수 있다', async t => {
  const { ensure } = await import('../permissions.js');
  const saved = ['document', 'MutationObserver', 'Capacitor', 'navigator'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  t.after(() => {
    for (const [key, desc] of saved) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  });
  globalThis.document = { getElementById: () => ({}) };
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android' };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
  let dialog, message;
  const store = memory();
  const ctx = { store, toast: text => { message = text; }, ui: {
    h: (tag, props, text) => ({ tag, props, text }), sheet: options => { dialog = options; },
  } };
  store.set('settings', { permissionsAsked: { health: 'granted' } });
  assert.equal(await ensure(ctx, 'health'), false, '나이 확인이 빠진 백업은 이전 권한만으로 통과하지 않는다');
  store.set('profile', { birthDate: '1990-01-01' });
  store.set('settings', {});
  for (const key of ['route', 'health']) {
    message = null;
    const result = ensure(ctx, key);
    const link = dialog.body.find(el => el.tag === 'button' && el.text === REL.privacy);
    link.props.onclick();
    assert.equal(message, REL.docOffline);
    const lines = dialog.body.map(el => el.text).join(' ');
    assert.match(lines, key === 'route' ? /알림을 거부해도 기록/ : /30일 넘은 기록은 선택/);
    dialog.actions.find(a => a.label === '나중에').onclick();
    assert.equal(await result, false);
    assert.deepEqual(store.get('settings'), {});
  }
});
