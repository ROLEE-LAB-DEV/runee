// 달리기 한 장 그림을 "뛰는 것처럼" 움직이는 곡선 (개발 방, 2026-11-26 사용자 말 "뛰는 모습이 더 현실성 있게").
//   인증 영상·GIF(runFrames 컷), 지도 위 러너(mapdraw 한 장 그림 길), 화면 미리 보기(render의 CSS 움직임)가 모두 이 곡선을 쓴다.
//   바깥 라이브러리 없음. node에서도 불러 시험한다(app/core/test/run-motion.test.js).
//
// 한 주기(phase 0~1) = 두 걸음(왼발·오른발). 한 걸음 안의 자리 s(0~1):
//   0 ~ STANCE   디딤: 발이 땅에 닿아 무릎이 살짝 굽으며 몸이 조금 내려앉는다(가장 낮은 곳은 디딤 한가운데)
//   STANCE ~ 1   뜸: 차고 올라 공중에 뜬다(가장 높은 곳은 뜸 한가운데). 발이 닿는 순간은 빠르게 떨어져 "탁" 디딘다.
//   오르내림이 대칭이 아니다(디딤의 작은 내려앉음 + 뜸의 큰 포물선). 늘이거나 찌그러뜨리지 않는다(몸 그림 크기는 그대로).
// 기울기: 발이 닿을 때 몸이 아주 조금 뒤로(제동), 차고 나갈 때 조금 앞으로. 발끝을 축으로 돈다.
// 그림자: 땅에 붙었을 때 크고 진하고, 뜨면 작고 옅다.

export const STANCE = 0.42;   // 한 걸음 가운데 디딤 비율(생활 러너 속도는 디딤이 길다)
export const DIP = 0.3;       // 디딤에서 내려앉는 깊이(뜸 높이를 1로 볼 때)
export const AMP = 0.042;     // 가장 높이 뜬 높이 = 몸 그림 높이의 4.2% (예전 한 장 튕김 8%의 절반쯤. 통통 튀지 않게)
export const TILT = 1.1;      // 앞뒤 기울기 변화(도). 그림이 이미 앞으로 기울어 있어 더 기울이지 않고 흔들림만 준다
export const STRIDE_MS = 700; // 화면 미리 보기의 한 주기(두 걸음) = 0.7초 → 분당 약 171걸음(생활 러너 보통 걸음 수)

const wrap = p => ((p % 1) + 1) % 1;

// phase → { lift: 0~1(0 = 가장 낮음, 1 = 가장 높음), tilt: 도(+ 앞으로), ground: 0~1(1 = 땅에 붙음), step: 0|1(어느 발), s: 걸음 안 자리 }
export function runPose(phase) {
  const p = wrap(phase);
  const step = p < 0.5 ? 0 : 1;
  const s = wrap(p * 2);
  const h = s < STANCE
    ? -DIP * Math.sin(Math.PI * s / STANCE)
    : Math.sin(Math.PI * (s - STANCE) / (1 - STANCE));
  const lift = (h + DIP) / (1 + DIP);
  const tilt = TILT * Math.cos(Math.PI * 2 * (s - STANCE));   // 차고 나갈 때(s = STANCE) 가장 앞으로, 내려와 닿기 직전·닿을 때 뒤로. 걸음 경계에서 이어진다
  return { lift, tilt, ground: 1 - Math.min(1, Math.max(0, h)), step, s };
}

// 몸 그림 높이 px에 대한 위로 뜬 거리(px). 가장 낮을 때 0.
export const liftPx = (phase, px) => runPose(phase).lift * AMP * px;

// 그림자 크기·진하기 배율(땅에 붙으면 1, 가장 높이 뜨면 0.78·0.6)
export function shadowOf(phase) {
  const { lift } = runPose(phase);
  return { scale: 1 - 0.22 * lift, alpha: 1 - 0.4 * lift };
}

