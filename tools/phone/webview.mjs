// 폰의 runee 웹뷰에 크롬 개발 도구 프로토콜(CDP)로 연결한다.
// 디버그 앱은 웹뷰 원격 조종이 켜져 있어서 폰 안에 소켓 webview_devtools_remote_<앱 프로세스 번호> 가 생긴다.
// adb forward 로 그 소켓을 PC 포트에 이어서 http://127.0.0.1:포트/json/list 에서 앱 페이지를 찾는다.
import { Cdp, until } from '../smoke/browser.mjs';
import { PKG, Phone } from './adb.mjs';

/** /proc/net/unix 본문에서 앱 프로세스 번호의 웹뷰 소켓 이름을 찾는다 */
export function findSocket(unixText, pid) {
  const names = [...String(unixText).matchAll(/@(webview_devtools_remote_(\d+))/g)].map(m => ({ name: m[1], pid: m[2] }));
  return (names.find(n => n.pid === String(pid)) ?? null)?.name ?? null;
}

/** /json/list 에서 앱 화면(page) 하나 고르기: 앱 주소(localhost)를 가진 것을 먼저 */
export function pickPage(list) {
  const pages = (list ?? []).filter(t => t.type === 'page' && t.webSocketDebuggerUrl);
  return pages.find(t => /^https?:\/\/localhost/.test(t.url)) ?? pages[0] ?? null;
}

export async function openWebview(signal, { phone, launch = true } = {}) {
  phone ??= await Phone.find();
  let pid = await phone.pid();
  if (!pid && launch) {
    await phone.launch();
    pid = await until(() => phone.pid(), `${PKG} 실행`, 20_000);
  }
  if (!pid) throw new Error(`${PKG} 앱이 실행 중이 아니에요.`);
  const socket = await until(async () => findSocket((await phone.shell('cat /proc/net/unix')).stdout, pid), '웹뷰 원격 조종 소켓(디버그 앱인지 확인)', 20_000)
    .catch(() => { throw new Error('웹뷰 원격 조종 소켓이 없어요. 디버그 APK(runee-debug.apk)가 맞는지, 앱 화면이 켜져 있는지 확인해 주세요.'); });
  const forwarded = await phone.run(['forward', 'tcp:0', `localabstract:${socket}`]);
  const port = String(forwarded.stdout).trim().split(/\s+/)[0];
  if (!/^\d+$/.test(port)) throw new Error(`adb forward 실패: ${forwarded.stderr || forwarded.stdout}`);
  const inspect = async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(2_000)]) }).catch(() => null);
    return response?.ok ? response.json() : null;
  };
  const tab = await until(async () => pickPage(await inspect()), '앱 화면(웹뷰 페이지)', 20_000);
  const page = new Cdp(tab.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'), signal);
  await page.connect();
  const close = async () => {
    try { page.socket.close(); } catch { /* 이미 닫힘 */ }
    await phone.run(['forward', '--remove', `tcp:${port}`]);
  };
  return { page, phone, close, tabUrl: tab.url, port };
}

/** 앱 주소에서 # 뒤를 뺀 것(흐름 점검이 여기에 #/home 같은 것을 붙여 이동한다) */
export const baseUrl = tabUrl => String(tabUrl).replace(/[#?].*$/, '');

/** smoke/run.mjs 의 withBrowser 와 같은 모양: run(page, browser, url) */
export async function withPhoneWebview(signal, run, { phone } = {}) {
  const view = await openWebview(signal, { phone });
  try {
    await run(view.page, { send: async () => ({}) }, baseUrl(view.tabUrl));
  } finally {
    await view.close();
  }
}
