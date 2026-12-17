// 완주 선물을 건네받는 창(개발 5차 라). 상자를 까는 연출이 아니라, 달리기 결과에서 건네받은 선물의 리본을 한 번 눌러 푼다.
// 받은 것은 잠글 때 이미 보관함·지갑에 들어가 있다(core/gift-grant.js). 이 창은 보여 주기만 하고, 다시 굴리기·광고·구매·선물하기를 두지 않는다.
// 문구는 core/gift-copy.js 한 곳.
import { h, button, badge, itemImg, sheet, loadCss } from '../core/ui.js';
import * as gifts from '../core/gifts.js';
import { look as LOOK } from '../copy/look.js';
import { NAME, QUALITY, RARITY, STAT, CATEGORY, TEXT, guaranteeLines, pct } from '../core/gift-copy.js';
import { GIFT_SUMMARY } from '../copy/long-goals.js';
import { ECONOMY } from '../copy/economy.js';
import { SLOT } from '../core/gift-copy.js';

const dateText = key => { const [, m, d] = key.split('-').map(Number); return `${m}월 ${d}일`; };
const keyText = e => (e.kind === 'weekly' ? `${dateText(e.key)} 시작 주` : e.kind === 'collection' ? `배지 ${String(e.key).replace('badges-', '')}개` : dateText(e.key));

/** 이 선물을 열 때의 확률: 원장에 남긴 odds, 없으면 바로 앞 줄의 pity로 엔진에 다시 묻는다 */
function oddsOf(ctx, entry) {
  if (entry.odds) return entry.odds;
  const list = gifts.read(ctx.store);
  const i = list.findIndex(e => e.kind === entry.kind && e.key === entry.key);
  const before = i > 0 ? gifts.lastPity(list.slice(0, i)) : null;
  try { return ctx.engine.giftOdds(entry.kind, before ?? ctx.engine.newGiftPity(), entry.kind === 'collection' ? entry.key : undefined); } catch { return null; }
}

function oddsTable(title, rows) {
  return h('div', { class: 'gift-odds__group' }, h('h4', { class: 'gift-odds__title' }, title),
    h('dl', { class: 'gift-odds__list' }, rows.filter(([, v]) => v > 0).map(([k, v]) => h('div', { class: 'rn-between' }, h('dt', {}, k), h('dd', { class: 'rn-num' }, pct(v))))));
}

/** 선물마다 저장한 확률을 쓴다. 수량과 능력치 후보는 같은 판의 규칙일 때만 덧붙인다. */
export function oddsPanel(ctx, entry) {
  const odds = oddsOf(ctx, entry);
  const rules = entry.version === ctx.engine.GIFT?.version ? ctx.engine.GIFT : null;
  const slotLabel = key => {
    const variants = rules?.variants?.[key];
    return variants ? [SLOT[key], variants.map(stat => STAT[stat]).join('·')].join(' · ') : SLOT[key] ?? key;
  };
  let next = null;
  try { next = ctx.engine.giftOdds('daily', gifts.lastPity(gifts.read(ctx.store)) ?? ctx.engine.newGiftPity()); } catch { next = null; }
  return h('section', { class: 'gift-odds', 'aria-label': TEXT.oddsTitle },
    h('p', { class: 'gift-odds__lead' }, TEXT.oddsFirstLine),
    odds ? h('div', { class: 'rn-stack' },
      h('p', { class: 'rn-sub' }, `${TEXT.oddsThisGift} · ${NAME[entry.kind]}`),
      entry.kind === 'daily' ? oddsTable(TEXT.oddsCategory, Object.entries(odds.category).map(([k, v]) => [CATEGORY[k], v]))
        : h('p', { class: 'rn-sub' }, ECONOMY.oddsBoth),
      odds.category.sweat > 0 && rules?.sweat ? h('p', { class: 'rn-sub' }, ECONOMY.oddsSweat(rules.sweat)) : null,
      odds.slot ? oddsTable(ECONOMY.oddsSlot, Object.entries(odds.slot).map(([k, v]) => [slotLabel(k), v])) : null,
      odds.slot && rules?.variants ? h('p', { class: 'rn-sub' }, ECONOMY.oddsVariants) : null,
      oddsTable(TEXT.oddsQuality, Object.entries(odds.quality).map(([k, v]) => [QUALITY[k], v])),
      odds.category.look > 0 ? oddsTable(TEXT.oddsLook, Object.entries(odds.look).map(([k, v]) => [RARITY[k], v])) : null,
      odds.category.look > 0 ? h('p', { class: 'rn-sub' }, ECONOMY.oddsSkin) : null) : null,
    next ? h('div', { class: 'gift-odds__group' }, h('h4', { class: 'gift-odds__title' }, TEXT.oddsGuarantee),
      h('ul', { class: 'gift-odds__guarantee' }, guaranteeLines(next.left).map(t => h('li', {}, t)))) : null,
    h('p', { class: 'rn-sub' }, TEXT.oddsRule),
    h('p', { class: 'rn-sub' }, ECONOMY.oddsDupe),
    entry.kind === 'collection' ? h('p', { class: 'rn-sub' }, ECONOMY.oddsCollection)
      : h('p', { class: 'rn-sub' }, TEXT.howDaily, ' ', TEXT.howWeekly));
}

