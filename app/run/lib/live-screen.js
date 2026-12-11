import { button, h, loadCss } from '../../core/ui.js';
import { vibrateWebKm } from '../../core/native-track.js';
import { LIVE_RUN as COPY } from '../../copy/live-run.js';
import { track as TRACK } from '../../copy/track.js';
import { formatDuration, formatKm, formatPace, haversineM } from './geo.js';
import { LONG_STOP_PROMPT_SEC, STOP_DRIFT_DIAMETER_M } from './auto-pause.js';
import { kmCrossed, kmVibrationEnabled, livePace } from './live-metrics.js';
import { bindHoldButton, HOLD_MS } from './hold-button.js';
import { createLiveMap } from './live-map.js';
import { watchMapTheme } from './skins.js';

// 화면을 갈아 끼워도 기록과 시계, km 알림은 앱 안에서 하나만 유지한다.
export function createLiveRun(recorder, ctx, { native, peekMap }) {
  const listeners = new Set();
  let id;
  let active = false;
  let minimized = false;
  let recovering = false;
  let webPaused = false;
  let lastDistance = 0;
  let kmAnchor;
  let sampledAt = performance.now();
  let publishedSec = 0;
  let shown = 0;
  let timer;
  let banner;
  let onRunScreen = false;
  const state = recorder.state;

  function syncBanner(seconds) {
    if (!active || (!minimized && onRunScreen)) {
      banner?.remove();
      return;
    }
    const screen = document.getElementById?.('screen');
    if (!screen?.parentNode) return;
    if (!banner) {
      loadCss(import.meta.url, '../live.css');
      banner = button(COPY.back, () => {
        if (onRunScreen) setMinimized(false);
        else {
          setMinimized(false);
          ctx.navigate('run');
        }
      });
      banner.classList.add('j4-live-banner');
    }
    if (!banner.parentNode) screen.parentNode.insertBefore(banner, screen);
    const rounded = Math.round(seconds);
    const clock = [Math.floor(rounded / 3600), Math.floor(rounded / 60) % 60, rounded % 60];
    const text = COPY.compact(clock.map((value, index) => index ? String(value).padStart(2, '0') : value).join(':'));
    if (banner.textContent !== text) banner.textContent = text;
  }

  function tick() {
    const delta = state.status === 'recording' ? Math.max(0, performance.now() - sampledAt) / 1000 : 0;
    const advancing = state.status === 'recording' && !state.autoPaused && !state.autoPausePending && !state.fastMoving;
    shown = Math.max(shown, state.durationSec + (advancing ? delta : 0));
    syncBanner(shown);
    for (const listener of listeners) listener(state, shown, state.elapsedSec + delta);
  }

  function update() {
    if (state.durationSec < publishedSec) shown = state.durationSec;
    publishedSec = state.durationSec;
    if (state.id !== id) {
      id = state.id;
      shown = 0;
      lastDistance = state.distanceM;
      kmAnchor = undefined;
      minimized = webPaused = false;
    }
    const next = !recovering && (state.status === 'recording' || state.status === 'paused' ||
      state.status === 'error' && recorder.hasPoints);
    if (state.status === 'recording' || !next) webPaused = false;
    if (!next && !recovering) minimized = false;
    const settling = state.status === 'recording' && (state.autoPaused || state.autoPausePending || state.fastPending);
    if (!kmCrossed(lastDistance, state.distanceM)) kmAnchor = undefined;
    else if (!settling) {
      const settings = ctx.store.get('settings');
      const canVibrate = next && !native && !document.hidden && state.status === 'recording' &&
        kmVibrationEnabled(settings);
      const point = canVibrate && settings?.autoPause !== false ? state.points?.at(-1) : null;
      kmAnchor ??= point;
      // 멈춤 판정이 소급되므로, 경계를 넘은 뒤 제자리 흔들림 범위를 벗어날 때 알린다.
      if (!point || haversineM(kmAnchor, point) > STOP_DRIFT_DIAMETER_M) {
        if (canVibrate) vibrateWebKm();
        kmAnchor = undefined;
        lastDistance = state.distanceM;
      }
    }
    active = next;
    sampledAt = performance.now();
    syncTimer();
    tick();
  }

  function syncTimer() {
    const ticking = active && state.status === 'recording' && !document.hidden;
    if (ticking && timer === undefined) timer = setInterval(tick, 250);
    if (!ticking) { clearInterval(timer); timer = undefined; }
  }

  function setMinimized(on) {
    minimized = on;
    tick();
    if (on) banner?.focus?.({ preventScroll: true });
  }

  document.addEventListener('visibilitychange', () => {
    if (!native && document.hidden && state.status === 'recording') {
      webPaused = true;
      recorder.pause();
    }
    syncTimer();
    if (!document.hidden) tick();
  });
  recorder.onUpdate(update);
  return {
    native, peekMap,
    get active() { return active; },
    get minimized() { return minimized; },
    get webPaused() { return webPaused; },
    setMinimized,
    setRecovery(on) { recovering = on; update(); },
    attach(listener, signal) {
      onRunScreen = true;
      listeners.add(listener);
      tick();
      signal.addEventListener('abort', () => {
        listeners.delete(listener);
        onRunScreen = false;
        if (active) { minimized = true; tick(); }
      }, { once: true });
    },
  };
}

