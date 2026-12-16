// 엔진 속도 재기(node, 2026-12-17, briefs/개발-엔진-오래쓴사람-계산.md)
//   node tools/engine-check/bench.mjs [--engine <index.js>] [--n 100,300,600] [--reps 5] [--json <파일>] [--form frozen|app]
// 장면 설명은 bench-core.mjs. 4배 느린 폰 흉내는 bench-phone.mjs.
import { writeFileSync } from 'node:fs';
import { runBench } from './bench-core.mjs';
import { loadEngine } from './golden.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const { engine, clear } = await loadEngine(opt('--engine'));
const results = runBench(engine, clear, opt('--n', '100,300,600').split(',').map(Number), Number(opt('--reps', 5)),
  (row) => console.log(JSON.stringify(row)), opt('--form', 'frozen'));
const out = opt('--json');
if (out) writeFileSync(out, JSON.stringify(results, null, 1));
