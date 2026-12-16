import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mount } from '../../screens/home.js';
import { BADGE_BOARD, HOME_GROWTH } from '../../copy/ko.js';
import * as labels from '../labels.js';
import { evaluate } from '../badges.js';
import { statBar } from '../ui.js';

const now = new Date('2026-12-01T01:00:00+09:00');
const yesterday = { id: 'yesterday', startedAt: '2026-11-30T14:59:00Z', applied: true };
const today = { id: 'today', startedAt: '2026-11-30T15:00:00Z', utcOffsetMinutes: 0, applied: true };
const latest = { ...today, id: 'latest', startedAt: '2026-11-30T15:30:00Z' };
const sample = { ...latest, id: 'sample', source: 'sample' };
const pending = { ...latest, id: 'pending', applied: false, pending: true };

function home(runs, { certs = [], aim, percent = 100, dayCapHit = false, toNext = 3.6 } = {}) {
  const state = { runs, certs, profile: { onboarding: { answers: { aim } } } };
  const h = (tag, attrs, ...kids) => ({ tag, attrs, kids: kids.flat().filter(Boolean), setAttribute() {} });
  const calls = [];
  const container = { replaceChildren(page) { this.page = page; } };
  const screen = mount(container, {
    store: { get: key => (key === 'runs' ? structuredClone(state[key]) : state[key]) /* 실제 저장소처럼 매번 새 사본 */, subscribe: () => () => {} },
    navigate: (...args) => calls.push(args),
    labels,
    ui: {
      h, loadCss() {}, header() {}, icon() {}, statBar() {}, INFO: {},
      titleWithInfo: node => node,
      button: (label, click) => ({ label, click, setAttribute() {} }),
    },
    engine: { stageProgress: () => ({ stage: 1, average: 4 - toNext, next: 4, toNext }), displayStats: () => ({}) },
    shownCharacter() {}, character: {}, pets: { card() {} }, badges: { revealPending() {} },
    line: () => '', weeklyStreak: () => ({}), goals: { status: () => ({}) },
    pendingRuns: () => [], growthBattery: () => ({ percent, step: 4, dayCapHit }),
  });
  const recommendation = container.page.kids.find(node => node.attrs?.['aria-label'] === '추천').kids[1];
  const batteryCard = container.page.kids.find(node => node.attrs?.class?.includes('home-battery'));   // 첫 기록 전에는 없다(2026-12-11)
  // 성장 여유 칸의 안내 줄. 평소에는 없고(2026-12-16 원칙 17, ⓘ로 옮김) 오늘 달린 뒤·한도일 때만 한 줄
  const battery = batteryCard ? (batteryCard.kids.find(node => node?.tag === 'p')?.kids[0] ?? null) : undefined;
  const battleCard = container.page.kids.find(node => node.kids?.[0]?.kids?.[0]?.kids?.includes('오늘의 대결'));
  const texts = [];
  const walk = node => { if (typeof node === 'string') texts.push(node); else node?.kids?.forEach(walk); };
  walk(container.page);
  screen.unmount();
  return { recommendation, battery, battleCard, calls, texts };
}

test('홈은 오늘의 미인증 반영 기록을 추천하고 대결 카드도 그린다', t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const certs = [{ runId: latest.id, at: latest.startedAt, kind: 'png' }];
  const { recommendation, calls, battleCard } = home([latest, yesterday, today, sample], { certs, aim: 'habit' });
  assert.equal(recommendation.label, '오늘 인증 만들기');
  recommendation.click();
  assert.deepEqual(calls, [['share', { runId: today.id }]]);
  assert.ok(battleCard);
  const battle = battleCard.kids.at(-1);
  assert.equal(battle.label, '대결 보기');
  battle.click();
  assert.deepEqual(calls.at(-1), ['battle', { contestId: 'daily', gear: '1' }]);
});

test('홈 추천은 미반영 기록과 처음 설정 답을 우선하고, 오늘 달린 날에 대결을 권한다', t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  assert.equal(home([today, { ...pending, pending: false }]).recommendation.label, '성장에 반영하기');
  assert.equal(home([sample]).recommendation.label, '달리기 시작');
  assert.equal(home([yesterday, sample]).recommendation.label, '달리기 시작');
  assert.equal(home([yesterday], { aim: 'habit' }).recommendation.label, '주간 목표 정하기');
  assert.equal(home([yesterday], { aim: 'share' }).recommendation.label, '인증 만들기');
  assert.equal(home([pending]).recommendation.label, '대결 보기');
  const done = home([today], { certs: [{ runId: today.id, kind: 'video' }] });
  assert.equal(done.recommendation.label, '대결 보기');
  assert.equal(done.battleCard.kids.some(node => node.label === '대결 보기'), false);
  done.recommendation.click();
  assert.deepEqual(done.calls, [['battle', { contestId: 'daily', gear: '1' }]]);
});

