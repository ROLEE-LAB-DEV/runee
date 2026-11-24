// node_modules 안 플러그인에 runee 고침(mobile/patches/)을 덮어쓴다. npm install 뒤(postinstall), sync-web·build:debug 때마다 돈다.
// 플러그인 버전이나 원본 파일이 예상과 다르면 덮어쓰지 않고 멈춘다(그 버전에 맞게 patches/를 다시 만들어야 한다).
// 쓰는 법: node scripts/apply-patches.mjs   (mobile 폴더에서)
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = join(dirname(fileURLToPath(import.meta.url)), '..');
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');

export function applyPatches(log = console.log) {
  const manifest = JSON.parse(readFileSync(join(mobile, 'patches', 'manifest.json'), 'utf8'));
  const pkgDir = join(mobile, 'node_modules', ...manifest.package.split('/'));
  if (!existsSync(join(pkgDir, 'package.json'))) throw new Error(`${manifest.package}가 설치돼 있지 않아요. 먼저 npm install을 해 주세요.`);
  const version = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')).version;
  if (version !== manifest.version) throw new Error(`${manifest.package} 버전이 ${version}이에요(고침은 ${manifest.version} 기준). mobile/patches/를 새 버전에 맞게 다시 만든 뒤 manifest.json을 고쳐 주세요.`);
  for (const f of manifest.files) {
    const target = join(pkgDir, ...f.target.split('/'));
    if (!existsSync(target)) throw new Error(`고칠 파일이 없어요: ${f.target}`);
    const now = sha(target);
    const patch = join(mobile, 'patches', f.patch);
    if (sha(patch) !== f.patchedSha256) throw new Error(`patches/${f.patch}가 manifest의 해시와 달라요.`);
    if (now === f.patchedSha256) { log(`고침 적용됨: ${f.target}`); continue; }
    // 앞선 판의 고침이 이미 덮여 있으면(patches/를 고친 뒤) 새 고침으로 다시 덮는다
    if (now !== f.originalSha256 && !(f.earlierPatchedSha256 ?? []).includes(now)) throw new Error(`${f.target}가 예상한 원본이 아니에요(플러그인이 바뀌었거나 손으로 고쳤어요). patches/를 새 원본에 맞게 다시 만들어 주세요.`);
    copyFileSync(patch, target);
    log(`고침 덮어씀: ${f.target}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { applyPatches(); } catch (e) { console.error('플러그인 고침 실패:', e.message); process.exit(1); }
}
