// 달리기 움직임(2026-11-26·27, briefs/개발-달리기움직임.md): 한 장 그림을 뛰는 것처럼 움직이는 곡선과 3컷 4박
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { runPose, shadowOf, cssKeyframes, cutAt, cutKey, cutKeyframes, liftPx, AMP, STANCE, TILT } from '../../character/run-motion.js';
import { setCutIds } from '../../character/run-cuts.js';
import { IDS } from '../../character/whole-runcuts.js';
import * as character from '../../character/index.js';
import { wholeId, statsOf, clothStatsOf, glassesBox } from '../../character/whole.js';

const samples = n => Array.from({ length: n }, (_, i) => i / n);

// 이 시험은 옷 그림이 앱 안에 실린 꼴(꾸러미 끔)을 본다. 저장소 주소 설정(pack-config.js)에 따라 흔들리지 않게 끈다.
globalThis.RUNEE_PACK_BASE = '';

test('한 주기는 두 걸음이고 두 걸음의 움직임이 같다', () => {
  for (const p of samples(48).filter(p => p < 0.5)) {
    const a = runPose(p), b = runPose(p + 0.5);
    assert.equal(a.step, 0); assert.equal(b.step, 1);
    assert.ok(Math.abs(a.lift - b.lift) < 1e-9 && Math.abs(a.tilt - b.tilt) < 1e-9);
  }
  assert.deepEqual(runPose(1.25), runPose(0.25));
  assert.deepEqual(runPose(-0.25), runPose(0.75));
});

test('오르내림: 디딤에서 살짝 내려앉고 뜸에서 가장 높다(대칭이 아니다)', () => {
  const lifts = samples(400).map(p => ({ p, ...runPose(p) })).filter(q => q.step === 0);
  const low = lifts.reduce((a, b) => (b.lift < a.lift ? b : a));
  const high = lifts.reduce((a, b) => (b.lift > a.lift ? b : a));
  assert.ok(low.s > 0 && low.s < STANCE, '가장 낮은 곳은 디딤 안');
  assert.ok(high.s > STANCE, '가장 높은 곳은 뜸 안');
  assert.ok(low.lift >= 0 && low.lift < 0.01 && high.lift > 0.99 && high.lift <= 1);
  // 발이 닿는 순간 높이는 가장 낮은 곳보다 위(닿고 나서 더 내려앉는다)
  assert.ok(runPose(0).lift > low.lift + 0.1);
  // 곡선이 걸음 가운데(0.25)를 기준으로 대칭이 아니다(예전 한 장 튕김 |sin|은 대칭이었다)
  assert.ok(Math.abs(runPose(0.1).lift - runPose(0.4).lift) > 0.05);
});

