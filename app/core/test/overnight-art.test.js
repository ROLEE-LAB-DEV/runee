// 밤샘 그림 연결(2026-11-24): 선물 상자·시상대·리그 엠블럼·빈 화면·인증 틀 비율·가슴 패치·지도 테마·대회 포스터/메달·무대 배경 자리
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as character from '../../character/index.js';
import { setJacketData } from '../../character/jacket.js';
import { ITEMS, SHOP, STARTER_IDS } from '../catalog.js';
import { manifest } from '../../character/manifest.js';
import * as appearance from '../appearance.js';
import * as milestones from '../milestones.js';
import { stageBg } from '../stage-bg.js';
import { frameKind, drawFrameSkin, MAP_THEMES, isThemeId, themeName } from '../../run/lib/skins.js';
import { themes } from '../../run/lib/theme.js';
import { sceneKeyOf } from '../../game/lib/share.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const has = rel => existsSync(join(APP, rel));
const read = rel => readFileSync(join(APP, rel), 'utf8');
const memory = (seed = {}) => {
  const data = new Map(Object.entries(seed));
  return { get: (k, f = null) => (data.has(k) ? structuredClone(data.get(k)) : f), has: k => data.has(k), set: (k, v) => data.set(k, structuredClone(v)) };
};

test('그림 파일: 새로 연결한 그림이 모두 앱 안에 있다', () => {
  const files = ['ui/gift-box-closed.webp', 'ui/gift-box-open.webp', 'ui/gift-q-fine.webp', 'ui/gift-q-select.webp', 'ui/gift-q-rare.webp',
    'ui/podium-stage.webp', 'ui/podium-scene-night.jpg', 'ui/bg-stage-alley-dusk.jpg', 'ui/bg-moment-growth.jpg', 'ui/bg-moment-pet.jpg', 'ui/bg-moment-medal.jpg',
    'ui/empty-no-runs.webp', 'ui/empty-growth.webp', 'ui/empty-goals.webp', 'ui/empty-wardrobe.webp', 'ui/empty-medals.webp', 'ui/empty-no-contest.png'];
  for (const n of [...Array(8).keys()].map(i => i + 1).concat('summit')) files.push(`badges/league-${n}-s.webp`);
  for (const k of ['cloud', 'cherry']) for (const r of ['story', 'feed', 'square']) files.push(`ui/frame-${k}-${r}.webp`);
  files.push('ui/frame-dawn.webp', 'ui/frame-dawn-feed.webp', 'ui/frame-dawn-square.webp');
  for (const p of ['finish-5k', 'finish-10k', 'finish-half', 'race-day', 'crew-wave', 'crew-mountain', 'crew-bolt', 'first-test']) for (const s of ['', '-stand', '-run']) files.push(`items/patch-${p}${s}.webp`);
  for (const t of ['dawn', 'sunset', 'snow']) files.push(`items/theme-${t}.webp`);
  for (const c of ['start-cup', 'hill-cup', 'long-cup', 'pet-cup', 'sunrise', 'cherry']) files.push(`ui/poster-${c}.jpg`, `badges/medal-${c}-s.webp`);
  assert.deepEqual(files.filter(f => !has('assets/' + f)), []);
});

test('인증 틀: 카드 비율에 가장 가까운 그림(스토리·피드·정사각)을 고르고, 그림을 못 받았으면 구름·벚꽃은 코드 도형으로 그린다', () => {
  assert.equal(frameKind(1080, 1920), 'story');
  assert.equal(frameKind(1080, 1350), 'feed');
  assert.equal(frameKind(1080, 1080), 'square');
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (...args) => { calls.push(k); return ctx; }, set: () => true });
  drawFrameSkin(ctx, 'frame-cloud', 1080, 1920);
  assert.ok(calls.length > 5, '그림이 없으면 도형');
  calls.length = 0;
  drawFrameSkin(ctx, 'none', 1080, 1920);
  assert.equal(calls.length, 0);
});

test('시상대 공유 그림은 밤 장면 하나로 고정한다(낮 장면 그림은 앱에 없다)', () => {
  for (const hour of [3, 7, 12, 17, 18, 23]) assert.equal(sceneKeyOf(new Date(2026, 10, 24, hour, 0)), 'night');
  assert.ok(!has('assets/ui/podium-scene-day.jpg'));
  assert.ok(!/podium-scene-day/.test(read('game/lib/share.js').replace(/\/\/.*$/gm, '')));
});

