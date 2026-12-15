// 닮은 러너 문지기 시험 (2026-12-16). 실제 Cloudflare 없이 R2 흉내(memory-r2.js)로 돌린다.
//   node --test server/face-gate/test/worker.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { sweep, PHOTO_KEEP_MS } from '../src/worker.js';
import { memoryR2 } from '../src/memory-r2.js';
import { makeKey, keyHash } from '../../../app/core/face-key.js';

const ADMIN = 'a'.repeat(40);
const envOf = () => ({ FACES: memoryR2(), ADMIN_TOKEN: ADMIN, ALLOWED_ORIGINS: 'https://localhost' });
const jpeg = (n = 4000) => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
const call = (env, path, { method = 'GET', key, admin, body, headers = {} } = {}) => worker.fetch(new Request('https://face.test' + path, {
  method, body,
  headers: { ...(key ? { Authorization: `Runee-Face ${key}` } : {}), ...(admin ? { Authorization: `Bearer ${admin}` } : {}), ...headers },
}), env);
const photoHeaders = { 'Content-Type': 'image/jpeg', 'X-Runee-Person': 'round-buzz', 'X-Runee-Body': 'round', 'X-Runee-Consent': '1' };
const packBytes = () => { const b = new Uint8Array(64); b.set(new TextEncoder().encode('RNBODY1\n')); return b; };

test('코드 없이·틀린 코드로 부르면 401, 보관함 이름은 코드 원문이 아니라 해시', async () => {
  const env = envOf();
  assert.equal((await call(env, '/v1/result')).status, 401);
  assert.equal((await call(env, '/v1/result', { key: 'ABCD-EFGH' })).status, 401);
  const key = makeKey();
  const r = await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders });
  assert.equal(r.status, 200);
  const names = [...env.FACES.map.keys()];
  assert.deepEqual(names, [`photo/${await keyHash(key)}.jpg`]);
  assert.ok(!names.some(n => n.includes(key)), '코드 원문이 보관함 이름에 없다');
});

test('사진: JPEG만, 1.5MB까지, 같은 코드는 20시간에 한 장, 메타 칸 검사', async () => {
  const env = envOf(), key = makeKey();
  assert.equal((await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: { ...photoHeaders, 'Content-Type': 'image/png' } })).status, 415);
  assert.equal((await call(env, '/v1/photo', { method: 'POST', key, body: new Uint8Array(4000), headers: photoHeaders })).status, 400, 'JPEG 머리가 아니면 거절');
  assert.equal((await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(1.6 * 1048576), headers: photoHeaders })).status, 413);
  assert.equal((await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: { ...photoHeaders, 'X-Runee-Body': 'huge' } })).status, 400);
  assert.equal((await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders })).status, 200);
  assert.equal((await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders })).status, 429, '하루 한 장');
  assert.equal((await call(env, '/v1/photo', { method: 'POST', key: makeKey(), body: jpeg(), headers: photoHeaders })).status, 200, '다른 코드는 따로');
});

test('결과: 없음 → 기다림 → 있음 → 받기, 지우기는 사진·그림 모두', async () => {
  const env = envOf(), key = makeKey(), id = await keyHash(key);
  assert.deepEqual(await (await call(env, '/v1/result', { key })).json(), { ok: true, state: 'none' });
  await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders });
  assert.equal((await (await call(env, '/v1/result', { key })).json()).state, 'waiting');
  // 운영자: 목록 → 사진 받기 → 그림 올리기 → 사진 지우기
  assert.equal((await call(env, '/v1/admin/photos', { admin: 'b'.repeat(40) })).status, 401, '운영자 비밀값이 틀리면 401');
  assert.equal((await call(env, '/v1/admin/photos', { key })).status, 401, '이용자 코드로는 운영자 길에 못 들어간다');
  const list = (await (await call(env, '/v1/admin/photos', { admin: ADMIN })).json()).photos;
  assert.deepEqual(list.map(p => [p.id, p.person, p.body, p.result]), [[id, 'round-buzz', 'round', false]]);
  assert.equal((await (await call(env, `/v1/admin/photo/${id}`, { admin: ADMIN })).arrayBuffer()).byteLength, 4000);
  assert.equal((await call(env, `/v1/admin/result/${id}`, { method: 'PUT', admin: ADMIN, body: new Uint8Array(64), headers: { 'X-Runee-Version': 'v0001' } })).status, 400, '묶음 꼴이 아니면 거절');
  const put = await (await call(env, `/v1/admin/result/${id}`, { method: 'PUT', admin: ADMIN, body: packBytes(), headers: { 'X-Runee-Version': 'v0001' } })).json();
  assert.equal(put.ok, true);
  assert.equal((await call(env, `/v1/admin/photo/${id}`, { method: 'DELETE', admin: ADMIN })).status, 200);
  const res = await (await call(env, '/v1/result', { key })).json();
  assert.deepEqual([res.state, res.v, res.bytes, res.sha], ['ready', 'v0001', 64, put.sha]);
  assert.equal((await (await call(env, '/v1/result/pack', { key })).arrayBuffer()).byteLength, 64);
  assert.equal((await call(env, '/v1/result/pack', { key: makeKey() })).status, 404, '다른 코드로는 못 받는다');
  assert.equal((await call(env, '/v1/me', { method: 'DELETE', key })).status, 200);
  assert.equal(env.FACES.map.size, 0);
  assert.equal((await (await call(env, '/v1/result', { key })).json()).state, 'none');
});

test('운영자 비밀값이 비었거나 짧으면 운영자 길은 늘 닫힌다', async () => {
  const env = { ...envOf(), ADMIN_TOKEN: '' };
  assert.equal((await call(env, '/v1/admin/photos', { admin: '' })).status, 401);
  env.ADMIN_TOKEN = 'short';
  assert.equal((await call(env, '/v1/admin/photos', { admin: 'short' })).status, 401);
});

test('7일 지난 사진만 지운다(그림은 둔다)', async () => {
  const env = envOf(), key = makeKey(), id = await keyHash(key);
  await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders });
  await call(env, `/v1/admin/result/${id}`, { method: 'PUT', admin: ADMIN, body: packBytes(), headers: { 'X-Runee-Version': 'v0001' } });
  assert.equal(await sweep(env, Date.now() + PHOTO_KEEP_MS - 60000), 0);
  assert.equal(await sweep(env, Date.now() + PHOTO_KEEP_MS + 1000), 1);
  assert.deepEqual([...env.FACES.map.keys()], [`result/${id}.face`]);
});

test('CORS: 정한 출처에만 답 머리 칸을 붙인다', async () => {
  const env = envOf();
  const ok = await worker.fetch(new Request('https://face.test/v1/result', { method: 'OPTIONS', headers: { Origin: 'https://localhost' } }), env);
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://localhost');
  const no = await worker.fetch(new Request('https://face.test/v1/result', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env);
  assert.equal(no.headers.get('Access-Control-Allow-Origin'), null);
});

test('요청 횟수 제한 묶음이 있으면 넘친 요청은 429', async () => {
  const env = { ...envOf(), API_LIMIT: { limit: async () => ({ success: false }) } };
  assert.equal((await call(env, '/v1/result', { key: makeKey() })).status, 429);
});
