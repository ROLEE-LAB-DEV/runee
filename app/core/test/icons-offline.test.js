// 앱 밖 그림(prototype/, art/)에 기대지 않는 아이콘·그림 정리 (2026-11-24, 폰 앱에서 글자 한 자로 깨지던 것)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { ITEMS } from '../catalog.js';
import { manifest } from '../../character/manifest.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const read = rel => readFileSync(join(APP, rel), 'utf8');

test('모든 아이템은 앱 안의 아이콘(매니페스트·art 파일·바탕 아이콘)이 있다 — 시제품 그림(prototype/)만 믿는 아이템이 없다', () => {
  const broken = [];
  for (const item of ITEMS) {
    const own = manifest.items[item.id] && existsSync(join(APP, 'assets/items', manifest.items[item.id]));
    const art = item.art && existsSync(join(APP, 'assets', item.art));
    const base = item.iconBase && manifest.items[item.iconBase] && existsSync(join(APP, 'assets/items', manifest.items[item.iconBase])) && /^#[0-9a-f]{6}$/i.test(item.color || '');
    if (!own && !art && !base) broken.push(item.id);
  }
  // 아이콘 없이 이름 첫 글자만 나오는 것: 아래는 원래부터 그림이 없던 칸(인증 틀 보상 등)이라 따로 센다
  assert.deepEqual(broken.filter(id => !/^frame-/.test(id) && !/^medal-course/.test(id)), []);
});

test('완주 선물 신발·액세서리 24개(2026-12-12 경제 정리 1차에 10개에서 늘림)는 기존 아이콘에 색을 입히고, 단짝 반다나·기본 러닝복은 새 아이콘을 쓴다', () => {
  const gifts = ITEMS.filter(i => i.source === 'gift');
  assert.equal(gifts.length, 24);
  for (const g of gifts) assert.ok(g.iconBase && g.color, g.id);
  assert.equal(manifest.items['pet-bandana-buddy'], 'pet-bandana-buddy.webp');
  assert.equal(manifest.items['outfit-basic'], 'outfit-basic.webp');
});

test('꾸준함·훈련량 배지는 성장 배지 보드와 같은 새 배지 그림을 쓴다(첫 5km·10km 기념, 옛 문신 아이콘 돌려쓰기 없음)', () => {
  for (const id of ['badge-steady-1', 'badge-steady-2', 'badge-steady-3', 'badge-volume-1', 'badge-volume-2', 'badge-volume-3']) {
    const item = ITEMS.find(i => i.id === id);
    assert.equal(item.art, `badges/${id}-s.webp`);
    assert.ok(existsSync(join(APP, 'assets', item.art)), id);
  }
});

test('대회 없음 빈 화면은 앱 안 그림(ui/empty-no-contest.png)을 쓴다', () => {
  assert.ok(existsSync(join(APP, 'assets/ui/empty-no-contest.png')));
  assert.equal((read('screens/contests.js').match(/ui\/empty-no-contest\.png/g) || []).length, 2);
});

test('대결 상대 대체 그림은 앱 안 전신 그림을 가리킨다(앱 밖 art/ 없음)', () => {
  const src = read('game/lib/ui.js');
  assert.ok(!/art\/견본세트/.test(src));
  const people = [...src.matchAll(/const samples = \[([^\]]*)\]/g)][0][1].match(/'([^']+)'/g).map(s => s.slice(1, -1));
  assert.equal(people.length, 6);
  for (const p of people) assert.ok(existsSync(join(APP, `assets/character/whole/${p}-L4-stand-s.webp`)), p);
});

test('배지 보상 문구에 "(준비 중)"이 없다', () => {
  assert.ok(!read('core/badges.js').includes('(준비 중)'));
});
