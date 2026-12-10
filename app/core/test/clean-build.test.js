// 빌드 정리 스크립트 (개발 방, 2026-12-10, briefs/개발-몸꾸러미-뒷정리.md 4번): 지울 목록, 기본은 지우지 않기, 목록 밖은 지우지 않기.
// 가짜 mobile 폴더(임시)에서만 돌린다. 진짜 mobile 폴더는 읽기만 한다(--yes를 돌리지 않는다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { planClean, runClean, isAllowed, DIR_TARGETS, MOBILE_DIR } from '../../../mobile/scripts/clean-build.mjs';

function fakeMobile() {
  const root = mkdtempSync(join(tmpdir(), 'runee-clean-'));
  const file = (rel, text = 'x'.repeat(100)) => { mkdirSync(join(root, rel, '..'), { recursive: true }); writeFileSync(join(root, rel), text); };
  // 지울 것
  file('www/index.html'); file('www/assets/a.webp');
  file('android/app/build/outputs/apk/a.apk'); file('android/build/x.bin');
  file('out/pages/packs.json'); file('out/pages/v1/p.body');
  file('out/runee-debug.apk'); file('out/runee-release.aab'); file('out/OLD.APK');
  // 지우지 않을 것
  file('out/packs/packs.json'); file('out/packs/v1/p.body'); file('out/maps/seoul.pmtiles'); file('out/maps/index.json');
  file('out/_build.log'); file('out/build-tester-3.log'); file('out/notes.txt');
  file('android/app/src/main/AndroidManifest.xml'); file('android/gradlew'); file('android/build.gradle');
  file('node_modules/x/index.js'); file('keystore-release/key.jks'); file('keystore-backup/key.jks');
  file('scripts/sync-web.mjs'); file('package.json'); file('꾸러미-저장소-올리기.md');
  file('out/sub/inner.apk');   // out 바로 아래가 아닌 apk는 목록 밖
  return root;
}
const walk = (dir, base = dir) => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(dir, e.name), base) : [join(dir, e.name).slice(base.length + 1).split(sep).join('/')]).sort();

test('지울 목록: www·gradle 결과·out/pages·out의 APK/AAB만, 크기와 함께', () => {
  const root = fakeMobile();
  try {
    const plan = planClean(root);
    assert.deepEqual(plan.map(i => i.rel.split(sep).join('/')).sort(),
      ['android/app/build', 'android/build', 'out/OLD.APK', 'out/pages', 'out/runee-debug.apk', 'out/runee-release.aab', 'www']);
    assert.equal(plan.find(i => i.rel === 'www').bytes, 200);
    assert.equal(plan.find(i => i.rel === join('out', 'pages')).bytes, 200);
    assert.deepEqual(DIR_TARGETS.map(d => d.split(sep).join('/')), ['www', 'android/app/build', 'android/build', 'out/pages']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('기본 모드는 아무것도 지우지 않는다', () => {
  const root = fakeMobile();
  try {
    const before = walk(root);
    const out = runClean(root);
    assert.equal(out.plan.length, 7);
    assert.deepEqual(out.removed, []);
    assert.deepEqual(walk(root), before);
    assert.deepEqual(walk(root), before, '두 번 돌려도 같다');
    assert.deepEqual(runClean(root, { yes: false }).removed, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('--yes는 목록의 것만 지운다: out/packs·out/maps·로그·소스·열쇠·node_modules·out 바로 아래가 아닌 것은 그대로', () => {
  const root = fakeMobile();
  try {
    const before = walk(root);
    const out = runClean(root, { yes: true });
    assert.equal(out.removed.length, 7);
    assert.deepEqual(out.skipped, []);
    assert.equal(out.bytes, 100 * 2 + 100 + 100 + 200 + 300);   // www 200 + gradle 100·100 + pages 200 + apk/aab 300
    const after = walk(root);
    assert.deepEqual(after, [
      'android/app/src/main/AndroidManifest.xml', 'android/build.gradle', 'android/gradlew',
      'keystore-backup/key.jks', 'keystore-release/key.jks', 'node_modules/x/index.js',
      'out/_build.log', 'out/build-tester-3.log', 'out/maps/index.json', 'out/maps/seoul.pmtiles', 'out/notes.txt',
      'out/packs/packs.json', 'out/packs/v1/p.body', 'out/sub/inner.apk',
      'package.json', 'scripts/sync-web.mjs', '꾸러미-저장소-올리기.md',
    ].sort());
    const gone = before.filter(f => !after.includes(f));
    assert.ok(gone.every(f => /^(www\/|android\/app\/build\/|android\/build\/|out\/pages\/|out\/[^/]+\.(apk|aab))/i.test(f)), gone.join(','));
    assert.equal(existsSync(join(root, 'out', 'packs')), true);
    assert.equal(existsSync(join(root, 'out', 'maps')), true);
    // 다시 돌리면 지울 것이 없다
    assert.deepEqual(runClean(root, { yes: true }).plan, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('허용 검사: 목록 밖 경로·mobile 밖·상위 폴더는 지우지 않는다', () => {
  const root = resolve(tmpdir(), 'runee-clean-allow');
  for (const ok of ['www', 'android/app/build', 'android/build', 'out/pages', 'out/a.apk', 'out/b.aab']) assert.equal(isAllowed(join(root, ok), root), true, ok);
  for (const no of ['', 'out', 'out/packs', 'out/maps', 'out/packs/x.apk', 'out/_build.log', 'android', 'android/app', 'android/app/src', 'node_modules', 'keystore-release',
    '../www', '../../x', 'www/..', 'www/..//out/maps', 'out/sub/inner.apk', 'wwwx', 'out/pages/..']) {
    assert.equal(isAllowed(join(root, no), root), false, `[${no}]`);
  }
  assert.equal(isAllowed(resolve(root, '..', 'www'), root), false);
  assert.equal(isAllowed(root, root), false);
});

test('진짜 mobile 폴더는 읽기만: 목록을 만들어도 지우지 않고, out/packs·out/maps는 목록에 없다', () => {
  const plan = planClean(MOBILE_DIR, { sizes: false });   // 읽기만(runClean yes 없음), 크기는 안 센다(큰 폴더라 느림)
  for (const item of plan) {
    assert.equal(isAllowed(item.path, MOBILE_DIR), true, item.rel);
    assert.ok(!/out[\\/](packs|maps)/.test(item.rel), item.rel);
    assert.ok(!/\.log$/.test(item.rel), item.rel);
  }
});
