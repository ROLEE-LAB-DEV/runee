// 문구 자동 검사 (2026-11-21, briefs/개발-사람시험전-가-앱고침.md 6번).
// app/ 안 화면·문구 파일의 글자(문자열)에 금지한 말이 없는지 훑는다. 주석·코드는 보지 않고 따옴표 안의 글만 본다.
//   · 의학적 표현(CLAUDE.md 9번, D1 4번): 측정·부상 위험·근력·과훈련·회복 필요
//   · 회사·작품 이름(원칙 13): 디즈니·픽사·지브리·나이키·아디다스 등(영문 포함)
//   · 쉬는 날·한도를 벌처럼 보이게 하는 말(원칙 9-1, D1 4번): 벌, 벌칙, 패널티, 실패한 날, 놓쳤어요, 끊겼어요, 연속 기록이 끊 ...
// 예외가 꼭 필요하면 아래 ALLOW 에 파일·글·이유를 적는다(이유 없는 예외는 시험이 막는다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const BACKSLASH = String.fromCharCode(92);
const APP =join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// [이름, 정규식]. 한글 낱말 "벌"은 "벌써"·"한 벌(옷)"과 구분하려고 앞뒤가 한글이 아닐 때만 센다.
export const BANNED = [
  ['측정', /측정/],
  ['부상 위험', /부상\s*위험|부상\s*가능|다칠 위험/],
  ['근력', /근력/],
  ['과훈련', /과훈련|오버트레이닝/],
  ['회복 필요', /회복\s*(이\s*)?필요/],
  ['회사·작품 이름', /디즈니|픽사|지브리|나이키|아디다스|뉴발란스|Disney|Pixar|Ghibli|Nike|Adidas/i],
  ['벌(쉬는 날을 벌처럼)', /(?<![가-힣])(?<!(?:한|두|세|네|\d)\s*)벌(?:[이은을도만의로]|(?![가-힣]))|벌칙|패널티|페널티/],
  ['실패한 날', /실패한 날|실패한 주|망친 날/],
  ['놓쳤어요·끊겼어요', /놓쳤|끊겼|끊어졌|끊기지 않게|무너[졌집]/],
  ['쉰 날 세기', /(\d+)\s*일\s*(째|동안)?\s*(안 달|쉬|쉰)|(\d+)\s*일 (연속으로 )?(안|못) 달/],
];

// 예외: { file(app/ 아래 상대 경로), text(그 글에 들어 있는 조각), reason }
export const ALLOW = [];

const SKIP_DIRS = new Set(['test', 'assets', 'vendor', 'design', 'packs', 'legacy-ts', 's4', 's25']);
const SKIP_FILE = /(^|\/)(dev|check-[^/]*|.*\.dev)\.js$/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { if (!SKIP_DIRS.has(name)) yield* walk(path); continue; }
    const rel = relative(APP, path).replaceAll(sep, '/');
    if (name.endsWith('.js') && !SKIP_FILE.test(rel)) yield [rel, path];
  }
}

/** 소스에서 따옴표(' " `) 안의 글만 꺼낸다. 주석은 건너뛴다. 한 줄 문자열은 줄 끝에서 닫아 정규식 속 따옴표가 번지지 않게 한다. */
export function stringsOf(source) {
  const out = [];
  let i = 0;
  const n = source.length;
  while (i < n) {
    const c = source[i], d = source[i + 1];
    if (c === '/' && d === '/') { while (i < n && source[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const end = source.indexOf('*/', i + 2); i = end < 0 ? n : end + 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1, text = '';
      while (j < n) {
        const ch = source[j];
        if (ch === BACKSLASH) { text += source[j + 1] ?? ''; j += 2; continue; }
        if (ch === c) break;
        if (ch === '\n' && c !== '`') break;
        text += ch; j++;
      }
      if (text.trim()) out.push(text);
      i = j + 1; continue;
    }
    i++;
  }
  return out;
}

const allowed = (file, text) => ALLOW.some(a => a.file === file && text.includes(a.text));

test('예외 목록의 모든 항목에는 이유가 있다', () => {
  for (const a of ALLOW) assert.ok(a.file && a.text && String(a.reason ?? '').length >= 8, `이유가 없는 예외: ${JSON.stringify(a)}`);
});

test('문자열 꺼내기: 주석과 코드는 빼고 따옴표 안의 글만 본다', () => {
  const found = stringsOf("// '측정'\nconst a = '안녕'; /* \"근력\" */ const b = `벌 ${x}`;\nconst re = /[\"<]+/g;\nconst c = '끝';");
  assert.ok(found.includes('안녕') && found.includes('끝'));
  assert.ok(!found.includes('측정') && !found.includes('근력'));
  assert.ok(found.some(t => t.includes('벌')));
});

test('금지한 말 검사 규칙이 실제로 걸러낸다(견본 문장)', () => {
  const bad = ['심박을 측정해요', '부상 위험이 커요', '근력이 올라요', '디즈니 느낌', '쉬면 벌이 있어요', '3일 안 달렸어요', '연속 기록이 끊겼어요', '실패한 날'];
  for (const text of bad) assert.ok(BANNED.some(([, re]) => re.test(text)), text);
  const good = ['벌써 5분 지났어요', '러닝복 한 벌', '러닝복 두 벌이에요', '추정 지표예요', '쉬어 가도 괜찮아요', '쌓은 기본기는 그대로예요'];
  for (const text of good) assert.ok(!BANNED.some(([, re]) => re.test(text)), text);
});

test('app/ 의 화면·문구 글에 금지한 말이 없다', () => {
  const found = [];
  let files = 0, strings = 0;
  for (const [rel, path] of walk(APP)) {
    files++;
    for (const text of stringsOf(readFileSync(path, 'utf8'))) {
      strings++;
      for (const [name, re] of BANNED) {
        if (re.test(text) && !allowed(rel, text)) found.push(`${rel} [${name}] ${text.replace(/\s+/g, ' ').slice(0, 80)}`);
      }
    }
  }
  assert.ok(files > 40 && strings > 1000, `검사 범위가 너무 작아요: 파일 ${files}, 글 ${strings}`);
  assert.deepEqual(found, [], '금지한 말이 있어요:\n' + found.join('\n'));
});
