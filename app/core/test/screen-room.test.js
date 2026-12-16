// 화면 방 (2026-11-24, 필수 6~8): 인증 틀 안전 구역, 내 가방, 한 벌 한 카드, 상품 이름·값 표기
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as catalog from '../catalog.js';
import { shapeGroups } from '../../screens/outfit-cards.js';
import { look } from '../../copy/look.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const read = f => readFileSync(join(APP, f), 'utf8');

test('인증 틀: 글자는 틀의 투명한 창 안에 그리고 틀은 맨 위에 그린다(안전 구역)', () => {
  const skins = read('run/lib/skins.js');
  assert.ok(/export function frameSafe\(/.test(skins));
  const card = read('run/lib/card.js');
  assert.ok(card.includes('frameSafe'));
  assert.ok(card.indexOf('frameSafe(') < card.indexOf('if (safe) ctx.restore()') && card.indexOf('if (safe) ctx.restore()') < card.lastIndexOf('drawFrameSkin'), '내용을 창에 가두고 틀을 나중에 그린다');
  assert.ok(read('run/index.js').includes('preloadFrameSkin(skins.frame)'), '틀 그림은 그리기 전에 불러온다');
});

test('출발·도착 가리기 안내 거리는 실제 가린 반경을 쓴다', () => {
  assert.ok(read('run/index.js').includes('route.radiusM'));
});

test('내 가방: 첫 칸이고, 선물 결과에는 바로 입기·가방에서 보기가 있고, 선물을 열면 홈 숫자가 갱신된다', () => {
  const wardrobe = read('screens/wardrobe.js');
  assert.ok(/SECTIONS = \[\s*\['bag'/.test(wardrobe));
  const gift = read('screens/gift-sheet.js');
  assert.ok(gift.includes('LOOK.wearNow') && gift.includes('LOOK.seeInBag'));
  assert.ok(/'gifts'/.test(read('screens/home.js')));
  assert.equal(look.bag.tab, '내 가방');
});

test('한 벌 한 카드: 기본 반팔 색들은 한 묶음, 재킷·레이스 킷·하프집이 뒤를 잇는다', () => {
  const groups = shapeGroups(catalog);
  assert.deepEqual(groups.map(g => g.id), ['tee', 'jacket', 'race', 'halfzip', 'winter-ivory', 'all-black', 'charcoal-sage']);   // 출시 새 옷 3벌(2026-11-26)
  assert.ok(groups[0].items.length >= 4);
  assert.ok(groups[0].items.every(item => !item.shape));
  assert.deepEqual(groups.slice(1).map(g => g.name), ['재킷', '레이스 킷', '하프집', '겨울 아이보리', '올블랙', '차콜 세이지']);
  assert.equal(look.shape.reward.race, '7단계에 받아요');
});

test('상품 이름에 갈래가 붙고, 러닝복 값은 모두 같다', () => {
  const names = [...catalog.SHOP.money, ...catalog.SHOP.sweat].map(p => p.name);
  assert.ok(names.includes('훈련 지도 · 야경'));
  assert.ok(names.includes('인증 카드 테두리 · 벚꽃'));
  // 2026-11-26: 돈으로는 완성 코디 세트만 판다. 배색 러닝복은 모두 땀방울 250 한 값
  assert.ok(catalog.SHOP.money.every(p => p.set && p.price === 6600));
  const frames = catalog.SHOP.sweat.filter(p => p.id.startsWith('frame-'));
  assert.ok(frames.every(p => p.name.startsWith('훈련 지도 · ') || p.name.startsWith('인증 카드 테두리 · ')));
  const prices = new Set(catalog.SHOP.sweat.filter(p => p.id.startsWith('outfit-') && p.name.includes('배색')).map(p => p.price));
  assert.equal(prices.size, 1);
});

test('상점: 값 줄은 "원 / 땀방울"로 이어지고 끝 점이 없으며, 산 틀은 내 마지막 기록에 적용할 수 있다', () => {
  const shop = read('screens/shop.js');
  assert.ok(shop.includes("' / '") && !shop.includes("' · ', part"));
  assert.ok(shop.includes('LOOK.shape.applyLast'));
  assert.equal(look.shape.applyLast, '내 마지막 기록에 적용');
});

test('펫: 이름칸 예시는 "이름을 지어 주세요", 낮잠 친구는 왼쪽 구석, 만남 무대는 그림이 넘치지 않는다', () => {
  assert.equal(look.petNamePh, '이름을 지어 주세요');
  assert.ok(read('screens/pet-meet.js').includes('LOOK.petNamePh'));
  const home = read('screens/home.css');
  assert.ok(/\.home-nap \{[^}]*left: var\(--sp-2\)/.test(home) && !/\.home-nap \{[^}]*right: var\(--sp-3\)/.test(home));
  assert.ok(/\.pm__stage \{[^}]*overflow: hidden/.test(read('screens/pet-meet.css')));
});

test('아래 탭: 가운데 달리기 단추가 탭 줄 안에 들어오고(위로 튀어나오지 않고) 본문은 탭 위에서 끝난다', () => {
  const css = read('design/components.css');
  const bubble = css.match(/\.rn-tab--center \.rn-tab__bubble \{[^}]*\}/)[0];
  assert.ok(/margin-top: 0/.test(bubble) && !/margin-top: -/.test(bubble));
  assert.ok(/padding: 0 var\(--page-x\) calc\(var\(--tabbar-h\)/.test(css));
  assert.ok(Number(read('design/tokens.css').match(/--tabbar-h: (\d+)px/)[1]) >= 64);
});

test('대결 결과: "이번 경기 N위 / M명"만 두고 경기 전 예상과 견주지 않으며(2026-12-16), 입상 없는 순위에는 메달을 그리지 않는다. 배지는 "배지 효과"', () => {
  const result = read('game/lib/result.js');
  assert.ok(result.includes('copy.thisMatch') && result.includes('copy.ofPlayers(') && !result.includes('copy.leagueCompare'));
  assert.ok(result.includes('me.rank <= 3 && wornMedal'));
  assert.equal(look.badgeEffect.startsWith('배지 효과'), true);
  assert.ok(read('screens/wardrobe.js').includes('item.badge ? LOOK.badgeEffect'));
});

test('처음 설정: 화면 스타일 고르기 단계는 빠졌다(설정에서 바꾼다)', () => {
  const onboarding = read('screens/onboarding.js');
  assert.ok(!/styleStep: true, id: 'style'/.test(onboarding));
  assert.ok(read('screens/settings.js').includes('saveStyle'));
});

test('처음 설정: 설문은 3문항, 헬스 연결과 평소 달리기 수준은 한 화면', async () => {
  const { QUESTIONS, emptyAnswers } = await import('../onboarding-data.js');
  assert.deepEqual(QUESTIONS.map(q => q.key), ['freq', 'likes', 'tiresFirst']);
  assert.equal(emptyAnswers().aim, 'unknown');
  const onboarding = read('screens/onboarding.js');
  assert.ok(!/importStep: true, id: 'import'/.test(onboarding));
  assert.ok(/health: true, id: 'health', last: true/.test(onboarding));
});

test('입는 표시 한 규칙: 옷·신발·액세서리는 "입는 중", 배지·메달은 "다는 중". 장착 중 표기는 없다', () => {
  assert.equal(look.wearOn, '입는 중');
  assert.equal(look.pinOn, '다는 중');
  for (const f of ['screens/wardrobe.js', 'screens/growth.js', 'screens/medal-moment.js']) assert.ok(!/장착 중/.test(read(f)) && !(f.includes('medal-moment') && /장착했어요/.test(read(f))), f);
});

test('대결 결과 위에 펫 만남이 바로 뜨지 않고 결과를 닫은 뒤에 뜬다', () => {
  const game = read('game/index.js');
  assert.ok(game.includes('pendingMeet = waiting[0]') && !/if \(waiting\.length\) ctx\.pets\.openMeet/.test(game));
  assert.ok(game.includes('openPendingMeet()'));
});
