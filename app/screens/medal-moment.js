// 메달을 땄을 때의 연출(6차, A6 5장): 1.5초 안에 메달이 나타나고 이름이 크게, 능력치는 작게. 한 번 눌러 넘긴다. 효과음 한 번.
// 같은 판에 둘 이상 따면 큰 것 하나만 연출하고 나머지는 한 줄. 문구는 D1 말투 기준(메달은 "따다").
import { h, loadCss, sheet } from '../core/ui.js';
import { josa } from '../copy/josa.js';
import { look as LOOK } from '../copy/look.js';
import { stageBg } from '../core/stage-bg.js';

const artOf = item => String(item.art || '').replace(/^badges\//, '').replace(/-s\.webp$/, '');

/** 메달 그림(큰 것). 그림이 없으면 이름 첫 글자 */
export function medalImg(ctx, item, { small = false, cls = '' } = {}) {
  const box = h('span', { class: ('mm-img ' + cls).trim(), 'aria-hidden': 'true' });
  const img = new Image();
  img.alt = '';
  try { img.src = ctx.character.badgeSrc(artOf(item), { small }); } catch { /* 아래 */ }
  img.onerror = () => { img.remove(); box.classList.add('is-empty'); box.textContent = item.name.slice(0, 1); };
  box.append(img);
  return box;
}

/** 상한 때문에 이 메달의 능력치가 잘렸는가(장착한 장비 전체로 계산) */
function isCut(ctx, medal) {
  try {
    const equipped = new Set(Object.values(ctx.store.get('character')?.equipped ?? {}));
    const gear = ctx.ownedItems().filter(item => equipped.has(item.id));
    const stat = Object.keys(medal.bonus ?? {})[0];
    return Boolean(stat && (ctx.engine.gearBonus(gear).cut?.[stat] ?? 0) > 0);
  } catch { return false; }
}

export function openMedalMoment(ctx, list) {
  if (!list?.length) return null;
  loadCss(import.meta.url, 'medal-moment.css');
  const big = ctx.medals.lib.biggest(list);
  const rest = list.filter(medal => medal.id !== big.id);
  const { STATS } = ctx.labels;
  const equippedNow = ctx.store.get('character')?.equipped?.charm === big.id;
  const cut = isCut(ctx, big);
  const statLine = [ctx.medals.lib.bonusText(big, STATS),
    cut ? '장비 효과 최대치라 더해지지 않아요' : equippedNow ? LOOK.pinnedNow : LOOK.pinnedOther].filter(Boolean).join(' · ');
  const body = h('div', { class: 'mm' },
    h('div', { class: 'mm__stage rn-anim-pop', style: stageBg('medal') ? { '--rn-moment-bg': `url('${stageBg('medal')}')` } : null, 'data-bg': stageBg('medal') ? '1' : null }, medalImg(ctx, big, { cls: 'mm__img--big' })),
    h('h3', { class: 'mm__name' }, `${josa(big.name, '을/를')} 땄어요`),
    h('p', { class: ('mm__stat rn-num' + (cut ? ' mm__stat--cut' : '')) }, statLine),
    rest.length ? h('p', { class: 'rn-sub' }, `${rest.map(medal => medal.name).join(', ')}도 땄어요`) : null,
    h('p', { class: 'rn-sub' }, '메달은 꾸미기 > 배지·메달에서 바꿀 수 있어요.'));
  ctx.ui.sound?.('medal', ctx.store.get('settings'));
  return sheet({ title: '', body, actions: [{ label: '확인', cls: 'primary' }] });
}
