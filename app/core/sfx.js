// 효과음: 웹에서는 합성하고 안드로이드는 같은 음을 미리 만든 파일로 재생한다.
// - 설정 "효과음"(settings.sound, 기본 켬)이 꺼져 있으면 아무 소리도 내지 않는다. 움직임 줄이기와는 별개.
// - 달리기를 기록하는 중에는 소리 없음(hold(true)).
// - 브라우저 규칙: 소리는 사용자가 화면을 누른 뒤에만 난다(첫 누름·키 입력에서 오디오를 깨운다).
import { duck } from './music.js';
import { androidMusic } from './native.js';

let ctx = null;
let master = null;
let nativeAudio = null;
let unlocked = false;
let held = false;
let listening = false;

export const EFFECT_NOTES = {
  // [시작 시각(초), 높이(Hz), 길이(초), 세기, 파형]
  growth: [[0, 523.25, 0.16, 0.5, 'sine'], [0.1, 659.25, 0.22, 0.5, 'sine']],
  stage: [[0, 523.25, 0.14, 0.5, 'triangle'], [0.11, 659.25, 0.14, 0.5, 'triangle'], [0.22, 783.99, 0.3, 0.55, 'triangle']],
  promotion: [[0, 392, 0.14, 0.5, 'triangle'], [0.12, 523.25, 0.14, 0.5, 'triangle'], [0.24, 659.25, 0.14, 0.5, 'triangle'], [0.36, 1046.5, 0.45, 0.55, 'triangle']],
  // 선물 열기: 품질이 높을수록 소리가 한두 개 더 붙는다
  gift: [[0, 587.33, 0.12, 0.45, 'sine'], [0.08, 880, 0.2, 0.4, 'sine']],
  'gift-fine': [[0, 587.33, 0.12, 0.45, 'sine'], [0.09, 739.99, 0.12, 0.45, 'sine'], [0.18, 1174.66, 0.26, 0.4, 'sine']],
  'gift-select': [[0, 587.33, 0.12, 0.45, 'sine'], [0.09, 739.99, 0.12, 0.45, 'sine'], [0.18, 987.77, 0.12, 0.45, 'sine'], [0.27, 1318.51, 0.4, 0.45, 'sine']],
  // 메달: 짧은 금속 소리 한 번(높은 소리 둘을 살짝 어긋나게 울린다)
  medal: [[0, 1318.51, 0.55, 0.4, 'triangle'], [0, 1975.53, 0.45, 0.22, 'sine'], [0.015, 2637, 0.35, 0.12, 'sine']],
  collection: [[0, 587.33, 0.12, 0.45, 'sine'], [0.09, 880, 0.14, 0.45, 'sine'], [0.18, 1174.66, 0.3, 0.45, 'sine']],
  // 버튼 소리(2026-11-22): 아주 짧고 작게. 6번째 값은 끝 높이(살짝 미끄러지게). 화면 스타일마다 결이 다르다.
  // 스포츠: 단단한 "틱"(짧은 삼각파, 높이 고정에 가까움) / 포근: 둥근 "톡"(사인파, 아래로 살짝 떨어짐)
  'sport-tap': [[0, 1480, 0.035, 0.22, 'triangle', 1320]],
  'sport-confirm': [[0, 988, 0.04, 0.22, 'triangle', 988], [0.045, 1480, 0.06, 0.2, 'triangle', 1480]],
  'sport-back': [[0, 1175, 0.04, 0.2, 'triangle', 880]],
  'sport-toggle': [[0, 1760, 0.03, 0.18, 'triangle', 1568]],
  'cozy-tap': [[0, 880, 0.07, 0.3, 'sine', 660]],
  'cozy-confirm': [[0, 784, 0.07, 0.28, 'sine', 740], [0.06, 1175, 0.1, 0.24, 'sine', 1109]],
  'cozy-back': [[0, 740, 0.08, 0.26, 'sine', 523]],
  'cozy-toggle': [[0, 1047, 0.06, 0.24, 'sine', 880]],
};
export const SOUND_KINDS = Object.keys(EFFECT_NOTES);
export const EFFECT_GAIN = 0.18;
export const ATTACK_SECONDS = 0.012;
export const MIN_NOTE_GAIN = 0.0001;

function wake() {
  if (nativeAudio) {
    unlocked = true;
    return;
  }
  try {
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = EFFECT_GAIN;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume?.();
    unlocked = true;
    return true;
  } catch { return false; }
}

