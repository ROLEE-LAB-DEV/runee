// adb 한 겹: 폰 찾기·기기 정보·설치·실행·화면 캡처·입력. exec 는 오류를 던지지 않고 { ok, stdout, stderr, code } 로 돌려준다.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';

export const ADB = process.env.RUNEE_ADB ?? 'C:\\Users\\user\\android-dev\\sdk\\platform-tools\\adb.exe';
export const PKG = 'app.runee.game';

export function exec(args, { timeout = 30_000, binary = false } = {}) {
  return new Promise(resolve => {
    execFile(ADB, args, { encoding: binary ? 'buffer' : 'utf8', maxBuffer: 128 * 1024 * 1024, timeout, windowsHide: true }, (error, stdout, stderr) => {
      resolve({ ok: !error, stdout, stderr: String(stderr ?? ''), code: error?.code ?? 0, error });
    });
  });
}

/** `adb devices -l` 한 줄 → { serial, state, model } */
export function parseDevices(text) {
  return String(text).split(/\r?\n/).slice(1).map(line => line.trim()).filter(Boolean).map(line => {
    const [serial, state, ...rest] = line.split(/\s+/);
    return { serial, state, model: rest.find(x => x.startsWith('model:'))?.slice(6) ?? '' };
  }).filter(d => d.serial && !d.serial.startsWith('*'));
}

/** 폰 하나를 가리키는 도구 묶음 */
export class Phone {
  constructor(serial) { this.serial = serial; }

  static async find({ serial = process.env.RUNEE_SERIAL } = {}) {
    if (!existsSync(ADB)) throw new Error(`adb.exe 를 찾지 못했어요. (${ADB}) 환경 변수 RUNEE_ADB 로 위치를 알려 주세요.`);
    await exec(['start-server'], { timeout: 20_000 });
    const list = parseDevices((await exec(['devices', '-l'])).stdout);
    const usable = list.filter(d => d.state === 'device' && (!serial || d.serial === serial));
    if (usable.length) return new Phone(usable[0].serial);
    if (list.find(d => d.state === 'unauthorized')) {
      throw new Error('폰 화면에 "USB 디버깅을 허용할까요?"가 떠 있어요. "허용"(가능하면 "이 컴퓨터에서 항상 허용")을 누르고 다시 실행해 주세요.');
    }
    if (list.find(d => d.state === 'offline')) throw new Error('폰이 offline 으로 보여요. 케이블을 다시 꽂고 폰 화면 잠금을 푼 뒤 다시 실행해 주세요.');
    throw new Error('연결된 폰이 없어요. USB 케이블로 꽂고, 개발자 옵션의 "USB 디버깅"을 켜고, USB 모드를 "파일 전송"으로 바꿔 주세요. (README 1~3번)');
  }

  args(rest) { return ['-s', this.serial, ...rest]; }
  run(rest, options) { return exec(this.args(rest), options); }
  async shell(command, options) {
    const r = await this.run(['shell', command], options);
    return { ...r, stdout: String(r.stdout).replace(/\r/g, '') };
  }
  async prop(name) { return (await this.shell(`getprop ${name}`)).stdout.trim(); }

  async info() {
    const [model, maker, release, sdk, abi] = await Promise.all(
      ['ro.product.model', 'ro.product.manufacturer', 'ro.build.version.release', 'ro.build.version.sdk', 'ro.product.cpu.abi'].map(p => this.prop(p)));
    const size = (await this.shell('wm size')).stdout.match(/(\d+x\d+)/)?.[1] ?? '';
    const density = (await this.shell('wm density')).stdout.match(/(\d+)/)?.[1] ?? '';
    const mem = (await this.shell('cat /proc/meminfo')).stdout.match(/MemTotal:\s+(\d+)/)?.[1];
    const web = (await this.shell('dumpsys webviewupdate')).stdout.match(/Current WebView package \(name, version\):\s*\(([^,]+),\s*([^)]+)\)/);
    const hc = (await this.shell('pm list packages')).stdout.split('\n').filter(l => /healthdata|healthconnect/.test(l)).map(l => l.replace('package:', '').trim());
    const app = (await this.shell(`dumpsys package ${PKG}`)).stdout.match(/versionName=(\S+)/)?.[1] ?? null;
    return {
      serial: this.serial, 기종: `${maker} ${model}`.trim(), 안드로이드: `${release} (API ${sdk})`, 칩: abi,
      화면: `${size} · ${density}dpi`, 메모리: mem ? `${(mem / 1048576).toFixed(1)}GB` : '',
      웹뷰: web ? `${web[1]} ${web[2].trim()}` : '알 수 없음', 헬스커넥트: hc.length ? hc.join(', ') : '없음', runee설치: app ?? '안 깔림',
    };
  }

  async install(apk) {
    if (!existsSync(apk)) throw new Error(`APK 가 없어요: ${apk} (mobile 폴더에서 npm run build:debug)`);
    const r = await this.run(['install', '-r', apk], { timeout: 240_000 });
    if (!/Success/.test(String(r.stdout))) throw new Error(`설치 실패: ${String(r.stdout || r.stderr).trim().split('\n').slice(-2).join(' ')}`);
    return r;
  }
  clearData() { return this.shell(`pm clear ${PKG}`); }
  forceStop() { return this.shell(`am force-stop ${PKG}`); }
  launch() { return this.shell(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`); }
  async pid() { return (await this.shell(`pidof ${PKG}`)).stdout.trim().split(/\s+/)[0] || null; }
  grant(...permissions) { return Promise.all(permissions.map(p => this.shell(`pm grant ${PKG} ${p}`))); }

  /** 지금 화면 앞에 있는 앱의 패키지 이름 */
  async focus() {
    const text = (await this.shell('dumpsys window')).stdout;
    return text.match(/mCurrentFocus=Window\{[^}]*?\s([\w.]+)\/[\w.$]+\}/)?.[1] ?? text.match(/mFocusedApp=.*?\s([\w.]+)\/[\w.$]+/)?.[1] ?? null;
  }

  async screenshot(file) {
    const r = await this.run(['exec-out', 'screencap', '-p'], { binary: true, timeout: 30_000 });
    if (!r.ok || !r.stdout?.length) return null;
    await writeFile(file, r.stdout);
    return file;
  }
  key(code) { return this.shell(`input keyevent ${code}`); }
  back() { return this.key(4); }
  tap(x, y) { return this.shell(`input tap ${Math.round(x)} ${Math.round(y)}`); }
  sleepScreen() { return this.key(223); }
  wakeScreen() { return this.key(224); }
  async screenOn() { return /mWakefulness=Awake/.test((await this.shell('dumpsys power')).stdout); }
  async uiDump() {
    await this.shell('uiautomator dump /sdcard/runee-ui.xml', { timeout: 40_000 });
    return (await this.shell('cat /sdcard/runee-ui.xml')).stdout;
  }
  logcatClear() { return this.run(['logcat', '-c']); }
  async logcat() { return (await this.run(['logcat', '-d', '-v', 'time'], { timeout: 60_000 })).stdout.replace(/\r/g, ''); }
}
