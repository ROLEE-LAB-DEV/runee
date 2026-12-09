// 코디 앱 연결과 "한 옷에는 한 길" (2026-11-26, briefs/개발-코디연결-한옷한길.md, design/A11)
//   새 옷 3벌(겨울 아이보리·차콜 세이지·올블랙)이 신발·밑창·양말 색과 머리 소품까지 한 벌로 입혀지고,
//   카탈로그의 모든 아이템이 얻는 길 하나만 가지며, 입어 보기와 비공개 시험 숫자 세기가 된다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as character from '../../character/index.js';
import { KITS, hasKit, kitReady, kitOfOutfit, kitOfId } from '../../character/jacket.js';
import { COORDI, HEADS, headSrc } from '../../character/coordi.js';
import { manifest } from '../../character/manifest.js';
import { ITEMS, SHOP, SETS, acquireOf, setById } from '../catalog.js';
import * as appearance from '../appearance.js';
import * as trial from '../trial-stats.js';
import { dressed, isWearable } from '../../screens/look-preview.js';
import { look as LOOK } from '../../copy/look.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const WHOLE = join(APP, 'assets/character/whole');
const PEOPLE = character.WHOLE_PEOPLE;
const NEW = ['winter-ivory', 'charcoal-sage', 'all-black'];
// 2026-12-05: 옷 그림이 아직 없는 인물(kits: false)은 기본 옷으로 보여서 빼고 센다. 같은 날 저녁 새 18명의 옷 6벌을 넣어 지금은 32명 모두 센다
const allIds = () => Object.keys(PEOPLE).filter(p => PEOPLE[p].kits !== false).flatMap(p => [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(s => ['stand', 'run'].map(pose => `${p}-L${s}-${pose}`)));
const person = Object.keys(PEOPLE).find(id => id.startsWith('f-')) ?? Object.keys(PEOPLE)[0];
const baseCh = (extra = {}, stage = 3) => ({ look: { person }, bodyType: PEOPLE[person].bodyType, stage, equipped: { shoes: 'shoes-1' }, ...extra });
const memory = (seed = {}) => {
  const data = new Map(Object.entries(seed));
  return { get: (k, f = null) => (data.has(k) ? structuredClone(data.get(k)) : f), has: k => data.has(k), set: (k, v) => data.set(k, structuredClone(v)) };
};
const item = id => ITEMS.find(i => i.id === id);

// 이 시험은 옷 그림이 앱 안에 실린 꼴(꾸러미 끔)을 본다. 저장소 주소 설정(pack-config.js)에 따라 흔들리지 않게 끈다.
globalThis.RUNEE_PACK_BASE = '';

test('새 옷 3벌: 32명 × 9단계 × 서기·달리기 576개 자료와 본그림·지도 3장이 다 있고, 작은 그림(-s)은 싣지 않는다', () => {
  for (const kit of NEW) {
    assert.ok(KITS[kit]?.noSmall, kit);
    assert.equal(kitOfOutfit(kit), kit);
    assert.equal(kitOfId(`x-L3-run-${kit}`), kit);
    const missing = [];
    for (const id of allIds()) {
      if (!hasKit(kit, id)) { missing.push(id + ' (자료)'); continue; }
      for (const tail of ['', '-mask', '-cloth', '-zone']) if (!existsSync(join(WHOLE, `${id}-${kit}${tail}.webp`))) missing.push(id + tail);
    }
    assert.deepEqual(missing, [], kit);
    assert.ok(kitReady(kit), kit);
    assert.equal(readdirSync(WHOLE).filter(f => f.endsWith(`-${kit}-s.webp`)).length, 0, kit);
  }
});

test('머리 소품 덧그림 3개는 모든 기본 그림 id(576개)에 있다 — 세트 구성품이 어떤 인물·단계·자세에서도 빠지지 않는다', () => {
  for (const key of HEADS) {
    const missing = allIds().filter(id => PEOPLE[id.replace(/-L[1-9]-(stand|run)$/, '')].extras !== false && !existsSync(fileURLToPath(headSrc(id, key))));   // 머리 소품 그림이 없는 인물(extras: false)은 뺀다. 2026-12-05 저녁부터 32명 모두 있다
    assert.deepEqual(missing, [], key);
  }
  for (const set of SETS) {
    const outfit = item(set.outfit);
    assert.ok(kitReady(outfit.key), set.id);
    for (const part of set.items.filter(id => id !== set.outfit)) assert.ok(HEADS.includes(item(part).look), part);
  }
});

test('입으면 한 벌 코디째: 옷 그림 + 맞춘 신발·밑창·양말 색 + 머리 소품. 작은 크기도 본그림을 쓴다', () => {
  for (const kit of NEW) {
    const r = character.resolve(baseCh({ outfit: kit, head: COORDI[kit].head ?? undefined }), 'run');
    assert.equal(r.kit, kit);
    assert.ok(r.src.endsWith(`${person}-L3-run-${kit}.webp`), r.src);
    assert.equal(r.srcSmall, r.src);                       // 작은 그림 빼기
    assert.equal(r.shoeHex, COORDI[kit].shoes);
    assert.equal(r.soleHex, COORDI[kit].sole);
    assert.equal(r.socksHex, COORDI[kit].socks);
    assert.equal(r.head, COORDI[kit].head);
    assert.equal(character.figureSrc(baseCh({ outfit: kit }), 'run', true), r.src);
  }
  // 이용자가 고른 신발 색이 먼저이고(밑창 색은 뺀다), 고른 양말 색도 먼저다
  const mine = character.resolve(baseCh({ outfit: 'charcoal-sage', skinColors: { shoes: '#c6ff3d', socks: '#2b3463' } }), 'run');
  assert.equal(mine.shoeHex, '#c6ff3d'); assert.equal(mine.soleHex, null); assert.equal(mine.socksHex, '#2b3463');
  // 코디가 없는 옷(기본 반팔)은 예전처럼 성능 신발 색, 양말·밑창 없음
  const basic = character.resolve(baseCh({ outfit: 'basic' }), 'stand');
  assert.equal(basic.soleHex, null); assert.equal(basic.socksHex, null);
  // 머리 소품은 어느 옷에도 얹고, 모르는 이름(선글라스 등)은 무시한다
  assert.equal(character.resolve(baseCh({ outfit: 'basic', head: 'cap-cream' }), 'stand').head, 'cap-cream');
  assert.equal(character.resolve(baseCh({ head: 'sunglasses-sport' }), 'stand').head, null);
});

test('홈·옷장·인증 카드·영상·대결이 모두 같은 그림 길(resolve → wholeLook)을 지난다: 코디 칠하기와 소품이 그 안에 있다', () => {
  const src = readFileSync(join(APP, 'character/index.js'), 'utf8');
  assert.match(src, /sole: r\.soleHex \? hexToLab\(r\.soleHex\)/);
  assert.match(src, /socks: r\.socksHex \? hexToLab\(r\.socksHex\)/);
  assert.match(src, /headSrc\(move \? .*'-run'\) : r\.baseId, r\.head\)/);   // 달리기 컷은 첫 컷 덧그림을 옮겨 얹는다(2026-12-06)
  assert.match(src, /r\.soleHex \|\| '', r\.socksHex \|\| '', r\.head \|\| ''/);   // 그림 기억(캐시) 열쇠에도 들어간다
  for (const f of ['run/index.js', 'game/lib/data.js', 'screens/home.js', 'screens/wardrobe.js']) assert.match(readFileSync(join(APP, f), 'utf8'), /shownCharacter/, f);
  const tint = readFileSync(join(APP, 'character/tint.js'), 'utf8');
  assert.match(tint, /sh \* \(1 - zs\)/);   // 갑피는 밑창 띠를 남긴다
});

