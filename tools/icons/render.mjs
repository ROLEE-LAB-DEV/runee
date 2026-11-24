// 아이콘 후보 비교 그림과 실제 아이콘 파일을 헤드리스 크롬으로 그린다(점검 도구 tools/smoke/browser.mjs를 그대로 쓴다).
//   node tools/icons/render.mjs compare          → art/아이콘/2026-11-22/ 에 후보 SVG·한 장 비교·폰 홈 화면 흉내
//   node tools/icons/render.mjs apply <A|B|C|D>  → 안드로이드·iOS·웹 아이콘 파일을 그 후보로 바꾼다
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser } from '../smoke/browser.mjs';
import { CANDIDATES, fullSvg, foregroundSvg, roundSvg, legacySvg } from './candidates.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const outDir = join(repo, 'art', '아이콘', '2026-11-22');
const [mode = 'compare', pick] = process.argv.slice(2);

const uri = svg => 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
const FAKE = [ // 다른 앱 자리(실제 앱 로고가 아닌 색 네모와 글자)
  ['#3b82f6', '메'], ['#22c55e', '☎'], ['#f59e0b', '☀'], ['#ef4444', '▶'], ['#8b5cf6', '♪'], ['#0ea5e9', '✉'],
  ['#64748b', '⚙'], ['#14b8a6', '⌂'], ['#ec4899', '◉'], ['#a3a3a3', '✎'], ['#f97316', '◆'], ['#10b981', '$'],
];
const LABELS = ['메시지', '전화', '날씨', '동영상', '음악', '메일', '설정', '집', '카메라', '메모', '쇼핑', '은행'];

function phone(c, dark) {
  const cells = [];
  for (let i = 0; i < 12; i++) {
    if (i === 5) cells.push(`<div class="cell"><img src="${uri(legacySvg(c, 120))}"><span>runee</span></div>`);
    else {
      const [color, glyph] = FAKE[i % FAKE.length];
      cells.push(`<div class="cell"><b style="background:${color}">${glyph}</b><span>${LABELS[i % LABELS.length]}</span></div>`);
    }
  }
  return `<div class="phone ${dark ? 'dark' : 'light'}"><div class="grid">${cells.join('')}</div></div>`;
}

async function shot(page, html, width, height, file, transparent = false) {
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await page.send('Emulation.setDefaultBackgroundColorOverride', transparent ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
  await page.send('Page.navigate', { url: 'data:text/html;base64,' + Buffer.from(`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}img{display:block}</style>${html}`).toString('base64') });
  await page.eval(`new Promise(r => { const go = () => Promise.all([...document.images].map(i => i.decode().catch(() => {}))).then(() => setTimeout(r, 80)); document.readyState === 'complete' ? go() : addEventListener('load', go); })`);
  const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(file, Buffer.from(data, 'base64'));
}

const CSS = `<style>
body{font-family:"Noto Sans KR","Malgun Gothic",sans-serif;background:#d9d9de;padding:16px}
.row{display:flex;gap:16px;margin-bottom:18px;align-items:flex-start}
.card{width:300px}
.card h2{margin:0 0 6px;font-size:18px}.card p{margin:0 0 8px;font-size:12px;color:#333;height:34px}
.phone{width:300px;height:330px;border-radius:26px;padding:26px 14px;box-sizing:border-box;margin-bottom:10px}
.light{background:linear-gradient(160deg,#e9eef7,#cfd8e8 60%,#f4e7dc)}
.dark{background:linear-gradient(160deg,#10131a,#1d2433 60%,#0a0b0f)}
.grid{display:grid;grid-template-columns:repeat(4,1fr);row-gap:18px}
.cell{display:flex;flex-direction:column;align-items:center;gap:5px}
.cell img,.cell b{width:54px;height:54px;border-radius:15px}
.cell b{display:grid;place-items:center;color:#fff;font-size:22px;font-weight:700}
.cell span{font-size:11px}.light span{color:#1a1a1a}.dark span{color:#eee}
.big{display:flex;gap:12px;align-items:center;margin-bottom:10px}.big img{width:120px;height:120px}
</style>`;

await withBrowser(repo, 800, 800, new AbortController().signal, async page => {
  await page.send('Page.enable');
  if (mode === 'compare') {
    await mkdir(outDir, { recursive: true });
    for (const c of CANDIDATES) await writeFile(join(outDir, `후보-${c.id}.svg`), fullSvg(c, { round: 0 }), 'utf8');
    const cols = CANDIDATES.map(c => `<div class="card"><h2>${c.id} · ${c.name}</h2><p>${c.note}</p>
      <div class="big"><img src="${uri(legacySvg(c, 240))}"><img src="${uri(roundSvg(c, 240))}" style="width:90px;height:90px"></div>
      ${phone(c, false)}${phone(c, true)}</div>`).join('');
    await shot(page, CSS + `<div class="row">${cols}</div>`, 16 * 2 + 300 * 4 + 16 * 3, 960, join(outDir, '후보-비교.png'));
    console.log('비교 그림:', join(outDir, '후보-비교.png'));
    return;
  }
  const c = CANDIDATES.find(x => x.id === pick);
  if (!c) throw new Error('후보 이름(A~D)을 주세요');
  const res = join(repo, 'mobile', 'android', 'app', 'src', 'main', 'res');
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    const legacy = Math.round(48 * k), fg = Math.round(108 * k);
    await shot(page, `<img src="${uri(legacySvg(c, legacy))}">`, legacy, legacy, join(res, `mipmap-${d}`, 'ic_launcher.png'), true);
    await shot(page, `<img src="${uri(roundSvg(c, legacy))}">`, legacy, legacy, join(res, `mipmap-${d}`, 'ic_launcher_round.png'), true);
    await shot(page, `<img src="${uri(foregroundSvg(c, fg))}">`, fg, fg, join(res, `mipmap-${d}`, 'ic_launcher_foreground.png'), true);
  }
  // iOS 1024(투명 없음, 모서리는 iOS가 깎는다)
  await shot(page, `<img src="${uri(fullSvg(c, { size: 1024 }))}">`, 1024, 1024, join(repo, 'mobile', 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-512@2x.png'));
  // 웹: 홈 화면에 추가했을 때(512·180), 시작 화면용 전경
  await shot(page, `<img src="${uri(fullSvg(c, { size: 512 }))}">`, 512, 512, join(repo, 'app', 'assets', 'ui', 'app-icon-512.png'));
  await shot(page, `<img src="${uri(fullSvg(c, { size: 180 }))}">`, 180, 180, join(repo, 'app', 'assets', 'ui', 'app-icon-180.png'));
  await shot(page, `<img src="${uri(foregroundSvg(c, 432))}">`, 432, 432, join(repo, 'tmp', 'theme', 'splash-fg.png'), true);
  await writeFile(join(repo, 'app', 'assets', 'ui', 'app-icon.svg'), fullSvg(c, { round: 0.22, size: 120 }), 'utf8');
  console.log('적용:', c.id, c.name, '배경', c.bg);
});
