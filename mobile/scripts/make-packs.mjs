// "내 인물 꾸러미" 만들기 (개발 방, 2026-11-28, briefs/개발-인물꾸러미-내려받기.md).
// app/assets/character/whole/·headwear/ 의 그림을 인물 × 옷 꾸러미로 나눠 mobile/out/packs/ 에 둔다(git에 넣지 않는 폴더).
// 그림 파일은 고치지 않는다(같은 바이트를 그대로 둔다. 같은 드라이브면 하드 링크로 두어 디스크를 쓰지 않는다).
//
// 쓰는 법 (프로젝트 맨 위 또는 mobile 폴더에서)
//   node mobile/scripts/make-packs.mjs            꾸러미와 목록을 새로 만든다(전에 만든 out/packs는 지운다)
//   node mobile/scripts/make-packs.mjs --dry      만들지 않고 크기 표만 찍는다
//
// 만들어지는 것 (저장소에 이 폴더를 그대로 올린다. 절차: mobile/꾸러미-저장소-올리기.md)
//   packs.json                         전체 목록: { format, made, packs: { <id>: { v, bytes, count, list } } }
//                                      list = 그 꾸러미 files.json 의 SHA-256 (앱이 받은 목록을 이 값으로 확인한다)
//   <id>/<v>/files.json                꾸러미 하나의 파일 목록: { id, v, files: [{ n: 경로, b: 바이트, h: SHA-256 }] }
//   <id>/<v>/whole/… · headwear/…      그림 파일 (앱 안 경로와 같은 이름)
//   크기표.md                           인물 × 옷 크기 표
//   v(버전)는 파일 이름·내용으로 정한 값(내용이 같으면 같은 v). 그림이 바뀌면 새 v 폴더가 생겨, 이미 받은 사람의 옛 꾸러미와 섞이지 않는다.
//
// 꼴: 옷 6벌·머리 소품 꾸러미는 낱개 파일 그대로(한 파일로 묶지 않는다). 까닭은 mobile/꾸러미-저장소-올리기.md 1장.
//   몸 꾸러미(<인물>.body, 2026-12-10): 기본 반팔 L4~L9 그림을 파일 하나로 묶는다(app/character/body-pack.js 형식). L9 서기의 작은 그림·겹 그림 5장(처음 설정 예시용)은 앱 안에 남기므로 빼서 인물당 139장이다(pack-files.js PREVIEW_RE).
//   낱장으로 올리면 저장소 파일 수 한도(무료 2만 개)를 넘기 때문이다. <id>/<v>/pack.body 한 개만 둔다(files.json 없음, 머리 글이 목록이다).
//   packs.json 칸: { v, bytes: 파일 크기, count: 그림 수, list: 파일 전체 SHA-256, format: 'body' }. 옛 앱은 이 칸을 찾지 않으므로 영향이 없다.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, mkdirSync, rmSync, writeFileSync, linkSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const assets = join(root, 'app', 'assets', 'character');
const out = join(root, 'mobile', 'out', 'packs');
const { packOfFile, parsePack } = await import(pathToFileURL(join(root, 'app', 'character', 'pack-files.js')).href);
const { encodeBody, BODY_FILE } = await import(pathToFileURL(join(root, 'app', 'character', 'body-pack.js')).href);

const sha = buf => createHash('sha256').update(buf).digest('hex');

/** 앱 그림 폴더를 훑어 꾸러미별 파일 목록을 만든다 → Map<id, [{ n, b, h, abs }]> */
export function collect({ hash = true } = {}) {
  const packs = new Map();
  for (const dir of ['whole', 'headwear']) {
    const abs = join(assets, dir);
    if (!existsSync(abs)) continue;
    for (const name of readdirSync(abs).sort()) {
      const n = `${dir}/${name}`, id = packOfFile(n);
      if (!id) continue;
      const p = join(abs, name);
      const entry = { n, b: statSync(p).size, abs: p, h: hash ? sha(readFileSync(p)) : '' };
      (packs.get(id) ?? packs.set(id, []).get(id)).push(entry);
    }
  }
  return packs;
}