test('한 옷에는 한 길: 어떤 아이템에도 값이 둘("또는") 붙지 않는다', () => {
  for (const i of ITEMS) {
    assert.ok(!(i.price && i.sweat), i.id);
    assert.doesNotMatch(String(i.how ?? ''), /또는/, i.id);
  }
  const money = new Set(SHOP.money.map(p => p.id)), sweat = new Set(SHOP.sweat.map(p => p.id));
  for (const id of money) assert.ok(!sweat.has(id), id);
  // 세트 구성품은 땀방울로도 돈으로도 따로 팔지 않는다
  for (const set of SETS) for (const id of set.items) { assert.ok(!sweat.has(id) && !money.has(id), id); assert.equal(acquireOf(item(id)).kind, 'set', id); }
  // 돈으로 파는 것은 완성 코디 세트뿐(6,600원 가설, 결제 준비 중)
  assert.ok(SHOP.money.length === 2 && SHOP.money.every(p => p.set && p.price === 6600 && p.later));
  // 한 아이템이 상점 길과 받는 길을 함께 갖지 않는다
  for (const i of ITEMS) {
    const way = acquireOf(i);
    if (way.kind === 'set') assert.ok(!sweat.has(i.id) && !money.has(i.id) && setById(i.set), i.id);
    if (i.unlock || i.source === 'milestone' || i.source === 'start' || i.source === 'gift') assert.ok(!sweat.has(i.id) && !money.has(i.id), i.id);
  }
});

