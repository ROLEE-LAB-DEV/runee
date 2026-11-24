// 앱 서명 열쇠를 만든다(한 번만). 열쇠 하나·앱 ID 하나로 구글 플레이와 원스토어에 함께 낸다(사업/다중스토어-출시.md 4장 "가").
// 결과: mobile/keystore-release/release.keystore, keystore.properties (둘 다 git에 올라가지 않는다).
// 비밀번호는 무작위로 만들어 keystore.properties 안에만 적는다. **만든 뒤 두 파일을 서로 다른 두 곳(외장 저장소 + 비밀번호 관리자 등)에 보관하세요.**
// **이 열쇠를 잃으면 원스토어·갤럭시 쪽은 되돌릴 수 없다**(구글은 맡아 두지만 다른 스토어는 아니다). 이미 있으면 덮어쓰지 않고 멈춘다. 구글 첫 업로드 설정은 mobile/서명-열쇠-가.md.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.env.RUNEE_KEYSTORE_DIR ?? join(mobile, 'keystore-release');
const jdk = process.env.JAVA_HOME ?? join(homedir(), 'android-dev', 'jdk');
const keytool = join(jdk, 'bin', 'keytool');
const store = join(dir, 'release.keystore');
if (existsSync(store)) { console.error(`이미 있어요: ${store}\n덮어쓰지 않아요.`); process.exit(2); }
mkdirSync(dir, { recursive: true });
const password = randomBytes(18).toString('base64url');
const alias = 'runee';
const r = spawnSync(keytool, ['-genkeypair', '-v', '-keystore', store, '-alias', alias, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
  '-storepass', password, '-keypass', password, '-dname', 'CN=runee'], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);
writeFileSync(join(dir, 'keystore.properties'), `storeFile=release.keystore\nstorePassword=${password}\nkeyAlias=${alias}\nkeyPassword=${password}\n`);
console.log(`\n만들었어요:\n  ${store}\n  ${join(dir, 'keystore.properties')}\n두 파일을 서로 다른 두 곳에 보관하세요(비밀번호는 keystore.properties 안에 있어요). git에는 올라가지 않아요.`);
