// 권역 지도 묻기·권하기 화면 조각 (2026-12-07, 사용자 승인 12-07). 화면에 꽂는 곳은 달리기 탭(app/run/index.js)과 설정.
//
//   regionAskPlan(...)        달리기 전: 'ask'(카드로 묻기) | 'auto'(묻지 않고 받기) | 'none'
//   regionOfferPlan(...)      달린 뒤 결과·인증 화면: 'offer' | 'auto' | 'none' — 달리기 한 번에 한 번만 권한다
//   regionAskCard(...)        "이 근처(○○) 지도가 아직 없어요. 받을까요? 약 N MB" [받기] [지도 없이 달리기]
//   regionOfferCard(...)      달린 뒤: "○○ 지도를 받으면 이 인증에 지도가 그려져요" [지도 받기] [괜찮아요]
//   checkHere(...)            달리기 탭에 들어올 때: 지금 위치(폰 안)로 지도가 있는지 보고 카드·자동 받기를 정한다
//   kickAutoUpdate(...)       앱을 열 때·달리기 탭에 들어올 때: 와이파이면 받은 권역만 새 판으로(하루 한 번)
//
// 달리기 시작을 절대 막지 않는다: 카드는 시작 단추 위에 끼우는 안내일 뿐이고, 받는 동안에도 시작할 수 있다.
// 지금 위치는 coverageAt()에서 폰 안의 권역 범위표로만 쓴다. 서버로 가는 것은 고른 권역의 이름뿐이다(region-maps.js).
import { h, loadCss } from '../../core/ui.js';
import { regionMaps as T } from '../../copy/region-maps.js';
import { defaultNetwork } from './region-maps.js';

/** 달리기 전 묻기. coverage: mapStore.coverageAt() 결과. asked: 이번 실행에서 이미 물은 권역 id 모음 */
export function regionAskPlan({ coverage, settings, underFourteen = false, asked = new Set() } = {}) {
  if (!coverage?.canDownload || !coverage.region) return 'none';
  // 만 14세 미만은 해외로 가는 요청을 하지 않는다(map-consent.js와 같은 원칙). 앱에 든 지도만 쓴다.
  if (underFourteen) return 'none';
  if (settings?.mapRegionAuto === true) return 'auto';
  if (asked.has(coverage.region.id)) return 'none';
  return 'ask';
}

/** 달린 뒤 권하기. result: mapStore.getMapFor() 결과(지도가 없을 때 region이 붙는다). offered: 이 기록에서 이미 권했나 */
export function regionOfferPlan({ result, settings, underFourteen = false, offered = false } = {}) {
  if (result?.map || !result?.region || result.region.installed || result.region.bundled) return 'none';
  if (underFourteen) return 'none';
  if (settings?.mapRegionAuto === true) return 'auto';
  return offered ? 'none' : 'offer';
}

function netLine(network = defaultNetwork) {
  const n = network();
  return n === 'cellular' ? T.cellular : n === 'wifi' ? T.wifi : T.unknownNet;
}

const css = () => { try { if (globalThis.document) loadCss(import.meta.url, '../region-maps.css'); } catch { /* 시험 환경 */ } };

const btn = (label, onclick, cls = '', control = '') =>
  h('button', { type: 'button', class: `rn-btn ${cls}`.trim(), onclick, ...(control && { 'data-control': control }) }, label);

/** 받기를 돌리며 카드 안 글·막대를 바꾼다. 결과: { ok, reason } */
async function runInstall(regions, region, body, { signal, onDone, onFail, network } = {}) {
  const label = h('p', { role: 'status', 'aria-live': 'polite', class: 'rn-sub' }, T.progress(0, region.bytes));
  const bar = h('span', { class: 'rn-progress', role: 'progressbar', 'aria-label': T.askTitle, 'aria-valuemin': 0, 'aria-valuemax': region.bytes || 1, 'aria-valuenow': 0 },
    h('i', { style: { '--val': 0 } }));
  body.replaceChildren(label, bar, h('p', { class: 'rn-sub' }, T.background));
  body.dataset.region = 'progress';
  const result = await regions.install(region.id, {
    signal,
    onProgress: ({ done, total }) => {
      label.textContent = T.progress(done, total || region.bytes);
      bar.setAttribute('aria-valuenow', String(done));
      bar.firstChild?.style.setProperty('--val', String(total ? done / total : 0));
    },
  });
  if (result.ok) {
    body.dataset.region = 'done';
    body.replaceChildren(h('p', { class: 'rn-body', role: 'status' }, T.done(region.name)));
    onDone?.(result);
  } else {
    const reason = T.fail[result.reason] ? result.reason : 'other';
    body.dataset.region = 'fail-' + reason;
    body.replaceChildren(
      h('p', { class: 'rn-body', role: 'alert' }, T.fail[reason]),
      h('p', { class: 'rn-sub' }, T.failKeep),
      h('p', { class: 'rn-sub' }, T.failDo[reason]),
      reason === 'missing' || reason === 'aborted' ? null
        : btn(T.retry, () => runInstall(regions, region, body, { signal, onDone, onFail, network }), 'rn-btn--primary', 'region-retry'));
    onFail?.(result);
  }
  return result;
}