test('홈 성장 여유 안내는 오늘 기록의 반영 여부와 남은 여유를 따른다', t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  assert.equal(home([today]).battery, '오늘 달린 만큼 성장했어요. 여유는 아직 넉넉해요.');
  for (const run of [yesterday, pending, sample]) {
    assert.equal(home([run]).battery, null);   // 평소 설명은 화면에 늘 두지 않는다
  }
  assert.equal(home([today], { percent: 72 }).battery, null);
  assert.equal(HOME_GROWTH.roomInfo[0], HOME_GROWTH.roomHint);   // 설명은 ⓘ 첫 줄로 옮겼다
  assert.match(home([today], { percent: 0, dayCapHit: true }).battery, /^오늘 성장은 여기까지예요/);
});

test('능력치 막대는 장비 효과를 소수 한 자리로 표시하고 읽기용 설명을 유지한다', t => {
  const previous = globalThis.document;
  t.after(() => { globalThis.document = previous; });
  globalThis.document = {
    createElement: tag => ({
      tag, nodeType: 1, kids: [], attrs: {}, style: { setProperty() {} },
      append(node) { this.kids.push(node); },
      setAttribute(key, value) { this.attrs[key] = value; },
    }),
    createTextNode: text => text,
  };
  const bar = statBar('endurance', 12.3, 0.12);
  assert.deepEqual(bar.kids.at(-1).kids.at(-1).kids, ['장비 +0.1']);
  assert.match(bar.attrs['aria-label'], /장비 효과 0\.12$/);
  assert.deepEqual(statBar('endurance', 12.3).kids.at(-1).kids, ['12.3']);
});

test('대결 출전의 능력치도 같은 장비 문구를 쓰고 읽기용 설명을 유지한다', () => {
  const source = readFileSync(new URL('../../game/index.js', import.meta.url), 'utf8');
  assert.match(source, /'aria-label': '장비 효과 ' \+ points\(bonus\.total\[key\]\)\s*},\s*GROWTH\.gearBonus\(bonus\.total\[key\]\)/);
});

test('홈과 성장 화면은 같은 단계 계산 결과와 문구를 쓴다', () => {
  for (const file of ['home', 'growth']) {
    const source = readFileSync(new URL(`../../screens/${file}.js`, import.meta.url), 'utf8');
    assert.match(source, /stageProgress\(body\)/);
    assert.match(source, /(HOME_GROWTH\.nextLook|BODY_LOOK\.nextPoints)\(toNext\)/);   // 성장 화면은 "다음 모습까지" 칸(2026-12-09)
    assert.match(source, /HOME_GROWTH\.topLook|BODY_LOOK\.top\b/);
    assert.doesNotMatch(source, /기본기 평균 \$\{/);
  }
});

test('배지 진행은 실제로 세는 단위를 붙이고 기존 목표를 유지한다', () => {
  const state = { wallet: { runSweatEarned: 37 }, runs: [] };
  const badges = evaluate({ get: key => state[key] });
  const progress = id => {
    const { now, goal, unit } = badges.find(b => b.id === id);
    return BADGE_BOARD.progress(now, goal, unit);
  };
  assert.equal(progress('badge-volume-1'), '땀방울 37 / 360');
  assert.equal(progress('badge-volume-2'), '땀방울 37 / 1,100');
  assert.equal(progress('badge-steady-1'), '0일 / 12일');
  assert.equal(progress('badge-km-50'), '0km / 50km');
  assert.equal(progress('badge-week-4'), '0주 / 4주');
  assert.equal(progress('hidden-first-goal'), '0번 / 1번');
  assert.equal(BADGE_BOARD.progress(51, 50, 'km'), '50km / 50km');
});

// 2026-12-11 첫 주 점검: 한 번도 반영한 기록이 없는 첫날 홈은 리그·성장 여유·기본기와 폼·대결을 숨기고 한 줄로 알린다
test('첫 기록 전 홈은 가볍게 보이고, 다음 모습 줄도 "0.0점" 대신 첫 기록 안내를 쓴다', t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const first = home([], { toNext: 0 });
  assert.equal(first.recommendation.label, '달리기 시작');
  assert.equal(first.battery, undefined);
  assert.equal(first.battleCard, undefined);
  assert.ok(first.texts.includes('리그와 대결, 성장 여유는 첫 기록을 넣은 뒤에 보여요.'));
  assert.ok(first.texts.includes('첫 기록이 들어오면 다음 모습으로 바뀌어요'));
  assert.ok(!first.texts.some(text => /기본기 0\.0점/.test(text)));
  const waiting = home([{ ...today, applied: false }], { toNext: 0 });   // 뛰고 와서 아직 반영 전: 반영이 먼저, 화면은 가볍게
  assert.equal(waiting.recommendation.label, '성장에 반영하기');
  assert.equal(waiting.battleCard, undefined);
  const after = home([today]);   // 한 번 반영한 뒤에는 원래 모습
  assert.ok(after.battleCard);
  assert.ok(after.battery);
  assert.ok(!after.texts.includes('리그와 대결, 성장 여유는 첫 기록을 넣은 뒤에 보여요.'));
});
