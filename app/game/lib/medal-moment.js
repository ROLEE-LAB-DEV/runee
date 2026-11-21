import { competition as copy } from '../../copy/competition.js';
import { josa } from '../../copy/josa.js';
import { el, fallbackPicture } from './ui.js';

export function medalSource(character, medal, small = false) {
  const art = medal?.art?.replace(/^badges\//, '').replace(/-s\.webp$/, '');
  return art ? character?.badgeSrc?.(art, { small }) : null;
}

export function openMedalMoment(ctx, list, look = ctx.shownCharacter(ctx.store.get('character'))) {
  const medal = ctx.medals.lib.biggest(list);
  if (!medal) return null;
  const others = list.filter(entry => entry.id !== medal.id);
  const wearing = ctx.store.get('character')?.equipped ?? {};
  const equipped = new Set(Object.values(wearing));
  const gear = ctx.ownedItems().filter(item => equipped.has(item.id));
  const capped = wearing.charm === medal.id && Object.keys(medal.bonus ?? {})
    .some(stat => ctx.engine.gearBonus(gear).cut?.[stat] > 0);
  const stage = el('div', { className: 'rg-medal-stage', 'aria-hidden': 'true' }, fallbackPicture(0));
  const pendant = ctx.medalImg(medal, { cls: 'rg-medal-pendant' });
  stage.append(pendant);
  ctx.character?.image?.(look, 'stand', { size: 200, scale: ctx.character.pixelScale?.() ?? 1 })?.then(image => {
    if (image && stage.isConnected) stage.firstChild.replaceWith(image);
  }).catch(() => {});
  const stat = [ctx.medals.lib.bonusText(medal, ctx.labels.STATS),
    capped ? copy.medalCapped : wearing.charm === medal.id ? copy.medalEquipped : null].filter(Boolean).join(' · ');
  const body = el('div', { className: 'rg-medal-ceremony rn-stack' }, stage,
    el('h3', { className: 'rn-h3' }, copy.medalWon(josa(medal.name, '을/를'))),
    el('p', { className: 'rn-cap' }, stat),
    others.length ? el('p', { className: 'rn-sub' }, copy.otherMedalsWon(others.map(entry => entry.name))) : null,
    el('p', { className: 'rn-sub' }, copy.changeMedal));
  ctx.ui.sound?.('medal', ctx.store.get('settings'));
  return ctx.ui.sheet({ title: '', body, actions: [{ label: copy.confirm, cls: 'primary' }] });
}