// 화면 미리 보기용 CSS @keyframes 글(같은 곡선을 24칸으로 나눠 옮긴다). 몸은 translateY(%)·rotate, 그림자는 scale·opacity.
//   몸 그림 높이를 100%로 보는 translateY라, 화면 크기와 상관없이 같은 비율로 움직인다.
export function cssKeyframes(n = 24) {
  const body = [], shadow = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, q = runPose(t), sh = shadowOf(t), at = (t * 100).toFixed(2) + '%';
    body.push(`${at}{transform:translateY(${(-q.lift * AMP * 100).toFixed(2)}%) rotate(${q.tilt.toFixed(2)}deg)}`);
    shadow.push(`${at}{transform:translateX(-50%) scale(${sh.scale.toFixed(3)});opacity:${sh.alpha.toFixed(3)}}`);
  }
  return `@keyframes rn-stride{${body.join('')}}@keyframes rn-stride-shadow{${shadow.join('')}}`;
}

// 컷 박자(2026-11-27 본기지 결정, 3차에서 4컷으로 넓힘): 한 주기 = 첫(run) → 가운데(run-mid) → 둘째(run2) → 반대 가운데(run-mid2).
//   걸음마다 "모임 → 벌어짐": 디딤(s < STANCE, 몸이 가장 낮은 쪽)에는 다리가 모인 가운데 컷, 뜸(몸이 뜬 쪽)에는 다리가 벌어진 컷.
//   주기 0~21%(앞 걸음 디딤) = 반대 가운데, 21~50%(앞 걸음 뜸) = 첫, 50~71%(뒤 걸음 디딤) = 가운데, 71~100%(뒤 걸음 뜸) = 둘째.
//   → 한 바퀴로 보면 첫 → 가운데 → 둘째 → 반대 가운데. 컷을 바꾸는 때는 발이 닿는 순간(s = 0)과 차고 뜨는 순간(s = STANCE).
//   has: { first: 움직일 때 쓰는 첫 컷(run1b)이 있나, mid, run2, mid2 }. 없는 컷은 건너뛴다:
//     반대 가운데가 없으면 그 자리에 가운데(3컷 4박), 가운데가 없으면 그 자리에 반대 가운데, 둘 다 없으면 첫·둘째만, 둘째가 없으면 첫 컷.
//   첫 컷 바꿔 끼우기(run1b, 단계별 폼): 다른 컷이 하나라도 있어 컷으로 움직일 때만 첫 자리를 run1b로. 멈춘 그림은 늘 원래 첫 컷(run).
export function cutAt(phase, has = {}) {
  const q = runPose(phase);
  const first = has.first && (has.mid || has.run2 || has.mid2) ? 'run1b' : 'run';
  if (q.s < STANCE && (has.mid || has.mid2)) {
    if (q.step === 0) return has.mid2 ? 'run-mid2' : 'run-mid';
    return has.mid ? 'run-mid' : 'run-mid2';
  }
  return has.run2 && q.step === 1 ? 'run2' : first;
}
export const CUT_NAMES = ['run', 'run1b', 'run-mid', 'run2', 'run-mid2'];

// 화면 미리 보기용: 이 컷 묶음(has)의 컷마다 보이는 구간 opacity @keyframes(step-end). 이름: rn-c-<key>-<컷>, key = cutKey(has)
export const cutKey = has => ['first', 'mid', 'run2', 'mid2'].map(k => (has[k] ? k[0] + (k === 'mid2' ? '2' : '') : '')).join('') || 'none';
export function cutKeyframes(has) {
  const key = cutKey(has), marks = [0, STANCE / 2, 0.5, 0.5 + STANCE / 2];
  let css = '';
  for (const cut of CUT_NAMES) {
    const frames = marks.map(p => `${(p * 100).toFixed(2)}%{opacity:${cutAt(p + 1e-6, has) === cut ? 1 : 0}}`);
    css += `@keyframes rn-c-${key}-${cut}{${frames.join('')}100%{opacity:${cutAt(0.999999, has) === cut ? 1 : 0}}}`;
  }
  return css;
}