test('값(가설): 차콜 세이지 400, 배색 9종 250, 크림 캡 200, 신발 색 150, 양말 색 100. 레이스 킷·하프집은 팔지 않는다', () => {
  const price = id => SHOP.sweat.find(p => p.id === id)?.price;
  assert.equal(price('outfit-charcoal-sage'), 400);
  const tints = ITEMS.filter(i => i.slot === 'outfit' && !i.shape && i.key !== 'basic');
  assert.equal(tints.length, 9);
  for (const i of tints) { assert.equal(price(i.id), i.source === 'event' ? undefined : 250, i.id); assert.equal(i.price, undefined, i.id); }   // 행사 전용 3벌은 상점에 없다(2026-12-08 A16)
  assert.equal(tints.filter(i => i.source === 'event').length, 3);
  assert.equal(price('head-cap-cream'), 200);
  for (const id of ['socks-navy', 'socks-charcoal', 'socks-sage']) assert.equal(price(id), 100);
  for (const i of ITEMS.filter(i => i.slot === 'skinShoes' && i.source === 'shop')) assert.equal(price(i.id), 150, i.id);
  for (const id of ['outfit-race', 'outfit-halfzip', 'outfit-jacket']) { assert.equal(price(id), undefined); assert.ok(!SHOP.money.some(p => p.id === id)); }
  assert.ok(!SHOP.sweat.some(p => p.id === 'head-beanie-ivory' || p.id === 'head-cap-black'));
});

test('아이콘·문구: 새 아이템은 앱 안 아이콘이 있고, 이름·받는 법에 등급·재촉·체형 말이 없다', () => {
  const ids = ['outfit-winter-ivory', 'outfit-all-black', 'outfit-charcoal-sage', 'head-beanie-ivory', 'head-cap-black', 'head-cap-cream', 'socks-navy', 'socks-charcoal', 'socks-sage'];
  for (const id of ids) {
    assert.ok(manifest.items[id] && existsSync(join(APP, 'assets/items', manifest.items[id])), id);
    const i = item(id);
    assert.doesNotMatch(`${i.name} ${i.how}`, /등급|프리미엄|한정|지금만|마감|오늘만|서두르|가리|커버|보정|섹시|체형/, id);
  }
  for (const s of [LOOK.shape.setTag, LOOK.shape.setSoonBody, LOOK.tryNote]) assert.doesNotMatch(s, /등급|지금만|마감|오늘만|서두르/);
});

