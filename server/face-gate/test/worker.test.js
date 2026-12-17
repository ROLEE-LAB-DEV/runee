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
  assert.deepEqual([...env.FACES.map.keys()], [`gone/${id}`], '사진·그림은 없고 "지운 사람" 표시만');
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

// ── (12-18 섞은 안) 머리 신청·사람 목록·지운 사람 ─────────────────
const hairCall = (env, key, body) => call(env, '/v1/hair', { method: 'POST', key, body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
const putPack = (env, id) => call(env, `/v1/admin/result/${id}`, { method: 'PUT', admin: ADMIN, body: packBytes(), headers: { 'X-Runee-Version': 'v0001' } });
const peopleOf = async env => (await (await call(env, '/v1/admin/people', { admin: ADMIN })).json()).people;

test('머리 신청: 코드 인증, 값 검사, 얼굴이 없으면 409, 한 사람에 하나(마지막 것으로 바뀜), 거두기', async () => {
  const env = envOf(), key = makeKey(), id = await keyHash(key);
  assert.equal((await call(env, '/v1/hair', { method: 'POST', body: '{"hair":"bob"}' })).status, 401, '코드 없이');
  assert.equal((await hairCall(env, key, { hair: 'bob', base: null })).status, 409, '사진도 그림도 없는 코드');
  await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders });
  assert.equal((await hairCall(env, key, 'not json')).status, 400);
  assert.equal((await hairCall(env, key, { hair: 'mohawk-x' })).status, 400, '앱에 없는 머리');
  assert.equal((await hairCall(env, key, { hair: 'bob', base: '../x' })).status, 400, 'base 꼴');
  assert.equal((await hairCall(env, key, { hair: 'bob', base: 'a'.repeat(2000) })).status, 413, '긴 본문');
  const ok = await hairCall(env, key, { hair: 'bob', base: 'fphoto01' });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, hair: 'bob' });
  assert.equal((await hairCall(env, key, { hair: 'side-part', base: 'fphoto01' })).status, 200);
  assert.equal((await hairCall(env, key, { hair: 'photo', base: 'fphoto01' })).status, 200, '사진 머리 다시 보내 달라도 받는다');
  assert.equal((await hairCall(env, key, { hair: 'dandy', base: 'fphoto01' })).status, 200);
  assert.equal([...env.FACES.map.keys()].filter(k => k.startsWith('hair/')).length, 1, '신청은 하나만');
  const photos = (await (await call(env, '/v1/admin/photos', { admin: ADMIN })).json()).photos;
  assert.deepEqual([photos[0].id, photos[0].hair, photos[0].base], [id, 'dandy', 'fphoto01'], '운영자 사진 목록에 마지막 신청');
  assert.equal((await call(env, '/v1/hair', { method: 'DELETE', key })).status, 200);
  assert.equal((await call(env, '/v1/hair', { method: 'DELETE', key })).status, 200, '없어도 200');
  assert.equal((await (await call(env, '/v1/admin/photos', { admin: ADMIN })).json()).photos[0].hair, null);
});

test('사진을 지운 뒤에도(그림만 남음) 머리 신청을 받고, 운영자는 그 머리를 올린 뒤 신청을 지운다', async () => {
  const env = envOf(), key = makeKey(), id = await keyHash(key);
  await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders });
  assert.equal((await putPack(env, id)).status, 200);
  await call(env, `/v1/admin/photo/${id}`, { method: 'DELETE', admin: ADMIN });
  assert.equal((await hairCall(env, key, { hair: 'bob', base: 'fphoto01' })).status, 200);
  let [p] = await peopleOf(env);
  assert.deepEqual([p.id, p.photo, p.result, p.ask.hair, p.ask.base, p.gone], [id, false, true, 'bob', 'fphoto01', null]);
  assert.ok(p.ask.at);
  assert.equal((await call(env, `/v1/admin/hair/${id}`, { method: 'DELETE', admin: ADMIN })).status, 200);
  [p] = await peopleOf(env);
  assert.equal(p.ask, null);
  assert.equal((await call(env, '/v1/admin/people')).status, 401, '운영자 비밀값 없이');
});

