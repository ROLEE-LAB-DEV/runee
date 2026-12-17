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
export const ALLOW = [
  { file: 'copy/share.js', text: '저장 중…', reason: '사용자 검수 S2에서 요청한 저장 중 단추 글' },
];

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

// ── 2판 검사(2026-11-22, briefs/문구-다시쓰기-2차.md 5번, design/D1-말투기준.md 2판 9장) ──
// 다시 어색해지지 않게: 낯선 조어, 안심 부정문 개수, 자리별 길이, 단추 길이, 화면 코드 안 글 개수(새 글은 app/copy/로).

/** 화면에 보이는 길이: ${...} 식은 두 글자로 센다. */
export function visible(text) {
  let out = '', i = 0;
  while (i < text.length) {
    if (text[i] === '$' && text[i + 1] === '{') {
      let depth = 1, j = i + 2;
      while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      out += '00'; i = j; continue;
    }
    out += text[i++];
  }
  return out.replace(/\s+/g, ' ').trim();
}

// 우리끼리 만든 비유·설계 말·번역투(D1 2판 5장 "쓰지 않는 말"). 화면 글 어디에도 쓰지 않는다.
export const STRANGE = [
  ['성장이 붙다(→ 올라요·효율)', /성장이?\s*(조금씩\s*|가장\s*(잘|많이)\s*|잘\s*|충분히\s*)?붙|덜 붙/],
  ['몸 푸는 시간(→ 워밍업)', /몸 푸는/],
  ['장비 보정(→ 장비 효과)', /장비 보정|보정이 줄|빠진 보정/],
  ['상한(→ 최대·최대치)', /상한/],
  ['바꿔 드렸어요', /바꿔 드렸/],
  ['~까지 진행', /까지 진행/],
  ['정해지는 이름', /정해지는 이름/],
  ['맞는 러너들', /맞는 러너/],
  ['친해지는 값(→ 친밀도)', /친해지는 값/],
  ['받쳐 줘요', /받쳐\s*(줘|주)|받칠지/],
  ['퀘스트', /퀘스트/],
  ['힘(능력 뜻, → 능력치·체력)', /(?<![가-힣])힘\s*\d|(?<![가-힣])힘\s*$/],
  ['말줄임표', /…/],
];

// 걱정을 먼저 꺼내 달래는 문장(D1 4-4). 법·원칙상 필요한 곳(확률·개인정보·한도·오류)만 남긴다.
export const REASSURE = /않아도|도 괜찮아요|그대로(예요|있어요|저장돼요|남아요|이에요)|(쓰|넣|보내|하|되)지 않아요/;
// 파일마다 허용 개수. 표에 없는 파일은 2개. 늘리려면 이유와 함께 본기지에 올린다.
export const REASSURE_MAX = {
  'copy/ko.js': 6,                // 한도 표준 문장(SAVED)·ⓘ 규칙
  'copy/permission-text.js': 5,   // 원칙 10 권한 안내(읽기만·광고 안 씀·선택 권한)
  'screens/settings.js': 5,       // 개인정보 "쓰지 않는 것", 권한 안내
  'copy/voice.js': 2,
  'core/health-ui.js': 3,         // 오류 세 마디의 "기록은 그대로"
  'screens/contests.js': 3,       // 대회 규칙(직접 입력 제외·승부 예측 없음)
  'screens/growth.js': 3,         // 배지·메달 ⓘ 세는 법
  'copy/engine-text.js': 3,       // 한도 문장
  'run/index.js': 3,              // 지도 요청 개인정보·오류
};

// 한 문장의 화면 길이 한도(본문 40자 + 숫자 여유). ⓘ 설명·권한 안내·개발용 화면은 빼고 본다.
export const SENTENCE_MAX = 48;
const LONG_OK = new Set(['copy/permission-text.js', 'core/character-lite.js', 'core/modules.js', 'run/lib/gif.js']);
// 단추 이름 한도(D1 2판 4-1: 2~6자 목표, 10자까지). button('…') 첫 글만 본다.
export const BUTTON_MAX = 10;
// 화면 코드(app/copy 밖) 안의 한글 글 개수 상한. 새 문구는 app/copy/에 둔다(README 10절). 줄이면 이 숫자도 줄인다.
// 2026-11-24 밤샘 그림 연결로 아이템 이름·받는 법(가슴 패치 7종·상점 목록)이 늘어 1850 → 1935(지도 테마 3종·배색 러닝복 6종·신발 4종·인증 틀 3종 포함). 아이템 이름은 core/catalog.js 자료에 둔다.
// 5차(한 벌 옷 레이스 킷·넥워머 하프집, 담백한 선 틀 2종)로 1935 → 1945.
export const INLINE_MAX = 1945;

function* screenStrings() {
  for (const [rel, path] of walk(APP)) {
    const source = readFileSync(path, 'utf8');
    for (const text of stringsOf(source)) if (/[가-힣]/.test(text)) yield [rel, text, source];
  }
}

