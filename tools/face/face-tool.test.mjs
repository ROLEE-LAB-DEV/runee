// 운영자 도구 시험(그림 도구 원본 정리, 2026-12-18 3차). node --test tools/face/face-tool.test.mjs
//   진짜 ~/.codex 는 건드리지 않는다(root 를 임시 폴더로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dropCodexOriginals } from './face.mjs';

test('처리 폴더 기록(log 의 session id, .src.txt 의 원본 경로)에 적힌 Codex 실행 폴더만 지운다', async t => {
  const base = await mkdtemp(join(tmpdir(), 'runee-face-orig-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, 'generated_images'), dir = join(base, 'work', 'a'.repeat(64));
  const A = '11111111-aaaa-4bbb-8ccc-000000000001', B = '22222222-aaaa-4bbb-8ccc-000000000002', C = '33333333-aaaa-4bbb-8ccc-000000000003';
  for (const s of [A, B, C]) { await mkdir(join(root, s), { recursive: true }); await writeFile(join(root, s, 'x.png'), 'x'); }
  await mkdir(join(dir, 'log'), { recursive: true }); await mkdir(join(dir, 'raw'), { recursive: true });
  await writeFile(join(dir, 'log', 'L1-stand.txt'), `OpenAI Codex v0.177.3\nsession id: ${A}\n`);
  await writeFile(join(dir, 'raw', 'L1-stand.src.txt'), `C:\\Users\\u\\.codex\\generated_images\\${B}\\ig_1.png\nFri\n그림 1장 중 마지막\n원본 지움\n`);
  await writeFile(join(dir, 'raw', 'note.txt'), `session id: ${C}\n`);   // log/ 밖의 다른 글은 보지 않는다
  assert.equal(await dropCodexOriginals(dir, { root }), 2);
  assert.deepEqual(await readdir(root), [C], '기록에 없는 실행(다른 프로젝트 등)은 남는다');
  assert.equal(await dropCodexOriginals(dir, { root }), 0, '이미 지운 것은 건너뛴다');
});
