// 권한을 "그 기능을 처음 쓰는 순간" 묻는다 (원칙 10, 2026-11-19 화면 다듬기 2차).
// 순서: 짧은 안내(우리 창) → 브라우저 권한 요청 → 결과를 settings.permissionsAsked[key]에 기록.
// 기록 값: 'granted' 허용 / 'denied' 허용 안 함 / 'informed' 안내만 봄(브라우저에 따로 묻는 창이 없는 것) / 없음 = 아직 안 물음.
// 거부해도 그 기능 말고는 모두 계속 쓸 수 있다. 쓰는 곳이 아직 없는 권한(알림·심박)은 묻지 않는다.
export const PERMISSIONS = {
  route: {
    title: '경로(위치)', ask: '위치를 써도 될까요?',
    notice: ['달리는 동안 위치를 이 기기에서 받아 달린 길을 기록해요.', '길은 이 기기 안에서만 다뤄요. 공유할 때 출발·도착 근처는 기본으로 가려져요.', '허용하지 않아도 견본 기록과 파일 가져오기는 쓸 수 있어요.'],
    how: '브라우저 주소창 왼쪽의 자물쇠(또는 설정 아이콘)를 누르고 "위치"를 "허용"으로 바꿔 주세요.',
  },
  photo: {
    title: '사진(저장·공유)', ask: '인증 그림을 저장하거나 보내도 될까요?',
    notice: ['만든 인증 그림·영상은 이 기기에 내려받거나 다른 앱으로 보내요.', '웹에서는 따로 허락 창이 뜨지 않아요. 폰 앱에서는 사진 보관함 허락을 한 번 물어요.'],
    how: '웹에서는 따로 허락할 것이 없어요. 파일 저장은 브라우저의 다운로드 설정을 따라요.',
  },
};

const read = ctx => ctx.store.get('settings')?.permissionsAsked ?? {};
export function recorded(ctx, key) { const v = read(ctx)[key]; return v === true ? 'granted' : v || null; }
function record(ctx, key, value) {
  const s = ctx.store.get('settings') ?? {};
  ctx.store.set('settings', { ...s, permissionsAsked: { ...(s.permissionsAsked ?? {}), [key]: value } });
}

/** 우리 안내 창. 계속이면 true, 나중에·닫기면 false */
function askNotice(ctx, key, signal) {
  const spec = PERMISSIONS[key];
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
    const close = ctx.ui.sheet({
      title: spec.ask,
      body: spec.notice.map(t => ctx.ui.h('p', { class: 'rn-info__line' }, t)),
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
 * 이미 물은 적이 있으면 다시 묻지 않는다(거부했어도 기능 쪽이 오류 문구로 알려 준다).
 */
export async function ensure(ctx, key, { signal } = {}) {
  if (signal?.aborted) return false;
  if (!PERMISSIONS[key]) return true;
  const before = recorded(ctx, key);
  if (before) return true;
  if (!(await askNotice(ctx, key, signal)) || signal?.aborted) return false;
  if (key === 'route') {
    const state = await browserState('route');
    if (signal?.aborted) return false;
    if (state === 'granted') { record(ctx, key, 'granted'); return true; }
    if (state === 'denied') { record(ctx, key, 'denied'); ctx.toast('위치가 막혀 있어요. 설정에서 다시 허용할 수 있어요.'); return false; }
    const result = await new Promise(resolve => {
      const finish = value => { signal?.removeEventListener('abort', cancel); resolve(value); };
      const cancel = () => finish(null);
      if (!navigator.geolocation) return finish('denied');
      signal?.addEventListener('abort', cancel, { once: true });
      navigator.geolocation.getCurrentPosition(() => finish('granted'), err => finish(err?.code === 1 ? 'denied' : 'granted'), { timeout: 15000 });
    });
    if (!result || signal?.aborted) return false;
    record(ctx, key, result);
    if (result === 'denied') { ctx.toast('위치를 허용하지 않았어요. 견본 기록과 파일 가져오기는 그대로 쓸 수 있어요.'); return false; }
    return true;
  }
  record(ctx, key, 'informed');
  return true;
}
