// 지도 자료 받기 동의(2026-11-29). 설정 > 인증·달린 길의 "지도 자료 받기"가 이 값을 바꾸는 한곳이다.
// settings.mapConsent: 'granted'(자동) | 'later'(누를 때만) | 'off'(끄기) | 없음(아직 안 물음)
// settings.mapRequests: 예전 스위치 값. false면 끔으로 읽고, 새로 저장할 때도 같이 맞춰 둔다.
//
// 돌려주는 정책
//   'ask'    처음 길이 있는 결과 화면에서 지도가 없을 때 한 번 묻는다(예전 스위치가 켜져 있던 이용자 포함)
//   'auto'   지도가 없으면 결과 화면·인증 만들기에서 알아서 받는다
//   'manual' "나중에"를 고른 사람: 받기 단추만 둔다. 다시 묻지 않는다(설정에서 자동으로 바꿀 수 있다)
//   'off'    자동 받기도 단추도 없다. 받아 둔 지도는 그대로 쓴다
import { WAREHOUSE_URL } from './mapstore.js';

export const MAP_POLICIES = ['auto', 'manual', 'off'];

export function mapDownloadsOn(url = WAREHOUSE_URL) {
  return typeof url === 'string' && url.trim().length > 0;
}

export function mapPolicy(settings, { underFourteen = false } = {}) {
  if (settings?.mapRequests === false || settings?.mapConsent === 'off') return 'off';
  // 만 14세 미만에게는 해외 전송 동의를 묻지 않고 보내지도 않는다(보호자 동의 문제, Codex 검토 11-29). 받아 둔 지도만 쓴다.
  if (underFourteen) return 'off';
  if (settings?.mapConsent === 'granted') return 'auto';
  if (settings?.mapConsent === 'later') return 'manual';
  return 'ask';
}

export function mapSettings(settings, policy, now = new Date()) {
  const next = { ...settings };
  if (policy === 'auto') Object.assign(next, { mapRequests: true, mapConsent: 'granted', mapConsentAt: now.toISOString() });
  else if (policy === 'manual') Object.assign(next, { mapRequests: true, mapConsent: 'later' });
  else if (policy === 'off') Object.assign(next, { mapRequests: false, mapConsent: 'off' });
  else throw new TypeError('Unknown map policy: ' + policy);
  return next;
}

export function setMapPolicy(store, policy, now) {
  store.set('settings', mapSettings(store.get('settings'), policy, now));
}

// 설정 화면에 보일 값: 아직 안 물은 사람은 지금 실제로 되는 것("누를 때만")으로 보인다.
export function shownMapPolicy(settings, options) {
  const policy = mapPolicy(settings, options);
  return policy === 'ask' ? 'manual' : policy;
}

// 서버에 보낼 범위를 만들 길(2026-11-29 2차: 모든 달리기에 같은 규칙).
// 늘 길 전체를 약 1km 격자로 뭉갠 범위(osmcompact.js coarseBboxForRoute)로 받는다. 출발·도착을 가린 길로 범위를
// 잡던 예전 방식은 곧은 길에서 가린 지점을 수백 m까지 거꾸로 계산할 수 있어 쓰지 않는다(Codex 검토 11-29).
export function mapRequestPlan(fullPts) {
  return { requestPoints: [], coarsePoints: fullPts ?? [] };
}

// 결과 화면·인증 만들기에서 알아서 받아도 되는가: 받기를 고른 사람이고, 받아 둔 지도가 없을 때만.
export function shouldAutoFetch(policy, result) {
  return policy === 'auto' && !result?.map && result?.reason === 'needs-consent';
}

// 받기 단추를 눌러 받을 수 있는가: 'ask'는 묻는 칸에서 고르기 전이라 안 되고, 'off'는 단추가 없다.
export function canFetchByButton(policy) {
  return policy === 'auto' || policy === 'manual';
}
