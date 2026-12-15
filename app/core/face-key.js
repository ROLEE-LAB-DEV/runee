// "내 그림 코드" (2026-12-16, design/A18 3장). 앱이 처음 사진을 보낼 때 만드는 긴 무작위 값이다.
//   모양: 숫자·대문자 32자 = 무작위 28자(140비트, crypto.getRandomValues) + 확인 4자(오타 거르기, 보안 아님).
//   보이는 꼴: 4자씩 8묶음 "K7QD-2M9X-...". 헷갈리는 글자(I·L·O·U)는 쓰지 않고, 적을 때 섞여도 읽는다(O→0, I·L→1).
//   문지기에는 코드 원문이 아니라 SHA-256(코드)만 보관함 이름으로 쓴다(keyHash). 요청 때는 원문을 머리 칸에 실어 보낸다(문지기가 해시를 만든다).
//   DOM에 기대지 않는다(node 시험·운영자 도구·문지기 코드가 같이 쓴다).
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // 크록퍼드 32자
export const RANDOM_CHARS = 28;
export const CHECK_CHARS = 4;
export const KEY_CHARS = RANDOM_CHARS + CHECK_CHARS;

function check(body) {
  let h = 2166136261;
  for (const c of body + 'runee-face-1') h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h >>>= 0;
  let out = '';
  for (let i = 0; i < CHECK_CHARS; i++) { out += ALPHABET[h & 31]; h >>>= 5; }
  return out;
}

/** 새 코드(정리된 32자). rand(n) → Uint8Array 를 바꿔 끼울 수 있다(시험용) */
export function makeKey(rand = n => globalThis.crypto.getRandomValues(new Uint8Array(n))) {
  const bytes = rand(RANDOM_CHARS);
  let body = '';
  for (let i = 0; i < RANDOM_CHARS; i++) body += ALPHABET[bytes[i] & 31];   // 한 글자 5비트 × 28 = 140비트
  return body + check(body);
}

/** 사람이 적은 글(띄어쓰기·줄표·소문자·헷갈리는 글자 섞임)을 정리된 32자로. 맞지 않으면 null */
export function normalizeKey(text) {
  const s = String(text ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (s.length !== KEY_CHARS || [...s].some(c => !ALPHABET.includes(c))) return null;
  const body = s.slice(0, RANDOM_CHARS);
  return check(body) === s.slice(RANDOM_CHARS) ? s : null;
}
export const isKey = text => typeof text === 'string' && normalizeKey(text) === text;

/** 보이는 꼴: 4자씩 줄표 */
export const formatKey = key => (String(key ?? '').match(/.{1,4}/g) ?? []).join('-');

/** 보관함 이름에 쓰는 SHA-256(16진수 64자) */
export async function keyHash(key) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode('runee-face:' + key));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
