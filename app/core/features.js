// 기능 스위치 (2026-11-20, 본기지 결정). 지금은 하나: petsPhase2 = "2차"(펫 러닝 조끼, 단짝 반다나, 한정 스킨, 2차 숨은 배지 넷, 새벽빛 인증 틀).
// 7차부터 펫의 종류(믹스견·웰시코기·코리안 숏헤어 등)는 이 스위치가 아니라 만나는 길(엔진 petMeets)과 그림이 있는지(character.hasPetFrames)로 열린다.
// 기본은 꺼짐이다. 꺼져 있으면 2차 꾸미기·배지는 보이지 않는다. B3 13절 5번: 지인 시험 1차가 끝난 뒤에 연다.
// 켜는 길(개발 확인용, 일반 화면에는 보이지 않는다):
//   - 주소 뒤 ?phase=2 (끄기 ?phase=1). 예: index.html?phase=2#/home. 한 번 켜면 이 기기에 저장되어 유지된다.
//   - 설정 맨 아래 "개발용" 칸. 그 칸은 주소에 ?dev=1 이 있거나 이미 켜져 있을 때만 보인다.
// 저장 위치: store 'dev' = { petsPhase2: true }
import { RELEASE } from './release-flag.js';

export function petsPhase2(store) {
  if (RELEASE) return false;
  try { return store?.get?.('dev')?.petsPhase2 === true; } catch { return false; }
}
export function setPetsPhase2(store, on) {
  if (RELEASE) return;
  store.set('dev', { ...(store.get('dev') || {}), petsPhase2: !!on });
}
/** 주소의 ?phase=2 / ?phase=1 을 읽어 저장한다. 검색 부분(index.html?phase=2)과 # 뒤 부분(#/home?phase=2) 모두 본다. 바꿨으면 true */
export function applyUrlFlags(store, search = globalThis.location?.search ?? '', hash = globalThis.location?.hash ?? '') {
  if (RELEASE) return false;
  const params = new URLSearchParams(String(search).replace(/^\?/, ''));
  const q = String(hash).split('?')[1];
  if (q) for (const [k, v] of new URLSearchParams(q)) if (!params.has(k)) params.set(k, v);
  const phase = params.get('phase');
  if (phase !== '1' && phase !== '2') return false;
  const on = phase === '2';
  if (petsPhase2(store) === on) return false;
  setPetsPhase2(store, on);
  return true;
}
/** 설정의 개발용 칸을 보일지: 켜져 있거나 주소에 ?dev=1 */
export function showDevPanel(store, search = globalThis.location?.search ?? '', hash = globalThis.location?.hash ?? '') {
  if (RELEASE) return false;
  return petsPhase2(store) || /[?&]dev=1\b/.test(String(search) + String(hash));
}

// 친구 러너 코드·친선전·도전장 (2026-11-24 사용자 결정: "코드를 보내는 번거로운 수준이면 일단 없는 게 낫다. 서버가 필요하면 나중에 서버와 함께 친구·동호회를 만든다").
// 출시판과 개발판 기본값에서는 숨긴다. 대회 목록의 "친구 러너 친선전", 그 화면(길 friends), 설정의 심사자용 견본 친구가 모두 숨겨진다. 코드는 지우지 않았다.
// 켜는 길(개발 확인용): 주소 뒤 ?friends=1 (끄기 ?friends=0). 한 번 켜면 이 기기에 저장된다. 저장 위치: store 'dev' = { friendsCode: true }
export function friendsCode(store, release = RELEASE) {
  if (release) return false;
  try { return store?.get?.('dev')?.friendsCode === true; } catch { return false; }
}
export function setFriendsCode(store, on) {
  if (RELEASE) return;
  store.set('dev', { ...(store.get('dev') || {}), friendsCode: !!on });
}
export function applyFriendsFlag(store, search = globalThis.location?.search ?? '', hash = globalThis.location?.hash ?? '', release = RELEASE) {
  if (release) return false;
  const params = new URLSearchParams(String(search).replace(/^\?/, ''));
  const q = String(hash).split('?')[1];
  if (q) for (const [k, v] of new URLSearchParams(q)) if (!params.has(k)) params.set(k, v);
  const flag = params.get('friends');
  if (flag !== '0' && flag !== '1') return false;
  const on = flag === '1';
  if (friendsCode(store, release) === on) return false;
  setFriendsCode(store, on);
  return true;
}

// 주간 목표 사다리(2026-12-12 사용자 결정 "8주 뒤 확정 품질 고르기", 2026-12-13 경제 정리 2차): 주간 목표 12·16·20번째 달성에
// 템포 장비를 우수·특선 품질로 골라 받는다. 2026-12-13 사용자 결정으로 출시 판부터 켠다(briefs/결정-2026-12-13-대결.md).
// 끄려면 GOAL_LADDER_ON을 false로 바꾼다. 꺼 두었을 때만 개발 확인용 ?ladder=1 (끄기 ?ladder=0)이 뜻이 있다. 저장 위치: store 'dev' = { goalLadder: true }
export const GOAL_LADDER_ON = true;
export function goalLadder(store) {
  if (GOAL_LADDER_ON) return true;
  if (RELEASE) return false;
  try { return store?.get?.('dev')?.goalLadder === true; } catch { return false; }
}
export function applyLadderFlag(store, search = globalThis.location?.search ?? '', hash = globalThis.location?.hash ?? '') {
  if (RELEASE) return false;
  const params = new URLSearchParams(String(search).replace(/^\?/, ''));
  const q = String(hash).split('?')[1];
  if (q) for (const [k, v] of new URLSearchParams(q)) if (!params.has(k)) params.set(k, v);
  const flag = params.get('ladder');
  if (flag !== '0' && flag !== '1') return false;
  const on = flag === '1';
  if ((store?.get?.('dev')?.goalLadder === true) === on) return false;
  store.set('dev', { ...(store.get('dev') || {}), goalLadder: on });
  return true;
}
