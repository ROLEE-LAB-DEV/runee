import test from 'node:test';
import assert from 'node:assert/strict';
import { createMusic, musicVolume, webMusic, TRACKS } from '../music.js';
import { androidMusic, otherMusicActive } from '../native.js';
import { store } from '../store.js';

function setup() {
  const target = new EventTarget();
  const calls = [];
  const music = createMusic({
    store, target,
    player: { sync: state => calls.push(state.active), duck: () => calls.push('duck') },
  });
  return { calls, target, music };
}

test('첫 입력과 배경음악 설정으로 재생을 제어하고 토글·크기를 저장한다', () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  try {
    store.set('settings', { sound: false, music: false, musicVolume: 65 });
    const { music, calls } = setup();
    music.unlock();
    music.duck();
    assert.deepEqual(calls, []);
    // 저장 칸(2026-12-13부터 runee.v2.k.<키>~<꼬리표>)에 그대로 남았다
    const slot = [...values.keys()].find(key => key.startsWith('runee.v2.k.settings~'));
    assert.deepEqual(JSON.parse(values.get(slot)), { sound: false, music: false, musicVolume: 65 });
    assert.equal(musicVolume(store.get('settings')), 65);
    store.set('settings', { ...store.get('settings'), music: true });
    assert.deepEqual(calls, [true]);
    store.set('settings', { ...store.get('settings'), musicVolume: 0 });
    assert.deepEqual(calls, [true, false]);
    assert.equal(musicVolume(), 85);   // 저장값이 없으면 새 기본값(85), 만진 사람의 값은 그대로(위 65·0)
  } finally {
    delete globalThis.localStorage;
  }
});

test('기록 중과 앱이 뒤로 간 동안에는 각각 재생을 멈춘다', () => {
  const { music, calls, target } = setup();
  assert.deepEqual(calls, []);
  music.unlock();
  music.duck();
  music.hold(true);
  music.duck();
  target.hidden = true;
  target.dispatchEvent(new Event('visibilitychange'));
  music.hold(false);
  assert.deepEqual(calls, [true, 'duck', false]);
  target.hidden = false;
  target.dispatchEvent(new Event('visibilitychange'));
  target.hidden = true;
  target.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(calls, [true, 'duck', false, true, false]);
  target.hidden = false;
  target.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(calls, [true, 'duck', false, true, false, true]);
});

test('4 tracks loop in order and resume after pause', async () => {
  const sources = [];
  const audioCalls = [];
  const gains = [];
  const ducking = [];
  const context = {
    currentTime: 10, destination: {},
    async resume() { audioCalls.push('resume'); },
    async suspend() { audioCalls.push('suspend'); },
    createGain() {
      const node = {
        connect: to => to, gain: {
          value: 1, cancelScheduledValues() {},
          setValueAtTime: (value, time) => ducking.push([value, time]),
          linearRampToValueAtTime: (value, time) => ducking.push([value, time]),
        },
      };
      gains.push(node.gain);
      return node;
    },
    createBufferSource() {
      const source = { connect() {}, start(time) { this.time = time; } };
      sources.push(source);
      return source;
    },
  };
  const loads = [];
  const player = webMusic({ makeContext: () => context, async load(_context, track) {
    loads.push(track);
    return { track, duration: 90 };
  } });
  player.sync({ active: false, volume: 0.08 });
  assert.deepEqual(loads, []);
  player.sync({ active: true, volume: 0.08 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(loads, TRACKS.slice(0, 2));
  player.duck();
  assert.deepEqual(ducking, [[0.35, 10], [0.35, 10.35], [1, 10.5]]);
  player.sync({ active: false, volume: 0.08 });
  assert.equal(gains[0].value, 0);
  player.sync({ active: true, volume: 0.08 });
  assert.deepEqual(audioCalls, ['resume', 'suspend', 'resume']);
  for (let i = 0; i < 4; i++) {
    sources[i].onended();
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.deepEqual(sources.map(source => source.buffer.track), [...TRACKS, TRACKS[0], TRACKS[1]]);
  assert.deepEqual(sources.map(source => source.time), [10, 98.5, 187, 275.5, 364, 452.5]);
});

test('loads only current and next track', async () => {
  const loads = [];
  const sources = [];
  const context = {
    currentTime: 0, destination: {}, resume: async () => {},
    createGain: () => ({ gain: {}, connect() { return this; } }),
    createBufferSource: () => {
      const source = { connect() {}, start() {} };
      sources.push(source);
      return source;
    },
  };
  const player = webMusic({ makeContext: () => context, load: async (_context, track) => {
    loads.push(track);
    return { duration: 90 };
  } });
  player.sync({ active: true, volume: 0.1 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(loads, TRACKS.slice(0, 2));
  sources[0].onended();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(loads, TRACKS.slice(0, 3));
});

test('안드로이드만 네이티브 재생과 다른 앱 재생 상태를 연결한다', async () => {
  const calls = [];
  const env = { Capacitor: {
    isNativePlatform: () => true, getPlatform: () => 'android',
    registerPlugin(name) {
      assert.equal(name, 'RuneeMusic');
      return {
        otherMusicActive: async () => ({ active: true }),
        sync: async state => calls.push(state),
        duck: async () => calls.push('duck'),
      };
    },
  } };
  const ios = { Capacitor: { getPlatform: () => 'ios' } };
  assert.equal(androidMusic(ios), null);
  assert.equal(await otherMusicActive(ios), undefined);
  assert.equal(await otherMusicActive(env), true);
  const player = androidMusic(env);
  assert.equal(player.startsWithoutInput, true);
  player.sync({ active: true, volume: 0.08 });
  player.duck();
  player.sync({ active: false, volume: 0.08 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [{ active: true, volume: 0.08 }, 'duck', { active: false, volume: 0.08 }]);
});

test('안드로이드의 켜진 배경음악은 설치하면서 바로 재생을 요청한다', () => {
  const calls = [];
  const target = new EventTarget();
  const music = createMusic({
    target,
    store: { get: () => ({}), subscribe() {} },
    player: { startsWithoutInput: true, sync: state => { assert.deepEqual(state.tracks, TRACKS); calls.push(state.active); } },
  });
  assert.deepEqual(calls, [true]);
  music.unlock();
  music.hold(true);
  target.hidden = true;
  target.dispatchEvent(new Event('visibilitychange'));
  music.hold(false);
  assert.deepEqual(calls, [true, false]);
  target.hidden = false;
  target.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(calls, [true, false, true]);
});

test('안드로이드 설치 시 설정이 꺼져 있거나 화면이 숨겨져 있으면 기다린다', () => {
  const calls = [];
  const target = new EventTarget();
  target.hidden = true;
  let settings = { music: false };
  let settingsChanged;
  createMusic({
    target,
    store: { get: () => settings, subscribe: (_key, listener) => { settingsChanged = listener; } },
    player: { startsWithoutInput: true, sync: state => calls.push(state.active) },
  });
  settings = { music: true };
  settingsChanged();
  assert.deepEqual(calls, []);
  settings = { music: false };
  settingsChanged();
  target.hidden = false;
  target.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(calls, []);
  settings = { music: true };
  settingsChanged();
  assert.deepEqual(calls, [true]);
});
