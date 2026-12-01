import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RELEASE } from '../release-flag.js';
import { track as TRACK } from '../../copy/track.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('설정 개발 항목 다섯 개: 디버그에서 맨 아래 접힌 개발용 묶음, 출시에서는 묶음 자체를 만들지 않는다', () => {
  const settings = read('../../screens/settings.js');
  const page = settings.slice(settings.indexOf('  const page ='), settings.indexOf('  let closeStages'));
  const gate = "RELEASE ? null : h('details', { class: 'rn-card' },";
  const [common, development] = page.split(gate);
  assert.equal(RELEASE, false);
  assert.ok(development);
  assert.match(development, /^\s*h\('summary'.*'개발용'.*'개발·시험할 때만 보여요'/);
  assert.match(development.trim(), /null\)\)\);$/);
  for (const title of ['견본 자료(시연용)', '시험판 안내', '개발 연결 상태', '단계별 달리기 비교']) {
    assert.ok(development.includes(`section('${title}'`), title);
    assert.ok(!common.includes(`section('${title}'`), title);
  }
  assert.ok(development.includes('locationModeSection()') && !common.includes('locationModeSection()'));
  assert.equal(TRACK.modeTitle, '위치 방식(시험용)');
  assert.match(settings, /if \(!RELEASE\) showModuleStatus\(\)/);
});

test('폰 공통 틀: 안전 영역 아래에서 스크롤하고 인증은 자체 여백을, 탭은 아래 안전 영역을 쓴다', () => {
  const shell = read('../shell.css');
  const run = read('../../run/run.css');
  const components = read('../../design/components.css');
  assert.match(shell, /@media \(max-width: 430px\)\s*\{\s*body:not\(\[data-route="share"\]\) #device > \.rn-screen:has\(> #screen\) \{ top: var\(--safe-top\); \}/);
  assert.doesNotMatch(shell, /padding-top:[^;\n]*safe-(?:area-inset-)?top/);
  assert.match(run, /\.rn-device:has\(> \.j4-share-footer\)\s*\{[^}]*padding-top: var\(--safe-top\)/);
  assert.match(components, /\.rn-tabbar \{[^}]*height: calc\(var\(--tabbar-h\) \+ var\(--safe-bottom\)\);[^}]*padding: 6px 8px var\(--safe-bottom\);/);
});
