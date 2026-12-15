// 이 PC에서만 도는 시험 문지기 (2026-12-16, design/A18). 실제 Cloudflare 없이 앱·운영자 도구를 끝까지 시험한다.
//   node tools/face/local-gate.mjs [--port 8790]
//   문지기 코드(server/face-gate/src/worker.js)를 그대로 쓰고, R2 대신 메모리에 둔다(끄면 다 사라진다).
//   운영자 비밀값은 실행할 때마다 새로 만들어 화면에 한 번 보여 준다(시험용, 어디에도 저장하지 않는다).
//   앱에서 켜기: 앱 주소 뒤 ?face=local  (개발 판만)
//   사진 7일 자동 삭제: 올린 문지기의 R2 수명 규칙·하루 한 번 정리(scheduled)를 흉내 내어 한 시간마다 sweep을 돌린다(2026-12-16 끝까지 시험).
//     시험에서는 돌려받은 sweep(now)을 바로 불러 시간을 앞당긴다.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import worker, { sweep } from '../../server/face-gate/src/worker.js';
import { memoryR2 } from '../../server/face-gate/src/memory-r2.js';

export function startLocalGate({ port = 8790, host = '127.0.0.1', adminToken = randomBytes(24).toString('hex'), origins = 'http://localhost:8803,http://127.0.0.1:8803,https://localhost', sweepEveryMs = 3600_000 } = {}) {
  const env = { FACES: memoryR2(), ADMIN_TOKEN: adminToken, ALLOWED_ORIGINS: origins };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : null;
    const request = new Request(`http://${host}:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : body });
    const out = await worker.fetch(request, env);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  });
  const timer = setInterval(() => { sweep(env).catch(e => console.error('sweep', e?.message)); }, sweepEveryMs);
  timer.unref?.();
  return new Promise(resolve => server.listen(port, host, () => resolve({
    server, env, adminToken, url: `http://${host}:${server.address().port}`,
    sweep: (now = Date.now()) => sweep(env, now),
    close: () => { clearInterval(timer); server.closeAllConnections?.(); return new Promise(r => server.close(r)); },
  })));
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/face/local-gate.mjs')) {
  const i = process.argv.indexOf('--port');
  const g = await startLocalGate({ port: i > 0 ? Number(process.argv[i + 1]) : 8790 });
  console.log(`시험 문지기: ${g.url}`);
  console.log(`운영자 도구: $env:RUNEE_FACE_URL='${g.url}'; $env:RUNEE_FACE_ADMIN='${g.adminToken}'`);
  console.log('끄려면 Ctrl+C');
}
