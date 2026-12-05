// 출시 준비 값 (2026-11-24). 처리방침·약관 주소와 문의 메일은 사용자가 정해서 게시한 뒤 아래 빈 값을 채운다(빈 값이면 화면에 "준비 중"으로 보인다).
import * as native from './native.js';

// 출시 빌드가 release-flag.js를 교체해도 같은 값을 쓴다.
export const PAID_SHOP_OPEN = false;

// 2026-12-04 게시(구글 문서 "웹에 게시"). 글을 고치면 같은 주소에 반영된다.
export const LEGAL = {
  privacyUrl: 'https://docs.google.com/document/d/e/2PACX-1vRjF1RUrumRUBS12kKpU-UNW34nSyYmIrIyU3cBxgafvaE42nmWzhEWo-kjx4mYekUODuoAPuWN5N89/pub',
  termsUrl: 'https://docs.google.com/document/d/e/2PACX-1vTyTvNP_h8PvJZEQwy5_baSavp4EDZMwX-KvvB-M1lMxzDu07N6FhrbPSb1FKq6QJbab3EeBiwIyc8y/pub',
  contactEmail: 'ronleepartners@naver.com',
};

/** 폰 앱이면 "이 폰", 브라우저면 "이 브라우저" */
export const whereLabel = () => (native.isNative() ? '이 폰' : '이 브라우저');

/** 결제를 열기 전에는 "땀방울 400 또는 상점(6,600원)" 같은 원화 안내를 뗀다. */
export const moneyFree = (text, hidePrices = !PAID_SHOP_OPEN) => (hidePrices ? String(text ?? '').replace(/\s*또는 상점\([\d,]+원\)/g, '') : text);

/** 주소 열기: 폰 앱은 시스템 브라우저, 웹은 새 창. 주소가 비어 있으면 false */
export function openLink(url) {
  if (!url) return false;
  try { window.open(url, '_blank', 'noopener'); return true; } catch { return false; }
}

/** 게임 접속 화면에 보이는 등급 표시(게임산업법). 값은 등급분류를 받은 뒤 채운다. label이 비어 있으면 아무것도 보이지 않는다. */
export const RATING = { label: '', number: '', date: '' };
export function ratingText(rating = RATING) {
  if (!rating?.label) return '';
  const extra = [rating.number && `등급분류번호 ${rating.number}`, rating.date].filter(Boolean).join(' · ');
  return extra ? `${rating.label} · ${extra}` : rating.label;
}