test('지우기: 사진·그림·신청을 지우고 "지운 사람"으로 남긴다. 지운 사람에게는 그림을 못 올린다. 운영자가 정리하면 표시를 거둔다', async () => {
  const env = envOf(), key = makeKey(), id = await keyHash(key);
  await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders });
  await putPack(env, id);
  await hairCall(env, key, { hair: 'bob', base: 'fphoto01' });
  assert.equal((await call(env, '/v1/me', { method: 'DELETE', key })).status, 200);
  assert.deepEqual([...env.FACES.map.keys()], [`gone/${id}`], '사진·그림·신청은 없고 표시만');
  const [p] = await peopleOf(env);
  assert.deepEqual([p.id, p.photo, p.result, p.ask], [id, false, false, null]);
  assert.ok(p.gone, '지운 때');
  const put = await putPack(env, id);
  assert.equal(put.status, 409, '지운 사람에게 그림을 다시 올리지 않는다');
  assert.equal((await put.json()).error, 'gone');
  assert.equal((await hairCall(env, key, { hair: 'bob' })).status, 409, '지운 뒤 신청은 얼굴이 없어 409');
  assert.equal((await call(env, '/v1/me', { method: 'DELETE', key: makeKey() })).status, 200);
  assert.equal([...env.FACES.map.keys()].filter(k => k.startsWith('gone/')).length, 1, '아무것도 없던 코드는 표시하지 않는다');
  assert.equal((await call(env, `/v1/admin/gone/${id}`, { method: 'DELETE', admin: ADMIN })).status, 200);
  assert.deepEqual(await peopleOf(env), []);
});

test('지운 코드로 새 사진을 다시 보내도 "지운 사람" 표시는 운영자가 정리할 때까지 남고, 그동안 그림은 못 올리고 못 받는다', async () => {
  const env = envOf(), key = makeKey(), id = await keyHash(key);
  await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders });
  await putPack(env, id);
  await call(env, '/v1/me', { method: 'DELETE', key });
  assert.equal((await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders })).status, 200);
  assert.ok(env.FACES.map.has(`gone/${id}`), '표시는 남는다(옛 그림 얼굴로 다시 그리지 않게)');
  let [p] = await peopleOf(env);
  assert.deepEqual([p.photo, Boolean(p.gone)], [true, true]);
  assert.equal((await putPack(env, id)).status, 409, '정리 전에는 올리지 못한다');
  assert.equal((await (await call(env, '/v1/result', { key })).json()).state, 'waiting');
  // 운영자가 옛 처리 폴더를 지우고 표시를 거두면 새 사진으로 그릴 수 있다
  await call(env, `/v1/admin/gone/${id}`, { method: 'DELETE', admin: ADMIN });
  assert.equal((await putPack(env, id)).status, 200);
  assert.equal((await (await call(env, '/v1/result', { key })).json()).state, 'ready');
});

test('사진이 7일 뒤 지워진 뒤에 지워도, 운영자가 내려받은 적이 있으면 "지운 사람"으로 남긴다', async () => {
  const env = envOf(), key = makeKey(), id = await keyHash(key);
  await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders });
  assert.equal((await call(env, `/v1/admin/photo/${id}`, { admin: ADMIN })).status, 200);
  await sweep(env, Date.now() + PHOTO_KEEP_MS + 1);
  assert.equal((await call(env, '/v1/me', { method: 'DELETE', key })).status, 200);
  assert.deepEqual([...env.FACES.map.keys()], [`gone/${id}`]);
});

test('그림을 올리는 사이에 지우면 방금 올린 그림을 거둔다(받기도 막는다)', async () => {
  const env = envOf(), key = makeKey(), id = await keyHash(key);
  await call(env, '/v1/photo', { method: 'POST', key, body: jpeg(), headers: photoHeaders });
  const put0 = env.FACES.put.bind(env.FACES);
  env.FACES.put = async (k, ...rest) => { const r = await put0(k, ...rest); if (k.startsWith('result/')) await call(env, '/v1/me', { method: 'DELETE', key }); return r; };
  const r = await putPack(env, id);
  env.FACES.put = put0;
  assert.equal(r.status, 409);
  assert.ok(!env.FACES.map.has(`result/${id}.face`), '그림이 남지 않는다');
  assert.equal((await call(env, '/v1/result/pack', { key })).status, 404);
});
