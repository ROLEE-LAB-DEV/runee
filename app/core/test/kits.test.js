// 한 벌 옷 셋(2026-11-24 5차): 재킷·레이스 킷·넥워머 하프집을 같은 방식으로 쓰고, 레이스 킷은 4단계 첫 달성 때, 하프집은 첫 주간 목표를 채울 때 무료로 받는다.
// 용량 안 A(본그림 q85+알파 80, 작은 그림 q80, 지도 5비트 무손실)로 다시 저장한 그림도 같이 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as character from '../../character/index.js';
import { KITS, hasKit, kitOfOutfit, kitOfId, isKitBase, setRaceData } from '../../character/jacket.js';
import { ITEMS, SHOP, STARTER_IDS, acquireOf } from '../catalog.js';
import * as milestones from '../milestones.js';
import { FRAMES, resolveSkins, drawFrameSkin, frameKind } from '../../run/lib/skins.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const WHOLE = join(APP, 'assets/character/whole');
const PEOPLE = character.WHOLE_PEOPLE;
const person = Object.keys(PEOPLE)[0];
const baseCh = (extra = {}, stage = 1) => ({ look: { person }, bodyType: PEOPLE[person].bodyType, stage, ...extra });
// 2026-12-05: 옷 그림이 아직 없는 인물(kits: false)은 기본 옷으로 보여서 빼고 센다. 같은 날 저녁 새 18명의 옷 6벌을 넣어 지금은 32명 모두 센다
const allIds = () => Object.keys(PEOPLE).filter(p => PEOPLE[p].kits !== false).flatMap(p => [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(s => ['stand', 'run'].map(pose => `${p}-L${s}-${pose}`)));
const memory = (seed = {}) => {
  const data = new Map(Object.entries(seed));
  return { get: (k, f = null) => (data.has(k) ? structuredClone(data.get(k)) : f), has: k => data.has(k), set: (k, v) => data.set(k, structuredClone(v)) };
};

// 이 시험은 옷 그림이 앱 안에 실린 꼴(꾸러미 끔)을 본다. 저장소 주소 설정(pack-config.js)에 따라 흔들리지 않게 끈다.
globalThis.RUNEE_PACK_BASE = '';

test('한 벌 옷 이름·그림 id 읽기: race·halfzip·jacket과 그 배색 이름, 다른 옷은 아니다', () => {
  assert.equal(kitOfOutfit('race'), 'race');
  assert.equal(kitOfOutfit('halfzip'), 'halfzip');
  assert.equal(kitOfOutfit('jacket-forest'), 'jacket');
  assert.equal(kitOfOutfit('basic'), null);
  assert.equal(kitOfOutfit('river-mint'), null);
  assert.equal(kitOfId('x-L3-run-race'), 'race');
  assert.equal(kitOfId('x-L3-run'), null);
  assert.ok(isKitBase('race') && isKitBase('halfzip') && isKitBase('jacket') && !isKitBase('jacket-forest'));
});

test('레이스 킷·하프집 그림 자료는 32명 × 9단계 × 서기·달리기 576개가 다 있고, 파일(본그림·지도 3장)도 다 있다(작은 그림은 2026-11-26에 뺐다)', () => {
  for (const kit of ['race', 'halfzip']) {
    const missing = [];
    for (const id of allIds()) {
      if (!hasKit(kit, id)) { missing.push(id + ' (자료)'); continue; }
      for (const tail of ['', '-mask', '-cloth', '-zone']) if (!existsSync(join(WHOLE, `${id}${KITS[kit].suffix}${tail}.webp`))) missing.push(id + tail);
    }
    assert.deepEqual(missing, [], kit);
  }
});

test('레이스 킷·하프집을 입으면 <id>-race·-halfzip 그림과 지도를 쓰고, 그림이 없는 id는 기본 옷으로 돌아간다', () => {
  for (const [kit, outfit] of [['race', 'race'], ['halfzip', 'halfzip']]) {
    const r = character.resolve(baseCh({ outfit }, 6), 'run');
    assert.equal(r.kit, kit);
    assert.equal(r.outfit, outfit);
    assert.ok(r.src.endsWith(`${person}-L6-run${KITS[kit].suffix}.webp`), r.src);
    assert.equal(r.srcSmall, r.src);   // 작은 그림 빼기(A9 5장)
    assert.ok(r.baseSrc.endsWith(`${person}-L6-run.webp`));
    assert.equal(character.figureSrc(baseCh({ outfit }, 6), 'run'), r.src);
  }
  setRaceData({});   // 자료가 없으면 깨지지 않고 기본 옷
  const none = character.resolve(baseCh({ outfit: 'race' }, 4), 'stand');
  assert.equal(none.kit, null); assert.equal(none.outfit, 'basic');
  assert.ok(!none.src.includes('-race'));
});

test('레이스 킷은 7단계(옛 4단계)에 처음 닿으면, 이미 7단계 이상이면 다음 실행 때 받는다(6단계 이하는 못 받는다). 팔지 않는다', async () => {
  const mod = await import('../../character/whole-race.js'); setRaceData(mod);
  const item = ITEMS.find(i => i.id === 'outfit-race');
  assert.equal(item.slot, 'outfit'); assert.equal(item.key, 'race'); assert.deepEqual(item.unlock, { stage: 7 });
  assert.equal(item.source, 'milestone'); assert.ok(!item.price && !item.sweat);
  assert.ok(![...SHOP.money, ...SHOP.sweat].some(p => p.id === 'outfit-race'));
  assert.ok(!STARTER_IDS.includes('outfit-race'));
  const s3 = memory({ runs: [], inventory: [] });
  assert.ok(!milestones.grant(s3, { stage: 6 }).includes('outfit-race'));
  const s4 = memory({ runs: [], inventory: [] });
  assert.ok(milestones.grant(s4, { stage: 7 }).includes('outfit-race'));
  const s5 = memory({ runs: [], inventory: [] });   // 이미 5단계인 기존 이용자: 다음 실행(settleOnStart)에서 같은 길로 받는다
  assert.ok(milestones.grant(s5, { stage: 8 }).includes('outfit-race'));
  assert.deepEqual(milestones.grant(s5, { stage: 8 }), []);   // 두 번 주지 않는다
});

test('금빛 레이스 킷(레이스 킷 기념색, 2026-12-14)은 8단계에 처음 닿으면 받고(7단계는 못 받음), 이미 8단계 이상이면 다음 실행 때 받는다. 팔지 않는다. 레이스 킷 그림을 금빛으로 칠한다', async () => {
  const mod = await import('../../character/whole-race.js'); setRaceData(mod);
  const item = ITEMS.find(i => i.id === 'tint-race-gold');
  assert.equal(item.slot, 'outfit'); assert.equal(item.key, 'race-gold'); assert.equal(item.group, 'race'); assert.deepEqual(item.unlock, { stage: 8 });
  assert.equal(item.source, 'milestone'); assert.ok(!item.price && !item.sweat && !item.rarity);
  assert.equal(item.grade, 0); assert.deepEqual(item.stats ?? {}, {});
  assert.ok(![...SHOP.money, ...SHOP.sweat].some(p => p.id === 'tint-race-gold'));
  assert.ok(!STARTER_IDS.includes('tint-race-gold'));
  assert.equal(acquireOf(item).kind, 'earn');
  const s7 = memory({ runs: [], inventory: [] });
  const got7 = milestones.grant(s7, { stage: 7 });
  assert.ok(got7.includes('outfit-race') && !got7.includes('tint-race-gold'));
  assert.deepEqual(milestones.grant(s7, { stage: 8 }), ['tint-race-gold']);   // 7단계 킷 → 8단계 기념색
  assert.ok(milestones.grant(s7, { stage: 9 }).includes('patch-race-day'));   // → 9단계 패치
  const old = memory({ runs: [], inventory: [{ id: 'outfit-race' }] });   // 이미 9단계인 기존 이용자: 다음 실행에서 같은 길로 받는다
  assert.ok(milestones.grant(old, { stage: 9 }).includes('tint-race-gold'));
  assert.ok(!milestones.grant(old, { stage: 9 }).includes('tint-race-gold'));   // 두 번 주지 않는다
  // 그림: 레이스 킷 그림 + 금빛 배색(상의만), 레이스 킷 그림이 없는 id면 기본 옷
  const { OUTFIT_PALETTES } = await import('../../character/tint.js');
  assert.equal(OUTFIT_PALETTES['race-gold'].length, 5);
  assert.ok(OUTFIT_PALETTES['race-gold'][0] && OUTFIT_PALETTES['race-gold'][1] && !OUTFIT_PALETTES['race-gold'][2]);
  assert.equal(kitOfOutfit('race-gold'), 'race');
  const r = character.resolve(baseCh({ outfit: 'race-gold' }, 8), 'stand');
  assert.equal(r.kit, 'race'); assert.equal(r.outfit, 'race-gold'); assert.ok(r.src.includes('-race'));
});

test('넥워머 하프집은 첫 주간 목표를 채우면 받는다(끝난 주 정산·이번 주 채움 모두), 목표를 안 채웠으면 못 받는다. 팔지 않는다', () => {
  const item = ITEMS.find(i => i.id === 'outfit-halfzip');
  assert.equal(item.slot, 'outfit'); assert.equal(item.key, 'halfzip'); assert.equal(item.source, 'milestone');
  assert.ok(!item.price && !item.sweat && !item.rarity);   // 무작위·상품이 아니다
  assert.ok(![...SHOP.money, ...SHOP.sweat].some(p => p.id === 'outfit-halfzip'));
  const none = memory({ runs: [], inventory: [], goals: null });
  assert.ok(!milestones.grant(none, { stage: 1 }).includes('outfit-halfzip'));
  const noGoalMet = memory({ runs: [], inventory: [], goals: { target: { type: 'days', n: 2 }, startedWeek: '2026-11-16', settled: [], achieved: 0 } });
  assert.ok(!milestones.grant(noGoalMet, { stage: 1 }).includes('outfit-halfzip'));
  const settled = memory({ runs: [], inventory: [], goals: { target: { type: 'days', n: 2 }, startedWeek: '2026-11-09', settled: ['2026-11-09'], achieved: 1 } });
  assert.ok(milestones.grant(settled, { stage: 1 }).includes('outfit-halfzip'));
  const flagged = memory({ runs: [], inventory: [], goals: { target: { type: 'days', n: 2 }, startedWeek: '2026-11-16', settled: [], achieved: 0, firstMetWeek: '2026-11-16' } });
  assert.ok(milestones.grant(flagged, { stage: 1 }).includes('outfit-halfzip'));
});

test('새 배색 상점: 강변 민트·도심 흑백·단풍 주황만 연다. 벚꽃 분홍·새벽 회청·숲길 초록은 상점에서 감추되 카탈로그에는 있고, 값은 땀방울 250 하나(2026-11-26 한 옷 한 길)', () => {
  const open = ['outfit-river-mint', 'outfit-city-mono', 'outfit-maple'], shut = ['outfit-cherry-pink', 'outfit-dawn-slate', 'outfit-forest'];
  for (const id of [...open, ...shut]) assert.ok(ITEMS.some(i => i.id === id), id);
  for (const id of open) {
    assert.ok(!SHOP.money.some(p => p.id === id), id);
    assert.equal(SHOP.sweat.find(p => p.id === id).price, 250); assert.ok(!SHOP.sweat.find(p => p.id === id).hidden);
  }
  // 2026-12-08 A16 사용자 결정 3: 세 벌은 행사 전용으로 옮겨 상점 목록에서 뺐다(감춤이 아니라 뺌)
  for (const id of shut) { assert.ok(!SHOP.money.some(p => p.id === id), id); assert.ok(!SHOP.sweat.some(p => p.id === id), id); assert.equal(ITEMS.find(i => i.id === id).source, 'event', id); }
});

test('담백한 선 틀 2종: 늘 쓸 수 있고(무료) 세 비율 모두 코드로 그린다. 그림 파일은 없다', () => {
  for (const id of ['frame-line-cream', 'frame-line-navy']) {
    assert.ok(FRAMES.find(f => f.id === id)?.owned, id);
    assert.equal(resolveSkins({ frame: id }, []).frame, id);   // 가진 것이 없어도 고를 수 있다
    for (const [w, h] of [[1080, 1920], [1080, 1350], [1080, 1080]]) {
      const calls = [];
      const ctx = new Proxy({}, { get: (_, k) => (...args) => { calls.push(k); return ctx; }, set: () => true });
      drawFrameSkin(ctx, id, w, h);
      assert.ok(calls.includes('stroke') && calls.includes('roundRect'), `${id} ${frameKind(w, h)}`);
    }
    assert.ok(!existsSync(join(APP, `assets/ui/${id}-story.webp`)));
  }
  assert.equal(resolveSkins({ frame: 'frame-cloud' }, []).frame, 'none');   // 산 틀은 그대로 가져야 쓴다
});

test('용량 안 A: 한 벌 옷 그림 합계가 줄었다(세 벌 합쳐 5단계 때 약 80MB, 9단계 그림 뒤 약 135MB 안쪽), 지도는 5비트 값만 쓴다', () => {
  let total = 0;
  for (const f of readdirSync(WHOLE)) if (/-(jacket|race|halfzip)(-s|-mask|-cloth|-zone|-glasses)?\.webp$/.test(f)) total += statSync(join(WHOLE, f)).size;
  assert.ok(total < 150e6, `한 벌 옷 세 벌 ${(total / 1e6).toFixed(1)}MB`);
  assert.ok(total > 75e6);   // 그림이 빠지지 않았다(2026-12-05 저녁: 새 18명 옷까지 다시 32명 몫)
});

test('옷 6벌이 32명 × 1~9단계 × 서기·달리기 모두에 있다(2026-12-05 새 18명 옷 넣음): 빠진 인물 없음, 그림 파일·칠하기 값 있음', async () => {
  const { kitMissingPeople, kitReady } = await import('../../character/jacket.js');
  for (const kit of ['jacket', 'race', 'halfzip', 'winter-ivory', 'charcoal-sage', 'all-black']) {
    assert.deepEqual(kitMissingPeople(kit), [], kit);
    assert.equal(kitReady(kit), true, kit);
    for (const p of Object.keys(character.WHOLE_PEOPLE)) for (const id of [`${p}-L1-stand`, `${p}-L5-run`, `${p}-L9-run`]) {
      for (const x of ['', '-mask', '-cloth', '-zone']) assert.ok(existsSync(join(WHOLE, `${id}-${kit}${x}.webp`)), `${id}-${kit}${x}`);
    }
  }
});

test('문구: 한 벌 옷 이름·받는 법에 가리기·커버·보정·섹시 같은 말이 없다', () => {
  for (const id of ['outfit-race', 'outfit-halfzip']) {
    const item = ITEMS.find(i => i.id === id);
    assert.doesNotMatch(`${item.name} ${item.how}`, /가리|커버|보정|섹시|체형/);
  }
  const src = readFileSync(join(APP, 'core/catalog.js'), 'utf8');
  assert.ok(src.includes('7단계에 처음 오르면') && src.includes('첫 주간 목표를 채우면'));
});

test('아직 없는 아이템 안내(6차): 상점 상태(hidden·later)와 받는 법이 어긋나지 않는다', () => {
  const get = id => ITEMS.find(i => i.id === id);
  assert.equal(acquireOf(get('outfit-race')).kind, 'earn');
  assert.equal(acquireOf(get('outfit-race')).how, '7단계에 처음 오르면 받아요');
  assert.equal(acquireOf(get('outfit-halfzip')).how, '첫 주간 목표를 채우면 받아요');
  for (const id of ['outfit-cherry-pink', 'outfit-dawn-slate', 'outfit-forest']) assert.equal(acquireOf(get(id)).kind, 'event', id);   // 2026-12-08 행사 전용(A16): 선물함으로만, 가졌을 때만 보인다(secret)
  for (const id of ['outfit-river-mint', 'outfit-city-mono', 'outfit-maple', 'outfit-dawn']) assert.equal(acquireOf(get(id)).kind, 'shop', id);
  assert.equal(acquireOf(get('skin-acc-red')).kind, 'closed');   // 액세서리 색은 그림이 없어 감춘다(2026-12-17 후속, 전에는 '나중에'로 soon)
  // 모든 아이템: 상점에서 산다고 안내하는 것은 정말 상점에서 열려 있고, 받는 법이 있는 것은 how가 있다
  for (const item of ITEMS) {
    const way = acquireOf(item);
    const products = [...SHOP.money, ...SHOP.sweat].filter(p => p.id === item.id);
    if (way.kind === 'shop') assert.ok(products.some(p => !p.hidden && !p.later), item.id);
    if (way.kind === 'earn') { assert.ok(!products.length, item.id); if (item.slot === 'outfit' || item.patch) assert.ok(item.how, item.id); }
    if (item.source === 'shop' && !products.length) assert.equal(way.kind, 'closed', item.id);
  }
  const wardrobe = readFileSync(join(APP, 'screens/wardrobe.js'), 'utf8');
  assert.ok(wardrobe.includes('acquireOf(item)') && wardrobe.includes("kind !== 'closed'"));
});

test('무대 배경(6차): 꾸미기·성장 무대도 같은 저녁 골목 그림을 받고, 캐릭터가 또렷하도록 옅은 막을 깐다', () => {
  for (const f of ['screens/wardrobe.js', 'screens/growth.js']) assert.match(readFileSync(join(APP, f), 'utf8'), /stageBg\('home'\)/, f);
  const css = readFileSync(join(APP, 'design/components.css'), 'utf8');
  assert.ok(css.includes('.rn-stage[data-bg]') && css.includes('rgba(10, 14, 26, .34)'));
});
