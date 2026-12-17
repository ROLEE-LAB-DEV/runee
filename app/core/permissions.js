import * as native from './native.js';
import * as health from './health.js';
import { gate as ageGate } from './friends.js';
import { friends as AGE } from '../copy/friends.js';
import { LEGAL } from './release.js';
import { openLegalDoc } from './legal-view.js';
import { release as REL } from '../copy/release.js';
import * as TEXT from '../copy/permission-text.js';
// 권한을 "그 기능을 처음 쓰는 순간" 묻는다 (원칙 10, 2026-11-19 화면 다듬기 2차).
// 순서: 짧은 안내(우리 창) → 브라우저 권한 요청 → 결과를 settings.permissionsAsked[key]에 기록.
// 기록 값: 'granted' 허용 / 'denied' 허용 안 함 / 'informed' 안내만 봄(브라우저에 따로 묻는 창이 없는 것) / 없음 = 아직 안 물음.
// 안드로이드 기록 알림은 위치 안내 뒤 폰에서 묻는다.
export const PERMISSIONS = {
  route: { title: TEXT.LOCATION.title, ask: TEXT.LOCATION.ask, notice: TEXT.LOCATION.notice, how: TEXT.LOCATION.how, howApp: TEXT.LOCATION.howApp },
  photo: { title: TEXT.PHOTO.title, ask: TEXT.PHOTO.ask, notice: TEXT.PHOTO.notice, how: TEXT.PHOTO.how },
};

// 폰 앱(감싸기) 안에서만 묻는 필수 권한. 설정 화면의 선택 권한 목록(PERMISSIONS)에는 넣지 않는다. 문구는 copy/permission-text.js.
export const NATIVE_PERMISSIONS = {
  get health() { return TEXT.health(native.healthStoreName()); },
};

const read = ctx => ctx.store.get('settings')?.permissionsAsked ?? {};
export function recorded(ctx, key) { const v = read(ctx)[key]; return v === true ? 'granted' : v || null; }
function record(ctx, key, value) {
  const s = ctx.store.get('settings') ?? {};
  ctx.store.set('settings', { ...s, permissionsAsked: { ...(s.permissionsAsked ?? {}), [key]: value } });
}

