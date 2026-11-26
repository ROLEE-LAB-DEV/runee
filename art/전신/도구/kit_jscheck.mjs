// 한 벌 자료 형식 확인: node art/전신/도구/kit_jscheck.mjs <js 경로> <접두어>
import { pathToFileURL } from 'node:url';
const [p, P] = process.argv.slice(2);
const m = await import(pathToFileURL(p).href);
const ids = m[P + '_IDS'];
const miss = ids.filter(i => !m[P + '_STATS'][i] || !m[P + '_CLOTH_STATS'][i]);
console.log(P, ids.length, '번호표', Object.keys(m[P + '_BIB']).length, '빈칸', miss.length, '안경', Object.keys(m[P + '_GLASSES']).length);