function spokenDuration(sec) {
  const rounded = Math.round(sec);
  return COPY.spokenTime(Math.floor(rounded / 3600), Math.floor(rounded / 60) % 60, rounded % 60);
}

export function mountLiveScreen(ctx, signal, live, actions) {
  const screen = document.getElementById?.('screen');
  if (!screen?.parentNode) return;
  loadCss(import.meta.url, '../live.css');
  const message = h('p', { class: 'j4-live-status', role: 'status' });
  const liveSummary = h('p', { class: 'rn-sr', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const confirm = h('p', { class: 'rn-sr', role: 'status' });
  const collapse = button(COPY.collapse, () => live.setMinimized(true), 'sm');
  const swap = button(COPY.map, toggle, 'lg');
  const pause = button(COPY.pause, null, 'lg');
  const stop = button(COPY.stop, null, 'lg');
  const resume = button(COPY.resume, () => {
    const focused = document.activeElement === resume;
    actions.resume();
    if (focused) (pause.hidden ? stop : pause).focus();
  }, 'lg');
  const hint = h('p', { class: 'j4-live-hint' });
  const longStopLabel = COPY.longStop(LONG_STOP_PROMPT_SEC / 60);
  const longStopMessage = h('p', { role: 'status' }, longStopLabel);
  const dismissPrompt = () => shownPrompt === 'fast' ? actions.dismissFastPrompt() : actions.dismissLongStopPrompt();
  const finishLongStop = button(COPY.finishLongStop, () => {
    if (confirmLongStop) {
      dismissPrompt();
      void perform(actions.stop)();
    } else {
      confirmLongStop = true;
      setText(longStopMessage, COPY.finishLongStopPrompt);
      setText(finishLongStop, COPY.finishLongStopConfirm);
    }
  }, 'sm');
  finishLongStop.addEventListener('keydown', event => {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
  }, { signal });
  const continueLongStop = button(COPY.continueLongStop, () => {
    dismissPrompt();
    if (live.webPaused) actions.resume();
    collapse.focus?.({ preventScroll: true });
  }, 'sm');
  const longStop = h('div', { class: 'j4-live-long-stop', hidden: true },
    longStopMessage, h('div', {}, finishLongStop, continueLongStop));
  const numbers = h('div', { class: 'j4-live-numbers', 'aria-hidden': 'true' });
  const metric = (label, unit, large = false) => {
    const value = h('span', { class: 'rn-num j4-live-value' });
    const suffix = h('span', { class: 'j4-live-unit' }, unit);
    const item = h('div', { class: large ? 'j4-live-metric j4-live-distance' : 'j4-live-metric' },
      h('span', { class: 'j4-live-label' }, label), h('div', {}, value, suffix));
    return { item, value, suffix };
  };
  const distance = metric(COPY.distance, 'km', true);
  const time = metric(COPY.time);
  const pace = metric(COPY.pace, COPY.paceUnit);
  const average = metric(COPY.average, COPY.paceUnit);
  numbers.append(distance.item, time.item, pace.item, average.item);
  // 상점에서 산 지도 테마 가운데 그림 방식이 붙은 것(미니어처 마을)을 고르면 달리는 중 지도도 그 모습으로 그린다(2026-12-11)
  let map;
  const chosenTheme = ctx.store ? watchMapTheme(ctx.store, signal, () => map?.retheme()) : () => null;
  map = createLiveMap({ native: live.native, peekMap: live.peekMap, signal, toggle, mapTheme: chosenTheme });
  const metrics = h('div', { class: 'j4-live-metrics', role: 'group' }, numbers, map.element);
  const noticeSlot = h('div', { style: { display: 'contents' } });
  const panel = h('section', { class: 'j4-live', 'aria-label': COPY.title, style: { '--j4-hold-time': `${HOLD_MS}ms` } },
    h('div', { class: 'j4-live-top' }, h('h1', {}, COPY.title), collapse), longStop, message, noticeSlot, metrics,
    h('div', { class: 'j4-live-controls' }, swap, h('div', { class: 'j4-live-actions' }, pause, resume, stop), hint),
    liveSummary, confirm);
  let open = false;
  let showMap = false;
  let runId;
  let previousStatus;
  let summaryAt = -Infinity;
  let startSwipe;
  let busy = false;
  let confirmLongStop = false;
  let shownPrompt;

  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const clearHolds = () => { pauseHold.cancel(); stopHold.cancel(); };
  function setDisabled() {
    pause.disabled = stop.disabled = resume.disabled = collapse.disabled = finishLongStop.disabled = continueLongStop.disabled = busy;
  }
  function resetLongStopConfirm() {
    confirmLongStop = false;
    setText(longStopMessage, shownPrompt === 'fast' ? COPY.fastPrompt : longStopLabel);
    setText(finishLongStop, COPY.finishLongStop);
  }
  function perform(action) {
    return async () => {
      if (busy) return;
      busy = true;
      setDisabled();
      const wasPausedAction = document.activeElement === pause;
      try { await action(); } finally {
        busy = false;
        setDisabled();
        if (open && wasPausedAction && pause.hidden) (resume.hidden ? stop : resume).focus();
      }
    };
  }
  const setConfirm = label => on => setText(confirm, on ? COPY.confirm(label) : '');
  for (const [control, label] of [[pause, COPY.pause], [stop, COPY.stop]]) {
    control.setAttribute('aria-label', COPY.holdLabel(label));
    control.classList.add('j4-live-hold');
  }
  const pauseHold = bindHoldButton(pause, {
    activate: perform(actions.pause), confirm: setConfirm(COPY.pause), onInput: () => stopHold.cancel(),
  }, signal);
  const stopHold = bindHoldButton(stop, {
    activate: perform(actions.stop), confirm: setConfirm(COPY.stop), onInput: () => pauseHold.cancel(),
  }, signal);

  function toggle() {
    if (!open) return;
    showMap = !showMap;
    numbers.hidden = showMap;
    map.show(showMap);
    setText(swap, showMap ? COPY.numbers : COPY.map);
  }

  // 숫자 화면과 지도 위 상태 띠에서 좌우로 쓸 수 있다. 지도 안쪽은 길을 끄는 데 쓴다.
  panel.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button, canvas')) return;
    startSwipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }, { signal });
  panel.addEventListener('pointerup', event => {
    if (startSwipe?.id !== event.pointerId) return;
    const dx = event.clientX - startSwipe.x, dy = event.clientY - startSwipe.y;
    if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.3) toggle();
    startSwipe = undefined;
  }, { signal });
  for (const type of ['pointercancel', 'pointerleave']) {
    panel.addEventListener(type, () => { startSwipe = undefined; }, { signal });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { clearHolds(); resetLongStopConfirm(); startSwipe = undefined; }
  }, { signal });

  function setOpen(on) {
    if (open === on) return;
    open = on;
    const immersive = ctx.ui?.setImmersive ?? ctx.setImmersive;
    if (on) {
      screen.parentNode.append(panel);
      if (actions.notices) noticeSlot.append(actions.notices.element);
      immersive?.(true);
      screen.inert = true;
      map.show(showMap);
      collapse.focus?.({ preventScroll: true });
    } else {
      clearHolds();
      resetLongStopConfirm();
      startSwipe = undefined;
      map.show(false);
      if (actions.notices) actions.notices.home.append(actions.notices.element);
      panel.remove();
      screen.inert = false;
      immersive?.(false);
      if (!signal.aborted && !live.minimized) screen.focus?.({ preventScroll: true });
    }
  }

  live.attach((state, seconds, nowT) => {
    if (!live.active || live.minimized) { setOpen(false); return; }
    if (runId !== state.id) {
      runId = state.id;
      showMap = false;
      numbers.hidden = false;
      map.reset();
      setText(swap, COPY.map);
      setText(liveSummary, '');
      summaryAt = -Infinity;
    }
    if (previousStatus !== state.status) {
      previousStatus = state.status;
      clearHolds();
    }
    const recording = state.status === 'recording';
    const prompt = (recording || live.webPaused) && (state.fastPrompt ? 'fast' : state.longStopPrompt ? 'stop' : null);
    longStop.hidden = !prompt;
    if (prompt !== shownPrompt) {
      shownPrompt = prompt;
      resetLongStopConfirm();
    }
    pause.hidden = !recording;
    resume.hidden = state.status !== 'paused';
    setText(hint, recording ? COPY.holdHint : COPY.stopHint);
    const warning = state.warning === TRACK.waiting ? COPY.waiting : state.warning;
    setText(message, state.error || (recording && state.autoPaused ? TRACK.autoPaused : warning ||
      (recording ? (state.signal === 'tracking' ? TRACK.tracking : COPY.waiting) :
        live.webPaused ? COPY.webPaused : COPY.paused)));
    const km = formatKm(state.distanceM);
    const clock = formatDuration(seconds);
    const current = recording && !state.autoPaused && !state.autoPausePending && !state.fastMoving ? livePace(state.points, nowT) : null;
    const mean = state.distanceM > 0 && seconds > 0 ? seconds * 1000 / state.distanceM : null;
    setText(distance.value, km);
    setText(time.value, clock);
    setText(pace.value, formatPace(current));
    setText(average.value, formatPace(mean));
    pace.suffix.hidden = current === null;
    average.suffix.hidden = mean === null;
    const sayPace = value => value === null ? COPY.noPace : COPY.spokenPace(spokenDuration(value));
    const summary = COPY.summary(km, spokenDuration(seconds), sayPace(current), sayPace(mean));
    if (metrics.getAttribute('aria-label') !== summary) metrics.setAttribute('aria-label', summary);
    const now = performance.now();
    if (summaryAt === -Infinity) summaryAt = now;
    else if (now - summaryAt >= 60_000 && !document.hidden) {
      setText(liveSummary, summary);
      summaryAt = now;
    }
    map.update(state.points);
    map.readout(`${km} km · ${clock}`);
    setOpen(true);
  }, signal);
  signal.addEventListener('abort', () => setOpen(false), { once: true });
}