// 밤샘 그림(2026-11-24): 선물 상자 닫힘·열림, 품질 표지(우수·특선·희귀). 그림이 안 불러와지면 그림만 빠지고 글자 표지가 남는다.
const art = (name, cls, px) => h('img', { class: cls, src: `assets/ui/${name}.webp`, alt: '', width: px, height: px, onerror: e => e.target.remove() });
const QUALITY_ART = { fine: 'gift-q-fine', select: 'gift-q-select' };
const qualityMark = (quality, rarity) => {
  const name = rarity === 'rare' ? 'gift-q-rare' : QUALITY_ART[quality];
  return name ? art(name, 'gift-item__q', 44) : null;
};

/** 받은 것 하나: 품질 표지를 크게, 숫자는 작게 */
function itemView(ctx, item) {
  if (item.type === 'gear' && item.converted) {
    // 겹친 선물 장비(2026-12-12): 받은 쪽(땀방울)을 앞에 둔다
    return h('div', { class: 'gift-item', 'data-type': 'sweat', 'data-converted': 'gear' },
      h('p', { class: 'gift-item__mark' }, CATEGORY.sweat),
      h('p', { class: 'gift-item__name rn-num' }, `+${item.added ?? item.amount}`),
      h('p', { class: 'rn-sub' }, item.name ? ECONOMY.gearConverted(item.name) : ECONOMY.gearConvertedShort));
  }
  if (item.type === 'gear') {
    const owned = ctx.ownedItems?.().find(i => i.id === item.itemId);
    const [stat, value] = Object.entries(item.bonus || {})[0] || [];
    return h('div', { class: 'gift-item', 'data-quality': item.quality },
      qualityMark(item.quality),
      h('p', { class: 'gift-item__mark' }, QUALITY[item.quality]),
      owned ? itemImg({ ...owned, id: owned.from || owned.id }, 'gift-item__img') : null,
      h('p', { class: 'gift-item__name' }, item.name, item.first ? badge(TEXT.first, 'accent') : null),
      stat ? h('p', { class: 'gift-item__num rn-num' }, `${STAT[stat]} +${value}`) : null,
      h('p', { class: 'rn-sub' }, item.replaced ? (item.swapped ? ECONOMY.gearSwapped(item.name) : ECONOMY.gearUpgraded(item.name, item.replaced.count))
        : TEXT.gearHint));
  }
  if (item.type === 'look') {
    if (item.converted) {
      return h('div', { class: 'gift-item', 'data-rarity': item.rarity },
        qualityMark(null, item.rarity),
        h('p', { class: 'gift-item__mark' }, RARITY[item.rarity]),
        h('p', { class: 'gift-item__name' }, `${CATEGORY.sweat} ${item.added}`),
        h('p', { class: 'rn-sub' }, TEXT.converted));
    }
    return h('div', { class: 'gift-item', 'data-rarity': item.rarity },
      qualityMark(null, item.rarity),
      h('p', { class: 'gift-item__mark' }, item.rarity === 'rare' ? `${RARITY.rare} ${CATEGORY.look}` : CATEGORY.look), // '기본 스킨'은 꾸미기의 기본 모습과 헷갈려서 희귀만 붙인다
      h('span', { class: 'gift-item__swatch', style: { '--swatch': item.color || '#ccc' }, 'aria-hidden': 'true' }),
      h('p', { class: 'gift-item__name' }, item.name, item.first ? badge(TEXT.first, 'accent') : null),
      h('p', { class: 'rn-sub' }, TEXT.wearHint));
  }
  return h('div', { class: 'gift-item', 'data-type': 'sweat' },
    h('p', { class: 'gift-item__mark' }, CATEGORY.sweat),
    h('p', { class: 'gift-item__name rn-num' }, `+${item.added}`),
    null);
}

