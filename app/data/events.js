// 앱에 넣은 행사 (2026-12-08, design/A16 6장 시안 1, 사용자 결정 2027 출시 기념은 앱 업데이트로).
// 원격 행사 목록(events.json, ② 방)이 없거나 "행사·소식 받기"를 꺼도 이 행사는 받는다.
// 모양은 design/A16 2-1. 날짜는 한국 날짜, 양 끝 포함. 보상은 catalog의 source 'event' 아이템만(core/events.js가 검사한다).
// 앱에 넣은 행사는 앱 업데이트로 바꿀 수 있다(조건 고정 inbox.rules는 원격 행사에만 건다). 그래도 시작한 뒤에는 어렵게 바꾸지 않는다(A16 5장 21번).

// ▼ 출시일 D: 아직 정하지 않았다. 잠정 2027-02-08(월). 출시일이 정해지면 이 세 줄(D·D+20·claimTo)을 고친다.
//   runFrom = D, runTo = D + 20일(3주), claimTo = runTo + 14일, showFrom = D - 3일.
import { TESTER_EDITION } from '../core/tester-edition.js';

const LAUNCH_D = '2027-02-08';        // ← 출시일 D(잠정). 바꿀 곳
const LAUNCH_END = '2027-02-28';      // ← D + 20일. 바꿀 곳
const LAUNCH_CLAIM = '2027-03-14';    // ← LAUNCH_END + 14일. 바꿀 곳
const LAUNCH_SHOW = '2027-02-05';     // ← D - 3일(대회 탭에 "곧 열려요"로 먼저 보임). 바꿀 곳

export const BUILT_IN_EVENTS = [
  {
    id: 'launch-2027', rev: 1, kind: 'goal',
    runFrom: LAUNCH_D, runTo: LAUNCH_END, claimTo: LAUNCH_CLAIM, showFrom: LAUNCH_SHOW,
    goal: { type: 'stampDays', n: 3 },
    reward: ['outfit-dawn-slate'],
    perf: false,
    text: {
      tag: '출시 기념',
      name: '첫 세 번',
      desc: '3주 동안 세 번 달리면 새벽 회청 배색 러닝복을 드려요.',
      how: '10분 이상 달린 날 3일 · 같은 날 여러 번은 하루',
      done: '세 번 달렸어요',
    },
    minApp: 'v1',
  },
  // ▼ 비공개 시험 판에서만 보이는 시험 행사(2026-12-08 본기지 결정). 정식 판(TESTER_EDITION=false)에는 넣지 않는다.
  //   선물함·행사 칸이 시험 기간에도 실제로 돌아가는지 테스터가 보게 하는 것. 보상은 고마움 틀(능력치 없음).
  ...(TESTER_EDITION ? [{
    id: 'tester-try-2026', rev: 1, kind: 'goal',
    runFrom: '2026-12-14', runTo: '2027-01-10', claimTo: '2027-01-24', showFrom: '2026-12-11',
    goal: { type: 'stampDays', n: 2 },
    reward: ['frame-thanks'],
    perf: false,
    text: {
      tag: '비공개 시험',
      name: '시험 행사 — 두 번 달리기',
      desc: '기간 안에 두 번 달리면 고마움 틀을 드려요.',
      how: '10분 이상 달린 날 2일 · 같은 날 여러 번은 하루',
      done: '두 번 달렸어요',
    },
    minApp: 'v1',
  }] : []),
];
