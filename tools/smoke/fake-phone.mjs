// 폰 앱(Capacitor) 흉내: 새 문서가 열릴 때마다 가짜 window.Capacitor를 먼저 넣는다.
// app/core/native.js 는 window.Capacitor.registerPlugin 이 있으면 그것을 그대로 쓰므로(ensureCore), 앱 코드는 폰 안인 줄 안다.
// 플러그인 호출은 sessionStorage 의 __phoneCalls 에 쌓아서(새로 고침해도 남는다) readCalls 로 읽는다.
// 가짜 건강 기록은 "지금" 기준으로 만든다(지난 8주 안에 들어오도록).

function install(platform) {
  if (window.Capacitor) return;
  const KEY = '__phoneCalls';
  const log = (plugin, method, info = {}) => {
    try {
      const all = JSON.parse(sessionStorage.getItem(KEY) || '[]');
      all.push({ t: Date.now(), plugin, method, info });
      sessionStorage.setItem(KEY, JSON.stringify(all));
    } catch { /* 기록 실패는 무시 */ }
  };
  const DAY = 86_400_000, MIN = 60_000;
  const workouts = () => {
    const now = Date.now();
    const mk = (id, daysAgo, minutes, meters, extra = {}) => {
      const start = now - daysAgo * DAY - 3 * 3_600_000;
      return {
        platformId: id, workoutType: 'running', startDate: new Date(start).toISOString(),
        endDate: new Date(start + minutes * MIN).toISOString(), duration: minutes * 60, totalDistance: meters,
        sourceName: 'Samsung Health', recordingMethod: 'active', ...extra,
      };
    };
    return [
      mk('sh-1', 50, 30, 5200), mk('sh-2', 40, 45, 7000), mk('sh-3', 33, 25, 4000, { recordingMethod: 'auto' }),
      mk('sh-4', 21, 35, 6000), mk('sh-5', 12, 28, 4800), mk('sh-6', 5, 40, 6600),
      // 겹치는 기록: sh-4 와 같은 달리기를 다른 앱(Google Fit)이 따로 올린 것
      mk('gf-4', 21, 35, 6020, { sourceName: 'Google Fit', recordingMethod: 'auto' }),
      // 손 입력 기록
      mk('man-1', 9, 60, 10000, { sourceName: 'Manual entry', recordingMethod: 'manual' }),
      // 걸러져야 하는 것: 너무 짧음(60m), 달리기가 아님(자전거)
      mk('short-1', 3, 5, 60), mk('ride-1', 2, 50, 20000, { workoutType: 'cycling' }),
    ];
  };
  const plugins = {
    RuneeMusic: {
      async playEffect(o) { log('RuneeMusic', 'playEffect', o); },
      async sync(o) { log('RuneeMusic', 'sync', o); },
      async duck() { log('RuneeMusic', 'duck'); },
      async otherMusicActive() { return { active: false }; },
    },
    Health: {
      async isAvailable() { log('Health', 'isAvailable'); return { available: true }; },
      async checkAuthorization(o) { log('Health', 'checkAuthorization', o); return { readAuthorized: o.read ?? [], historyAccessAuthorized: true }; },
      async requestAuthorization(o) { log('Health', 'requestAuthorization', o); return { readAuthorized: o.read ?? [], historyAccessAuthorized: true, historyAccessAvailable: true }; },
      async queryWorkouts(o) { const list = workouts(); log('Health', 'queryWorkouts', { limit: o.limit, count: list.length }); return { workouts: list }; },
      async readSamples(o) {
        log('Health', 'readSamples', { dataType: o.dataType });
        return { samples: o.dataType === 'heartRate' ? [{ value: 148 }, { value: 156 }] : [] };
      },
      async openHealthConnectSettings() { log('Health', 'openHealthConnectSettings'); },
    },
    Share: { async share(o) { log('Share', 'share', { title: o.title, files: (o.files ?? []).length, first: o.files?.[0] }); return { activityType: 'fake' }; } },
    Filesystem: {
      async writeFile(o) { log('Filesystem', 'writeFile', { path: o.path, base64Chars: String(o.data ?? '').length, directory: o.directory }); return { uri: `file:///fake-cache/${o.path}` }; },
    },
    // 백그라운드 위치 기록 서비스 흉내(2026-11-24 app/core/native-track.js가 쓰는 RuneeTrack): 브라우저 위치 읽기(점검 도구가 덮어쓰는 위치)로 점을 모아 두고 drain으로 넘긴다
    RuneeTrack: (() => {
      let points = [], watch = null, running = false;
      const begin = () => {
        if (watch !== null) return;
        watch = navigator.geolocation.watchPosition(pos => { if (running) points.push({ lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy, t: Date.now() }); }, () => {}, { enableHighAccuracy: true, maximumAge: 0 });
      };
      const end = () => { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; };
      return {
        async start(o) { log('RuneeTrack', 'start', { provider: o?.provider }); points = []; running = true; begin(); return {}; },
        async continueRun(o) { log('RuneeTrack', 'continueRun', { provider: o?.provider }); running = true; begin(); return {}; },
        async drain(o) { const from = o?.from ?? 0; if (points.length > from) log('RuneeTrack', 'drain', { from, total: points.length, last: points.at(-1) }); return { points: points.slice(from), next: points.length, provider: 'fused' }; },
        async stop() { log('RuneeTrack', 'stop'); running = false; end(); return {}; },
        async recover() { return { exists: false }; },
        async discard() { log('RuneeTrack', 'discard'); points = []; return {}; },
        async batteryStatus() { return { ignoring: true, manufacturer: 'fake' }; },
        async openBatterySettings() { log('RuneeTrack', 'openBatterySettings'); },
      };
    })(),
    Geolocation: {
      async checkPermissions() { log('Geolocation', 'checkPermissions'); return { location: 'granted', coarseLocation: 'granted' }; },
      async requestPermissions() { log('Geolocation', 'requestPermissions'); return { location: 'granted', coarseLocation: 'granted' }; },
    },
  };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => platform, registerPlugin: name => plugins[name] ?? null };
  // 폰 웹뷰는 <a download> 로 파일을 내려받지 못한다 → 앱이 그 길을 쓰면 기록해 둔다(공유 창을 쓰지 않았다는 뜻)
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (...args) {
    if (this.hasAttribute('download')) log('web', 'anchor-download', { name: this.getAttribute('download') });
    return click.apply(this, args);
  };
}

export const fakePhoneSource = (platform = 'android') => `(${install})(${JSON.stringify(platform)})`;

export async function installFakePhone(page, platform = 'android') {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: fakePhoneSource(platform) });
}

export const readCalls = page => page.eval("JSON.parse(sessionStorage.getItem('__phoneCalls') || '[]')");
export const clearCalls = page => page.eval("sessionStorage.removeItem('__phoneCalls')");