test('한 벌 단위로 입기: 옷을 고르면 신발·양말은 그 옷의 코디로, 가진 세트 소품은 함께. 코디 없는 옷은 신발·양말·소품을 두고, 없는 소품은 씌우지 않는다', () => {
  const store = memory({ appearance: { skin: { shoes: 'skin-shoes-neon', socks: 'socks-sage', head: null } }, inventory: [{ id: 'skin-shoes-neon' }, { id: 'socks-sage' }, { id: 'head-beanie-ivory' }, { id: 'outfit-winter-ivory' }] });
  assert.equal(appearance.wearOutfit(store, item('outfit-winter-ivory'), COORDI['winter-ivory']), 'winter-ivory');
  assert.deepEqual(appearance.read(store).skin, { shoes: null, accessory: null, socks: null, head: 'head-beanie-ivory' });
  const shown = appearance.shownCharacter(store, { outfit: 'winter-ivory', stage: 2 });
  assert.equal(shown.head, 'beanie-ivory');
  // 기본 반팔로 갈아입어도 소품·신발은 그대로(이용자가 고른 것)
  appearance.setSkin(store, 'shoes', 'skin-shoes-neon');
  assert.equal(appearance.wearOutfit(store, item('outfit-basic'), null), 'basic');
  assert.equal(appearance.read(store).skin.shoes, 'skin-shoes-neon');
  // 소품을 가지지 않았으면 올블랙을 입어도 검정 캡을 씌우지 않는다
  const s2 = memory({ inventory: [{ id: 'outfit-all-black' }] });
  appearance.wearOutfit(s2, item('outfit-all-black'), COORDI['all-black']);
  assert.equal(appearance.read(s2).skin.head, null);
  assert.equal(appearance.shownCharacter(s2, { outfit: 'all-black' }).head, undefined);
  // 가지지 않은 소품 id가 저장돼 있어도 그리지 않는다
  const s3 = memory({ appearance: { skin: { head: 'head-cap-cream' } }, inventory: [] });
  assert.equal(appearance.shownCharacter(s3, { outfit: 'basic' }).head, undefined);
});