/** 우리 안내 창. 계속이면 true, 나중에·닫기면 false */
function askNotice(ctx, key, signal) {
  const spec = PERMISSIONS[key] ?? NATIVE_PERMISSIONS[key];
  return new Promise(resolve => {
    const device = document.getElementById('device');
    let done = false;
    const finish = v => {
      if (done) return;
      done = true;
      observer.disconnect();
      signal?.removeEventListener('abort', cancel);
      resolve(v);
    };
    const cancel = () => { finish(false); close?.(); };
    const body = spec.notice.map(t => ctx.ui.h('p', { class: 'rn-info__line' }, t));
    if (key === 'route' && native.platform() === 'android') {
      body.push(ctx.ui.h('p', { class: 'rn-info__line' }, TEXT.LOCATION.androidNotice));
    }
    if ((key === 'route' || key === 'health') && LEGAL.privacyUrl) {
      body.push(ctx.ui.h('button', { type: 'button', class: 'rn-textlink',
        onclick: () => openLegalDoc(REL.privacy, LEGAL.privacyUrl, ctx.toast) }, REL.privacy));
    }
    const close = ctx.ui.sheet({
      title: spec.ask, body,
      actions: [{ label: '계속', cls: 'primary', onclick: () => finish(true) }, { label: '나중에', onclick: () => finish(false) }],
    });
    // 바깥을 누르거나 Esc로 닫아도 끝난 것으로 본다
    const observer = new MutationObserver(() => { if (!device.querySelector('.rn-sheet')) finish(false); });
    observer.observe(device, { childList: true });
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

/** 브라우저의 현재 위치 허락 상태: 'granted' | 'denied' | 'prompt' | 'unknown' */
export async function browserState(key) {
  if (key !== 'route') return 'unknown';
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { return 'unknown'; }
}

/**
 * 기능을 쓰기 직전에 부른다. true = 계속 진행해도 됨(허용했거나 이미 물었음), false = 이번엔 멈춤(나중에를 골랐거나 허용 안 함).
 * 헬스 커넥트는 이전에 물었어도 지금 읽을 수 없으면 가져오기를 누른 때 다시 묻는다.
 */
export async function ensure(ctx, key, { signal } = {}) {
  if (signal?.aborted) return false;
  if (!PERMISSIONS[key] && !(NATIVE_PERMISSIONS[key] && native.isNative())) return true;
  const before = recorded(ctx, key);
  // 헬스 커넥트는 나이 확인 뒤에 묻는다: 만 14세 미만이면 연결하지 않고, 아직 안 적었으면 먼저 적게 한다.
  // 위치로 달린 길 기록도 만 14세 이상만(2026-11-25 코드 검수 7): 생년월일을 적은 만 14세 미만이면 예전에 허용했어도 막는다.
  if (key === 'route' && ageGate(ctx.store.get('profile')) === 'under') { ctx.toast?.(AGE.underRoute); return false; }
  if (key === 'health') {
    const age = ageGate(ctx.store.get('profile'));
    if (age === 'under') { ctx.toast?.(AGE.underHealth); return false; }
    if (age === 'ask') { ctx.toast?.(AGE.askHealth); return false; }
    if (before) {
      // 아이폰은 읽기 허용 여부를 알려 주지 않는다.
      if (native.healthReadsHidden()) return true;
      const status = await health.health.status();
      if (signal?.aborted) return false;
      if (status.required) return true;
    }
  } else if (before) return true;
  if (!(await askNotice(ctx, key, signal)) || signal?.aborted) return false;
  if (key === 'health') {
    const got = await health.health.request(undefined, { heartRate: false, history: true });
    if (signal?.aborted) return false;
    if (got.required === false) { record(ctx, key, 'denied'); ctx.toast(`달린 기록을 읽지 못했어요. ${native.healthStoreName()}에서 다시 허용할 수 있어요.`); return false; }
    record(ctx, key, got.required === null ? 'informed' : 'granted');   // 아이폰은 허용 여부를 알 수 없다
    return true;
  }
  if (key === 'route') {
    // 폰 앱: 안드로이드 위치 권한을 먼저 묻는다(웹뷰의 위치 읽기는 그 권한을 쓴다)
    if (native.isNative()) {
      const asked = await native.location.request();
      if (signal?.aborted) return false;
      if (asked === 'denied') { record(ctx, key, 'denied'); ctx.toast('위치 없이도 견본 기록·파일 가져오기를 쓸 수 있어요.'); return false; }
    }
    const state = await browserState('route');
    if (signal?.aborted) return false;
    if (state === 'granted') { record(ctx, key, 'granted'); return true; }
    if (state === 'denied') { record(ctx, key, 'denied'); ctx.toast('위치 권한이 꺼져 있어요. 설정에서 켤 수 있어요.'); return false; }
    const result = await new Promise(resolve => {
      const finish = value => { signal?.removeEventListener('abort', cancel); resolve(value); };
      const cancel = () => finish(null);
      if (!navigator.geolocation) return finish('denied');
      signal?.addEventListener('abort', cancel, { once: true });
      navigator.geolocation.getCurrentPosition(() => finish('granted'), err => finish(err?.code === 1 ? 'denied' : 'granted'), { timeout: 15000 });
    });
    if (!result || signal?.aborted) return false;
    record(ctx, key, result);
    if (result === 'denied') { ctx.toast('위치 없이도 견본 기록·파일 가져오기를 쓸 수 있어요.'); return false; }
    return true;
  }
  record(ctx, key, 'informed');
  return true;
}
