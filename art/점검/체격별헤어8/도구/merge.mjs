// 4단계 자료 합치기 (2026-12-05). 프로젝트 맨 위에서: node art/점검/체격별헤어8/도구/merge.mjs
// - app/character/whole-*.js 의 모든 자료에서 없어지는 16명과 다시 그린 가르마 2명(옛 그림)의 값을 뺀다.
//   (한 벌 옷 6벌·달리기 컷 자료에서도 빠진다 → 그 18명은 옷·컷 그림이 생길 때까지 기본 옷·한 장 달리기로 그린다)
// - whole-data.js(STATS·PEOPLE·GLASSES)·whole-cloth.js(CLOTH_STATS·BIB)에 새 18명 값(앱용/자료.json)을 더한다.
// - PEOPLE 순서를 체형 × 체격 × 머리 순으로 다시 짠다(고르는 칸의 순서). 새 18명에는 extras:false(옷 6벌·머리 소품·달리기 컷 그림 없음).
// 파일은 CRLF, 한 줄에 export 하나. 머리말 주석은 그대로 둔다.
import fs from 'node:fs';

const DIR = 'app/character/';
const D = JSON.parse(fs.readFileSync('art/점검/체격별헤어8/앱용/자료.json', 'utf8'));
const OLD = ['round', 'slim'].flatMap(t => [
  ...['ponytail', 'bob', 'long-straight', 'wavy-short'].map(h => `${t}-${h}`),
  ...['short-up', 'side-part', 'short-curly', 'buzz'].map(h => `f-${t}-${h}`)]);
const REMOVE = new Set([...OLD, 'round-side-part', 'slim-side-part']);
const personOfKey = k => { const m = String(k).match(/^(.+?)-[1-5]-(stand|run)/); return m ? m[1] : k; };
const gone = k => REMOVE.has(personOfKey(k));

let removed = 0;
const files = fs.readdirSync(DIR).filter(f => /^whole-.+\.js$/.test(f));
for (const f of files) {
  const lines = fs.readFileSync(DIR + f, 'utf8').split('\r\n');
  const out = lines.map(line => {
    const m = line.match(/^export const ([A-Z_]+) = (.*);$/);
    if (!m) return line;
    let v = JSON.parse(m[2]);
    if (Array.isArray(v)) { const n = v.length; v = v.filter(k => !gone(k)); removed += n - v.length; }
    else { for (const k of Object.keys(v)) if (gone(k)) { delete v[k]; removed++; } }
    if (f === 'whole-data.js' && m[1] === 'STATS') Object.assign(v, D.STATS);
    if (f === 'whole-data.js' && m[1] === 'GLASSES') Object.assign(v, D.GLASSES);
    if (f === 'whole-cloth.js' && m[1] === 'CLOTH_STATS') Object.assign(v, D.CLOTH_STATS);
    if (f === 'whole-cloth.js' && m[1] === 'BIB') Object.assign(v, D.BIB);
    if (f === 'whole-data.js' && m[1] === 'PEOPLE') {
      const all = { ...v, ...Object.fromEntries(Object.entries(D.PEOPLE).map(([id, p]) => [id, { ...p, extras: false }])) };
      const HA = ['short-up', 'side-part', 'short-curly', 'buzz', 'dandy', 'two-block', 'as-perm', 'half-bun'];
      const HB = ['ponytail', 'bob', 'long-straight', 'wavy-short', 'pixie', 'hippie-perm', 'top-bun', 'braid'];
      const order = [];
      for (const t of ['round', 'slim']) for (const [b, hs] of [['a', HA], ['b', HB]]) for (const h of hs) {
        const id = Object.keys(all).find(k => all[k].bodyType === t && all[k].build === b && all[k].hair === h);
        if (!id) throw new Error(`인물 없음 ${t} ${b} ${h}`);
        order.push(id);
      }
      if (order.length !== Object.keys(all).length) throw new Error('인물 수가 맞지 않음 ' + Object.keys(all).length);
      v = Object.fromEntries(order.map(id => [id, all[id]]));
    }
    return `export const ${m[1]} = ${JSON.stringify(v)};`;
  });
  fs.writeFileSync(DIR + f, out.join('\r\n'));
}
console.log('뺀 값', removed, '더한 인물', Object.keys(D.PEOPLE).length);