const versionOf = files => sha(files.map(f => `${f.n}:${f.b}:${f.h}`).join('\n')).slice(0, 12);
const mb = b => (b / 1048576).toFixed(2);

function sizeTable(packs) {
  const people = [...new Set([...packs.keys()].map(id => parsePack(id).person))].sort();
  const cols = [...new Set([...packs.keys()].map(id => id.slice(parsePack(id).person.length + 1)))].sort((a, b) => (a.startsWith('head-') - b.startsWith('head-')) || a.localeCompare(b));
  const bytes = id => (packs.get(id) || []).reduce((s, f) => s + f.b, 0);
  const lines = [`| 인물 | ${cols.join(' | ')} | 합계 |`, `|---|${cols.map(() => '---:').join('|')}|---:|`];
  const colSum = Object.fromEntries(cols.map(c => [c, 0]));
  let all = 0;
  for (const person of people) {
    let sum = 0;
    const cells = cols.map(c => { const b = bytes(`${person}.${c}`); sum += b; colSum[c] += b; return b ? mb(b) : '—'; });
    all += sum;
    lines.push(`| ${person} | ${cells.join(' | ')} | ${mb(sum)} |`);
  }
  lines.push(`| **합계** | ${cols.map(c => `**${mb(colSum[c])}**`).join(' | ')} | **${mb(all)}** |`);
  const each = [...packs.keys()].map(bytes);
  return { md: lines.join('\n'), all, count: packs.size, min: Math.min(...each), max: Math.max(...each), files: [...packs.values()].reduce((s, l) => s + l.length, 0) };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dry = process.argv.includes('--dry');
  const packs = collect({ hash: !dry });
  const t = sizeTable(packs);
  console.log(`꾸러미 ${t.count}개 · 파일 ${t.files}개 · ${mb(t.all)}MB (하나에 ${mb(t.min)}~${mb(t.max)}MB)`);
  if (dry) { console.log(t.md); process.exit(0); }
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const index = { format: 1, made: new Date().toISOString(), packs: {} };
  let linked = 0, copied = 0, bodies = 0;
  for (const [id, files] of [...packs.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const v = versionOf(files), dir = join(out, id, v);
    if (parsePack(id)?.kind === 'body') {   // 몸 꾸러미: 파일 하나로 묶는다
      mkdirSync(dir, { recursive: true });
      const buf = Buffer.from(encodeBody(id, v, files.map(f => ({ n: f.n, h: f.h, bytes: readFileSync(f.abs) }))));
      writeFileSync(join(dir, BODY_FILE), buf);
      index.packs[id] = { v, bytes: buf.length, count: files.length, list: sha(buf), format: 'body' };
      bodies++;
      continue;
    }
    for (const f of files) {
      const to = join(dir, f.n);
      mkdirSync(dirname(to), { recursive: true });
      try { linkSync(f.abs, to); linked++; } catch { copyFileSync(f.abs, to); copied++; }
    }
    const list = JSON.stringify({ id, v, files: files.map(({ n, b, h }) => ({ n, b, h })) });
    writeFileSync(join(dir, 'files.json'), list);
    index.packs[id] = { v, bytes: files.reduce((s, f) => s + f.b, 0), count: files.length, list: sha(Buffer.from(list)) };
  }
  writeFileSync(join(out, 'packs.json'), JSON.stringify(index));
  writeFileSync(join(out, '크기표.md'), `# 인물 꾸러미 크기 (MB, ${index.made})\n\n꾸러미 ${t.count}개 · 파일 ${t.files}개 · 합계 ${mb(t.all)}MB\n\n${t.md}\n`);
  if (bodies) console.log(`몸 꾸러미 ${bodies}개(파일 하나씩): ${[...Object.entries(index.packs)].filter(([, e]) => e.format === 'body').reduce((s, [, e]) => s + e.bytes, 0) / 1048576 | 0}MB`);
  console.log(`만들기 끝: ${out} (하드 링크 ${linked}개, 복사 ${copied}개) · packs.json ${(statSync(join(out, 'packs.json')).size / 1024).toFixed(1)}KB`);
}
