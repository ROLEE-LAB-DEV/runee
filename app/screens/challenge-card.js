// 친선전 결과 = 도전장 카드 (2026-11-24, research/53 방안 4). 두 러너, 승패, 담백한 한 줄.
//   두 판은 그림이 같고 공유 글만 다르다. 단톡방 판(variant 'chat')은 그림에 "코드는 메시지에 같이 보냈어요" 한 줄만 두고, 코드 글자는 공유 글(text)에 넣어 그대로 복사해 붙이게 한다.
//   인스타 판(variant 'insta')은 코드도 QR도 없다(공개 게시물로 번지지 않게).
//   내가 붙인 친구 이름으로 나오고, 내가 실제로 달린 기록(거리·시간·페이스·경로)은 어디에도 넣지 않는다.
import { cardCopy } from '../copy/card.js';

const K = cardCopy.challenge;
export const CHALLENGE_SIZE = [1080, 1350];
const FONT = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const MONO = 'ui-monospace, Consolas, "Courier New", monospace';
const INK = '#111316', TEXT = '#fff', SUB = '#c3c8d1', ACCENT = '#ff6a1a';

/** 승패에 맞는 한 줄 */
export const headline = outcome => (outcome === 'win' ? K.win : outcome === 'draw' ? K.draw : K.loss);

/** 코드 글자를 줄로 나눈다 */
export const codeLines = (code, width = 58) => String(code ?? '').match(new RegExp(`.{1,${width}}`, 'g')) ?? [];

function put(ctx, value, x, y, size, color, { align = 'center', weight = 800, font = FONT } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

function picture(ctx, image, cx, ground, maxW, maxH) {
  const iw = image?.naturalWidth ?? image?.width, ih = image?.naturalHeight ?? image?.height;
  if (!(iw > 0 && ih > 0)) return;
  const k = Math.min(maxW / iw, maxH / ih);
  ctx.drawImage(image, cx - iw * k / 2, ground - ih * k, iw * k, ih * k);
}

/**
 * spec: { variant: 'chat' | 'insta', outcome: 'win' | 'loss' | 'draw', gapSec?, courseName?,
 *         me: { name, image }, friend: { name, image }, code? }
 */
export function renderChallenge(ctx, spec) {
  const [W, H] = CHALLENGE_SIZE;
  const chat = spec.variant === 'chat';
  ctx.save();
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, '#20233f');
  gradient.addColorStop(1, INK);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  put(ctx, 'runee', 64, 110, 64, TEXT, { align: 'left', weight: 900 });
  put(ctx, headline(spec.outcome), W / 2, 250, 78, TEXT, { weight: 900 });
  const sub = [spec.courseName, spec.outcome !== 'draw' && Number.isFinite(spec.gapSec) ? K.gap(Math.max(0, spec.gapSec).toFixed(1)) : null].filter(Boolean).join(' · ');
  if (sub) put(ctx, sub, W / 2, 322, 40, SUB, { weight: 600 });

  const ground = 990, maxH = 600;
  picture(ctx, spec.me?.image, 300, ground, 440, maxH);
  picture(ctx, spec.friend?.image, 780, ground, 440, maxH);
  put(ctx, 'vs', W / 2, ground - maxH / 2, 44, SUB, { weight: 700 });
  put(ctx, spec.me?.name || K.me, 300, ground + 64, 46, TEXT, { weight: 800 });
  put(ctx, spec.friend?.name ?? '', 780, ground + 64, 46, TEXT, { weight: 800 });
  put(ctx, K.practice, W / 2, ground + 126, 28, SUB, { weight: 600 });

  if (chat) put(ctx, K.codeSent, W / 2, ground + 186, 30, ACCENT, { weight: 800 });
  put(ctx, cardCopy.brand, W / 2, H - 40, 28, SUB, { weight: 700 });
  ctx.restore();
}

/** PNG 파일로 만든다(브라우저 캔버스). 못 만들면 null */
export async function challengeBlob(spec, { document = globalThis.document } = {}) {
  const [W, H] = CHALLENGE_SIZE;
  let canvas;
  if (document) { canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; }
  else if (typeof OffscreenCanvas === 'function') canvas = new OffscreenCanvas(W, H);
  else return null;
  renderChallenge(canvas.getContext('2d'), spec);
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type: 'image/png' });
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}
