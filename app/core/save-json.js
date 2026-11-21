// 파일 하나를 사용자에게 건넨다(백업·기록 요약·문제 보내기 진단 파일).
// 폰 앱의 웹뷰는 `<a download>`가 안 되므로 공유 창(native.saveFile)으로 보내고, 웹은 내려받기로 한다.
// 반환: { ok, method: 'native-share'|'download', hint? }  ok:false 는 사용자가 공유 창을 닫은 것(오류 아님)
import * as native from './native.js';

export async function saveJson(name, json, { title, env, toBase64 } = {}) {
  const file = new File([json], name, { type: 'application/json' });
  if (native.isNative(env)) {
    const out = await native.saveFile(file, { title: title ?? name, env, ...(toBase64 && { toBase64 }) });
    if (out) return { ok: out.ok, method: 'native-share', hint: out.hint };
    // 공유 창을 못 열었으면 웹 방식으로 한 번 더 시도한다
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url; link.download = name; link.hidden = true;
  document.body.append(link);
  try { link.click(); } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { ok: true, method: 'download' };
}
