import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INTRO_SKIP } from '../../copy/ko.js';
import { track as TRACK } from '../../copy/track.js';
import { release as REL } from '../../copy/release.js';

const screen = name => readFileSync(new URL(`../../screens/${name}.js`, import.meta.url), 'utf8');

test('홈 바로가기에는 꾸미기와 상점만 두고 내 기록에서 선택한 달리기를 열 수 있다', () => {
  const shortcuts = screen('home').split("class: 'rn-grid-3 home-shortcuts'")[1].split('if (character)')[0];
  assert.deepEqual([...shortcuts.matchAll(/navigate\('([^']+)'/g)].map(([, route]) => route), ['wardrobe', 'shop']);
  assert.match(screen('records'), /navigate\('run', \{ runId: run.id \}\)/);
});

test('내 기록의 지난 달리기 창은 지도에서 자세히 보기로 같은 기록을 연다', () => {
  assert.equal(TRACK.viewMap, '지도에서 자세히 보기');
  assert.match(screen('records'), /label: TRACK\.viewMap, onclick: \(\) => navigate\('run', \{ runId: run\.id \}\)/);
});

test('처음 설정의 헬스 커넥트 설명은 아이폰을 제외하고 갤럭시 워치 안내를 쓴다', () => {
  const healthStep = screen('onboarding').split('function healthContent()')[1].split('function importContent()')[0];
  assert.match(healthStep, /!native\.healthReadsHidden\(\) && h\('p', \{ class: 'rn-sub' \}, HEALTH_COPY\.galaxyWatch\)/);
});

test('홈 추천과 주간 목표·능력치·대결 요약은 같은 목적지의 단추를 함께 표시하지 않는다', () => {
  const home = screen('home');
  assert.ok(home.indexOf('recommended.element,') < home.indexOf("class: 'rn-stage rn-stage--float home-stage'"));
  assert.match(home, /recommended\.destination !== 'goals'\)/);
  assert.match(home, /recommended\.destination !== 'growth' \? button\(HOME_GROWTH.viewGrowth/);
  assert.match(home, /recommended\.destination === 'battle' \? null/);
  assert.match(home, /go\('battle', COMPETITION.viewBattle, DAILY_BATTLE\)/);
});

test('자료 요약과 삭제 단추는 설정의 같은 접힌 묶음에 각각 하나씩 있다', () => {
  const settings = screen('settings');
  const group = settings.split("class: 'rn-card rn-settings__more'")[1].split('RELEASE ? buildLine')[0];
  assert.equal(REL.downloadSummary, '기록 요약 내려받기');
  assert.match(group, /downloadButton, exportStatus/);
  assert.match(group, /REL.accountErasure\), erase\)/);
  assert.match(group, /backupButton, backupStatus, importer.element/);
  assert.equal([...settings.matchAll(/button\(REL.downloadSummary|button\('자료 지우기'/g)].length, 2);
  assert.doesNotMatch(settings, /goToControl|자료 지우기로 가기/);
});

test('내 모습 고정과 기본기와 폼 설명은 성장 화면에 각각 한 곳만 있다', () => {
  const growth = screen('growth');
  assert.doesNotMatch(screen('settings'), /appearance\.setLock/);
  assert.equal([...growth.matchAll(/ctx\.appearance\.setLock/g)].length, 1);
  assert.equal([...growth.matchAll(/INFO\.mastery/g)].length, 1);
  assert.match(growth, /heading\('능력치'\), '기본기와 폼', INFO\.mastery/);
});

test('준비 중인 대회는 접힌 목록의 안내를 열 수 있고 참가 상태는 글로 표시한다', () => {
  const contests = screen('contests');
  assert.match(contests, /class: 'rn-card rn-card--flat rn-contests__record-later'/);
  assert.match(contests, /h\('div', \{ class: 'rn-contests__preview' \}, h\('div', \{ class: 'rn-item' \}, content\), guide\)/);
  assert.match(contests, /h\('p', \{ class: 'rn-sub' \}, contest.status === 'later' \? '열릴 예정' : COMPETITION.recordPending\)/);
  assert.match(contests, /button\(COMPETITION.viewBattle, \(\) => goToBattle\(daily.id\)/);
});

test('상점은 가진 상품을 상태로 표시하며 적용과 미리보기를 남기고 목표 이동은 위 메뉴에 둔다', () => {
  const shop = screen('shop');
  assert.match(shop, /applyable \? button\(LOOK.shape.applyLast/);
  assert.match(shop, /product.later \|\| owned \? null : buyButton\(product\)/);
  assert.match(shop, /owned \? badge\('가지고 있어요'/);
  assert.match(shop, /button\(LOOK.previewButton/);
  assert.match(shop, /class: 'rn-card rn-card--flat rn-shop__later'/);
  assert.doesNotMatch(shop, /navigate\('goals'/);
});

test('처음 설정은 소개만 건너뛴다는 이름으로 이름 단계에 간다', () => {
  assert.equal(INTRO_SKIP, '소개 건너뛰기');
  assert.match(screen('onboarding'), /steps\[step\]\.slide \? button\(INTRO_SKIP, \(\) => go\(steps.findIndex\(entry => entry.id === 'name'\)\)/);
});
