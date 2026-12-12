import { runnerLooks } from './data.js';
import { memorialName } from '../../copy/engine-text.js';
import { competition as copy } from '../../copy/competition.js';
import { podiumPlaces, resultShare } from './share.js';
import { badge, card, closeButton, distance, el, formatGap, formatTime, hint, icon,
  localNotice, portrait, profile, runnerName, title, titleWithMatchInfo } from './ui.js';

export function resultScreen(ctx, draft, result, rewards, newTitle, strategyLabel, onClose, actions, at, comparison, newMedals) {
  const { places, decisive, course } = result;
  const me = places.find(({ id }) => id === draft.me.id);
  // 출발할 때 경기 전 예상과 같은 판단으로 정해 둔 "다음 작전"(game/index.js). 없으면 예전처럼 여기서 정한다
  const tip = 'tip' in draft ? draft.tip
    : ctx.engine.nextTip?.({ result, meId: me.id, stats: draft.me.stats, course, strategy: me.strategy });
  const forecast = draft.forecastUsed;
  const looks = runnerLooks(ctx.character, draft);
  const cleanups = [];
  const nameOf = ({ id, name }) => id === me.id ? name : runnerName(name);
  const wornMedal = ctx.medals?.lib?.biggest(newMedals ?? []) ?? draft.me.gear.find(item => item.medal);
  const share = resultShare(ctx.character, { course, places, me, at, official: rewards.official }, looks, wornMedal);
  cleanups.push(share.dispose);

  function figure(place, size) {
    const { look, sample } = looks.get(place.id);
    const holder = el('div', { className: 'rg-result-figure', 'aria-hidden': 'true' });
    holder.style.height = size + 'px';
    cleanups.push(portrait(holder, ctx.character, look, 'stand', size, sample));
    if (place.id === me.id && me.rank <= 3 && wornMedal && ctx.medalImg) {
      holder.append(ctx.medalImg(wornMedal, { small: true, cls: 'rg-result-pendant' }));
    }
    return holder;
  }

  const finalists = podiumPlaces(places);
  const stage = me.rank <= 3
    ? el('section', { className: 'rg-podium', 'aria-label': copy.podium }, finalists.map((place) =>
      el('div', { className: 'rg-podium-place rg-podium-place--' + place.rank },
        el('div', { className: 'rg-podium-figure' }, figure(place, place.rank === 1 ? 152 : 134)),
        el('div', { className: 'rg-podium-block' },
          el('strong', { className: 'rn-num' }, place.rank + '위'),
          el('span', { className: 'rg-podium-name' }, nameOf(place), place.id === me.id ? badge('나') : null)))))
    : el('section', { className: 'rg-solo', 'aria-label': draft.me.name + ' (나)' },
      figure(me, 204));

  const lossNote = me.rank > 1 ? el('section', { className: 'rg-section', 'aria-label': '승부 구간과 다음 작전' },
    el('p', { className: 'rn-sub' }, decisive.text),
    tip ? el('p', { className: 'rn-cap' }, el('strong', {}, '다음 작전'), ' · ' + tip.text) : null) : null;

  const table = el('table', { className: 'rg-table' },
    el('thead', {}, el('tr', {}, ['순위', '선수', '기록', '작전'].map((label) => el('th', { scope: 'col' }, label)))),
    el('tbody', {}, places.map((place) => el('tr', { className: place.id === me.id ? 'is-me' : '' },
      el('td', { className: 'rn-num' }, place.rank + '위'),
      el('th', { scope: 'row' }, nameOf(place), place.id === me.id ? ' (나)' : ''),
      el('td', { className: 'rn-num' }, formatTime(place.timeSec, true)),
      el('td', {}, strategyLabel(place.strategy))))));
  const details = el('details', { className: 'rg-panel' },
    el('summary', { className: 'rg-summary' }, '자세히 보기', icon('chevron')),
    el('div', { className: 'rg-panel-body rg-result-detail-body' },
      title('승부가 갈린 구간'), profile(course, decisive),
      hint(distance(decisive.fromM) + ' ~ ' + distance(decisive.toM)),
      el('p', {}, decisive.text),
      el('div', { className: 'rn-row' }, title('전체 순위'), badge(rewards.official ? '리그 러너' : '연습 상대')), table));
  // 대결 땀방울(2026-12-12): 그 주 첫 공식 세 판에 5씩. 땀방울이 안 붙는 판은 "0"을 앞세우지 않고 칭호·기념·기록을 보여 준다.
  // 칸이 하나도 없으면 빈 상자가 되지 않게 기록이 남았다는 말을 둔다(견본: 보통-3-결과.jpg의 빈 상자).
  const weekCount = rewards.weekPaid ?? 0;
  const perWeek = ctx.engine.BATTLE_SWEAT?.perWeek ?? 3;
  const tiles = rewards.official ? [
    rewards.sweat > 0 ? el('div', { className: 'rg-reward-tile' }, icon('sweat'), el('strong', { className: 'rn-num' }, '+' + rewards.sweat),
      hint('땀방울')) : null,
    rewards.title ? el('div', { className: 'rg-reward-tile' + (newTitle ? ' rn-shine' : '') },
      icon('medal'), el('strong', {}, rewards.title), hint(newTitle ? '새 칭호' : '칭호')) : null,
    rewards.keepsake ? el('div', { className: 'rg-reward-tile' },
      icon('medal'), el('strong', {}, memorialName(rewards.keepsake.name)), badge('기념')) : null,
  ].filter(Boolean) : [];
  const sweatNote = !rewards.official ? null
    : rewards.sweatNote === 'paid' ? (weekCount >= perWeek ? copy.weekSweatDoneAfter : copy.weekSweatCount(weekCount, perWeek))
      : rewards.sweatNote === 'rest' ? copy.weekSweatRest
        : rewards.sweatNote === 'week-done' ? copy.weekSweatDoneAfter : null;
  const rewardTiles = rewards.official
    ? el('div', { className: 'rn-stack' },
      tiles.length ? el('div', { className: 'rg-rewards' }, tiles) : el('p', { className: 'rn-sub' }, copy.recordSaved),
      sweatNote ? hint(sweatNote) : null)
    : el('p', { className: 'rn-sub' }, copy.practiceNoReward);
  const gap = me.rank === 1 ? '1위 기록' : '1위와 ' + formatGap(me.gapSec) + ' 차이';
  const rival = rewards.official && places.find(place => place.id === draft.rival?.id);
  const content = el('div', { className: 'rg-screen rg-result', 'data-theme': 'night' },
    el('header', { className: 'rg-immersive-head' }, closeButton(onClose), titleWithMatchInfo(ctx, title('대결 결과', 1), rewards.official),
      badge(rewards.official ? '공식 대결' : '연습 대결')),
    el('section', { className: 'rg-result-hero' },
      el('p', { className: 'rn-sub' }, course.name),
      el('p', { className: 'rn-cap' }, copy.thisMatch),
      el('strong', { className: 'rn-num rg-result-rank' }, String(me.rank), el('small', {}, copy.ofPlayers(places.length))),
      el('p', { className: 'rn-row rg-result-time' }, icon('flag'),
        el('strong', { className: 'rn-num' }, formatTime(me.timeSec, true)), el('span', { className: 'rn-cap' }, gap)),
      forecast ? hint(copy.forecastResult(me.rank, forecast)) : null,
      !forecast && draft.standing ? el('p', { className: 'rn-cap' }, copy.leagueCompare) : null,
      !forecast ? hint(copy.aheadCount(draft.standing)) : null,
      rival ? hint(copy.rivalResult({ name: runnerName(rival.name), gapSec: me.timeSec - rival.timeSec })) : null,
      comparison ? hint(comparison) : null),
    stage,
    lossNote,
    card(title('받은 보상'), rewardTiles),
    details,
    el('div', { className: 'rg-result-actions' }, share.open, actions),
    share.dialog,
    localNotice());
  return { content, dispose() { cleanups.forEach((cleanup) => cleanup()); } };
}
