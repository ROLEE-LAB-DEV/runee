import { dayOf } from './data.js';
import { button, distance, el, fallbackPicture, formatTime, icon, points, runnerName, title } from './ui.js';

const WIDTH = 1080;
const HEIGHT = 1350;
const FONT = '"Pretendard", "Noto Sans KR", "Malgun Gothic", sans-serif';

function box(g, x, y, width, height, radius, color) {
  g.beginPath();
  g.roundRect(x, y, width, height, radius);
  g.fillStyle = color;
  g.fill();
}

function write(g, value, x, y, size, color, { weight = 600, align = 'left', width = 920 } = {}) {
  g.font = `${weight} ${size}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.fillText(value, x, y, width);
}

function drawRunner(g, runner) {
  const width = runner?.naturalWidth ?? runner?.width;
  const height = runner?.naturalHeight ?? runner?.height;
  if (!width || !height) return;
  const scale = Math.min(396 / width, 440 / height);
  g.drawImage(runner, 747 - width * scale / 2, 640 - height * scale, width * scale, height * scale);
}

export function drawBattleCard(data, { hideNames = true, runner } = {}) {
  const canvas = globalThis.document?.createElement('canvas');
  if (!canvas) return null;
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext('2d');
  if (!g) return null;

  const { course, places, decisive, me, at, official } = data;
  const opponentLabel = official ? '리그 러너' : '연습 상대';
  const bg = g.createLinearGradient(0, 0, WIDTH, HEIGHT);
  bg.addColorStop(0, '#28214d');
  bg.addColorStop(1, '#15152b');
  g.fillStyle = bg;
  g.fillRect(0, 0, WIDTH, HEIGHT);

  const white = '#fff5ef';
  const soft = '#d6cce7';
  const peach = '#ffcfb2';
  const dark = '#242039';
  write(g, course.name, 80, 122, 56, white, { weight: 800, width: 680 });
  write(g, dayOf(at), 1000, 122, 30, soft, { align: 'right', width: 225 });

  box(g, 80, 168, 920, 512, 44, '#3b3265');
  box(g, 544, 216, 406, 432, 204, '#504178');
  drawRunner(g, runner);
  write(g, me.rank + '위', 126, 398, 144, peach, { weight: 900, width: 412 });
  write(g, '내 기록', 130, 480, 30, soft);
  write(g, formatTime(me.timeSec, true), 126, 556, 70, white, { weight: 800, width: 412 });
  const gap = me.rank === 1 ? '1위 기록' : `1위와 ${points(me.gapSec)}초 차이`;
  write(g, gap, 130, 610, 30, soft, { width: 412 });

  write(g, '상위 3명', 80, 750, 36, white, { weight: 800 });
  const top = places.slice(0, 3);
  const rows = top.some(({ id }) => id === me.id) ? top : [...top, me];
  let opponent = 0;
  rows.forEach((place, index) => {
    const mine = place.id === me.id;
    const name = mine ? place.name + ' (나)' : hideNames ? opponentLabel + ' ' + ++opponent : runnerName(place.name);
    const y = 772 + index * 75;
    const color = mine ? dark : white;
    box(g, 80, y, 920, 64, 18, mine ? peach : '#332b55');
    write(g, place.rank + '위', 107, y + 43, 30, color, { weight: 800, width: 94 });
    write(g, name, 216, y + 43, 32, color, { weight: mine ? 800 : 600, width: 510 });
    write(g, formatTime(place.timeSec, true), 970, y + 43, 32, color, { align: 'right', width: 215 });
  });

  write(g, `승부가 갈린 구간  ${distance(decisive.fromM)} ~ ${distance(decisive.toM)}`, 80, 1112, 28, soft);
  // 이유 한 줄(길면 두 줄로 나눔). 상대 이름은 들어가지 않는 문장이다.
  g.font = `600 30px ${FONT}`;
  const words = String(decisive.text || '').split(' ');
  const lines = [''];
  for (const word of words) {
    const next = lines.at(-1) ? lines.at(-1) + ' ' + word : word;
    if (g.measureText(next).width > 920 && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next;
  }
  lines.slice(0, 2).forEach((line, i) => write(g, line, 80, 1156 + i * 40, 30, white));
  g.fillStyle = '#635778';
  g.fillRect(80, 1228, 920, 2);
  write(g, 'runee', 80, 1290, 38, peach, { weight: 900 });
  write(g, official ? '공식 대결' : '연습 대결', 1000, 1290, 28, soft, { align: 'right' });
  return canvas;
}

async function standingImage(character, look, sample) {
  try {
    const image = await character?.image?.(look, 'stand', { size: 480 });
    if (image) return image;
  } catch {
    // Use the same sample as the result screen if character art fails.
  }
  const image = fallbackPicture(sample);
  await image.decode();
  return image;
}

function pngOf(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

async function savePicture(blob, filename) {
  try {
    const files = [new File([blob], filename, { type: 'image/png' })];
    if (navigator.share && navigator.canShare?.({ files })) {
      await navigator.share({ files, title: 'runee 대결 결과' });
      return '';
    }
  } catch (error) {
    if (error?.name === 'AbortError') return '';
  }

  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: filename });
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return '그림 내려받기를 시작했어요.';
}

export function resultShare(character, data, { look, sample }) {
  const { course, me, at } = data;
  const filename = `runee-battle-${dayOf(at).replaceAll('-', '')}-${course.id}-${me.rank}.png`;
  let runner;
  let png;
  let previewUrl;
  let revision = 0;
  const preview = el('img', { className: 'rg-share-preview', alt: '대결 결과 그림 미리보기', hidden: '' });
  const status = el('p', { className: 'rn-cap rg-share-status', role: 'status' });
  const hideNames = el('input', { type: 'checkbox', className: 'rn-switch', checked: '' });
  const save = button('저장·공유', async () => {
    if (!png) return;
    const current = revision;
    save.disabled = true;
    try {
      const message = await savePicture(png, filename);
      if (current === revision) status.textContent = message;
    } catch {
      if (current === revision) status.textContent = '그림을 저장하지 못했어요. 다시 눌러 주세요.';
    } finally {
      if (current === revision) save.disabled = false;
    }
  }, 'rn-btn--primary rn-btn--block', { disabled: '' });

  const dialog = el('dialog', { className: 'rg-share-dialog', 'aria-labelledby': 'rg-share-title' },
    el('div', { className: 'rn-between rg-share-head' },
      el('h2', { className: 'rn-h3', id: 'rg-share-title' }, '결과 그림 미리보기'),
      button(icon('close'), () => dialog.close(), 'rn-btn--icon', { 'aria-label': '미리보기 닫기', autofocus: '' })),
    el('label', { className: 'rn-between rg-share-toggle' }, '상대 이름 가리기', hideNames),
    preview, status, save);
  const open = button('결과 그림 저장·공유', () => {
    dialog.showModal();
    refresh();
  }, 'rn-btn--block', { 'aria-haspopup': 'dialog' });

  function clearPreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    png = undefined;
    preview.hidden = true;
    preview.removeAttribute('src');
    save.disabled = true;
  }

  async function refresh() {
    const current = ++revision;
    clearPreview();
    status.textContent = '그림을 만들고 있어요.';
    try {
      runner ??= standingImage(character, look, sample).catch((error) => {
        runner = undefined;
        throw error;
      });
      const image = await runner;
      if (current !== revision || !dialog.open) return;
      const canvas = drawBattleCard(data, { hideNames: hideNames.checked, runner: image });
      const blob = canvas && await pngOf(canvas);
      if (current !== revision || !dialog.open) return;
      if (!blob) throw new Error('PNG unavailable');
      previewUrl = URL.createObjectURL(blob);
      preview.src = previewUrl;
      preview.hidden = false;
      png = blob;
      save.disabled = false;
      status.textContent = '';
    } catch {
      if (current === revision && dialog.open) status.textContent = '그림을 만들지 못했어요. 닫고 다시 열어 주세요.';
    }
  }

  function reset() {
    revision++;
    clearPreview();
  }

  hideNames.addEventListener('change', refresh);
  dialog.addEventListener('close', () => { if (!dialog.open) reset(); });
  return { open, dialog, dispose() { if (dialog.open) dialog.close(); reset(); } };
}
