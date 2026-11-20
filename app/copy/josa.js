// 조사 도우미(design/D1-말투기준.md 4-7). 이름 뒤 조사는 고정하지 말고 앞 글자 받침으로 고른다.
//   josa('콩이', '이/가') → '콩이가', josa('주 60분', '으로/로') → '주 60분으로', josa('러너', '이에요/예요') → '러너예요'
// 한글이 아닌 끝 글자(숫자·영문)는 읽는 소리로 받침을 짐작한다.

const DIGIT_BATCHIM = { 0: true, 1: true, 2: false, 3: true, 4: false, 5: false, 6: true, 7: true, 8: true, 9: false };
const DIGIT_RIEUL = { 1: true, 7: true, 8: true };
const LATIN_BATCHIM = /[lmnrLMNR]$/;

function lastChar(word) {
  const s = String(word ?? '').replace(/[\s)\]"'’”.!?·]+$/u, '');
  return s.slice(-1);
}

/** 끝 글자에 받침이 있으면 true. rieul=true는 받침이 ㄹ인지(으로/로 고르기용). */
export function hasBatchim(word) {
  const c = lastChar(word);
  if (!c) return false;
  const code = c.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (/\d/.test(c)) return DIGIT_BATCHIM[c];
  return LATIN_BATCHIM.test(c);
}
export function hasRieul(word) {
  const c = lastChar(word);
  if (!c) return false;
  const code = c.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 === 8;
  if (/\d/.test(c)) return !!DIGIT_RIEUL[c];
  return /[lL]$/.test(c);
}

const PAIRS = {
  '이/가': ['이', '가'], '을/를': ['을', '를'], '은/는': ['은', '는'], '과/와': ['과', '와'],
  '이에요/예요': ['이에요', '예요'], '이었어요/였어요': ['이었어요', '였어요'], '아/야': ['아', '야'], '이랑/랑': ['이랑', '랑'],
};

/** 조사만 돌려준다. */
export function particle(word, pair) {
  if (pair === '으로/로') return hasBatchim(word) && !hasRieul(word) ? '으로' : '로';
  const p = PAIRS[pair];
  if (!p) throw new Error(`모르는 조사: ${pair}`);
  return hasBatchim(word) ? p[0] : p[1];
}

/** 낱말 + 조사 */
export function josa(word, pair) {
  return `${word}${particle(word, pair)}`;
}
