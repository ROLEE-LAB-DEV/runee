import { runHistoryForGrowth } from '../core/run-growth-replay.js';
import { josa } from '../copy/josa.js';
import { LADDER_TEXT } from '../copy/economy.js';
import { QUALITY } from '../copy/terms.js';
import { GOAL_HISTORY, voice } from '../copy/voice.js';
import { ALL_REWARDS } from '../copy/rewards.js';
// 이번 주 달성은 주가 끝난 뒤 정산(core/goals.js settle)에서 센다(2026-12-11)
const GOAL_SETTLE = { counted: '이번 주 달성은 주가 끝난 뒤에 더해져요.', thisWeek: '이번 주 달성으로 주가 끝나면 받아요.' };

const EXAMPLE = { days: '하루 10분 이상 달리면 1회', minutes: '그 주에 달린 시간을 모두 더해요' };

export function mount(container, ctx) {
  const { catalog, engine, goals, goalsLib, labels, store, toast, ui } = ctx;
  const { button, card, empty, h, icon, info, INFO, itemImg, note, sheet } = ui;
  const { ITEMS, itemById } = catalog;
  const { TARGET_CHOICES, GOAL_SWEAT, gradeForAchievement, recentAverage, recommendedChoice, rewardCounts, ladderStep } = goalsLib;
  const { GRADES, SLOTS, STATS } = labels;
  const runs = () => store.get('runs') ?? [];
  const sub = text => h('p', { class: 'rn-sub' }, text);
  const heading = text => h('h2', { class: 'rn-h3' }, text);
  // 주간 목표 사다리(12·16·20번째, 2026-12-13 경제 정리 2차)는 스위치가 켜졌을 때만 보인다
  const ladderOn = () => Boolean(goals.ladderOn?.());
  const rewardLabel = ({ no, grade, ladder, quality }) => {
    const step = ladder || (ladderOn() && ladderStep?.(no)) ? ladderStep(no) : null;
    return step ? LADDER_TEXT.reward(no, quality ?? step.quality) : `${no}번째 달성 · ${GRADES[grade]} 장비 고르기`;
  };
  const unit = target => target.type === 'days' ? '회' : '분';
  const page = h('div', { class: 'rn-page rn-goals' });
  let changingTarget = false;
  let picked = null;
  let closeSheet;

  ui.loadCss(import.meta.url, 'goals.css');
  container.replaceChildren(page);
  if (goals.settle(runs()) > 0) toast(voice('goalDoneToast', GOAL_SWEAT));

  const sameChoice = (a, b) => Boolean(a && b && a.type === b.type && a.n === b.n);
  const labelOf = t => t && (TARGET_CHOICES.find(choice => sameChoice(choice, t))?.label ?? `주 ${t.n}${unit(t)}`);

  function targetCard({ target, nextTarget, changeNow }) {
    const current = target ? `현재 목표 · 주 ${target.n}${unit(target)}` : null;
    const nextLabel = nextTarget ? labelOf(nextTarget) : null;
    const scheduled = nextLabel ? h('div', { class: 'rn-goals__scheduled rn-stack', role: 'status' },
      h('p', { class: 'rn-body' }, `다음 주 월요일부터 ${josa(nextLabel, '으로/로')} 바뀌어요`),
      h('p', { class: 'rn-sub' }, '이번 주는 지금 목표로 세요.'),
      button('바꾸기 취소', () => {
        ctx.saveGoalTarget(target);
        toast('목표 변경을 취소했어요.');
      }, 'ghost')) : null;
    if (target && !changingTarget) {
      return card(h('div', { class: 'rn-stack' },
        h('div', { class: 'rn-between' }, heading(current), button('바꾸기', () => {
          changingTarget = true;
          picked = null;
          render();
          page.querySelector('.rn-choice[aria-pressed="true"]')?.focus();
        }, 'ghost')),
        sub(target.type === 'days' ? EXAMPLE.days : EXAMPLE.minutes),
        scheduled,
        h('div', { class: 'rn-row' }, h('span', { class: 'rn-cap' }, '기록을 세는 법'), info('목표 기록을 세는 법', INFO[target.type === 'days' ? 'goalCount' : 'goalMinutes']))));
    }

    const history = runHistoryForGrowth(store, runs());
    const now = new Date();
    const profile = store.get('profile');
    const avg = recentAverage(history, now, undefined, profile?.joinedAt, store.get('settings'));
    const hint = avg ? null : ctx.onboardingLib?.goalHint?.(profile?.onboarding?.answers ?? {});
    const effective = nextTarget ?? target;
    const shown = picked ?? effective;
    const pick = choice => {
      picked = choice;
      render();
      page.querySelector('.rn-choice[aria-pressed="true"]')?.focus();
    };
    const group = (type, question, avgText) => {
      const hinted = hint?.type === type ? TARGET_CHOICES.find(choice => sameChoice(choice, hint)) : null;
      const recommended = recommendedChoice(history, type, now, profile?.joinedAt, store.get('settings')) ?? hinted;
      return h('section', { class: 'rn-stack rn-goals__group', 'aria-label': question },
        h('div', { class: 'rn-info-row' }, h('h3', { class: 'rn-body rn-goals__question' }, question), info(question, INFO[type === 'days' ? 'goalCount' : 'goalMinutes'])),
        sub(EXAMPLE[type]),
        avg ? sub(avgText) : hinted ? sub('처음 설정 답으로 추천했어요.') : null,
        h('div', { class: 'rn-grid-3 rn-goals__choices' }, TARGET_CHOICES.filter(choice => choice.type === type).map(choice => {
          const isRec = recommended && recommended.n === choice.n;
          const isNow = sameChoice(choice, target);
          return h('button', {
            class: 'rn-choice', type: 'button',
            'aria-pressed': String(sameChoice(choice, shown)),
            onclick: () => pick(choice),
          }, h('span', {}, choice.label), isNow ? h('span', { class: 'rn-goals__rec' }, '지금 목표') : isRec ? h('span', { class: 'rn-goals__rec' }, '추천') : null);
        })));
    };
    const fmt = n => String(Math.round(n * 10) / 10);
    const unchanged = !picked || sameChoice(picked, effective);
    const commit = button(target ? '이 목표로 바꾸기' : '이 목표로 정하기', () => {
      if (!picked) return;
      const choice = picked;
      const firstPick = !target;
      changingTarget = false;
      picked = null;
      ctx.saveGoalTarget(choice);
      toast(firstPick ? `이번 주부터 ${josa(choice.label, '으로/로')} 세요.` : sameChoice(choice, target) ? '목표 변경을 취소했어요.' : changeNow ? `이번 주부터 ${josa(choice.label, '으로/로')} 세요.` : `다음 주 월요일부터 ${josa(choice.label, '으로/로')} 바뀌어요.`);
      page.querySelector('button')?.focus();
    }, 'primary');
    commit.disabled = unchanged;
    return card(h('div', { class: 'rn-stack' },
      h('div', { class: 'rn-between' }, heading(current || '목표 고르기'),
        target ? button('취소', () => {
          changingTarget = false;
          picked = null;
          render();
          page.querySelector('button')?.focus();
        }, 'ghost') : null),
      scheduled,
      sub((target ? (changeNow ? '이번 주 안에는 바로 바뀌어요. ' : '바꾸면 다음 주 월요일부터 적용돼요. ') : '이번 주부터 적용돼요. ') + '어떤 목표든 보상은 같아요.'),
      avg ? null : sub(GOAL_HISTORY.empty),
      group('days', '횟수로 정하기', avg && GOAL_HISTORY.average(avg.weeks, fmt(avg.days), '회')),
      group('minutes', '시간으로 정하기', avg && GOAL_HISTORY.average(avg.weeks, fmt(avg.minutes), '분')),
      h('p', { class: 'rn-sub', role: 'status' }, picked ? `고른 목표 · ${picked.label}` : target ? '바꿀 목표를 골라 주세요.' : '목표를 하나 골라 주세요.'),
      commit));
  }

  function progressCard({ target, days, minutes, met }) {
    if (!target) return null;
    const value = target.type === 'days' ? days : minutes;
    const progress = `이번 주 ${value}${unit(target)} / ${target.n}${unit(target)}`;
    return card(h('div', { class: 'rn-stack' }, heading(progress),
      h('div', {
        class: 'rn-progress rn-progress--lg', role: 'progressbar', 'aria-label': '이번 주 목표 진행',
        'aria-valuemin': 0, 'aria-valuemax': target.n, 'aria-valuenow': Math.min(value, target.n),
        'aria-valuetext': progress, style: { '--val': Math.min(value / target.n, 1) },
      }, h('i', {})),
      met ? h('span', { class: 'rn-goals__stamp rn-row' }, h('img', { class: 'rn-stamp-art', src: 'assets/badges/stamp-week-goal-s.webp', alt: '', width: 28, height: 28, style: { width: '28px', height: '28px', objectFit: 'contain' }, onerror: event => event.target.replaceWith(icon('check')) }), voice('goalDoneStamp')) : null));
  }

  // metNow: 이번 주 목표를 이미 채웠는데 아직 정산 전(주가 끝난 뒤에 센다). "0번 달성 · 1번 남았어요"로 보이지 않게(2026-12-11 첫 주 점검)
  function rewardsCard(achieved, metNow = false) {
    const [next, ...later] = rewardCounts(ladderOn()).filter(no => no > achieved);
    const left = next ? next - achieved - (metNow ? 1 : 0) : 0;
    const gearReward = no => rewardLabel({ no, grade: gradeForAchievement(no) });
    return card(h('div', { class: 'rn-stack' },
      heading(`지금까지 ${achieved}번 달성`),
      sub('쉬는 주가 있어도 달성 횟수는 그대로예요'),
      metNow ? sub(GOAL_SETTLE.counted) : null,
      next ? h('div', { class: 'rn-stack' },
        h('h3', { class: 'rn-body' }, '앞으로 받을 장비'),
        sub(gearReward(next)),
        sub(left > 0 ? `다음 장비 보상까지 ${left}번 남았어요.` : GOAL_SETTLE.thisWeek),
        later.length ? h('details', {}, h('summary', { class: 'rn-sub' }, ALL_REWARDS),
          h('ul', { class: 'rn-goals__rewards rn-sub' }, later.map(no => h('li', {}, gearReward(no))))) : null)
        : sub(`달성할 때마다 땀방울 +${GOAL_SWEAT}`)));
  }

  function gearOptions(title, items, select, hint, quality) {
    let timeText = () => null;
    if (items.length && typeof engine?.gearTimeDelta === 'function') {
      const stats = engine.displayStats(store.get('body'));
      const equippedIds = new Set(Object.values(store.get('character')?.equipped ?? {}));
      const equipped = ctx.ownedItems().filter(item => equippedIds.has(item.id));
      timeText = item => {
        const trialGear = [...equipped.filter(current => current.slot !== item.slot), item];
        const { seconds } = engine.gearTimeDelta(stats, trialGear, 'river-5k');
        if (!Number.isFinite(seconds)) return null;
        const amount = Math.abs(seconds).toFixed(1);
        const sign = Number(amount) === 0 ? '' : seconds < 0 ? '−' : '+';
        return `강변 5km 예상 ${sign}${amount}초`;
      };
    }

    const list = h('ul', { class: 'rn-list' }, items.map(item => {
      const [stat, value] = Object.entries(item.bonus ?? {})[0] ?? [];
      const details = [SLOTS[item.slot], STATS[stat] ? `${STATS[stat].name} +${value}` : null, item.ladder ? QUALITY[item.quality] : null];
      const estimate = item.owned ? LADDER_TEXT.ownedSub(quality ?? item.quality) : timeText(item);
      return h('li', {}, h('button', {
        type: 'button', class: 'rn-item rn-goals__option', onclick: event => select(item, event.currentTarget),
      }, h('span', { class: 'rn-item__thumb', 'aria-hidden': 'true' }, itemImg(item)),
      h('span', { class: 'rn-item__body' },
        h('span', { class: 'rn-item__title' }, item.name),
        h('span', { class: 'rn-item__sub' }, details.filter(Boolean).join(' · ')),
        estimate ? h('span', { class: 'rn-item__sub' }, estimate) : null), icon('chevron')));
    }));
    const body = h('div', { class: 'rn-stack' }, hint ? note(hint) : null,
      items.length ? list : empty('고를 수 있는 장비가 없어요.', null, null, 'ui/empty-goals.webp'));
    closeSheet?.();
    closeSheet = sheet({ title, body });
    return body;
  }

  function openReward(entry) {
    const keepsakeName = id => itemById(id)?.name ?? LADDER_TEXT.frameFallback;
    const body = gearOptions(rewardLabel(entry), goals.options(entry, ITEMS), (item, opener) => {
      const original = [...body.childNodes];
      const confirm = button('고르기', () => {
        const pending = goals.read()?.pending?.some(reward => reward.no === entry.no);
        const available = pending && goals.options(entry, ITEMS).some(option => option.id === item.id);
        const chosen = available && goals.choose(entry.no, item);
        toast(!chosen ? '이 장비를 지금은 고를 수 없어요.' : chosen.keepsake ? LADDER_TEXT.gotKeepsake(keepsakeName(chosen.keepsake))
          : entry.ladder ? LADDER_TEXT.got(item.name) : `${josa(item.name, '을/를')} 골랐어요!`);
        closeSheet();
      }, 'primary');
      const question = !entry.ladder ? `${josa(item.name, '을/를')} 고를까요?`
        : item.owned ? LADDER_TEXT.confirmKeepsake(keepsakeName(item.keepsakeId)) : LADDER_TEXT.confirm(item.name, item.quality);
      body.replaceChildren(h('p', {}, question),
        h('div', { class: 'rn-row' }, confirm, button('다시 고르기', () => {
          body.replaceChildren(...original);
          opener.focus();
        }, 'ghost')));
      confirm.focus();
    }, entry.ladder ? LADDER_TEXT.hint : null, entry.quality);
  }

  function picksCard(picks) {
    const canSwap = goals.canSwap();
    return card(h('div', { class: 'rn-stack' }, heading('지금까지 고른 장비'),
      picks.length ? sub(canSwap ? '같은 종류·등급 안에서 일주일에 한 번 바꿀 수 있어요.' : '이번 주에는 이미 바꿨어요') : null,
      picks.length ? h('ul', { class: 'rn-list' }, picks.map(pick => {
        if (pick.ladder) {
          const owned = pick.keepsakeId ? itemById(pick.keepsakeId) : (store.get('inventory') ?? []).find(entry => entry?.id === pick.itemId);
          return h('li', { class: 'rn-item rn-goals__pick' },
            h('div', { class: 'rn-item__body' },
              h('div', { class: 'rn-item__title' }, owned?.name ?? LADDER_TEXT.missing),
              h('div', { class: 'rn-item__sub' }, pick.keepsakeId ? LADDER_TEXT.keepsakeSub(pick.no) : LADDER_TEXT.pickSub(pick.no, pick.quality)),
              pick.keepsakeId ? null : h('div', { class: 'rn-item__sub' }, LADDER_TEXT.fixed)));
        }
        const item = itemById(pick.itemId);
        const alternatives = ITEMS.filter(option => option.slot === pick.slot && option.grade === pick.grade
          && option.id !== pick.itemId && !option.later);
        const change = button('종류 바꾸기', () => {
          gearOptions('종류 바꾸기', alternatives, replacement => {
            const swapped = goals.swap(pick.itemId, replacement);
            toast(swapped ? `${josa(replacement.name, '으로/로')} 바꿨어요` : '지금은 장비를 바꿀 수 없어요.');
            closeSheet();
          });
        }, 'ghost');
        change.disabled = !canSwap || !alternatives.length;
        change.setAttribute('aria-haspopup', 'dialog');
        return h('li', { class: 'rn-item rn-goals__pick' },
          h('div', { class: 'rn-item__body' },
            h('div', { class: 'rn-item__title' }, item?.name ?? '장비 이름을 찾을 수 없어요'),
            h('div', { class: 'rn-item__sub' }, `${pick.no}번째 · ${GRADES[pick.grade]}`),
            canSwap && !alternatives.length ? h('div', { class: 'rn-item__sub' }, '같은 종류에서 바꿀 장비가 없어요.') : null),
          change);
      })) : sub('아직 고른 장비가 없어요.')));
  }

  function render() {
    const state = goals.read();
    const status = goals.status(runs());
    const pending = state?.pending ?? [];
    const cards = [targetCard(status), progressCard(status), rewardsCard(state?.achieved ?? 0, Boolean(status.met && !state?.settled?.includes(status.weekStart))),
      ...pending.map(entry => h('button', {
        class: 'rn-card rn-card--press rn-goals__reward rn-between', type: 'button', 'aria-haspopup': 'dialog',
        onclick: () => openReward(entry),
      }, h('span', { class: 'rn-card__title' }, rewardLabel(entry)), icon('chevron'))),
      picksCard(state?.picks ?? [])];
    page.replaceChildren(...cards.filter(Boolean));
  }

  render();
  const unsubscribe = ['goals', 'runs'].map(key => store.subscribe(key, render));
  return { unmount() { closeSheet?.(); unsubscribe.forEach(stop => stop()); } };
}
