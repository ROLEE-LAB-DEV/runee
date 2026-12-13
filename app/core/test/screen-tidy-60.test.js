// 2026-12-12 2달째 화면 정리(briefs/개발-2달째-화면정리.md): 가방 묶기·NEW 지우기 · 캐릭터 탭 접기 · 홈 인사 하나
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bagGroups, isFresh, powerOf } from '../bag-group.js';
import { GROWTH_MORE } from '../../copy/ko.js';
import { look } from '../../copy/look.js';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const band = (id, bonus, got, extra = {}) => ({ id, slot: 'accessory', name: '심폐력형 헤어밴드', grade: 1, bonus, got, ...extra });

test('같은 칸·이름·등급은 한 묶음이고 개수가 맞다, 다른 이름·등급은 따로', () => {
  const list = [
    band('a1', { endurance: 0.1 }, '2027-03-30T10:00:00Z'), band('a2', { endurance: 0.3 }, '2027-03-20T10:00:00Z'),
    band('a3', { endurance: 0.2 }, '2027-03-10T10:00:00Z'),
    { ...band('b1', { endurance: 0.9 }, '2027-03-05T10:00:00Z'), grade: 2 },
    { ...band('c1', { speed: 0.1 }, '2027-03-01T10:00:00Z'), name: '속도형 헤어밴드' },
    { ...band('d1', { endurance: 0.1 }, '2027-03-01T10:00:00Z'), slot: 'shoes' },
  ];
  const groups = bagGroups(list);
  assert.equal(groups.length, 4);
  assert.deepEqual(groups.map(g => g.members.length), [3, 1, 1, 1]);
  assert.equal(groups.flatMap(g => g.members).length, list.length);   // 하나도 사라지지 않는다
  assert.equal(groups[0].key, 'accessory|심폐력형 헤어밴드|1');
});

test('묶음의 대표는 작은 수치가 가장 큰 것(같으면 품질 → 최근), 낱개는 그대로 하나', () => {
  const [g] = bagGroups([band('a1', { endurance: 0.1 }, '2027-03-30T10:00:00Z'), band('a2', { endurance: 0.3 }, '2027-03-20T10:00:00Z'), band('a3', { endurance: 0.2 }, '2027-03-10T10:00:00Z')]);
  assert.deepEqual(g.members.map(m => m.id), ['a2', 'a3', 'a1']);
  const tie = bagGroups([band('t1', { endurance: 0.2 }, '2027-03-01T10:00:00Z'), band('t2', { endurance: 0.2 }, '2027-03-02T10:00:00Z', { quality: 'select' }), band('t3', { endurance: 0.2 }, '2027-03-03T10:00:00Z', { quality: 'fine' })])[0];
  assert.deepEqual(tie.members.map(m => m.id), ['t2', 't3', 't1']);
  assert.equal(bagGroups([band('only', {}, '2027-03-01T10:00:00Z')])[0].members.length, 1);
  assert.equal(powerOf({ bonus: { a: 0.1, b: 0.2 } }).toFixed(2), '0.30');
});

test('NEW: 마지막으로 본 때 뒤에 받은 것만, 처음 선물은 늘 제외', () => {
  const since = Date.parse('2027-03-15T00:00:00Z');
  assert.equal(isFresh(band('n', {}, '2027-03-20T00:00:00Z'), since), true);
  assert.equal(isFresh(band('o', {}, '2027-03-10T00:00:00Z'), since), false);
  assert.equal(isFresh(band('s', {}, '2027-03-20T00:00:00Z', { source: 'start' }), since), false);
  assert.equal(isFresh(band('z', {}, '2027-03-20T00:00:00Z'), 0), true);   // 한 번도 안 열었으면 전부 NEW
});

test('가방 화면: 묶음 한 줄 · 눌러 펼침 · 끼는 중 · 연 뒤에는 본 때를 저장', () => {
  const src = read('screens/wardrobe.js');
  assert.match(src, /bagGroups\(list\)/);
  assert.match(src, /LOOK\.bag\.groupWorn/);
  assert.match(src, /`×\$\{members\.length\}`/);
  assert.match(src, /aria-expanded/);
  assert.match(src, /bagSince = bagSeenAt\(\)/);
  assert.match(src, /markBagSeen\(\)/);
  assert.equal(look.bag.groupWorn, '끼는 중');
  assert.match(look.bag.groupHint(8), /8개/);
  assert.doesNotMatch(src, /땀방울으로 바꾸기|장비 지우기|팔기/);   // 장비를 지우거나 바꾸는 기능은 만들지 않았다
});

test('캐릭터 탭: 최근 5칸만, 더 보기로 펼침, 긴 묶음은 접힘', () => {
  const src = read('screens/growth.js');
  assert.match(src, /HISTORY_RECENT = 5/);
  assert.match(src, /let historyLimit = HISTORY_RECENT/);
  assert.match(src, /GROWTH_MORE\.history/);
  assert.match(src, /laterBody\.replaceChildren\(curveSection, bodyDisplay, medalSection\)/);
  assert.match(src, /page\.replaceChildren\(overview, historySection, later\)/);
  assert.match(src, /page\.replaceChildren\(overview, more\)/);   // 첫 주 접기는 그대로
  assert.equal(GROWTH_MORE.summary, '더 보기');
  assert.equal(GROWTH_MORE.history, '지난 변화 더 보기');
  assert.doesNotMatch(GROWTH_MORE.laterHint, /지난 변화/);
});

test('홈: 오래 쉰 뒤 리그 칸에 인사 줄을 따로 두지 않는다(말풍선 하나)', () => {
  const src = read('screens/home.js');
  assert.doesNotMatch(src, /welcomeBack\(/);
  assert.match(src, /voice\('backLong'\)/);
  assert.match(src, /오늘은 \$\{todayLabel\} 러너들과 달려요/);   // 2026-12-13 경제 정리 2차: "오늘의 상대 · … 러너들"을 말로
});