test('입어 보기: 아직 없는 세트 옷도 코디째(신발·양말은 옷 색, 세트 소품까지), 소품·양말은 낱개로 입혀 본다. 인증 카드 미리 보기는 견본 길만', () => {
  const store = memory({ character: { name: '러너', look: { person }, bodyType: PEOPLE[person].bodyType, stage: 2, outfit: 'basic' },
    appearance: { skin: { shoes: 'skin-shoes-neon' } }, inventory: [{ id: 'skin-shoes-neon' }] });
  const ctx = { store, character, shownCharacter: ch => appearance.shownCharacter(store, ch) };
  const set = dressed(ctx, item('outfit-winter-ivory'));
  assert.equal(set.outfit, 'winter-ivory'); assert.equal(set.head, 'beanie-ivory'); assert.equal(set.skinColors.shoes, null);
  assert.equal(character.resolve(set, 'stand').shoeHex, COORDI['winter-ivory'].shoes);
  assert.equal(dressed(ctx, item('head-cap-cream')).head, 'cap-cream');
  assert.equal(dressed(ctx, item('socks-navy')).skinColors.socks, '#2b3463');
  for (const id of ['head-cap-cream', 'socks-sage', 'outfit-all-black']) assert.ok(isWearable(item(id)), id);
  const src = readFileSync(join(APP, 'screens/look-preview.js'), 'utf8');
  assert.match(src, /drawSkinPreview\(canvas, \{ character:/);   // run 없이 = 견본 길
  assert.doesNotMatch(src, /lastRunWithRoute|store\.get\('runs'\)/);
  assert.doesNotMatch(src, /exportPng|shareFiles|saveFile/);       // 저장·공유 없음
});

test('비공개 시험 숫자: 옷 바꾸기·날, 입어 보기, 저장·공유 때 입은 옷, 세트 값표 누름, 땀방울 첫 구매(한 번만). 길·건강 기록은 없다', () => {
  const store = memory({});
  const day1 = new Date('2026-12-01T03:00:00Z'), day2 = new Date('2026-12-03T03:00:00Z');
  trial.noteOutfitChange(store, 'basic', 'winter-ivory', day1);
  trial.noteOutfitChange(store, 'winter-ivory', 'winter-ivory', day1);   // 같은 옷은 세지 않는다
  trial.noteOutfitChange(store, 'winter-ivory', 'basic', day2);
  trial.noteTryOn(store, 'outfit-all-black'); trial.noteTryOn(store, 'outfit-all-black'); trial.noteTryOn(store, 'outfit-all-black', { card: true });
  trial.noteExport(store, 'share', { outfit: 'winter-ivory', head: 'beanie-ivory', name: '비밀' }, day2);
  trial.noteExport(store, 'save', { outfit: 'basic' }, day2);
  trial.noteSetTap(store, 'set-all-black', day2); trial.noteSetTap(store, 'set-all-black', day2);
  trial.noteSweatBuy(store, 'socks-navy', day1); trial.noteSweatBuy(store, 'head-cap-cream', day2);
  const s = trial.summary(store);
  assert.equal(s.outfitChanges, 2); assert.equal(s.outfitDays, 2);
  assert.deepEqual(s.tryOn, { 'outfit-all-black': 2, 'outfit-all-black#card': 1 });
  assert.deepEqual(s.exports, { 'share:winter-ivory+beanie-ivory': 1, 'save:basic': 1 });
  assert.deepEqual(s.setTaps, { 'set-all-black': 2 });
  assert.deepEqual(s.firstSweatBuy, { id: 'socks-navy', day: '2026-12-01' }); assert.equal(s.sweatBuys, 2);
  assert.doesNotMatch(JSON.stringify(s), /비밀|route|lat|lon|heart|distance/);
  // 문제 보내기·백업에 실린다
  assert.match(readFileSync(join(APP, 'screens/settings.js'), 'utf8'), /diag\.trial = trialStats\.summary\(store\)/);
  assert.match(readFileSync(join(APP, 'core/backup.js'), 'utf8'), /'trialStats'/);
  // 세는 곳이 이어져 있다
  for (const f of ['screens/shop.js', 'screens/wardrobe.js']) assert.match(readFileSync(join(APP, f), 'utf8'), /noteSetTap\(store, set\.id\)/, f);
  assert.match(readFileSync(join(APP, 'screens/shop.js'), 'utf8'), /noteSweatBuy\(store, product\.id\)/);
  assert.match(readFileSync(join(APP, 'screens/wardrobe.js'), 'utf8'), /noteOutfitChange\(store, before, key\)/);
  assert.match(readFileSync(join(APP, 'run/index.js'), 'utf8'), /noteExport\(ctx\.store, action, runnerLook\(ctx\)\?\.look\)/);
});

test('숫자 세기가 고장 나도 앱은 멈추지 않는다(저장소가 거부해도 조용히 넘어간다)', () => {
  const broken = { get: () => null, set: () => { throw new Error('가득'); } };
  assert.doesNotThrow(() => trial.noteSetTap(broken, 'set-winter-ivory'));
  assert.doesNotThrow(() => trial.noteOutfitChange(broken, 'a', 'b'));
});

test('본기지 검수(2026-11-26): 양말 색 3종은 상점에서 감추고(카탈로그에는 남김), 옷 카드는 소품을 작은 아이콘과 함께, 입어 보기는 밝은 무대 바탕', () => {
  for (const id of ['socks-navy', 'socks-charcoal', 'socks-sage']) {
    assert.ok(SHOP.sweat.find(p => p.id === id)?.hidden, id);
    assert.equal(acquireOf(item(id)).kind, 'closed', id);
  }
  assert.match(readFileSync(join(APP, 'screens/outfit-cards.js'), 'utf8'), /itemImg\(headItem, 'rn-outfits__head-img'\)/);
  assert.match(readFileSync(join(APP, 'screens/look-preview.js'), 'utf8'), /radial-gradient\(ellipse at 50% 30%, #eef0f5/);
  assert.match(readFileSync(join(APP, 'screens/wardrobe.js'), 'utf8'), /lookChoices\('socks'\)\.length \? pieceBtn\('socks'\)/);
});
