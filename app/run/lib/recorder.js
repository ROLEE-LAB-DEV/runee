import { localIsoTime, makeRunId, prepareRoute } from './geo.js';
import { fastTrackPoints, GAP_MS, MAX_ACCURACY_M, MIN_GAP_MS, processTrack } from './track.js';
import { FAST_MIN_SEC, FAST_PROMPT_SEC, FAST_RULE, scanFastSegments } from './fast-segments.js';
import { fastSpeedLimit } from '../../core/fast-baseline.js';
import { checkRunQuietly, selectNotices } from './notices.js';
import { track as trackCopy } from '../../copy/track.js';
import { LIVE_RUN } from '../../copy/live-run.js';
import { LOCATION } from '../../copy/permission-text.js';
import { kmVibrationEnabled } from './live-metrics.js';
import { joinStops, LONG_STOP_PROMPT_SEC, movingSeconds, NO_FIX_SEC, scanStops, STOP_WINDOW_SEC, stopsThrough, trustedStops } from './auto-pause.js';

const HIDDEN_WARNING = '화면을 끄거나 다른 앱으로 가면 위치 기록이 멈출 수 있어요.';
const CHECK_EVERY_MS = 60_000;
const LONG_STOP_ANSWERED_KEY = 'runee.longStopAnswered';
const FAST_PROMPT_SHOWN_KEY = 'runee.fastPromptShown';

