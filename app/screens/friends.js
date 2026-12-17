// 친구 러너 친선전 화면 (2026-11-24 1차, design/A8 2-5). 서버 없이: 러너 코드 만들기 → 친구 코드 넣기 → 사본과 연습 대결.
// 보상·성장·메달·땀방울은 건드리지 않고, 공식 대결 횟수(하루 3번)와도 따로다. 기록은 store 'friends'에만 남는다.
import { friends as T } from '../copy/friends.js';
import * as code from '../core/runner-code.js';
import * as book from '../core/friends.js';
import * as native from '../core/native.js';
import { birthPicker, check } from '../core/birth-picker.js';
import { playerData, seedOf } from '../game/lib/data.js';
import { cardCopy } from '../copy/card.js';
import { challengeBlob } from './challenge-card.js';

const DEFAULT_COURSE = 'river-5k';

export function mount(container, ctx) {
  const { store, engine, navigate, ui } = ctx;
  const { h, card, button, note, sheet, toast, header, badge } = ui;
  ui.loadCss(import.meta.url, 'friends.css');

  const page = h('div', { class: 'rn-page rn-friends' });
  container.replaceChildren(page);
  let cleanups = [];
  let closeSheet = null;
  let myCode = null;          // { kind, text }
  let match = null;           // { friendId, courseId, strategy }
  const dispose = () => { cleanups.forEach(fn => { try { fn(); } catch { /* 그림 정리 실패는 무시 */ } }); cleanups = []; };

  const profile = () => store.get('profile') ?? {};
  const fmtTime = sec => { const t = Math.round(sec * 100); return Math.floor(t / 6000) + ':' + (((t % 6000) / 100).toFixed(2)).padStart(5, '0'); };

  // 러너 그림: 그림 모듈이 못 그리면 그림만 빠진다
  function figure(look, size = 150) {
    const holder = h('div', { class: 'rn-friends__figure', 'aria-hidden': 'true' });
    holder.style.height = size + 'px';
    try {
      const view = ctx.character?.render?.(holder, look, { pose: 'stand', size });
      cleanups.push(() => view?.destroy?.());
    } catch { /* 그림 없이 이름만 */ }
    return holder;
  }
  const lookOfFriend = f => ({ id: 'friend', name: f.name, look: f.look, bodyType: f.bodyType, outfit: f.outfit, stage: f.stage });

  // ───── 메인 ─────
  function main() {
    dispose();
    closeSheet?.();
    const gate = book.gate(profile());
    const kids = [header(T.title, T.sub), note(T.rule), note(T.noServer, 'lock')];
    if (gate !== 'ok') kids.push(ageCard(gate));
    else kids.push(sendCard(), getCard(), listCard(), footerCard());
    kids.push(button(T.back, () => navigate('contests'), 'block'));
    page.replaceChildren(...kids.filter(Boolean));
  }

  // 만 14세 확인 (생년월일은 이 폰에만)
  function ageCard(gate) {
    if (gate === 'under') {
      return card(h('p', {}, T.under));
    }
    const picker = birthPicker();
    const msg = h('p', { id: 'rn-friends-birth-msg', class: 'rn-sub', 'aria-live': 'polite' });
    return card(h('div', { class: 'rn-stack' },
      h('h2', { class: 'rn-h2' }, T.ageTitle), h('p', { class: 'rn-sub' }, T.ageBody),
      h('p', { class: 'rn-sub' }, T.birthHint), picker.element, msg,
      button(T.ageSave, () => {
        const state = check(picker.value());
        if (state === 'ok' && book.saveBirthDate(store, picker.value())) {
          ctx.onBirthSaved?.();
          main();
        }
        else msg.textContent = state === 'empty' ? T.birthPick : T.ageBad;
      }, 'primary block')));
  }

  // ───── 내 러너 코드 보내기 ─────
  function myInput(kind) {
    const data = playerData(ctx);
    const character = store.get('character') ?? {};
    const gear = engine.gearBonus(data.me.gear).total;
    return { kind, name: character.name || data.me.name, look: { person: character.look?.person, hairColor: character.look?.hairColor, eyewear: character.look?.eyewear },
      outfit: character.outfit ?? 'basic', bodyType: character.bodyType, stage: data.stage, stats: data.me.stats, gear };
  }

  function sendCard() {
    const out = h('div', { class: 'rn-stack' });
    const draw = () => {
      if (!myCode) { out.replaceChildren(); return; }
      const area = h('textarea', { class: 'rn-friends__code', readonly: true, rows: 5, 'aria-label': T.codeLabel }, myCode.text);
      area.addEventListener('focus', () => area.select());
      out.replaceChildren(...[h('label', {}, T.codeLabel), area,
        myCode.kind === 'l' ? h('p', { class: 'rn-sub' }, T.lookNote) : null,
        h('div', { class: 'rn-friends__row' }, button(T.share, shareIt, 'primary'), button(T.copy, copyIt, 'soft'))].filter(Boolean));
    };
    const make = kind => { myCode = { kind, text: code.makeCode(myInput(kind)) }; draw(); };
    const message = () => code.shareText(myCode.text);
    async function copyIt() { if (await copyText(message())) toast(T.copied); else toast(T.shareFail); }
    async function shareIt() {
      const text = message();
      const sent = await native.shareText(text, { title: T.shareTitle });
      if (sent) return;   // 보냄 또는 사용자가 닫음
      try {
        if (navigator.share) { await navigator.share({ title: T.shareTitle, text }); return; }
      } catch (error) { if (error?.name === 'AbortError') return; }
      if (await copyText(text)) toast(T.copied); else toast(T.shareFail);
    }
    return card(h('div', { class: 'rn-stack' },
      h('h2', { class: 'rn-h2' }, T.sendTitle),
      h('p', { class: 'rn-sub' }, T.sendHas),
      h('ul', { class: 'rn-friends__contents' }, code.CONTENT_FIELDS.d.map(label => h('li', {}, label))),
      note(T.sendNever, 'shield'), note(T.sendRetract, 'info'), h('p', { class: 'rn-cap' }, T.sendTrend),
      h('div', { class: 'rn-friends__row' }, button(T.makeDuel, () => make('d'), 'primary'), button(T.makeLook, () => make('l'), 'soft')),
      out));
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  }

  // ───── 친구 코드 넣기 ─────
  function getCard() {
    const area = h('textarea', { id: 'rn-friends-in', class: 'rn-friends__code', rows: 4, 'aria-label': T.codeInput, placeholder: 'RC1-…' });
    const name = h('input', { type: 'text', id: 'rn-friends-name', maxlength: '10', placeholder: T.namePh, autocomplete: 'off', 'aria-label': T.nameInput });
    const msg = h('p', { class: 'rn-sub', role: 'status', 'aria-live': 'polite' });
    const submit = () => {
      const parsed = code.parseCode(area.value);
      if (!parsed.ok) { msg.textContent = code.REASONS[parsed.reason]; return; }
      const result = book.add(store, parsed.data, { name: name.value, sum: parsed.sum });
      if (!result.ok) { msg.textContent = result.reason === 'dup' ? T.dup : result.reason === 'full' ? T.full : T.kindLook; return; }
      toast(T.added(result.entry.name));
      main();
    };
    return card(h('div', { class: 'rn-stack' },
      h('h2', { class: 'rn-h2' }, T.getTitle), h('p', { class: 'rn-sub' }, T.getHint),
      h('label', { for: area.id }, T.codeInput), area,
      h('label', { for: name.id }, T.nameInput), name, msg,
      button(T.add, submit, 'primary block')));
  }

  // ───── 친구 러너 목록 ─────
  function listCard() {
    const { list, record } = book.read(store);
    const rows = list.map(friend => {
      const weeks = code.weeksOld(friend.week);
      const r = record[friend.id];
      const old = weeks != null && weeks >= 2;
      return h('li', { class: 'rn-card rn-card--tight rn-friends__item', 'data-friend': friend.id },
        h('div', { class: 'rn-friends__head' }, h('strong', {}, friend.name), weeks != null ? badge(T.weeksAgo(weeks)) : null),
        old ? h('p', { class: 'rn-cap' }, T.oldNote(weeks)) : null,
        h('p', { class: 'rn-cap' }, r ? T.record(r) : T.recordNone),
        h('div', { class: 'rn-friends__row' },
          button(T.play, () => pickMatch(friend), 'primary'),
          button(T.rename, () => renameSheet(friend), 'soft'),
          old ? button(T.askNew, () => askNew(friend), 'soft') : null));
    });
    return card(h('div', { class: 'rn-stack' }, h('h2', { class: 'rn-h2' }, T.listTitle),
      rows.length ? h('ul', { class: 'rn-friends__list' }, rows) : h('p', { class: 'rn-sub' }, T.listEmpty)));
  }

  async function askNew() {
    const sent = await native.shareText(T.askText, { title: T.shareTitle });
    if (sent) return;
    if (await copyText(T.askText)) toast(T.copied);
  }

  function renameSheet(friend) {
    const input = h('input', { type: 'text', maxlength: '10', value: friend.name, 'aria-label': T.renameTitle });
    closeSheet = sheet({ title: T.renameTitle, body: [input],
      actions: [{ label: T.save, cls: 'primary', onclick: () => { if (!book.rename(store, friend.id, input.value)) return false; main(); } }, { label: T.no }] });
  }

  function confirmSheet(message, onYes) {
    closeSheet = sheet({ title: T.yes, body: [h('p', {}, message)], actions: [{ label: T.yes, cls: 'primary', onclick: () => { onYes(); toast(T.cleared); main(); } }, { label: T.no }] });
  }

  function footerCard() {
    const { list, record } = book.read(store);
    if (!list.length && !Object.keys(record).length) return null;
    return card(h('div', { class: 'rn-stack' },
      ...list.map(f => h('div', { class: 'rn-friends__row rn-friends__manage' }, h('span', {}, f.name),
        button(T.clearRecord, () => confirmSheet(T.confirmClearRecord(f.name), () => book.clearRecord(store, f.id)), 'soft sm'),
        button(T.remove, () => confirmSheet(T.confirmRemove(f.name), () => book.remove(store, f.id)), 'soft sm'))),
      button(T.clearAll, () => confirmSheet(T.confirmClearAll, () => book.clearAll(store)), 'soft block')));
  }

  // ───── 겨루기 ─────
  function pickMatch(friend, keep = null) {
    dispose();
    const courses = engine.COURSES ?? [];
    match = { friendId: friend.id, courseId: keep?.courseId ?? (courses.find(c => c.id === DEFAULT_COURSE) ?? courses[0])?.id, strategy: keep?.strategy ?? null };
    drawPick(friend);
  }

  function drawPick(friend) {
    dispose();
    const me = playerData(ctx);
    const course = engine.COURSES.find(c => c.id === match.courseId);
    const { suggested } = engine.describeStrategy(me.me.stats, course);
    match.strategy = match.strategy ?? suggested;
    const courseButtons = engine.COURSES.map(c => h('button', { type: 'button', class: 'rn-chip', 'aria-pressed': String(c.id === match.courseId), onclick: () => { match.courseId = c.id; match.strategy = null; drawPick(friend); } }, c.name));
    const planButtons = engine.STRATEGIES.map(p => h('button', { type: 'button', class: 'rn-chip', 'aria-pressed': String(p.id === match.strategy), onclick: () => { match.strategy = p.id; drawPick(friend); } }, T.strategy[p.id] ?? p.id));
    page.replaceChildren(
      header(T.matchTitle(friend.name), T.rule),
      card(h('div', { class: 'rn-friends__duo' },
        h('div', {}, figure(me.look), h('p', { class: 'rn-cap' }, T.me)),
        h('div', {}, figure(lookOfFriend(friend)), h('p', { class: 'rn-cap' }, friend.name)))),
      card(h('div', { class: 'rn-stack' }, h('h2', { class: 'rn-h3' }, T.courseTitle), h('div', { class: 'rn-chips', role: 'group', 'aria-label': T.courseTitle }, courseButtons),
        h('p', { class: 'rn-cap' }, course.hint ?? ''),
        h('h2', { class: 'rn-h3' }, T.strategyTitle), h('div', { class: 'rn-chips', role: 'group', 'aria-label': T.strategyTitle }, planButtons))),
      button(T.start, () => run(friend), 'primary block'),
      button(T.toList, main, 'block'));
  }

  function friendEntrant(friend) {
    const course = engine.COURSES.find(c => c.id === match.courseId);
    const strategy = engine.describeStrategy(friend.stats, course).suggested;
    return { id: 'friend-' + friend.id, name: friend.name, stats: { ...friend.stats }, gear: [{ slot: 'shoes', bonus: { ...friend.gear } }], strategy, isMe: false };
  }

  function run(friend) {
    const me = playerData(ctx);
    const course = engine.COURSES.find(c => c.id === match.courseId);
    const seed = seedOf('friendly', friend.id, new Date().toISOString());
    let result;
    try {
      // 친구 대결도 리그 대결과 같은 운의 폭(±0.3%, engine LUCK.league)으로 달린다(2026-12-12 경제 정리 1차)
      result = engine.battle({ entrants: [{ ...me.me, strategy: match.strategy }, friendEntrant(friend)], course, seed,
        ...(engine.LUCK?.league !== undefined ? { luck: engine.LUCK.league } : {}) });
    } catch (error) {
      console.error('[runee] 친선전 오류', error);
      toast(T.unavailable);
      return;
    }
    const mine = result.places.find(p => p.id === me.me.id), theirs = result.places.find(p => p.id !== me.me.id);
    const outcome = Math.abs(mine.timeSec - theirs.timeSec) < 0.005 ? 'draw' : mine.rank === 1 ? 'win' : 'loss';
    const total = book.recordMatch(store, friend.id, outcome);
    resultView(friend, me, mine, theirs, outcome, total);
  }

  function resultView(friend, me, mine, theirs, outcome, total) {
    dispose();
    const gap = Math.abs(mine.timeSec - theirs.timeSec);
    const meHolder = figure(me.look, 130), friendHolder = figure(lookOfFriend(friend), 130);
    const headline = outcome === 'win' ? T.win : outcome === 'draw' ? T.draw : T.loss(friend.name);
    page.replaceChildren(
      header(T.resultTitle, T.rule),
      card(h('div', { class: 'rn-stack rn-friends__result', 'data-outcome': outcome },
        h('h2', { class: 'rn-h2' }, headline),
        outcome === 'draw' ? null : h('p', { class: 'rn-sub' }, T.gap(gap.toFixed(2))),
        h('div', { class: 'rn-friends__duo' },
          h('div', {}, meHolder, h('strong', {}, T.me), h('p', { class: 'rn-num' }, fmtTime(mine.timeSec))),
          h('div', {}, friendHolder, h('strong', {}, friend.name), h('p', { class: 'rn-num' }, fmtTime(theirs.timeSec)))),
        h('p', { class: 'rn-cap' }, engine.COURSES.find(c => c.id === match.courseId)?.name ?? ''),
        total ? h('p', { class: 'rn-cap' }, T.record(total)) : null,
        h('p', { class: 'rn-cap' }, T.noReward))),
      button(cardCopy.challenge.chatName, () => sendChallenge('chat'), 'primary block'),
      button(cardCopy.challenge.instaName, () => sendChallenge('insta'), 'block'),
      h('p', { class: 'rn-cap', role: 'status', 'aria-live': 'polite', id: 'rn-friends-card-msg' }),
      button(T.again, () => run(friend), 'block'),
      button(T.other, () => drawPick(friend), 'block'),
      button(T.toList, main, 'block'));
    // 도전장: 결과 화면의 두 러너 그림을 그대로 쓴다. 단톡방 판에만 내 러너 코드 글자가 들어간다.
    async function sendChallenge(variant) {
      const message = document.getElementById('rn-friends-card-msg');
      try {
        const pick = holder => holder.querySelector('canvas');
        const text = variant === 'chat' ? code.makeCode(myInput('d')) : null;
        const blob = await challengeBlob({ variant, outcome, gapSec: gap, courseName: engine.COURSES.find(c => c.id === match.courseId)?.name,
          me: { name: me.me.name, image: pick(meHolder) }, friend: { name: friend.name, image: pick(friendHolder) }, code: text });
        if (!blob) throw new Error('no blob');
        const file = new File([blob], `runee-challenge-${variant}.png`, { type: 'image/png' });
        const caption = variant === 'chat' ? code.shareText(text) : cardCopy.challenge.shareText;
        const sent = await native.shareFiles([file], { title: T.shareTitle, text: caption });
        if (sent) return;
        if (navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file], title: T.shareTitle, text: caption }); return; } catch (error) { if (error?.name === 'AbortError') return; }
        }
        const link = h('a', { href: URL.createObjectURL(file), download: file.name });
        document.body.append(link); link.click(); link.remove();
        if (message) message.textContent = cardCopy.challenge.made;
      } catch (error) {
        console.warn('[runee] 도전장 오류', error);
        if (message) message.textContent = cardCopy.challenge.failed;
      }
    }
  }

  main();
  return { unmount() { dispose(); closeSheet?.(); } };
}