test('무대 배경은 켜져 있다: 홈은 저녁 골목(B), 순간 배경(성장·펫·메달)은 새벽 강변 결 3장, 쓰지 않는 후보 파일은 앱에서 뺐다', () => {
  assert.ok(stageBg('home').endsWith('/assets/ui/bg-stage-alley-dusk.jpg') && /^https?:|^file:/.test(stageBg('home')));   // 완전한 주소(css 기준으로 잘못 풀리지 않게)
  assert.ok(stageBg('growth').endsWith('/assets/ui/bg-moment-growth.jpg'));
  assert.ok(stageBg('pet').endsWith('/assets/ui/bg-moment-pet.jpg'));
  assert.ok(stageBg('medal').endsWith('/assets/ui/bg-moment-medal.jpg'));
  assert.equal(stageBg('home', false), null);   // 꺼 두면 예전 모습
  assert.ok(!has('assets/ui/bg-stage-river-dawn.jpg'));
  assert.match(read('screens/home.js'), /stageBg\('home'\)/);
  assert.match(read('run/lib/growth-moment.js'), /stageBg\('growth'\)/);
  assert.match(read('screens/pet-meet.js'), /stageBg\('pet'\)/);
  assert.match(read('screens/medal-moment.js'), /stageBg\('medal'\)/);
});

test('가슴 패치: 7종·능력치 0, 완주 패치는 기록으로·레이스 기념은 9단계·크루는 땀방울 상점', () => {
  const patches = ITEMS.filter(i => i.patch);
  assert.equal(patches.length, 8);   // 7종 + 테스터 기념 첫 시험 패치(2026-12-07)
  for (const p of patches) { assert.equal(p.slot, 'patch'); assert.deepEqual(p.bonus, {}); assert.ok(manifest.items[p.id], p.id); }
  assert.equal(SHOP.sweat.filter(p => p.id.startsWith('patch-crew')).length, 3);
  assert.ok(!SHOP.money.some(p => p.id.startsWith('patch-')));
  const grant = (runs, opts) => { const s = memory({ runs, wallet: {}, inventory: [] }); milestones.grant(s, opts); return s.get('inventory').map(i => i.id).filter(id => id.startsWith('patch-')); };
  const run = m => ({ startedAt: '2026-11-20T08:00:00+09:00', durationSec: 1800, distanceM: m, applied: true });
  assert.deepEqual(grant([], {}), []);
  assert.deepEqual(grant([run(4000)], {}), []);
  assert.ok(grant([run(5200)], {}).includes('patch-finish-5k'));
  assert.ok(!grant([run(5200)], {}).includes('patch-finish-10k'));
  assert.ok(grant([run(21200)], {}).includes('patch-finish-half'));
  assert.deepEqual(grant([], { stage: 8 }), []);
  assert.deepEqual(grant([], { stage: 9 }), ['patch-race-day']);
});

test('가슴 패치와 번호표는 가슴 한 자리에 하나만: 패치를 달면 번호표가 꺼지고, 번호표를 켜면 패치가 빠진다. 가진 패치만 그려진다', () => {
  const s = memory({ inventory: [{ id: 'patch-crew-wave' }], character: { name: '시험', stage: 1, look: { person: 'm' } } });
  appearance.setBib(s, true);
  assert.equal(appearance.read(s).bib, true);
  appearance.setPatch(s, 'patch-crew-wave');
  assert.equal(appearance.read(s).bib, false);
  const shown = appearance.shownCharacter(s, s.get('character'));
  assert.equal(shown.patch, 'patch-crew-wave');
  assert.equal(shown.bib, undefined);
  appearance.setBib(s, true);
  assert.equal(appearance.read(s).patch, null);
  const shown2 = appearance.shownCharacter(s, s.get('character'));
  assert.ok(shown2.bib && !shown2.patch);
  appearance.setPatch(s, 'patch-finish-5k');   // 안 가진 패치
  assert.equal(appearance.shownCharacter(s, s.get('character')).patch, undefined);
});

test('패치는 번호표 자리가 있는 그림(기본·재킷)에서만 resolve에 들어간다', () => {
  const person = Object.keys(character.WHOLE_PEOPLE)[0];
  const ch = { look: { person }, bodyType: character.WHOLE_PEOPLE[person].bodyType, stage: 2, patch: 'patch-race-day', bib: '1234' };
  const r = character.resolve(ch, 'stand');
  assert.equal(r.patch, 'patch-race-day');
  assert.equal(r.bib, null);   // 패치가 있으면 번호표는 그리지 않는다
  assert.equal(character.resolve({ ...ch, patch: '../../x' }, 'stand').patch, null);   // 이름 검사
  const j = character.resolve({ ...ch, outfit: 'jacket' }, 'run');   // 재킷 위에도
  assert.equal(j.patch, 'patch-race-day');
  setJacketData({});
});

test('지도 테마 3종(새벽·노을·눈길): 팔레트·고르기 목록·땀방울 상점(야경과 같은 값)·아이콘', () => {
  for (const [id, name] of [['frame-map-dawn', 'dawn'], ['frame-map-sunset', 'sunset'], ['frame-map-snow', 'snow']]) {
    assert.ok(isThemeId(id), id);
    assert.equal(themeName(id), name);
    assert.ok(themes[name].osm.road_major && themes[name].route_done, name);
    assert.equal(SHOP.sweat.find(p => p.id === id).price, SHOP.sweat.find(p => p.id === 'frame-night-s').price);
    assert.ok(manifest.items[id], id);
  }
  assert.equal(MAP_THEMES.length, 6);   // 2026-12-11: 미니어처 마을(코드로 그린 아이콘, map-theme-diorama.test.js)이 더해졌다
  assert.deepEqual(themes.dawn.osm.water, [143, 184, 232]);   // #8fb8e8
  assert.deepEqual(themes.sunset.route_done, [245, 197, 66]);  // #f5c542
});

