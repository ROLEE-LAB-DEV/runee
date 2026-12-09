// app/character/whole-*.js의 숫자 표(객체)를 읽기만 해서 art/몸9단계/data/source-tables.json에 모은다. (app/는 고치지 않는다)
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const mods = ['whole-data', 'whole-cloth', 'whole-runcuts', 'whole-cut-extras', 'whole-cut-glasses', 'whole-all-black', 'whole-charcoal-sage', 'whole-halfzip', 'whole-jacket', 'whole-race', 'whole-winter-ivory'];
const out = {};
for (const m of mods) {
  const x = await import(pathToFileURL(resolve(root, 'app', 'character', m + '.js')).href);
  for (const [k, v] of Object.entries(x)) {
    if (k === 'PEOPLE' || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    out[`${m}.${k}`] = v;
  }
}
mkdirSync(resolve(root, 'art', '몸9단계', 'data'), { recursive: true });
writeFileSync(resolve(root, 'art', '몸9단계', 'data', 'source-tables.json'), JSON.stringify(out));
console.log(Object.entries(out).map(([k, v]) => `${k} ${Object.keys(v).length} ${Object.keys(v)[0]}`).join('\n'));
