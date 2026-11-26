// 상점 미리보기: 견본 길(또는 내 마지막 기록)에 틀·테마를 씌운 작은 인증 그림 한 장. 지도 조각은 받지 않고 격자 바탕에 그린다.
import { prepareRoute } from './geo.js';
import { parseRouteFile } from './gpx.js';
import { renderStill, shareRoute } from './card.js';
import { themeName } from './skins.js';

const samplesUrl = new URL('../samples/', import.meta.url);
let samplePrepared;

async function loadSample() {
  if (samplePrepared) return samplePrepared;
  const index = await (await fetch(new URL('index.json', samplesUrl))).json();
  const sample = index[0];
  const parsed = parseRouteFile(sample.file, await (await fetch(new URL(sample.file, samplesUrl))).text());
  if (!parsed.ok) throw new Error('견본 길을 읽지 못했어요');
  samplePrepared = { prepared: prepareRoute(parsed.points), sample };
  return samplePrepared;
}

/** 내 기록 가운데 경로가 있는 가장 최근 것(없으면 null) */
export function lastRunWithRoute(runs) {
  return [...(runs ?? [])].filter(run => Array.isArray(run.route) && run.route.length >= 2 && run.source !== 'manual')
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0] ?? null;
}

/**
 * canvas에 미리보기를 그린다. character를 주면 그 러너를 도착 장면에 크게 그린다(입어 보기의 인증 카드 미리 보기). skin = { frame, theme }(상점 아이템 id 또는 'none'/'default'), run이 있으면 그 기록의 길을 쓴다.
 * 인증을 만드는 화면과 같은 renderStill을 쓰므로 만든 그림에 실제로 들어가는 모습과 같다.
 */
export async function drawSkinPreview(canvas, { skin = {}, run = null, character = null } = {}) {   // character: { img, stand } 캔버스(입어 보기, 2026-11-26)
  const ctx = canvas.getContext('2d');
  let prepared;
  let isSampleRoute = false;
  let fake;
  if (run) {
    prepared = prepareRoute(run.route);
    fake = { id: 'preview-' + run.id, distanceM: run.distanceM || prepared.totalM, durationSec: run.durationSec || prepared.durationSec, startedAt: run.startedAt };
  } else {
    const loaded = await loadSample();
    prepared = loaded.prepared;
    isSampleRoute = true;
    fake = { id: 'preview-sample', distanceM: prepared.totalM, durationSec: prepared.durationSec || 1800, startedAt: new Date().toISOString() };
  }
  const route = shareRoute(fake, prepared, { hideEndsM: run ? 200 : 0 });
  renderStill(ctx, {
    run: fake, route, scene: null, map: null, theme: themeName(skin.theme), frame: skin.frame ?? 'none',
    nickname: '', growth: null, runnerType: null, isSampleRoute,
    size: [canvas.width, canvas.height], character,
    options: { showPlace: false, reducedMotion: true },
  });
}