/** 달리기 전 묻는 카드. onSkip: "지도 없이 달리기"(카드만 닫는다. 시작은 이용자가 시작 단추로) */
export function regionAskCard({ regions, region, onSkip, onDone, signal, network } = {}) {
  css();
  const body = h('div', { class: 'rn-stack' },
    h('p', { class: 'rn-body', 'data-bytes': String(region.bytes ?? 0) }, T.ask(region.name)),
    h('p', { class: 'rn-sub' }, T.size(region.bytes)),
    h('p', { class: 'rn-sub' }, netLine(network)),
    h('p', { class: 'rn-sub' }, T.privacy),
    h('div', { class: 'rn-row' },
      btn(T.get, () => runInstall(regions, region, body, { signal, onDone, network }), 'rn-btn--primary', 'region-get'),
      btn(T.skip, () => { card.remove(); onSkip?.(); }, '', 'region-skip')));
  body.dataset.region = 'ask';
  const card = h('section', { class: 'rn-card rn-region-ask', 'data-region-id': region.id, 'aria-label': T.askTitle }, body);
  return card;
}

/** 달린 뒤 결과·인증 화면의 권하는 카드. onDone: 받은 뒤(카드에 지도를 다시 그린다) */
export function regionOfferCard({ regions, region, onDone, onLater, signal, network } = {}) {
  css();
  const body = h('div', { class: 'rn-stack' },
    h('p', { class: 'rn-body' }, T.offer(region.name)),
    h('p', { class: 'rn-sub' }, `${T.size(region.bytes)} ${netLine(network)}`),
    h('div', { class: 'rn-row' },
      btn(T.offerGet, () => runInstall(regions, region, body, { signal, onDone, network }), 'rn-btn--primary', 'region-offer-get'),
      btn(T.offerLater, () => { card.remove(); onLater?.(); }, '', 'region-offer-later')));
  body.dataset.region = 'offer';
  const card = h('section', { class: 'rn-card rn-region-offer', 'data-region-id': region.id }, body);
  return card;
}

/**
 * 달리기 탭에 들어올 때 한 번 부른다. 지금 위치(here: { lat, lon }, 폰 안에서만 씀)에 지도가 없으면
 * 카드(묻기)를 돌려주거나, "묻지 않고 받기"면 바로 받기를 시작하고 상태 카드를 돌려준다. 할 것이 없으면 null.
 *   maps: createMapStore() 결과(coverageAt, regions), asked: 이번 실행에서 이미 물은 권역(Set, 부르는 쪽이 들고 있음)
 */
export async function checkHere({ maps, here, settings, underFourteen, asked, onDone, onSkip, signal, network } = {}) {
  if (!maps?.coverageAt || !maps.regions || !Number.isFinite(here?.lat) || !Number.isFinite(here?.lon)) return null;
  let coverage;
  try { coverage = await maps.coverageAt(here.lat, here.lon, { signal }); } catch { return null; }
  const plan = regionAskPlan({ coverage, settings, underFourteen, asked });
  if (plan === 'none') return null;
  asked?.add(coverage.region.id);
  const region = coverage.region;
  // 받기는 화면을 떠나도 이어 간다(signal은 위치 판정에만 쓴다)
  if (plan === 'ask') return regionAskCard({ regions: maps.regions, region, onSkip, onDone, network });
  css();
  const body = h('div', { class: 'rn-stack' }, h('p', { class: 'rn-sub' }, T.autoStart(region.name)));
  const card = h('section', { class: 'rn-card rn-region-ask', 'data-region-id': region.id, 'data-auto': 'true' }, body);
  runInstall(maps.regions, region, body, { onDone, network });
  return card;
}

/** 와이파이에서 받은 권역만 새 판으로(설정 "와이파이에서 지도 자동 업데이트", 기본 켬). 조용히 돈다 */
export function kickAutoUpdate({ regions, settings, signal } = {}) {
  if (!regions?.autoUpdate) return Promise.resolve([]);
  return regions.autoUpdate({ settings, signal }).catch(() => []);
}
