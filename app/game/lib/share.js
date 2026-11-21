import { shareFiles as nativeShareFiles } from '../../core/native.js';
import { dayOf } from './data.js';
import { button, el, fallbackPicture, formatTime, icon, runnerName } from './ui.js';
import { competition as copy } from '../../copy/competition.js';
import { medalSource } from './medal-moment.js';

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

function drawRunner(g, runner, x, foot, maxWidth, maxHeight) {
  const width = runner?.naturalWidth ?? runner?.width;
  const height = runner?.naturalHeight ?? runner?.height;
  if (!width || !height) return;
  const scale = Math.min(maxWidth / width, maxHeight / height);
  const top = foot - height * scale;
  g.drawImage(runner, x - width * scale / 2, top, width * scale, height * scale);
  return { top, height: height * scale };
}

export function podiumPlaces(places) {
  return [2, 1, 3].map(rank => places.find(place => place.rank === rank)).filter(Boolean);
}

export function drawBattleCard(data, { hideNames = true, runners = new Map(), medal } = {}) {
  const canvas = globalThis.document?.createElement('canvas');
  if (!canvas) return null;
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext('2d');
  if (!g) return null;

  const { course, places, me, at, official } = data;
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

  box(g, 80, 168, 920, 842, 44, '#3b3265');
  box(g, 310, 240, 460, 460, 230, '#504178');
  write(g, copy.podium, 540, 231, 34, soft, { align: 'center' });
  const bottom = me.rank <= 3 ? 947 : 776;
  for (const place of podiumPlaces(places)) {
    const mine = place.id === me.id;
    const x = { 1: 540, 2: 244, 3: 836 }[place.rank];
    const top = bottom - { 1: 230, 2: 187, 3: 155 }[place.rank];
    const maxHeight = mine ? 440 : me.rank <= 3 ? 370 : 300;
    const color = mine ? dark : white;
    const name = mine ? place.name + ' (나)' : hideNames ? opponentLabel : runnerName(place.name);
    box(g, x - 145, top, 290, bottom - top, 18, mine ? peach : '#332b55');
    const figure = drawRunner(g, runners.get(place.id), x, top + 8, 280, maxHeight);
    if (mine && medal && figure) g.drawImage(medal, x - 32, figure.top + figure.height * .36, 64, 64);
    write(g, `${place.rank}위`, x, top + 62, 47, color, { weight: 900, align: 'center' });
    write(g, name, x, top + 100, 31, color, { align: 'center', width: 250 });
    write(g, formatTime(place.timeSec, true), x, top + 137, 28, color, { align: 'center' });
  }
  if (me.rank > 3) {
    box(g, 110, 800, 860, 390, 30, '#332b55');
    const figure = drawRunner(g, runners.get(me.id), 705, 1176, 390, 360);
    if (medal && figure) g.drawImage(medal, 673, figure.top + figure.height * .36, 64, 64);
    write(g, me.name, 152, 900, 34, soft, { width: 370 });
  }
  const labelY = me.rank <= 3 ? 1085 : 974;
  write(g, copy.personalFinish, 152, labelY, 34, soft);
  write(g, `${me.rank}위 · ${formatTime(me.timeSec, true)}`, 152, labelY + 72, 54, white, { weight: 800 });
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
    // 폰 앱(감싸기) 안이면 시스템 공유 창으로 보낸다
    const viaApp = await nativeShareFiles(files, { title: 'runee 대결 결과' });
    if (viaApp) return '';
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

export function resultShare(character, data, looks, wornMedal) {
  const { course, me, at } = data;
  const filename = `runee-battle-${dayOf(at).replaceAll('-', '')}-${course.id}-${me.rank}.png`;
  let art;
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
      art ??= loadArt().catch((error) => {
        art = undefined;
        throw error;
      });
      const { runners, medal } = await art;
      if (current !== revision || !dialog.open) return;
      const canvas = drawBattleCard(data, { hideNames: hideNames.checked, runners, medal });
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

  async function loadArt() {
    const runners = new Map();
    const ids = new Set([...podiumPlaces(data.places).map(place => place.id), me.id]);
    let medal;
    await Promise.all([
      ...Array.from(ids, async id => {
        const { look, sample } = looks.get(id);
        runners.set(id, await standingImage(character, look, sample));
      }),
      (async () => {
        const src = wornMedal && medalSource(character, wornMedal);
        if (!src) return;
        const image = new Image();
        image.src = src;
        try { await image.decode(); medal = image; } catch { /* 선수 그림은 계속 저장한다 */ }
      })(),
    ]);
    return { runners, medal };
  }

  function reset() {
    revision++;
    clearPreview();
  }

  hideNames.addEventListener('change', refresh);
  dialog.addEventListener('close', () => { if (!dialog.open) reset(); });
  return { open, dialog, dispose() { if (dialog.open) dialog.close(); reset(); } };
}