export function createRecorder({
  geo = globalThis.navigator?.geolocation,
  wakeLock = globalThis.navigator?.wakeLock,
  now = Date.now,
  visibility = globalThis.document,
  ctx,
  timers = globalThis,
  storage,
} = {}) {
  const state = { status: 'idle', points: [], durationSec: 0, elapsedSec: 0, stoppedSec: 0, autoPaused: false,
    autoPausePending: false, distanceM: 0, warning: null, error: null };
  const listeners = new Set();
  let elapsedMs = 0;
  let activeSince = 0;
  let watchId;
  let watchGeneration = 0;
  let lock;
  let pendingLock;
  const raw = [];             // 위치 원본 점(규칙을 거치기 전)
  const pauses = [];          // 일시 정지 구간 { from, to } (ms)
  let startMs = 0;
  let breakPending = false;
  let checkTimer;
  let pendingTimer;
  let promptTimer;
  let answeredPrompt;
  let fastPromptShown;
  let fastLimit;
  let fastScan = scanFastSegments([]);
  let autoPause;
  let stopScan;
  let resumedAt;
  let nextCheckAt = CHECK_EVERY_MS;
  const seen = new Set();


  const hasPoints = () => Boolean(raw.length || state.points.length);
  const autoPauseEnabled = () => ctx?.store.get('settings')?.autoPause !== false;
  const elapsed = () => (elapsedMs + (state.status === 'recording' ? Math.max(0, now() - activeSince) : 0)) / 1000;

  function timing() {
    const elapsedSec = elapsed();
    const through = breakPending ? resumedAt ?? elapsedSec : elapsedSec;
    const autoPauses = autoPause ? trustedStops(stopsThrough(stopScan, through), elapsedSec, state.points) : undefined;
    const stops = joinStops([...(autoPauses ?? []), ...fastScan.segments], elapsedSec);
    return { elapsedSec, durationSec: movingSeconds(elapsedSec, stops), ...(autoPauses && { autoPauses }), fastScan, stops };
  }

  function rememberPrompt() {
    answeredPrompt = true;
    state.longStopPrompt = false;
    try { (storage ?? globalThis.localStorage)?.setItem(LONG_STOP_ANSWERED_KEY, state.id); } catch { /* 이 기록의 상태는 메모리에도 남는다. */ }
  }

  function resetPrompt() {
    answeredPrompt = false;
    state.longStopPrompt = false;
    state.fastPrompt = fastPromptShown = false;
    try {
      const saved = storage ?? globalThis.localStorage;
      answeredPrompt = Boolean(state.id && saved?.getItem(LONG_STOP_ANSWERED_KEY) === state.id);
      fastPromptShown = Boolean(state.id && saved?.getItem(FAST_PROMPT_SHOWN_KEY) === state.id);
    } catch { /* 저장소를 쓸 수 없는 환경 */ }
  }

  function publish({ elapsedSec, durationSec, autoPauses, stops } = timing()) {
    state.elapsedSec = elapsedSec;
    state.stoppedSec = elapsedSec - movingSeconds(elapsedSec, autoPauses ?? []);
    const tracking = autoPause && state.status === 'recording' && !breakPending;
    const sinceFix = elapsedSec - (state.points.at(-1)?.t ?? elapsedSec);
    const openStop = tracking && stopScan.from !== null && autoPauses?.at(-1);
    state.autoPaused = Boolean(openStop && openStop.to === elapsedSec);
    state.autoPausePending = Boolean(tracking && stopScan.from === null && stopScan.pending && sinceFix < NO_FIX_SEC);
    timers.clearTimeout(promptTimer);
    if (!answeredPrompt && state.autoPaused) {
      const until = openStop.from + LONG_STOP_PROMPT_SEC - elapsedSec;
      if (until <= 0) state.longStopPrompt = true;
      else promptTimer = timers.setTimeout(() => publish(), until * 1000);
    } else if (state.longStopPrompt && (tracking || !autoPause)) rememberPrompt();
    const lastFix = raw.at(-1);
    const fastFixAgeMs = lastFix ? now() - lastFix.ts : Infinity;
    state.fastPending = state.status === 'recording' && !breakPending && fastScan.pending && fastFixAgeMs < NO_FIX_SEC * 1000;
    state.fastMoving = state.fastPending && fastScan.open !== null;
    timers.clearTimeout(pendingTimer);
    const pendingMs = Math.min(state.autoPausePending ? (NO_FIX_SEC - sinceFix) * 1000 : Infinity,
      state.fastPending ? NO_FIX_SEC * 1000 - fastFixAgeMs : Infinity);
    if (Number.isFinite(pendingMs)) pendingTimer = timers.setTimeout(() => publish(), pendingMs);
    if (!state.fastMoving) state.fastPrompt = false;
    else if (!fastPromptShown && fastScan.segments.at(-1).to - fastScan.open >= FAST_PROMPT_SEC) {
      fastPromptShown = state.fastPrompt = true;
      try { (storage ?? globalThis.localStorage)?.setItem(FAST_PROMPT_SHOWN_KEY, state.id); } catch { /* 이 기록의 상태는 메모리에 남는다. */ }
    }
    if (state.fastMoving) {
      const lastObservedSec = fastScan.segments.at(-1).to;
      durationSec -= Math.max(0, elapsedSec - Math.max(lastObservedSec, autoPauses?.at(-1)?.to ?? 0));
    }
    const route = state.points.length >= 2 ? prepareRoute(state.points, { stops }) : null;
    state.distanceM = route?.ok ? route.totalM : 0;
    // 짧은 경계 오차는 시계를 되감지 않는다. 뒤늦게 이동 증거를 찾아 긴 멈춤을 빼면 화면도 고친다.
    if (!state.autoPausePending) {
      state.durationSec = state.durationSec - durationSec >= STOP_WINDOW_SEC
        ? durationSec : Math.max(state.durationSec, durationSec);
    }
    for (const listener of listeners) listener(state);
  }

  function resetTiming() {
    autoPause = autoPauseEnabled();
    stopScan = scanStops([]);
    fastScan = scanFastSegments([]);
    resumedAt = undefined;
    state.durationSec = 0;
  }

  function checkNotices() {
    const time = now();
    const { durationSec, elapsedSec, autoPauses } = timing();
    const run = {
      id: state.id, startedAt: state.startedAt, durationSec, elapsedSec, autoPauses, fastRule: FAST_RULE,
      fastSegments: fastScan.segments, distanceM: state.distanceM, route: state.points.slice(), source: 'gps',
    };
    const result = checkRunQuietly(ctx, run, ctx.store.get('runs') ?? [], { now: new Date(time).toISOString() });
    return selectNotices(result?.notices, ctx.store.get('settings')).filter(({ code }) => {
      if (seen.has(code)) return false;
      seen.add(code);
      return true;
    });
  }

  function scheduleCheck() {
    if (!ctx || typeof ctx.engine?.checkRun !== 'function' || state.status !== 'recording') return;
    checkTimer = timers.setTimeout(() => {
      const activeMs = elapsed() * 1000;
      nextCheckAt = activeMs + CHECK_EVERY_MS;
      const notices = checkNotices();
      if (notices.length) {
        state.notices = notices;
        publish();
      }
      scheduleCheck();
    }, Math.max(0, nextCheckAt - elapsed() * 1000));
  }

  function releaseLock() {
    pendingLock = undefined;
    if (lock && !lock.released) Promise.resolve(lock.release()).catch(() => {});
    lock = undefined;
  }

  async function requestLock() {
    if (!wakeLock?.request || visibility?.hidden || pendingLock || (lock && !lock.released)) return;
    const request = {};
    pendingLock = request;
    try {
      const next = await wakeLock.request('screen');
      if (pendingLock === request && state.status === 'recording' && !visibility?.hidden) lock = next;
      else await next?.release();
    } catch {
      // Recording can continue when this browser cannot keep the screen awake.
    } finally {
      if (pendingLock === request) pendingLock = undefined;
    }
  }

  function visibilityChanged() {
    if (state.status !== 'recording') return;
    if (visibility.hidden) {
      if (!geo?.background) state.warning = HIDDEN_WARNING;
      releaseLock();
      publish();
    } else {
      void requestLock();
      publish();
    }
  }

  // 지도는 기존 점을 쓰고, 빠른 이동은 8 m/s 필터를 거치기 전 위치에서 찾는다.
  function recompute() {
    autoPause = autoPauseEnabled();
    const out = processTrack(raw, { pauses, startTs: startMs, keepPauseBreak: autoPause });
    if (autoPause) stopScan = scanStops(out.pausePoints);
    fastScan = scanFastSegments(fastTrackPoints(raw, startMs, pauses), fastLimit);
    state.points = out.points;
    state.estimatedM = out.estimatedM;
    state.rejected = out.rejected;
    state.signal = out.points.length ? 'tracking' : 'waiting';
  }

  function appendPosition({ lat, lon, acc, ts, ele }, warnOnGap) {
    if (!Number.isFinite(acc) || acc < 0 || acc > MAX_ACCURACY_M ||
        !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 ||
        !Number.isFinite(ts)) return;
    const previous = raw.at(-1);
    if (previous && ts - previous.ts < MIN_GAP_MS) return;
    // 늦게 들어온 정지 전 점은 앞 구간에 붙이고, 경계는 정지 시각 뒤의 첫 점에 둔다.
    const gapBreak = breakPending && ts > (pauses.at(-1)?.from ?? -Infinity);
    if (warnOnGap && previous && ts - previous.ts > GAP_MS && !breakPending) {
      state.warning = trackCopy.weak;
    }
    raw.push({ lat, lon, acc, ts, ...(Number.isFinite(ele) && { ele }), ...(gapBreak && { gapBreak: true }) });
    if (gapBreak) breakPending = false;
  }

  function addPositions(positions) {
    const before = raw.length;
    for (const { coords, timestamp } of positions) {
      const { latitude: lat, longitude: lon, accuracy: acc, altitude: ele } = coords ?? {};
      const ts = Number.isFinite(timestamp) ? timestamp : now();
      appendPosition({ lat, lon, acc, ts, ele }, true);
    }
    if (raw.length === before) return;
    recompute();
    publish();
  }

  function stopWatching() {
    timers.clearTimeout(checkTimer);
    timers.clearTimeout(pendingTimer);
    timers.clearTimeout(promptTimer);
    watchGeneration++;
    if (watchId !== undefined) geo?.clearWatch?.(watchId);
    watchId = undefined;
    releaseLock();
    visibility?.removeEventListener?.('visibilitychange', visibilityChanged);
  }

  function stopClock() {
    if (state.status === 'recording') elapsedMs += Math.max(0, now() - activeSince);
  }

  function positionFailed(error) {
    if (error?.code === 1 || error?.startFailed) {
      stopClock();
      stopWatching();
      state.status = 'error';
      if (hasPoints()) {
        state.error = LIVE_RUN.saveError;
      } else if (error.code === 1) {
        // 폰 앱에는 브라우저 설정이 없다(2026-12-17 버그 사냥)
        state.error = globalThis.Capacitor?.isNativePlatform?.() ? `위치 권한이 꺼져 있어요. ${LOCATION.howApp}` : '위치 권한이 꺼져 있어요. 브라우저 설정에서 위치를 허용해 주세요.';
      } else if (error.reason === 'unresolved') {
        state.error = '지난 달리기 기록이 남아 있어요. 이 화면을 다시 열어 저장하거나 버린 뒤 시작해 주세요.';
      } else {
        state.error = '위치 기록을 시작하지 못했어요. 다시 시작해 주세요. 지금까지 저장된 기록은 그대로예요.';
      }
    } else {
      state.warning = trackCopy.waiting;
    }
    publish();
  }

  function watch(continueRun = false) {
    const generation = ++watchGeneration;
    const onPositions = (positions) => { if (generation === watchGeneration) addPositions(positions); };
    try {
      const id = geo.watchPosition(
        (position) => onPositions([position]),
        (error) => { if (generation === watchGeneration) positionFailed(error); },
        { enableHighAccuracy: true, maximumAge: 0, runId: state.id, startedAt: state.startedAt, continueRun, onPositions,
          kmVibrate: kmVibrationEnabled(ctx?.store.get('settings')) },
      );
      if (generation === watchGeneration) watchId = id;
      else geo.clearWatch?.(id);
    } catch {
      positionFailed({ code: 1 });
    }
    if (generation !== watchGeneration) return;
    visibility?.addEventListener?.('visibilitychange', visibilityChanged);
    if (visibility?.hidden) { if (!geo?.background) state.warning = HIDDEN_WARNING; }   // 폰 앱은 화면이 꺼져도 기록되므로 경고하지 않는다
    else void requestLock();
  }

  ctx?.store.subscribe?.('settings', () => {
    if (!['recording', 'paused', 'error'].includes(state.status) || autoPause === autoPauseEnabled()) return;
    recompute();
    publish();
  });

  return {
    state,
    get hasPoints() { return hasPoints(); },
    dismissLongStopPrompt() {
      if (!state.longStopPrompt) return;
      rememberPrompt();
      publish();
    },
    dismissFastPrompt() {
      state.fastPrompt = false;
      publish();
    },
    start() {
      if (state.status === 'recording' || state.status === 'paused') return;
      if (state.status === 'error' && hasPoints()) return;
      elapsedMs = 0;
      nextCheckAt = CHECK_EVERY_MS;
      seen.clear();
      raw.length = 0; pauses.length = 0;
      startMs = now();
      breakPending = false;
      resetTiming();

      const startedAt = localIsoTime(startMs);
      fastLimit = fastSpeedLimit(ctx?.store, startedAt);
      Object.assign(state, { points: [], distanceM: 0, estimatedM: 0, rejected: 0, signal: 'waiting', warning: null, error: null, notices: [],
        startedAt, id: makeRunId('gps', startedAt) });
      resetPrompt();
      if (!geo?.watchPosition) {
        state.status = 'error';
        state.error = '이 브라우저에서는 위치를 기록할 수 없어요.';
      } else {
        activeSince = startMs;
        state.status = 'recording';
        watch();
        scheduleCheck();
      }
      publish();
    },
    pause() {
      if (state.status !== 'recording') return;
      pauses.push({ from: now(), to: null });
      stopClock();
      stopWatching();
      state.status = 'paused';
      publish();
    },
    resume() {
      if (state.status !== 'paused') return;
      if (pauses.at(-1)) pauses.at(-1).to = now();
      breakPending = true;
      resumedAt = elapsedMs / 1000;
      activeSince = now();
      state.status = 'recording';
      watch(true);
      scheduleCheck();
      publish();
    },
    /** 정지·종료 직전에 서비스에 남은 마지막 점까지 가져온다(위치 읽기가 끝난 뒤에 멈춘다) */
    async flush() {
      try { await geo?.flush?.(watchId); } catch { /* 못 가져와도 멈추는 데는 영향 없다 */ }
    },
    /**
     * 남은 달리기를 불러와 일시 정지 상태로 둔다(이어 달리기 = resume()). pointsRaw: [{ lat, lon, acc, t(ms), ele? }], events: [{ type, ts }]
     */
    restore({ id, startedAt, startTs, pointsRaw = [], events = [] }) {
      raw.length = 0; pauses.length = 0;
      resetTiming();
      startMs = Number.isFinite(startTs) && startTs > 0 ? startTs : (pointsRaw[0]?.t ?? now());
      // 서비스가 적은 정지·재개 시각(end/pause → resume 짝)이 정지 구간이다. 마지막이 짝 없는 정지면 거기서 활동이 멈춘 것으로 본다.
      const closed = [];
      let open = null;
      for (const e of events) {
        if (e.type === 'pause' || e.type === 'end') { if (open === null) open = e.ts; }
        else if (e.type === 'resume' && open !== null) { closed.push({ from: open, to: e.ts }); open = null; }
      }
      breakPending = false;
      let resumeIndex = 0;
      for (const { lat, lon, acc, t: ts, ele } of pointsRaw) {
        // 서비스는 쉬는 동안 점을 모으지 않는다. 재개 뒤 받은 점의 위치 시각은 재개 시각보다 앞설 수 있다.
        while (resumeIndex < closed.length && ts > closed[resumeIndex].from) {
          breakPending = true;
          resumeIndex++;
        }
        appendPosition({ lat, lon, acc, ts, ele }, false);
      }
      // 파일에 재개 뒤 점이 아직 없다면, 살아 있는 서비스에 붙었을 때 다음 점에서 길을 끊는다.
      breakPending ||= resumeIndex < closed.length;
      const lastTs = Math.max(pointsRaw.at(-1)?.t ?? startMs, ...events.map(e => e.ts));
      const endTs = open !== null ? Math.min(open, lastTs) : lastTs;
      pauses.push(...closed);
      elapsedMs = Math.max(0, endTs - startMs - closed.reduce((sum, p) => sum + Math.max(0, Math.min(p.to, endTs) - Math.min(p.from, endTs)), 0));
      pauses.push({ from: open ?? lastTs, to: now() });   // 앱이 다시 열려 이어 달리기를 누를 때까지가 정지 구간
      Object.assign(state, { id, startedAt, status: 'paused', warning: null, error: null, notices: [] });
      fastLimit = fastSpeedLimit(ctx?.store, startedAt);
      resetPrompt();
      recompute();
      publish();
    },
    /**
     * 서비스가 살아 있는 채로 화면만 다시 만들어졌을 때: 복구 대신 "기록 중" 상태로 다시 붙는다(2026-11-25 코드 검수 3).
     * 서비스가 계속 기록한 시간은 모두 활동 시간이다. 서비스가 일시 정지 중이면 정지 상태로 붙는다(이어서 기록은 resume()).
     */
    attach(args) {
      this.restore(args);
      const paused = args.events?.length && ['pause', 'end'].includes(args.events.at(-1).type);
      if (paused) return;
      pauses.pop();   // restore 가 덧붙인 "앱이 닫혀 있던" 정지 구간을 뺀다: 서비스는 쉬지 않고 기록했다
      const closed = pauses.reduce((sum, p) => sum + Math.max(0, (p.to ?? now()) - p.from), 0);
      if (breakPending) resumedAt = Math.max(0, (pauses.at(-1).to - startMs - closed) / 1000);
      elapsedMs = Math.max(0, now() - startMs - closed);
      activeSince = now();
      state.status = 'recording';
      watch(true);
      scheduleCheck();
      publish();
    },
    stop({ check = true } = {}) {
      if (state.startedAt && autoPause !== autoPauseEnabled()) recompute();
      const canCheck = check && state.startedAt && state.status !== 'stopped' && typeof ctx?.engine?.checkRun === 'function';
      const notices = canCheck ? checkNotices() : [];
      const { stops, fastScan, ...result } = timing();
      elapsedMs = result.elapsedSec * 1000;
      stopWatching();
      state.status = 'stopped';
      state.longStopPrompt = false;
      publish({ ...result, stops });
      return { points: state.points.slice(), ...result, ...(result.elapsedSec > FAST_MIN_SEC && { fastScan }),
        ...(notices.length && { notices }) };
    },
    onUpdate(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
