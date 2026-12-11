// 출시용 AAB(구글 플레이·원스토어에 올리는 파일)를 만든다: 웹 앱 복사 → 출시 표시 켜기 → cap sync → gradlew bundleRelease (앱 서명 열쇠로 서명).
// 쓰는 법(mobile 폴더에서): npm run build:release   또는   node scripts/build-release.mjs --version-name 1.0.0
// 열쇠가 없으면 먼저: node scripts/make-app-signing-key.mjs   (열쇠는 git 밖 mobile/keystore-release/에 두고, 만든 사람이 두 곳에 따로 보관한다)
// 빌드 번호: versionCode = 1970년부터 지난 분(빌드마다 커지고 상한 2,100,000,000 안), versionName = 사람이 읽는 판(기본 1.0.0).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = join(dirname(fileURLToPath(import.meta.url)), '..');
const tools = join(homedir(), 'android-dev');
const env = { ...process.env, JAVA_HOME: process.env.JAVA_HOME ?? join(tools, 'jdk'), ANDROID_HOME: process.env.ANDROID_HOME ?? join(tools, 'sdk') };
if (!existsSync(join(env.JAVA_HOME, 'bin'))) throw new Error(`자바(JDK 21)를 찾지 못했어요: ${env.JAVA_HOME}`);
if (!existsSync(env.ANDROID_HOME)) throw new Error(`안드로이드 SDK를 찾지 못했어요: ${env.ANDROID_HOME}`);
const propsPath = env.RUNEE_KEYSTORE_PROPS ?? join(mobile, 'keystore-release', 'keystore.properties');
if (!existsSync(propsPath)) {
  console.error(`앱 서명 열쇠 정보가 없어요: ${propsPath}\n먼저 열쇠를 만드세요:  node scripts/make-app-signing-key.mjs`);
  process.exit(2);
}
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const versionName = arg('--version-name') ?? env.RUNEE_VERSION_NAME ?? '1.0.0';
if (!/^\d+\.\d+\.\d+$/.test(versionName)) throw new Error('--version-name 은 1.0.0 같은 모양이어야 해요.');
// 판 종류(2026-12-07): tester = 비공개 시험 판(테스터 기념품을 준다), public = 정식 판(새로 주지 않는다). 잊지 않게 꼭 적게 한다.
const edition = arg('--edition') ?? env.RUNEE_EDITION;
if (!['tester', 'public'].includes(edition)) {
  console.error('판 종류를 적어 주세요:  npm run build:tester  (비공개 시험 판)   또는   npm run build:public  (정식 판)');
  process.exit(2);
}
const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, env, stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
writeFileSync(join(mobile, 'android', 'local.properties'), `sdk.dir=${env.ANDROID_HOME.split(String.fromCharCode(92)).join('/')}\n`);
run('node', ['scripts/sync-web.mjs'], mobile);
const now = new Date();
const p2 = n => String(n).padStart(2, '0');
const versionCode = Math.floor(now.getTime() / 60000);
const builtAt = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())} ${p2(now.getHours())}:${p2(now.getMinutes())}`;
// 복사본(www)에만 출시 표시를 켠다(원본 app/은 그대로): 화면에서 잠정 원화 가격 등을 뺀다
writeFileSync(join(mobile, 'www', 'app', 'build-info.js'), `export default ${JSON.stringify({ versionCode, versionName, builtAt, release: true })};\n`);
writeFileSync(join(mobile, 'www', 'app', 'core', 'release-flag.js'), 'export const RELEASE = true;\n');
// 복사본에만 판 종류를 적는다(원본 app/core/tester-edition.js의 TESTER_UNTIL은 그대로 따른다)
{
  const editionPath = join(mobile, 'www', 'app', 'core', 'tester-edition.js');
  const source = readFileSync(editionPath, 'utf8');
  const next = source.replace(/export const TESTER_EDITION = (true|false);/, `export const TESTER_EDITION = ${edition === 'tester'};`);
  if (next === source && !source.includes(`TESTER_EDITION = ${edition === 'tester'};`)) throw new Error('tester-edition.js에서 TESTER_EDITION 줄을 찾지 못했어요.');
  writeFileSync(editionPath, next);
  console.log(`판 종류: ${edition === 'tester' ? '비공개 시험 판(테스터 기념품 줌)' : '정식 판(테스터 기념품 새로 안 줌)'}`);
}
// 정식 판만: 앱에 든 한국 밖 시험 지도(쿠알라룸푸르)를 복사본에서 뺀다 → 한국 밖은 길·캐릭터만(2026-12-11 본기지 결정). 시험 판은 그대로 둔다.
if (edition === 'public') await (await import('./public-maps.mjs')).trimBundledMaps(join(mobile, 'www'));
// 원스토어 개발자 인증 파일: 원스토어가 알려 준 adi-registration.properties를 mobile/store-files/ 에 두면 AAB의 assets/ 맨 위에 넣는다(없으면 건너뜀)
const adiSource = join(mobile, 'store-files', 'adi-registration.properties');
const adiTarget = join(mobile, 'android', 'app', 'src', 'main', 'assets', 'adi-registration.properties');
if (existsSync(adiSource)) { copyFileSync(adiSource, adiTarget); console.log('원스토어 개발자 인증 파일을 넣었어요.'); }
else { rmSync(adiTarget, { force: true }); console.log('원스토어 개발자 인증 파일 없음(mobile/store-files/adi-registration.properties) — 건너뜀'); }
console.log(`출시 빌드 번호: ${versionCode} (${versionName}, ${builtAt})`);
run('npx', ['cap', 'sync'], mobile);
const android = join(mobile, 'android');
run(`"${join(android, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')}"`, ['bundleRelease', `-PruneeVersionCode=${versionCode}`, `-PruneeVersionName=${versionName}`], android);
const aab = join(android, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab');
if (!existsSync(aab)) throw new Error('AAB가 만들어지지 않았어요.');
mkdirSync(join(mobile, 'out'), { recursive: true });
const out = join(mobile, 'out', 'runee-release.aab');
copyFileSync(aab, out);
console.log(`AAB: ${out} (${statSync(out).size.toLocaleString('en-US')}바이트, ${(statSync(out).size / 1048576).toFixed(1)}MiB)`);
// 서명 확인(열쇠로 서명됐는지)
const verify = spawnSync(join(env.JAVA_HOME, 'bin', 'jarsigner'), ['-J-Duser.language=en', '-verify', out], { env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
console.log(verify.status === 0 && /jar verified/.test(verify.stdout) ? '서명 확인: 통과' : '서명 확인: 실패 — 위 출력을 확인하세요.');
