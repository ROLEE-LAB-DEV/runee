import { haversineM, localIsoTime, makeRunId } from './geo.js';
import { checkRunQuietly, selectNotices } from './notices.js';

const HIDDEN_WARNING = '화면을 끄거나 다른 앱으로 가면 위치 기록이 멈출 수 있어요.';
const CHECK_EVERY_MS = 60_000;

export function createRecorder({
  geo = globalThis.navigator?.geolocation,
  wakeLock = globalThis.navigator?.wakeLock,
  now = Date.now,
  visibility = globalThis.document,
  ctx,
  timers = globalThis,
} = {}) {
  const state = { status: 'idle', points: [], durationSec: 0, distanceM: 0, warning: null, error: null };
  const listeners = new Set();
  let elapsedMs = 0;
  let activeSince = 0;
  let watchId;
  let watchGeneration = 0;
  let lock;
  let pendingLock;
  let lastStamp = null;
  let firstStamp = null;
  let firstElapsed = 0;
  let breakPending = false;
  let checkTimer;
  let nextCheckAt = CHECK_EVERY_MS;
  const seen = new Set();


  const elapsed = () => (elapsedMs + (state.status === 'recording' ? Math.max(0, now() - activeSince) : 0)) / 1000;

  function publish() {
    state.durationSec = elapsed();
    for (const listener of listeners) listener(state);
  }

  function checkNotices() {
    const time = now();
    const run = {
      id: state.id, startedAt: state.startedAt, durationSec: elapsed(),
      distanceM: state.distanceM, route: state.points.slice(), source: 'gps',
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
      state.warning = HIDDEN_WARNING;
      releaseLock();
      publish();
    } else {
      void requestLock();
    }
  }

  function addPosition({ coords, timestamp }) {
    const { latitude: lat, longitude: lon, accuracy } = coords ?? {};
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 50 ||
        !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    const stamp = Number.isFinite(timestamp) ? timestamp : now();
    if (lastStamp !== null) {
      const gap = stamp - lastStamp;
      if (gap < 500) return;
      if (gap > 30000) {
        lastStamp = stamp;
        firstStamp = null;
        breakPending = true;
        state.warning = '위치 신호가 잠시 잡히지 않았어요.';
        publish();
        return;
      }
    }
    lastStamp = stamp;
    const previous = state.points.at(-1);
    if (firstStamp === null) {
      firstStamp = stamp;
      firstElapsed = Math.max(elapsed(), previous?.t ?? 0);
    }
    const point = { lat, lon, t: firstElapsed + (stamp - firstStamp) / 1000 };
    if (previous && breakPending) {
      point.segBreak = true;
    } else if (previous) {
      const move = haversineM(previous, point);
      if (move < 3) {
        point.lat = previous.lat;
        point.lon = previous.lon;
      } else {
        state.distanceM += move;
      }
    }
    breakPending = false;
    state.points.push(point);
    publish();
  }

  function stopWatching() {
    timers.clearTimeout(checkTimer);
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
    if (error?.code === 1) {

      stopClock();
      stopWatching();
      state.status = 'error';
      state.error = '위치 권한이 꺼져 있어요. 브라우저 설정에서 위치를 허용해 주세요.';
    } else {
      state.warning = '위치 신호를 기다리고 있어요.';
    }
    publish();
  }

  function watch() {
    const generation = ++watchGeneration;
    try {
      const id = geo.watchPosition(
        (position) => { if (generation === watchGeneration) addPosition(position); },
        (error) => { if (generation === watchGeneration) positionFailed(error); },
        { enableHighAccuracy: true, maximumAge: 0 },
      );
      if (generation === watchGeneration) watchId = id;
      else geo.clearWatch?.(id);
    } catch {
      positionFailed({ code: 1 });
    }
    if (generation !== watchGeneration) return;
    visibility?.addEventListener?.('visibilitychange', visibilityChanged);
    if (visibility?.hidden) state.warning = HIDDEN_WARNING;
    else void requestLock();
  }

  return {
    state,
    start() {
      if (state.status === 'recording' || state.status === 'paused') return;
      elapsedMs = 0;
      nextCheckAt = CHECK_EVERY_MS;
      seen.clear();
      lastStamp = firstStamp = null;
      breakPending = false;

      const startedAt = localIsoTime(now());
      Object.assign(state, { points: [], distanceM: 0, warning: null, error: null, notices: [],
        startedAt, id: makeRunId('gps', startedAt) });
      if (!geo?.watchPosition) {
        state.status = 'error';
        state.error = '이 브라우저에서는 위치를 기록할 수 없어요.';
      } else {
        activeSince = now();
        state.status = 'recording';
        watch();
        scheduleCheck();
      }
      publish();
    },
    pause() {
      if (state.status !== 'recording') return;
      stopClock();
      stopWatching();
      state.status = 'paused';
      publish();
    },
    resume() {
      if (state.status !== 'paused') return;
      lastStamp = firstStamp = null;
      breakPending = true;
      activeSince = now();
      state.status = 'recording';
      watch();
      scheduleCheck();
      publish();
    },
    stop({ check = true } = {}) {
      const canCheck = check && state.startedAt && state.status !== 'stopped' && typeof ctx?.engine?.checkRun === 'function';
      const notices = canCheck ? checkNotices() : [];
      stopClock();
      stopWatching();
      state.status = 'stopped';
      publish();
      return { points: state.points.slice(), durationSec: state.durationSec, ...(notices.length && { notices }) };
    },
    onUpdate(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