/** 받은 것 하나를 바로 입는다: 장비는 칸에 장착, 겉모습은 그 칸의 모습으로 */
function wearGift(ctx, item) {
  const { store } = ctx;
  const id = item.itemId ?? item.id;
  const owned = ctx.ownedItems?.().find(entry => entry.id === id);
  if (!owned) return;
  const character = store.get('character');
  // 머리 소품은 그 인물 몫 그림(내 인물 꾸러미, 2026-11-28)이 있어야 쓴다. 없으면 받기 창을 띄우고, 받은 뒤에만 쓴다
  const missing = owned.lookSlot === 'head' && character ? ctx.character?.missingPacks?.({ ...(ctx.shownCharacter?.(character) ?? character), head: owned.look }) ?? [] : [];
  if (missing.length) { import('./pack-download.js').then(m => m.ensurePacks(ctx, missing)).then(r => { if (r?.ok) ctx.appearance?.setSkin(store, 'head', owned.id); }).catch(() => {}); return; }
  if (owned.lookSlot) ctx.appearance?.setSkin(store, owned.lookSlot, owned.id);
  else if (character && ['shoes', 'top', 'accessory'].includes(owned.slot)) store.set('character', { ...character, equipped: { ...(character.equipped ?? {}), [owned.slot]: owned.id } });
}

/** 쌓인 선물 합친 한 장: 땀방울 합계, 장비 개수(품질별), 새 겉모습 이름(여섯까지) */
export function giftTotals(entries, inventory) {
  // 이번 묶음 밖에서 받은 장비가 교체되기도 한다. 옛 원장에는 교체한 id가 없어 실제 가방으로 확인한다.
  const owned = inventory && new Set(inventory.map(item => item.id));
  const replaced = new Set(entries.flatMap(entry => (entry.items ?? []).flatMap(item => item.replaced?.ids ?? [])));
  let sweat = 0;
  const gear = { select: 0, fine: 0, plain: 0 };
  const looks = [];
  let converted = 0;   // 겹쳐서 땀방울로 받은 장비·겉모습 개수
  for (const entry of entries) for (const item of entry.items ?? []) {
    sweat += item.added ?? 0;
    if (item.type !== 'gear' && item.type !== 'look') continue;
    if (item.converted) { converted++; continue; }
    if (item.type === 'look') { looks.push(item.name); continue; }
    converted += item.replaced?.count ?? 0;
    if (replaced.has(item.itemId) || (owned && item.itemId && !owned.has(item.itemId))) continue;
    gear[item.quality] = (gear[item.quality] ?? 0) + 1;
  }
  return { sweat, gear, gearCount: Object.values(gear).reduce((a, b) => a + b, 0), looks, converted };
}
function summaryOf(entries, inventory) {
  const t = giftTotals(entries, inventory);
  const parts = ['select', 'fine', 'plain'].filter(q => t.gear[q]).map(q => `${QUALITY[q]} ${t.gear[q]}개`).join(', ');
  return h('div', { class: 'gift-open', 'data-gift-summary': 'true' },
    t.sweat ? h('p', { class: 'gift-item__name rn-num' }, GIFT_SUMMARY.sweat(t.sweat)) : null,
    t.gearCount ? h('p', { class: 'rn-body rn-num' }, GIFT_SUMMARY.gear(t.gearCount, parts)) : null,
    t.looks.length ? h('p', { class: 'rn-body' }, GIFT_SUMMARY.looks(t.looks.slice(0, 6), Math.max(0, t.looks.length - 6))) : null,
    t.converted && GIFT_SUMMARY.converted ? h('p', { class: 'rn-body', 'data-gift-converted': String(t.converted) }, GIFT_SUMMARY.converted(t.converted)) : null);
}

