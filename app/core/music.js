// 배경음악은 화면과 독립적으로 재생한다. 설정 값은 기존 settings에 저장한다.
import { androidMusic } from './native.js';

export const DEFAULT_MUSIC_VOLUME = 85;   // 2026-12-10: 35에서 올림. 파일 평균 -18.5dB × (0.35×MAX_GAIN)로 실제 약 -40dB이라 효과음보다 20dB쯤 작았다
const OVERLAP = 1.5;
const MAX_GAIN = 0.24;
export const TRACKS = ['bgm-1.m4a', 'bgm-2.m4a', 'bgm-3.m4a', 'bgm-4.m4a'];

export function musicVolume(settings) {
  const value = settings?.musicVolume;
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : DEFAULT_MUSIC_VOLUME;
}

// 원본에 들어 있는 페이드를 겹친다. 전용 컨텍스트를 멈추면 겹쳐 재생되던 위치도 보존된다.
export function webMusic({ makeContext, load = async (context, track) => {
  const response = await fetch(new URL('../assets/bgm/' + track, import.meta.url));
  if (!response.ok) throw new Error('배경음악을 읽지 못했어요.');
  return context.decodeAudioData(await response.arrayBuffer());
} } = {}) {
  let context;
  let master;
  let duckGain;
  let allowed = false;

  async function queue(index, start) {
    const buffer = await load(context, TRACKS[index]);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(duckGain);
    const actualStart = Math.max(start, context.currentTime);
    source.start(actualStart);
    source.onended = () => {
      queue((index + 2) % TRACKS.length, nextStart).then(start => { nextStart = start; }).catch(error => console.warn('[music]', error));
    };
    return actualStart + buffer.duration - OVERLAP;
  }

  let nextStart;
  async function loadTracks() {
    try {
      nextStart = await queue(0, context.currentTime);
      nextStart = await queue(1, nextStart);
    } catch (error) { console.warn('[music]', error); }
  }

  return {
    wake() {
      // A touch pointerdown may precede the browser's activating touchend.
      if (allowed && context && context.state !== 'running') context.resume().catch(() => {});
    },
    sync({ active, volume }) {
      allowed = active;
      if (!context && active) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!makeContext && !Audio) return;
        context = makeContext ? makeContext() : new Audio();
        master = context.createGain();
        duckGain = context.createGain();
        duckGain.connect(master).connect(context.destination);
        loadTracks();
      }
      if (!context) return;
      // Mute immediately and freeze the music clock. Effects have their own context.
      master.gain.value = active ? volume : 0;
      const state = active ? context.resume() : context.suspend();
      state.catch(() => {});
    },
    duck() {
      if (!allowed || !duckGain) return;
      const now = context.currentTime;
      duckGain.gain.cancelScheduledValues(now);
      duckGain.gain.setValueAtTime(0.35, now);
      duckGain.gain.setValueAtTime(0.35, now + 0.35);
      duckGain.gain.linearRampToValueAtTime(1, now + 0.5);
    },
  };
}

export function createMusic({ store, target = globalThis.document, player = androidMusic() ?? webMusic() }) {
  let unlocked = player.startsWithoutInput === true;
  let held = false;
  let previous;

  function sync() {
    const settings = store.get('settings');
    const volume = musicVolume(settings) / 100 * MAX_GAIN;
    const active = unlocked && !held && !target?.hidden && settings?.music !== false && volume > 0;
    if (previous?.active === active && previous.volume === volume) return;
    if (active || previous?.active) player.sync(player.startsWithoutInput ? { active, volume, tracks: TRACKS } : { active, volume });
    previous = { active, volume };
  }

  target?.addEventListener('visibilitychange', sync);
  store.subscribe('settings', sync);
  sync();
  return {
    unlock() {
      const wasUnlocked = unlocked;
      unlocked = true;
      sync();
      if (wasUnlocked) player.wake?.();
    },
    hold(on) { held = Boolean(on); sync(); },
    duck() { if (previous?.active) player.duck(); },
  };
}

let music;
export function install(store) { music = createMusic({ store }); }
export function unlock() { music?.unlock(); }
export function hold(on) { music?.hold(on); }
export function duck() { music?.duck(); }