test('재킷은 STARTER에 남아 있다(밤샘 연결로 선물 목록이 줄지 않았다)', () => {
  assert.ok(STARTER_IDS.includes('outfit-jacket'));
});

test('빈 화면·리그 엠블럼·선물 상자는 코드가 파일 이름을 가리킨다', () => {
  assert.match(read('screens/records.js'), /ui\/empty-no-runs\.webp/);
  assert.match(read('screens/growth.js'), /ui\/empty-growth\.webp/);
  assert.match(read('screens/growth.js'), /ui\/empty-medals\.webp/);
  assert.match(read('screens/goals.js'), /ui\/empty-goals\.webp/);
  assert.match(read('screens/wardrobe.js'), /ui\/empty-wardrobe\.webp/);
  assert.match(read('core/ui.js'), /league-summit/);
  assert.match(read('screens/home.js'), /leagueEmblem/);
  assert.match(read('screens/gift-sheet.js'), /gift-box-closed/);
  assert.match(read('screens/gift-sheet.js'), /gift-q-rare/);
  assert.match(read('game/lib/share.js'), /podium-scene-night/);
  assert.match(read('game/game.css'), /podium-stage\.webp/);
});

test('밤샘 2차: 배색 러닝복 6종·신발 4종·인증 틀 3종·도장 3종이 상점·고르기·그림에 연결됐다', async () => {
  const { OUTFIT_PALETTES } = await import('../../character/tint.js');
  const { FRAMES } = await import('../../run/lib/skins.js');
  for (const k of ['river-mint', 'cherry-pink', 'maple', 'dawn-slate', 'forest', 'city-mono']) {
    assert.equal(OUTFIT_PALETTES[k].length, 5, k);
    const item = ITEMS.find(i => i.id === 'outfit-' + k);
    assert.ok(item && item.slot === 'outfit' && item.key === k && !Object.keys(item.bonus).length, k);
    if (item.source === 'event') assert.ok(!SHOP.sweat.some(p => p.id === 'outfit-' + k), k);   // 2026-12-08 행사 전용 3벌은 상점에서 뺐다(A16)
    else assert.equal(SHOP.sweat.find(p => p.id === 'outfit-' + k).price, 250);   // 2026-11-26 배색은 땀방울 250만
    assert.ok(manifest.items['outfit-' + k] && has('assets/items/' + manifest.items['outfit-' + k]), k);
    const r = character.resolve({ look: { person: 'm' }, bodyType: 'round', stage: 1, outfit: k }, 'stand');
    assert.equal(r.outfit, k);
  }
  assert.deepEqual(OUTFIT_PALETTES['river-mint'], [[81, -26, 2], [96, -1, 2], [26, -1, -13], [81, -26, 2], null]);
  for (const k of ['lavender', 'olive', 'clay', 'stone']) {
    const item = ITEMS.find(i => i.id === 'skin-shoes-' + k);
    assert.ok(item && item.lookSlot === 'shoes' && /^#[0-9a-f]{6}$/i.test(item.color), k);
    assert.ok(SHOP.sweat.some(p => p.id === 'skin-shoes-' + k && p.price === 150), k);
  }
  for (const k of ['night-river', 'first-snow', 'autumn-leaves']) {
    assert.ok(FRAMES.some(f => f.id === 'frame-' + k), k);
    assert.equal(SHOP.sweat.find(p => p.id === 'frame-' + k).price, SHOP.sweat.find(p => p.id === 'frame-cherry-s').price);
    for (const r of ['story', 'feed', 'square']) assert.ok(has(`assets/ui/frame-${k}-${r}.webp`), k + r);
    assert.ok(has(`assets/items/frame-${k}-icon.webp`));
  }
  for (const s of ['stamp-ran', 'stamp-week-goal', 'stamp-special']) assert.ok(has(`assets/badges/${s}-s.webp`), s);
  assert.match(read('screens/home.js'), /stamp-ran-s\.webp/);
  assert.match(read('screens/home.js'), /stamp-special-s\.webp/);
  assert.match(read('screens/goals.js'), /stamp-week-goal-s\.webp/);
  assert.ok(!read('screens/home.js').includes('event-first-weekend'));   // 이벤트 카드는 이벤트 기능이 생길 때까지 연결하지 않는다
  assert.ok(!OUTFIT_PALETTES['jacket-forest'] === false);   // 재킷 배색 3종은 준비만(상품 없음)
  assert.ok(!ITEMS.some(i => /^jacket-/.test(i.key || '')));
});