test('과장하지 않는다: 뜨는 높이는 몸 높이의 5% 아래, 기울기는 2도 아래, 몸 크기는 바꾸지 않는다', () => {
  assert.ok(AMP > 0 && AMP < 0.05);
  assert.ok(TILT > 0 && TILT < 2);
  for (const p of samples(100)) {
    const q = runPose(p);
    assert.ok(Math.abs(q.tilt) <= TILT + 1e-9);
    assert.ok(liftPx(p, 1000) <= AMP * 1000 + 1e-9);
  }
  const css = cssKeyframes();
  assert.match(css, /@keyframes rn-stride\{/);
  assert.match(css, /@keyframes rn-stride-shadow\{/);
  assert.doesNotMatch(css.split('@keyframes rn-stride-shadow')[0], /scale/, '몸에는 늘이기·줄이기가 없다');
});

test('그림자는 땅에 붙으면 크고 진하고 뜨면 작고 옅다', () => {
  const ground = shadowOf(samples(400).reduce((a, p) => (runPose(p).lift < runPose(a).lift ? p : a), 0));
  const air = shadowOf(samples(400).reduce((a, p) => (runPose(p).lift > runPose(a).lift ? p : a), 0));
  assert.ok(ground.scale > air.scale && ground.alpha > air.alpha);
  assert.ok(air.scale > 0.7 && air.alpha > 0.5);
});

test('컷 박자: 3컷 4박(첫 → 가운데 → 둘째 → 가운데), 모인 컷은 디딤(낮음)·벌어진 컷은 뜸(높음)', () => {
  const all = { mid: true, run2: true };
  const beatsOf = has => { const seq = samples(48).map(p => cutAt(p, has)); return seq.filter((c, i) => c !== seq[(i + seq.length - 1) % seq.length]); };
  assert.deepEqual(beatsOf(all), ['run-mid', 'run', 'run-mid', 'run2']);   // 0에서 시작하면 가운데부터(한 바퀴로 보면 첫→가운데→둘째→가운데)
  for (const p of samples(96)) {
    const q = runPose(p), cut = cutAt(p, all);
    if (cut === 'run-mid') assert.ok(q.s < STANCE && q.lift < 0.25, '가운데 컷은 디딤 쪽');
    else assert.ok(q.s >= STANCE, '벌어진 컷은 뜸 쪽');
  }
  // 있는 컷만 쓴다
  assert.ok(samples(48).every(p => cutAt(p, { mid: true }) !== 'run2'));
  assert.ok(samples(48).every(p => cutAt(p, { run2: true }) !== 'run-mid'));
  assert.ok(samples(48).every(p => cutAt(p, {}) === 'run'));
  assert.match(cutKeyframes(all), new RegExp(`@keyframes rn-c-${cutKey(all)}-run-mid\{`));
});

test('컷 박자: 반대 가운데가 있으면 4컷(첫 → 가운데 → 둘째 → 반대 가운데), 없으면 3컷 4박', () => {
  const four = { mid: true, run2: true, mid2: true };
  const seq = samples(48).map(p => cutAt(p, four));
  assert.deepEqual([...new Set(seq)].sort(), ['run', 'run-mid', 'run-mid2', 'run2']);
  // 한 바퀴 순서: 첫 다음 가운데, 둘째 다음 반대 가운데
  const after = cut => seq[(seq.lastIndexOf(cut) + 1) % seq.length];
  assert.equal(after('run'), 'run-mid'); assert.equal(after('run-mid'), 'run2'); assert.equal(after('run2'), 'run-mid2'); assert.equal(after('run-mid2'), 'run');
  // 12컷 인증이면 컷마다 3장
  const twelve = Array.from({ length: 12 }, (_, i) => cutAt(i / 12, four));
  for (const cut of ['run', 'run-mid', 'run2', 'run-mid2']) assert.equal(twelve.filter(c => c === cut).length, 3, cut);
  // 반대 가운데만 있으면 그 자리 둘 다 반대 가운데
  assert.ok(samples(48).every(p => cutAt(p, { run2: true, mid2: true }) !== 'run-mid'));
});

test('첫 컷 바꿔 끼우기(run1b): 컷으로 움직일 때만 첫 자리를 바꾸고, 다른 컷이 없으면 원래 첫 컷', () => {
  const seq = samples(48).map(p => cutAt(p, { first: true, mid: true, run2: true }));
  assert.ok(seq.includes('run1b') && !seq.includes('run'));
  assert.ok(samples(48).every(p => cutAt(p, { first: true }) === 'run'), '다른 컷이 없으면 멈춘 그림과 같은 첫 컷');
  assert.notEqual(cutKey({ first: true, mid: true }), cutKey({ mid: true }));
});

// 사용자 폰 캐릭터(2026-11-27 본기지)와 같은 차림: 남 둥근 몸·검정 머리·1단계·성능 신발·기본 반팔.
// 2026-12-05: 가르마(round-side-part)를 새로 그려 그 인물의 컷 그림이 빠졌으므로, 컷 그림이 남은 짧은 곱슬(round-short-curly)로 본다
const userChar = { bodyType: 'round', stage: 1, outfit: 'basic', look: { person: 'round-short-curly', hair: 'short-curly', hairColor: 'black', beard: null, build: 'a' }, equipped: { shoes: 'shoes-2' } };

// 앱에 넣은 컷 그림 파일 목록(본그림 이름이 컷 꼴인 것). 그림을 더 넣어도 시험을 고칠 필요가 없게 목록끼리 견준다
const CUT_FILE = /^(.+-L[1-9]-(?:run1b|run-mid2?|run2))\.webp$/;
const cutFiles = () => readdirSync(new URL('../../assets/character/whole/', import.meta.url)).map(f => f.match(CUT_FILE)?.[1]).filter(Boolean).sort();

test('진짜 컷 그림: 자료 목록이 앱에 넣은 그림 묶음과 같고, 컷마다 다섯 파일과 칠하기 값이 있다', () => {
  assert.deepEqual([...IDS].sort(), cutFiles());
  // 2026-11-27 사용자 확정: 처음판(원래 첫 컷 + 처음 그린 가운데·둘째 = 3컷 4박)이 가장 낫다. 새 폼 첫 컷(run1b)·반대 가운데(run-mid2)는 넣지 않는다
  assert.ok(IDS.length > 0);
  assert.ok(IDS.every(id => /-(run-mid|run2)$/.test(id)), '처음판은 가운데·둘째 컷만 있다');
  for (const id of IDS) {
    for (const part of ['', '-s', '-mask', '-cloth', '-zone']) assert.ok(existsSync(new URL(`../../assets/character/whole/${id}${part}.webp`, import.meta.url)), id + part);
    assert.ok(statsOf(id), id + ' 머리 칠하기 값');
    assert.equal(clothStatsOf(id)?.length, 5, id + ' 옷·신발 칠하기 값');
    // 첫 컷이 앱에 있다(같은 틀로 겹친다)
    assert.ok(existsSync(new URL(`../../assets/character/whole/${id.replace(/-(run1b|run-mid2?|run2)$/, '-run')}.webp`, import.meta.url)), id + ' 첫 컷');
  }
  assert.equal(wholeId('round-side-part', 1, 'run-mid2'), 'round-side-part-L1-run-mid2');
  assert.equal(wholeId('round-side-part', 1, 'run1b'), 'round-side-part-L1-run1b');
  assert.match(character.resolve(userChar, 'run-mid').src, /round-short-curly-L1-run-mid\.webp$/);   // 이름 규칙만 본다(그림은 없다)
});

test('사용자 차림(검정 머리·수염·신발 색)은 있는 컷을 모두 쓰고, 컷마다 같은 색으로 칠한다', () => {
  const has = character.runCutsOf(userChar);
  const base = character.resolve(userChar, 'run').baseId;
  assert.deepEqual(has, { first: IDS.includes(base + '1b'), mid: IDS.includes(base + '-mid'), run2: IDS.includes(base + '2'), mid2: IDS.includes(base + '-mid2') });
  assert.deepEqual(has, { first: false, mid: true, run2: true, mid2: false }, '사용자 인물 1단계는 원래 첫 컷 + 가운데 + 둘째(처음판 3컷 4박)');
  const a = character.resolve(userChar, 'run');
  for (const pose of ['run1b', 'run-mid', 'run2', 'run-mid2'].filter(p => IDS.includes(base.replace(/-run$/, '-' + p)))) {
    const r = character.resolve(userChar, pose);
    assert.equal(r.hairColor, a.hairColor); assert.equal(r.skin, a.skin);
    assert.equal(r.shoeHex, a.shoeHex); assert.ok(a.shoeHex, '신발 색을 칠한다');
    assert.equal(r.outfit, a.outfit);
  }
});

test('컷 그림이 없거나 차림을 똑같이 못 그리면 한 장으로', () => {
  const none = { first: false, mid: false, run2: false, mid2: false };
  // 2026-12-05 밤부터 32명 × 모든 단계(2026-12-09부터 L1~L9) 컷 그림이 있다 → 그림 없는 경우는 목록을 비워서 본다
  { const undo0 = setCutIds([]); try { assert.deepEqual(character.runCutsOf({ ...userChar, stage: 2 }), none, '그림 없는 단계'); } finally { undo0(); } }
  assert.deepEqual(character.runCutsOf({ ...userChar, stage: 2 }), { ...none, mid: true, run2: true }, '2단계도 run2를 쓴다(9단계 사이 단계 run2 다시 만들기, 2026-12-10)');
  // 2026-12-06: 머리 소품·번호표도 컷 자료(whole-cut-extras.js)가 있으면 컷으로 달린다
  assert.deepEqual(character.runCutsOf({ ...userChar, head: 'cap-black' }), character.runCutsOf(userChar), '머리 소품');
  { const r = character.resolve({ ...userChar, bib: '1024' }, 'run');
    if (r.bib) assert.deepEqual(character.runCutsOf({ ...userChar, bib: '1024' }), character.runCutsOf(userChar), '번호표'); }
  const kit = character.resolve({ ...userChar, outfit: 'jacket' }, 'run').kit;
  if (kit) assert.deepEqual(character.runCutsOf({ ...userChar, outfit: 'jacket' }), none, '한 벌 옷');
  const glasses = { ...userChar, look: { ...userChar.look, eyewear: 'glasses' } };
  // 2026-12-06: 컷마다 안경 자리(whole-cut-glasses.js)가 생겨 안경을 써도 컷으로 달린다. 자리가 없는 컷만 빠진다
  if (character.resolve(glasses, 'run').glasses) {
    const cuts = character.runCutsOf(glasses);
    for (const [key, suffix] of [['mid', '-mid'], ['run2', '2']]) {
      const id = character.resolve(glasses, 'run').baseId + suffix;
      assert.equal(cuts[key], character.runCutsOf(userChar)[key] && !!glassesBox(id), '안경 컷 ' + key);
    }
  }
  // 목록에서 가운데 컷만 남기면 첫·가운데만
  const undo = setCutIds(['round-short-curly-L1-run-mid']);
  try { assert.deepEqual(character.runCutsOf(userChar), { ...none, mid: true }, '목록에서 가운데만 남기면 첫·가운데만'); assert.deepEqual(character.runCutsOf({ ...userChar, head: 'cap-black' }), { ...none, mid: true }, '머리 소품도 같은 컷'); } finally { undo(); }
});

test('단계 비교 보기: 단계만 바꾸고 원래 자료는 그대로, 컷 설명', async () => {
  const { atStage, cutLabel, STAGES } = await import('../../screens/run-stages.js');
  const before = structuredClone(userChar);
  const views = STAGES.map(s => atStage(userChar, s));
  assert.deepEqual(views.map(v => v.stage), [1, 5, 9]);
  assert.ok(views.every(v => v.look === userChar.look && v.equipped === userChar.equipped), '인물·머리 색·신발 그대로');
  assert.deepEqual(userChar, before, '원래 자료는 바뀌지 않는다');
  assert.equal(cutLabel(character.runCutsOf(views[1])), '3컷 4박');   // 5단계(사이 단계)도 run2를 쓴다(2026-12-10)
  assert.equal(cutLabel(character.runCutsOf({ ...userChar, stage: 2 })), '3컷 4박');   // 2026-12-10: 사이 단계(L2~L8)도 세 컷
  assert.equal(cutLabel(character.runCutsOf({ ...userChar, stage: 9 })), '3컷 4박');
  assert.equal(cutLabel({ first: false, mid: false, run2: false, mid2: false }), '컷 없음');
  assert.equal(cutLabel({ mid: true, run2: true, mid2: true }), '4컷');
});

test('9단계는 모든 단계(L1~L9)가 반대 걸음 컷(run2)까지 세 컷으로 달린다(2026-12-10 run2 다시 만들기)', async () => {
  const { hasCutId } = await import('../../character/run-cuts.js');
  for (let stage = 1; stage <= 9; stage++) {
    const has = character.runCutsOf({ ...userChar, stage });
    assert.equal(has.run2, true, stage + '단계 run2');
    assert.equal(has.mid, true, stage + '단계 가운데 컷');
    // 달리기 박자에 run2가 들어간다(첫 → 가운데 → 둘째 → 가운데)
    const beats = Array.from({ length: 16 }, (_, i) => cutAt(i / 16, has));
    assert.ok(beats.includes('run2'), stage + '단계 박자에 run2');
    assert.ok(beats.includes('run-mid'), stage + '단계 박자에 가운데 컷');
  }
  // 목록(컷 id)에도 32명 × L1~L9 run2가 모두 있고, 그림 파일(본·-s·겹 그림·안경)이 모두 있다. 인증 카드·영상·대결(runFrames)은 이 목록을 거친다
  const people = Object.keys(character.WHOLE_PEOPLE);
  for (const p of people) for (let s = 1; s <= 9; s++) {
    const id = `${p}-L${s}-run2`;
    assert.ok(IDS.includes(id), id + ' 자료');
    assert.equal(hasCutId(id), true, id + ' 목록');
    for (const suf of ['', '-s', '-cloth', '-mask', '-zone', '-glasses']) assert.ok(existsSync(new URL(`../../assets/character/whole/${id}${suf}.webp`, import.meta.url)), id + suf + ' 그림');
  }
  const r = character.resolve({ ...userChar, stage: 5 }, 'run');
  assert.ok(r.baseId.endsWith('-L5-run'));
  assert.equal(character.runCutsOf({ ...userChar, stage: 5 }).run2, true);
});