/** 첫 누름·키 입력에서 오디오를 깨운다(앱을 열 때 한 번 부른다). */
export function installUnlock(target = globalThis.document, afterWake) {
  if (listening || !target?.addEventListener) return;
  listening = true;
  nativeAudio = androidMusic();
  const unlock = () => { wake(); afterWake?.(); };
  for (const name of ['pointerdown', 'keydown', 'touchend']) target.addEventListener(name, unlock, { capture: true, passive: true });
}

export const hold = on => { held = Boolean(on); };
export const isHeld = () => held;
export const isUnlocked = () => unlocked;

/** 소리 하나. settings는 store 'settings'. 재생을 요청했으면 true. */
export function play(kind, settings, { duckMusic = false } = {}) {
  if (settings && settings.sound === false) return false;
  if (held || !unlocked || !Object.hasOwn(EFFECT_NOTES, kind)) return false;
  if (nativeAudio) {
    nativeAudio.playEffect(kind, duckMusic);
    return true;
  }
  if (!ctx || ctx.state !== 'running') return false;
  const notes = EFFECT_NOTES[kind];
  try {
    const now = ctx.currentTime + 0.01;
    for (const [at, hz, len, gain, wave, to] of notes) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(hz, now + at);
      if (to && to !== hz) osc.frequency.exponentialRampToValueAtTime(to, now + at + len);
      env.gain.setValueAtTime(MIN_NOTE_GAIN, now + at);
      env.gain.exponentialRampToValueAtTime(gain, now + at + ATTACK_SECONDS);
      env.gain.exponentialRampToValueAtTime(MIN_NOTE_GAIN, now + at + len);
      osc.connect(env).connect(master);
      osc.start(now + at);
      osc.stop(now + at + len + 0.02);
    }
  } catch { return false; }
  if (duckMusic) duck();
  return true;
}

/** 선물 품질('plain'|'fine'|'select' 또는 등급 숫자)에 맞는 소리 이름 */
export function giftKind(quality) {
  return quality === 'select' || quality === 'special' ? 'gift-select' : quality === 'fine' ? 'gift-fine' : 'gift';
}

// ───── 버튼 소리 (2026-11-22) ─────
// 화면 아무 데나 하나의 클릭 듣개를 단다. 버튼·탭·뒤로·확인·스위치에만 짧은 소리, 스크롤·글 입력칸·끌기 막대는 소리 없음.
// 사건 소리(성장·메달·선물)와 달리 배경음악을 줄이지(덕킹) 않는다. 너무 자주 나지 않게 70ms 안의 연속 누름은 한 번만.
const PRESSABLE = 'button, a[href], summary, [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="menuitem"], input[type="checkbox"], input[type="radio"]';
const TAP_GAP_MS = 70;
let lastTapAt = 0;

/** 누른 요소에 맞는 소리 종류. 소리를 내지 않을 요소면 null. */
export function tapKindOf(target) {
  const el = target?.closest?.(PRESSABLE);
  if (!el || el.closest('[data-sound="off"]')) return null;
  if (el.matches(':disabled, [aria-disabled="true"]')) return null;
  if (el.matches('.rn-back, [data-sound="back"]') || /^(뒤로|닫기)/.test(el.getAttribute('aria-label') ?? '')) return 'back';
  if (el.matches('[role="switch"], input[type="checkbox"], input[type="radio"], [role="radio"]')) return 'toggle';
  if (el.matches('.rn-btn--primary, [type="submit"], [data-sound="confirm"]')) return 'confirm';
  return 'tap';
}

/** 지금 화면 스타일의 버튼 소리 이름(예: 'sport-tap'). */
export function tapSoundName(kind, style) {
  return `${style === 'cozy' ? 'cozy' : 'sport'}-${kind}`;
}

/** 버튼 소리를 켠다. getSettings: 지금 store 'settings'를 돌려주는 함수(효과음 끔을 따른다). */
export function installTapSounds(target = globalThis.document, getSettings = () => null) {
  if (!target?.addEventListener) return () => {};
  const onClick = event => {
    const kind = tapKindOf(event.target);
    if (!kind) return;
    const now = Date.now();
    if (now - lastTapAt < TAP_GAP_MS) return;
    lastTapAt = now;
    const name = tapSoundName(kind, target.documentElement?.dataset?.style);
    const settings = getSettings();
    // 웹에서 첫 누름의 오디오가 아직 'suspended'면 깨어난 뒤에 낸다.
    if (ctx && ctx.state === 'suspended' && unlocked && !held && settings?.sound !== false) ctx.resume?.().then(() => play(name, settings)).catch(() => {});
    else play(name, settings);
  };
  target.addEventListener('click', onClick, { capture: true, passive: true });
  return () => target.removeEventListener('click', onClick, { capture: true });
}
