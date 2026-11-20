// 효과음(6차, 본기지 결정 11-20): 웹 오디오로 만든 짧은 소리. 파일 없음, 음악 없음, 0.2~1초, 작게.
// - 설정 "효과음"(settings.sound, 기본 켬)이 꺼져 있으면 아무 소리도 내지 않는다. 움직임 줄이기와는 별개.
// - 달리기를 기록하는 중에는 소리 없음(hold(true)).
// - 브라우저 규칙: 소리는 사용자가 화면을 누른 뒤에만 난다(첫 누름·키 입력에서 오디오를 깨운다).
let ctx = null;
let master = null;
let unlocked = false;
let held = false;
let listening = false;

const KINDS = {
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
};
export const SOUND_KINDS = Object.keys(KINDS);

function wake() {
  try {
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.18;           // 작게
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume?.();
    unlocked = true;
    return true;
  } catch { return false; }
}

/** 첫 누름·키 입력에서 오디오를 깨운다(앱을 열 때 한 번 부른다). */
export function installUnlock(target = globalThis.document) {
  if (listening || !target?.addEventListener) return;
  listening = true;
  const unlock = () => { wake(); };
  for (const name of ['pointerdown', 'keydown', 'touchend']) target.addEventListener(name, unlock, { capture: true, passive: true });
}

export const hold = on => { held = Boolean(on); };
export const isHeld = () => held;
export const isUnlocked = () => unlocked;

/** 소리 하나. settings는 store 'settings'. 소리를 냈으면 true. */
export function play(kind, settings) {
  if (settings && settings.sound === false) return false;
  if (held || !unlocked || !ctx || ctx.state !== 'running') return false;
  const notes = KINDS[kind];
  if (!notes) return false;
  try {
    const now = ctx.currentTime + 0.01;
    for (const [at, hz, len, gain, wave] of notes) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = hz;
      env.gain.setValueAtTime(0.0001, now + at);
      env.gain.exponentialRampToValueAtTime(gain, now + at + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, now + at + len);
      osc.connect(env).connect(master);
      osc.start(now + at);
      osc.stop(now + at + len + 0.02);
    }
    return true;
  } catch { return false; }
}

/** 선물 품질('plain'|'fine'|'select' 또는 등급 숫자)에 맞는 소리 이름 */
export function giftKind(quality) {
  return quality === 'select' || quality === 'special' ? 'gift-select' : quality === 'fine' ? 'gift-fine' : 'gift';
}
