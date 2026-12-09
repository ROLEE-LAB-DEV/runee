// 러너 코드 (2026-11-24 친선전 1차, design/A8 2-5). 서버 없이 친구에게 "내 러너"를 글자로 보내는 약속.
//   두 종류: 대결 코드(kind 'd': 겉모습 + 능력치·장비 합) / 겉모습 코드(kind 'l': 겉모습만, 능력치 없음).
//   모양: RC1-<본문 base64url>-<확인값 6자>. 확인값은 오타·손으로 고친 흔적을 거르는 용도이고 보안이 아니다(위조는 막지 못하므로 친선전은 보상이 없다).
//   넣지 않는 것: 리그 칸, 달린 기록, 거리·시간·심박, 경로·동네·코스 이름, 달린 시각, 체중·키, 사진, 건강 기록 어떤 값도. 날짜는 만든 "주"만.
import { friends } from '../copy/friends.js';
import { clampStage, isStage, lookFromOld, oldLookOf } from './stage9.js';

export const VERSION = 1;
export const PREFIX = 'RC' + VERSION;
export const STAT_KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
export const NAME_MAX = 10;
const SALT = 'runee-rc-1';

const tenth = value => Math.round(Number(value) * 10) / 10;
const clean = text => [...String(text ?? '').normalize().replace(/[\u0000-\u001f\u007f<>]/g, '').trim()].slice(0, NAME_MAX).join('');

function fnv(text) {
  let hash = 2166136261;
  for (const char of text + SALT) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return (hash >>> 0).toString(36).padStart(6, '0').slice(-6);
}

const toB64 = text => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = text => {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  const bin = atob(padded);
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, char => char.charCodeAt(0)));
};

/** 'YYYY-Www'(월요일 시작 주). 한국 날짜 기준이 아니어도 주 단위라 거칠게 써도 된다. */
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return year + '-W' + String(week).padStart(2, '0');
}
const weekIndex = key => {
  const m = /^(\d{4})-W(\d{2})$/.exec(key ?? '');
  return m ? Number(m[1]) * 53 + Number(m[2]) : null;
};
/** 코드를 만든 지 몇 주 지났는지(모르면 null) */
export function weeksOld(week, now = new Date()) {
  const a = weekIndex(week), b = weekIndex(weekKey(now));
  return a == null || b == null ? null : Math.max(0, b - a);
}

/**
 * 코드 만들기. input: { kind: 'd'|'l', name, look: { person, hairColor, eyewear }, outfit, bodyType, stage, stats?, gear? }
 *   stats: { cardio..legs }, gear: { cardio..legs } (장비 효과 합, 엔진 gearBonus().total)
 */
export function makeCode(input, now = new Date()) {
  const kind = input.kind === 'l' ? 'l' : 'd';
  const body = {
    v: VERSION, k: kind, n: clean(input.name) || '러너',
    p: String(input.look?.person ?? ''), h: String(input.look?.hairColor ?? 'black'),
    e: input.look?.eyewear === 'glasses' ? 1 : 0, o: String(input.outfit ?? 'basic'),
    // 외형 단계(2026-12-09 9단계): g = 옛 판 앱이 읽는 옛 5단계 그림(가장 닮은 것), l = 9단계 값. 옛 판은 l을 모르고 g만 읽어 깨지지 않는다.
    b: String(input.bodyType ?? ''), g: oldLookOf(clampStage(input.stage)), l: clampStage(input.stage), w: weekKey(now),
  };
  if (kind === 'd') {
    body.s = STAT_KEYS.map(key => tenth(input.stats?.[key] ?? 10));
    body.r = STAT_KEYS.map(key => tenth(input.gear?.[key] ?? 0));
  }
  const json = JSON.stringify(body);
  return PREFIX + '-' + toB64(json) + '-' + fnv(json);
}

/** 카톡에 붙이는 글 */
export const shareText = code => friends.shareLine(code);

/**
 * 읽기. 붙여 넣은 글 어디에 있어도 코드를 찾는다.
 * → { ok: true, data } | { ok: false, reason: 'empty'|'format'|'version'|'broken'|'invalid' }
 */
export function parseCode(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { ok: false, reason: 'empty' };
  const found = /RC(\d+)-([A-Za-z0-9_-]+)-([0-9a-z]{6})(?![A-Za-z0-9_-])/.exec(raw);
  if (!found) return { ok: false, reason: 'format' };
  if (Number(found[1]) !== VERSION) return { ok: false, reason: 'version' };
  let json, data;
  try {
    json = fromB64(found[2]);
    data = JSON.parse(json);
  } catch { return { ok: false, reason: 'broken' }; }
  if (fnv(json) !== found[3]) return { ok: false, reason: 'broken' };
  const checked = validate(data);
  return checked ? { ok: true, data: checked, sum: found[3] } : { ok: false, reason: 'invalid' };
}

function validate(data) {
  if (!data || typeof data !== 'object' || data.v !== VERSION || (data.k !== 'd' && data.k !== 'l')) return null;
  const out = {
    kind: data.k, name: clean(data.n) || '러너', person: String(data.p ?? '').slice(0, 40), hairColor: String(data.h ?? 'black').slice(0, 20),
    eyewear: data.e === 1 ? 'glasses' : 'none', outfit: String(data.o ?? 'basic').slice(0, 40), bodyType: String(data.b ?? '').slice(0, 20),
    // l(9단계)이 있으면 그것, 옛 판 코드(g만)는 옛 그림과 가장 닮은 9단계 그림으로 옮긴다
    stage: isStage(data.l) ? data.l : lookFromOld(Math.max(1, Math.min(5, Math.round(Number(data.g) || 1)))), week: /^\d{4}-W\d{2}$/.test(data.w) ? data.w : null,
  };
  if (data.k === 'd') {
    if (!Array.isArray(data.s) || data.s.length !== 5 || !Array.isArray(data.r) || data.r.length !== 5) return null;
    if (![...data.s, ...data.r].every(value => Number.isFinite(value))) return null;
    out.stats = Object.fromEntries(STAT_KEYS.map((key, i) => [key, Math.max(0, Math.min(100, tenth(data.s[i])))]));
    // 장비 효과는 엔진 상한(능력치 하나 +1, 합 +2) 안으로 다시 맞춘다: 손으로 고친 값이 와도 상한을 넘지 못한다
    let remaining = 2;
    out.gear = Object.fromEntries(STAT_KEYS.map((key, i) => {
      const value = Math.min(Math.max(0, tenth(data.r[i])), 1, remaining);
      remaining = tenth(remaining - value);
      return [key, value];
    }));
  }
  return out;
}

export const REASONS = friends.reasons;
export const CONTENT_FIELDS = friends.contents;
