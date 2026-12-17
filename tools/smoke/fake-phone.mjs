// 폰 앱(Capacitor) 흉내: 새 문서가 열릴 때마다 가짜 window.Capacitor를 먼저 넣는다.
// app/core/native.js 는 window.Capacitor.registerPlugin 이 있으면 그것을 그대로 쓰므로(ensureCore), 앱 코드는 폰 안인 줄 안다.
// 플러그인 호출은 sessionStorage 의 __phoneCalls 에 쌓아서(새로 고침해도 남는다) readCalls 로 읽는다.
// 가짜 건강 기록은 "지금" 기준으로 만든다(지난 8주 안에 들어오도록).

function install(platform, opts = {}) {
  if (window.Capacitor) return;
  // 내 인물 꾸러미(2026-11-28): sessionStorage __packBase 가 있으면 그 주소를 저장소로 쓴다(tools/smoke/flow-packs.mjs가 켠다).
  //   가짜 폰 자료 폴더(Directory.Data)는 opts.fsBase 의 pack-server.py /__fakefs/ 에 둔다(새로 고침해도 남는다).
  try { const b = sessionStorage.getItem('__packBase'); if (b) window.RUNEE_PACK_BASE = b; } catch { /* 없음 */ }
  //   몸 꾸러미(2026-12-10): sessionStorage __bodyPacked 가 있으면 "기본 반팔 L4~L9를 앱 밖에서 받는 판"처럼 돈다(tools/smoke/body-pack.mjs가 켠다).
  try { if (sessionStorage.getItem('__bodyPacked')) window.RUNEE_BODY_PACKED = true; } catch { /* 없음 */ }
  const fsBase = opts.fsBase || null;
  const fsUrl = (path, kind = '__fakefs') => {
    if (!fsBase) throw new Error('File does not exist');
    return `${fsBase}/${kind}/DATA/${String(path).replace(/^\/+/, '')}`;
  };
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  const must = async res => { if (!res.ok || res.status === 204) throw new Error(`File does not exist (${res.status})`); return res; };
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
    // 첫 주 걷기(2026-12-11, first-week.mjs): sessionStorage __fakeWorkouts 에 기록 목록(JSON)이 있으면 그것을 준다
    try { const own = sessionStorage.getItem('__fakeWorkouts'); if (own) return JSON.parse(own); } catch { /* 없음 */ }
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
      async writeFile(o) {
        if (o.directory === 'DATA' && fsBase) {
          const body = o.encoding ? String(o.data ?? '') : unb64(String(o.data ?? ''));
          await must(await fetch(fsUrl(o.path), { method: 'PUT', body }));
          return { uri: `file:///fake/DATA/${o.path}` };
        }
        log('Filesystem', 'writeFile', { path: o.path, base64Chars: String(o.data ?? '').length, directory: o.directory }); return { uri: `file:///fake-cache/${o.path}` };
      },
      async getUri(o) { return { uri: `file:///fake/${o.directory || 'DATA'}${o.path ? '/' + o.path : ''}` }; },
      async mkdir() { return {}; },
      async readFile(o) {
        const res = await must(await fetch(fsUrl(o.path), { cache: 'no-store' }));
        return { data: o.encoding ? await res.text() : b64(new Uint8Array(await res.arrayBuffer())) };
      },
      async stat(o) { const res = await must(await fetch(fsUrl(o.path, '__fakefs-stat'), { cache: 'no-store' })); return res.json(); },
      async rmdir(o) { await must(await fetch(fsUrl(o.path), { method: 'DELETE' })); return {}; },
      async deleteFile(o) { await must(await fetch(fsUrl(o.path), { method: 'DELETE' })); return {}; },
      async rename(o) { await must(await fetch(`${fsBase}/__fakefs-rename?from=${encodeURIComponent('DATA/' + o.from)}&to=${encodeURIComponent('DATA/' + o.to)}`, { method: 'POST' })); return {}; },
      // 폰이 직접 받는 것 흉내: 저장소에서 받아 가짜 자료 폴더에 쓴다. __packFailAfter(남은 그림 수)가 0이 되면 연결이 끊긴 것처럼 실패한다
      async downloadFile(o) {
        const left = Number(sessionStorage.getItem('__packFailAfter') ?? 'NaN');
        if (/\.webp$/.test(o.url) && Number.isFinite(left)) {
          if (left <= 0) { log('Filesystem', 'downloadFile-cut', { url: o.url }); throw new Error('Error downloading file: Unable to resolve host'); }
          sessionStorage.setItem('__packFailAfter', String(left - 1));
        }
        let res;
        try { res = await fetch(o.url, { cache: 'no-store' }); } catch (e) { log('Filesystem', 'downloadFile-fail', { url: o.url }); throw new Error('Error downloading file: ' + e.message); }
        if (!res.ok) throw new Error(`Error downloading file: HTTP ${res.status}`);
        await must(await fetch(fsUrl(o.path), { method: 'PUT', body: await res.arrayBuffer() }));
        log('Filesystem', 'downloadFile', { url: o.url.replace(/^.*\/packs\//, ''), directory: o.directory });
        return { path: `/fake/DATA/${o.path}` };
      },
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
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => platform, registerPlugin: name => plugins[name] ?? null,
    convertFileSrc: uri => (fsBase ? String(uri).replace(/^file:\/\/\/fake\//, `${fsBase}/__fakefs/`) : uri) };
  // 폰 웹뷰는 <a download> 로 파일을 내려받지 못한다 → 앱이 그 길을 쓰면 기록해 둔다(공유 창을 쓰지 않았다는 뜻)
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (...args) {
    if (this.hasAttribute('download')) log('web', 'anchor-download', { name: this.getAttribute('download') });
    return click.apply(this, args);
  };
}

export const fakePhoneSource = (platform = 'android', opts = {}) => `(${install})(${JSON.stringify(platform)}, ${JSON.stringify(opts)})`;

export async function installFakePhone(page, platform = 'android', opts = {}) {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: fakePhoneSource(platform, opts) });
}

export const readCalls = page => page.eval("JSON.parse(sessionStorage.getItem('__phoneCalls') || '[]')");
export const clearCalls = page => page.eval("sessionStorage.removeItem('__phoneCalls')");