test('2판: 화면 길이는 ${} 식을 두 글자로 센다', () => {
  assert.equal(visible('지구력이 ${n.toFixed(1)} 올랐어요'), '지구력이 00 올랐어요');
  assert.equal(visible('${a ? `${b}` : c}개'), '00개');
});

test('2판: 낯선 조어·설계 말이 화면 글에 없다', () => {
  const found = [];
  for (const [rel, text] of screenStrings()) for (const [name, re] of STRANGE) {
    if (re.test(text) && !allowed(rel, text)) found.push(`${rel} [${name}] ${text.slice(0, 80)}`);
  }
  assert.deepEqual(found, [], '낯선 말이 있어요(D1 2판 5장 용어표의 말로 바꿔 주세요):\n' + found.join('\n'));
});

test('2판: 안심 부정문은 파일마다 정한 개수까지만', () => {
  const count = {};
  for (const [rel, text] of screenStrings()) if (REASSURE.test(text)) (count[rel] ??= []).push(text.slice(0, 60));
  const over = Object.entries(count).filter(([rel, list]) => list.length > (REASSURE_MAX[rel] ?? 2))
    .map(([rel, list]) => `${rel}: ${list.length}개(한도 ${REASSURE_MAX[rel] ?? 2})\n   ${list.join('\n   ')}`);
  assert.deepEqual(over, [], '걱정을 먼저 꺼내 달래는 문장이 많아요(D1 4-4). 있는 것을 말하거나 ⓘ로 옮겨 주세요:\n' + over.join('\n'));
});

test('2판: 한 문장은 화면 길이 48자 안쪽(ⓘ·권한 안내 제외)', () => {
  const long = [];
  for (const [rel, text] of screenStrings()) {
    if (LONG_OK.has(rel) || text.startsWith('<svg')) continue;
    for (const sentence of visible(text).split(/(?<=[.?!])\s+/)) {
      if (sentence.length > SENTENCE_MAX && !allowed(rel, text)) long.push(`${rel} (${sentence.length}자) ${sentence}`);
    }
  }
  assert.deepEqual(long, [], '긴 문장이 있어요. 나누거나 ⓘ로 옮겨 주세요:\n' + long.join('\n'));
});

test('2판: 단추 이름은 10자 안쪽', () => {
  const long = [];
  for (const [rel, path] of walk(APP)) {
    const source = readFileSync(path, 'utf8');
    for (const m of source.matchAll(/\bbutton\(\s*(['"`])([^'"`\n]*[가-힣][^'"`\n]*)\1/g)) {
      const label = visible(m[2]).replace(/\s*[›‹]\s*$/, '');
      if (label.length > BUTTON_MAX && !allowed(rel, m[2])) long.push(`${rel} (${label.length}자) ${label}`);
    }
  }
  assert.deepEqual(long, [], '단추 이름이 길어요(동사 2~6자 목표):\n' + long.join('\n'));
});

test('2판: 화면 코드 안 글은 늘지 않는다(새 문구는 app/copy/에)', () => {
  let inline = 0;
  for (const [rel] of screenStrings()) if (!rel.startsWith('copy/')) inline++;
  assert.ok(inline <= INLINE_MAX, `app/copy 밖의 한글 글이 ${inline}개예요(상한 ${INLINE_MAX}). 새 문구는 app/copy/에 두세요.`);
});

test('2판: 화면 스타일별 말투는 두 스타일 모두 같은 키를 채운다', async () => {
  const { VOICE } = await import('../../copy/voice.js');
  assert.deepEqual(Object.keys(VOICE.sport).sort(), Object.keys(VOICE.cozy).sort());
  for (const style of ['sport', 'cozy']) for (const [key, line] of Object.entries(VOICE[style])) {
    const text = typeof line === 'function' ? line(3) : line;
    assert.ok(text && !BANNED.some(([, re]) => re.test(text)), `${style}.${key}`);
    if (style === 'sport') assert.ok(!text.includes('!'), `베이직(sport) 말투에는 느낌표를 쓰지 않아요: ${key}`);
  }
});

test('정식 판 스토어의 짧은 설명·자세한 설명·화면 제목도 앱과 같은 금지어로 검사한다', () => {
  const draft = readFileSync(join(APP, '..', '사업', '스토어-등록-초안.md'), 'utf8').replaceAll('\r', '');
  const part = n => draft.split('### 7-' + n + '.')[1]?.split('### ')[0] ?? '';
  const column = (section, row) => part(section).split('\n').filter(line => row.test(line)).map(line => line.split('|')[2].trim());
  const short = column(1, /^\| (?:\*\*)?[ABC]\b/);
  const detail = part(2).split('```')[1];
  const titles = column(3, /^\| \d+ \|/);
  assert.ok(short.length && detail?.trim() && titles.length, '스토어 7장의 검사 범위를 확인해 주세요.');
  for (const text of [...short, detail, ...titles]) {
    for (const [name, re] of BANNED) assert.doesNotMatch(text, re, '스토어 문구 · ' + name);
  }
});