/** 모두 열기(2026-12-12): 리본 없이 한 번에 열어 받은 것을 목록으로 보인다. 푼 것은 모두 "본 것"으로 남긴다. 확률 보기는 선물마다 그대로 */
function openAll(ctx, entries) {
  gifts.markSeen(ctx.store, entries);
  const best = entries.some(e => e.items.some(item => item.quality === 'select')) ? 'select'
    : entries.some(e => e.items.some(item => item.quality === 'fine' || item.rarity === 'rare')) ? 'fine' : 'plain';
  ctx.ui?.giftSound?.(best, ctx.store.get('settings'));
  const rows = () => entries.map(entry => {
      const odds = h('div', { hidden: true });
      const oddsBtn = button(TEXT.oddsButton, () => {
        if (odds.hidden) odds.replaceChildren(oddsPanel(ctx, entry));
        odds.hidden = !odds.hidden;
        oddsBtn.setAttribute('aria-expanded', String(!odds.hidden));
      }, 'ghost');
      oddsBtn.setAttribute('aria-expanded', 'false');
      return h('div', { class: 'gift-open', 'data-kind': entry.kind },
        h('p', { class: 'gift-open__name' }, NAME[entry.kind], h('span', { class: 'rn-sub' }, ' · ', keyText(entry))),
        ...entry.items.map(item => itemView(ctx, item)), oddsBtn, odds);
    });
  // 일곱 개 넘으면 합친 한 장을 먼저 보이고, 선물마다의 목록(확률 보기 포함)은 "하나씩 보기"를 펼칠 때 그린다
  const many = entries.length > GIFT_SUMMARY.from;
  let list = null;
  if (many) {
    const each = h('details', { class: 'gift-sheet__each' }, h('summary', { class: 'rn-item__title' }, GIFT_SUMMARY.each(entries.length)));
    each.addEventListener('toggle', () => { if (each.open && !each.dataset.drawn) { each.dataset.drawn = '1'; each.append(...rows()); } });
    list = [summaryOf(entries, ctx.store.get('inventory')), each];
  }
  const body = h('div', { class: 'gift-sheet rn-stack', 'data-open-all': 'true' },
    h('p', { class: 'gift-sheet__count rn-sub' }, TEXT.allTitle(entries.length)),
    ...(many ? list : rows()),
    h('p', { class: 'rn-sub' }, TEXT.saved),
    button(LOOK.seeInBag, () => ctx.navigate?.('wardrobe', { section: 'bag' }), 'soft'));
  return sheet({ title: TEXT.handOver, body, actions: [{ label: TEXT.done }] });
}

