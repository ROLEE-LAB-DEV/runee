import { localIsoTime, makeRunId, prepareRoute } from './geo.js';
import { processTrack } from './track.js';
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
  const raw = [];             // 위치 원본 점(규칙을 거치기 전)
  const pauses = [];          // 일시 정지 구간 { from, to } (ms)
  let startMs = 0;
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
      if (!geo?.background) state.warning = HIDDEN_WARNING;
      releaseLock();
      publish();
    } else {
      void requestLock();
    }
  }

  // 위치 원본 점 → 규칙(run/lib/track.js)을 지난 점. 화면 거리·저장 거리·인증 지도가 모두 이 점들과 prepareRoute 거리를 쓴다.
  function recompute() {
    const out = processTrack(raw, { pauses, startTs: startMs });
    state.points = out.points;
    state.estimatedM = out.estimatedM;
    state.rejected = out.rejected;
    const route = out.points.length >= 2 ? prepareRoute(out.points) : null;
    state.distanceM = route?.ok ? route.totalM : 0;
    state.signal = out.points.length ? 'tracking' : 'waiting';
  }

  function addPosition({ coords, timestamp }) {
    const { latitude: lat, longitude: lon, accuracy, altitude } = coords ?? {};
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 50 ||
        !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    const ts = Number.isFinite(timestamp) ? timestamp : now();
    const previous = raw.at(-1);
    if (previous && ts - previous.ts < 500) return;
    if (previous && ts - previous.ts > 30000 && !breakPending) {
      state.warning = '위치 신호가 잠시 잡히지 않았어요.';
    }
    raw.push({ lat, lon, acc: accuracy, ts, ...(Number.isFinite(altitude) && { ele: altitude }), ...(breakPending && { gapBreak: true }) });
    breakPending = false;
    recompute();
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

  function watch(continueRun = false) {
    const generation = ++watchGeneration;
    try {
      const id = geo.watchPosition(
        (position) => { if (generation === watchGeneration) addPosition(position); },
        (error) => { if (generation === watchGeneration) positionFailed(error); },
        { enableHighAccuracy: true, maximumAge: 0, runId: state.id, startedAt: state.startedAt, continueRun },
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

  return {
    state,
    start() {
      if (state.status === 'recording' || state.status === 'paused') return;
      elapsedMs = 0;
      nextCheckAt = CHECK_EVERY_MS;
      seen.clear();
      raw.length = 0; pauses.length = 0;
      startMs = now();
      breakPending = false;

      const startedAt = localIsoTime(now());
      Object.assign(state, { points: [], distanceM: 0, estimatedM: 0, rejected: 0, signal: 'waiting', warning: null, error: null, notices: [],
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
      for (const p of pointsRaw) raw.push({ lat: p.lat, lon: p.lon, acc: p.acc, ts: p.t, ...(Number.isFinite(p.ele) && { ele: p.ele }) });
      startMs = Number.isFinite(startTs) && startTs > 0 ? startTs : (raw[0]?.ts ?? now());
      // 서비스가 적은 정지·재개 시각(end/pause → resume 짝)이 정지 구간이다. 마지막이 짝 없는 정지면 거기서 활동이 멈춘 것으로 본다.
      const closed = [];
      let open = null;
      for (const e of events) {
        if (e.type === 'pause' || e.type === 'end') { if (open === null) open = e.ts; }
        else if (e.type === 'resume' && open !== null) { closed.push({ from: open, to: e.ts }); open = null; }
      }
      const lastTs = Math.max(raw.at(-1)?.ts ?? startMs, ...events.map(e => e.ts));
      const endTs = open !== null ? Math.min(open, lastTs) : lastTs;
      pauses.push(...closed);
      elapsedMs = Math.max(0, endTs - startMs - closed.reduce((sum, p) => sum + Math.max(0, Math.min(p.to, endTs) - Math.min(p.from, endTs)), 0));
      pauses.push({ from: open ?? lastTs, to: now() });   // 앱이 다시 열려 이어 달리기를 누를 때까지가 정지 구간
      breakPending = true;
      Object.assign(state, { id, startedAt, status: 'paused', warning: null, error: null, notices: [] });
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
      breakPending = false;
      const closed = pauses.reduce((sum, p) => sum + Math.max(0, (p.to ?? now()) - p.from), 0);
      elapsedMs = Math.max(0, now() - startMs - closed);
      activeSince = now();
      state.status = 'recording';
      watch(true);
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
