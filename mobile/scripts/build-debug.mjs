// 디버그용 APK를 만든다: 웹 앱 복사 → cap sync → gradlew assembleDebug. (mobile 폴더에서: npm run build:debug)
// 자바·안드로이드 도구 위치는 환경변수 JAVA_HOME·ANDROID_HOME이 없으면 이 PC의 기본 위치(C:\Users\user\android-dev)를 쓴다.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = join(dirname(fileURLToPath(import.meta.url)), '..');
const tools = join(homedir(), 'android-dev');
const env = { ...process.env, JAVA_HOME: process.env.JAVA_HOME ?? join(tools, 'jdk'), ANDROID_HOME: process.env.ANDROID_HOME ?? join(tools, 'sdk') };
if (!existsSync(join(env.JAVA_HOME, 'bin'))) throw new Error(`자바(JDK 21)를 찾지 못했어요: ${env.JAVA_HOME}`);
if (!existsSync(env.ANDROID_HOME)) throw new Error(`안드로이드 SDK를 찾지 못했어요: ${env.ANDROID_HOME}`);
const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, env, stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
writeFileSync(join(mobile, 'android', 'local.properties'), `sdk.dir=${env.ANDROID_HOME.split(String.fromCharCode(92)).join('/')}\n`);
run('node', ['scripts/sync-web.mjs'], mobile);
// 빌드 번호: versionCode = 1970년부터 지난 분(빌드마다 커지고 int 범위 안), 화면에서 읽을 수 있게 같은 값을 앱 파일 안에 넣는다(app/core/build-info.js가 읽음, 웹에는 없음 → "웹 판")
const now = new Date();
const p2 = n => String(n).padStart(2, '0');
const versionCode = Math.floor(now.getTime() / 60000);
const versionName = `0.1.${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}`;
const builtAt = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())} ${p2(now.getHours())}:${p2(now.getMinutes())}`;
writeFileSync(join(mobile, 'www', 'app', 'build-info.js'), `export default ${JSON.stringify({ versionCode, versionName, builtAt })};\n`);
console.log(`빌드 번호: ${versionCode} (${versionName}, ${builtAt})`);
run('npx', ['cap', 'sync'], mobile);
const android = join(mobile, 'android');
run(`"${join(android, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')}"`, ['assembleDebug', `-PruneeVersionCode=${versionCode}`, `-PruneeVersionName=${versionName}`], android);
const apk = join(mobile, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
mkdirSync(join(mobile, 'out'), { recursive: true });
copyFileSync(apk, join(mobile, 'out', 'runee-debug.apk'));
console.log('APK:', join(mobile, 'out', 'runee-debug.apk'));