/** 건네받는 창. list: 원장 줄 목록(날짜 순서). 하나씩 리본을 풀고, 푼 것은 "본 것"으로 남긴다. options.all: 한 번에 모두 열기 */
export function openGifts(ctx, list, options = {}) {
  loadCss(import.meta.url, 'gift-sheet.css');
  if (options.all && list.length > 1) {
    const order = gifts.read(ctx.store).map(gifts.giftId);
    return openAll(ctx, [...list].sort((a, b) => order.indexOf(gifts.giftId(a)) - order.indexOf(gifts.giftId(b))));
  }
  // 원장 순서(= 연 순서)대로 보인다. 주간 선물은 그 주의 달린 날 선물 뒤에 온다
  const order = gifts.read(ctx.store).map(gifts.giftId);
  const entries = [...list].sort((a, b) => order.indexOf(gifts.giftId(a)) - order.indexOf(gifts.giftId(b)));
  let i = 0;
  const body = h('div', { class: 'gift-sheet rn-stack' });
  const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function draw(opened = false) {
    const entry = entries[i];
    const title = h('p', { class: 'gift-sheet__count rn-sub' }, entries.length > 1 ? `${i + 1} / ${entries.length}` : ''); // 하나뿐이면 창 제목과 겹치지 않게 비운다
    if (!opened) {
      const wrap = h('button', { type: 'button', class: 'gift-wrap', 'data-kind': entry.kind, 'aria-label': `${NAME[entry.kind]} ${TEXT.open}`,
        onclick: () => { gifts.markSeen(ctx.store, [entry]); draw(true); } },
        art('gift-box-closed', 'gift-wrap__box', 120),
        h('span', { class: 'gift-wrap__name' }, NAME[entry.kind]),
        h('span', { class: 'gift-wrap__date rn-sub' }, keyText(entry)),
        h('span', { class: 'gift-wrap__tap' }, TEXT.tapToOpen));
      body.replaceChildren(title, wrap);
      wrap.focus({ preventScroll: true });
      return;
    }
    // 열 때 소리: 수집 선물은 수집 소리, 그 밖에는 품질이 높을수록 소리가 길다(효과음 설정을 따른다)
    const best = entry.items.some(item => item.quality === 'select') ? 'select'
      : entry.items.some(item => item.quality === 'fine' || item.rarity === 'rare') ? 'fine' : 'plain';
    ctx.ui?.[entry.kind === 'collection' ? 'sound' : 'giftSound']?.(entry.kind === 'collection' ? 'collection' : best, ctx.store.get('settings'));
    const odds = h('div', { hidden: true });
    const oddsBtn = button(TEXT.oddsButton, () => {
      if (odds.hidden) odds.replaceChildren(oddsPanel(ctx, entry));
      odds.hidden = !odds.hidden;
      oddsBtn.setAttribute('aria-expanded', String(!odds.hidden));
    }, 'ghost');
    oddsBtn.setAttribute('aria-expanded', 'false');
    const result = h('div', { class: 'gift-open' + (reduce ? '' : ' is-anim'), 'aria-live': 'polite' },
      art('gift-box-open', 'gift-open__box', 96),
      h('p', { class: 'gift-open__name' }, NAME[entry.kind], h('span', { class: 'rn-sub' }, ' · ', keyText(entry))),
      ...entry.items.map(item => itemView(ctx, item)),
      h('p', { class: 'rn-sub' }, TEXT.saved));
    // 받은 것을 바로 입거나 가방에서 보기(2026-11-24). 입는 길은 장비·겉모습 모두 꾸미기 가방과 같다.
    // 나중 선물의 더 좋은 장비로 이미 바뀐(가방에 없는) 것은 입기 단추를 두지 않는다(2026-12-17 버그 사냥 3-9)
    const owned = new Set((ctx.ownedItems?.() ?? []).map(entry => entry.id));
    const gotItems = entry.items.filter(item => (item.type === 'gear' || item.type === 'look') && !item.converted
      && (!ctx.ownedItems || owned.has(item.itemId ?? item.id)));
    const wearBtn = gotItems.length ? button(LOOK.wearNow, () => { wearGift(ctx, gotItems[0]); wearBtn.disabled = true; wearBtn.textContent = LOOK.wearing; }, 'soft') : null;
    const bagBtn = button(LOOK.seeInBag, () => ctx.navigate?.('wardrobe', { section: 'bag' }), 'soft');
    const nextBtn = i < entries.length - 1 ? button(TEXT.next, () => { i += 1; draw(false); }, 'primary block') : null;
    body.replaceChildren(...[title, result, h('div', { class: 'rn-row gift-sheet__acts' }, ...[wearBtn, bagBtn].filter(Boolean)), nextBtn, oddsBtn, odds].filter(Boolean));
    (nextBtn || oddsBtn).focus({ preventScroll: true });
  }

  draw(false);
  return sheet({ title: TEXT.handOver, body, actions: [{ label: TEXT.done }] });
}

/** 결과·홈 화면에 끼우는 작은 카드: 건네받을 선물이 있으면 단추, 이번 주가 다 찼으면 조용한 한 줄(상점 안내 없음) */
export function giftCard(ctx, { weekFull = false } = {}) {
  const pending = ctx.giftsUnseen?.() || [];
  if (!pending.length && !weekFull) return null;
  loadCss(import.meta.url, 'gift-sheet.css');
  const box = h('div', { class: 'gift-card rn-stack' });
  if (pending.length) {
    box.append(h('p', { class: 'gift-card__title' }, pending.length === 1 ? NAME[pending[0].kind] : TEXT.pending(pending.length)),
      ...(pending.length > 1
        ? [button(TEXT.openAll(pending.length), () => ctx.openGifts?.(pending, { all: true }), 'primary block'),
          button(TEXT.oneByOne, () => ctx.openGifts?.(pending), 'ghost block')]
        : [button(TEXT.receive, () => ctx.openGifts?.(pending), 'primary block')]));
  } else box.append(h('p', { class: 'rn-sub' }, TEXT.weekFull));
  return box;
}
