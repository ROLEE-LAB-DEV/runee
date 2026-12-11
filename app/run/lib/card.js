import { CERT_EXPORT } from '../../copy/run-8.js';
import { cardCopy as K } from '../../copy/card.js';
import { recordDay } from '../../core/kst.js';
import { drawScene, fitView, pointAt, project } from "./mapdraw.js";
import { getMapStyle } from "./mapstyle.js";
import { playbackDistance, segmentAt, visibleRoute } from "./geo.js";

import { cardLayout } from './card-layout.js';
import { sceneIsVisible } from './scenes.js';
import { timeOfDay } from './share-details.js';
import { shortenRunnerType } from './runner-type.js';
import { drawFrameSkin, frameSafe } from './skins.js';

export function shareRoute(run, prepared, options) {
  return visibleRoute(prepared, { ...options, seed: run.id });
}

// 지도 출처는 지도마다 다르다(2026-11-29): 앱에 넣은 묶음은 "© OpenMapTiles © OpenStreetMap contributors",
// 예전에 받아 둔 지도는 "© OpenStreetMap contributors". 지도에 적힌 것이 없으면 이것을 쓴다.
export const CREDIT = "© OpenStreetMap contributors";
export const creditOf = map => (typeof map?.attribution === "string" && map.attribution.trim()) || CREDIT;
const FONT = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const INTRO_END = 0.08;
const RUN_END = 0.73;
const FINISH_END = 0.79;
const STEPS = 12.8;   // 영상 전체(8초) 동안의 걸음 주기 수
const EMPTY_VIEW = { lat: 0, lon: 0, mpp: 5 };
const views = new WeakMap();

// 인증 그림의 두 결(2026-11-22 화면 스타일). spec.style = 'sport' | 'cozy'(없으면 포근: 지금까지의 남색 결)
// ink는 위·아래 어둡게 덮는 색, inkRgb는 그 색의 투명 띠, panel은 작은 표(견본 길·지도 출처) 바탕.
export const CARD_STYLES = {
  cozy: { bg: "#20233f", ink: "#1b1d2e", inkRgb: "27,29,46", text: "#fff", sub: "#deddee", accent: "#ffb08f", panel: "rgba(27,29,46,.86)", italic: false, radius: 1 },
  sport: { bg: "#111316", ink: "#0c0e11", inkRgb: "12,14,17", text: "#fff", sub: "#c3c8d1", accent: "#ff6a1a", panel: "rgba(12,14,17,.86)", italic: true, radius: .35 },
};
/** 인증 그림 기본 지도 테마: 스포츠는 흑연 지도, 포근은 지금의 남색 지도 */
export const defaultMapTheme = style => (style === "sport" ? "sport" : "game");
let night = CARD_STYLES.cozy;   // renderCard가 그릴 때마다 spec.style로 바꾼다

/** 그림에 보이는 숫자: 기본은 거리·시간, 페이스와 "이번 주 n번째"는 이용자가 켠다 */
export const DEFAULT_NUMBERS = { distance: true, time: true, pace: false, week: false };
export const numbersOf = spec => ({ ...DEFAULT_NUMBERS, ...(spec?.numbers ?? {}) });

const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => value * value * (3 - 2 * value);
const pad = value => String(value).padStart(2, "0");
const kmText = meters => (meters / 1000).toFixed(2);

function durationText(seconds) {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const rest = pad(Math.floor(total / 60) % 60) + ":" + pad(total % 60);
  return hours ? hours + ":" + rest : rest;
}

function paceText(seconds) {
  if (!(seconds > 0) || !Number.isFinite(seconds)) return "—";
  const total = Math.round(seconds);
  return Math.floor(total / 60) + "'" + pad(total % 60) + '"';
}

function text(ctx, value, x, y, size, color, { align = "left", weight = 800, maxWidth, italic = false } = {}) {
  ctx.font = (italic && night.italic ? "italic " : "") + weight + " " + size + "px " + FONT;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  if (maxWidth === undefined) ctx.fillText(value, x, y);
  else ctx.fillText(value, x, y, maxWidth);
}

function textWidth(ctx, value, size, weight = 900, italic = false) {
  ctx.font = (italic && night.italic ? "italic " : "") + weight + " " + size + "px " + FONT;
  return ctx.measureText(value).width;
}

function panel(ctx, x, y, w, h, radius, fill, stroke) {
  if (w <= 0 || h <= 0) return;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(radius * night.radius, w / 2, h / 2));
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function shade(ctx, { width, height }, [, mapY, , mapHeight]) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  const at = fraction => clamp((mapY + mapHeight * fraction) / height);
  gradient.addColorStop(at(0), night.ink);
  gradient.addColorStop(at(.17), `rgba(${night.inkRgb},0)`);
  gradient.addColorStop(at(.76), `rgba(${night.inkRgb},0)`);
  gradient.addColorStop(at(1), night.ink);
  ctx.fillStyle = gradient;
  // 가운데(.17~.76)는 완전히 투명하므로 위·아래 띠만 칠한다(그림은 같고, 전체 면을 칠하는 시간이 줄어 GIF·영상 만들기가 빨라진다)
  const top = Math.ceil(at(.17) * height), bottom = Math.floor(at(.76) * height);
  ctx.fillRect(0, 0, width, Math.min(height, top));
  if (bottom < height) ctx.fillRect(0, Math.max(bottom, top), width, height - Math.max(bottom, top));
}

function header(ctx, spec, layout, showPlace) {
  const { run = {}, nickname } = spec;
  const { width, inset, logo, dateY, destination } = layout;
  const wordmark = "runee";
  const wordmarkWidth = textWidth(ctx, wordmark, 64);
  text(ctx, wordmark, logo.x - (logo.align === "right" ? 16 : 0), logo.y, 64, night.text, { align: logo.align, weight: 900 });
  ctx.beginPath();
  ctx.arc(logo.align === "right" ? logo.x - 5 : logo.x + wordmarkWidth + 10, logo.y - 5, 7, 0, Math.PI * 2);
  ctx.fillStyle = night.accent;
  ctx.fill();

  const date = recordDay(run)?.replaceAll("-", ".");
  if (dateY && date) {
    text(ctx, date, inset, dateY, 42, night.text);
    const period = timeOfDay(run.startedAt, undefined, run.utcOffsetMinutes);
    if (period) text(ctx, period, inset + textWidth(ctx, date, 42, 800) + 18, dateY, 27, night.sub, { weight: 600 });
  }
  // 가져온 GPX의 제목(파일 이름·앱이 붙인 이름)에는 집 주소 등이 들어 있을 수 있어 그림에 넣지 않는다(남은 문제 ②).
  // 공유되는 글은 사용자가 이 화면에서 직접 쓴 문구(nickname)뿐이다.
  const title = run.source === "gpx" ? null : run.title;
  const place = [...new Set([title, run.place].filter(Boolean))].join(" · ");
  const subtitle = [showPlace && place, nickname].filter(Boolean).join(" · ");
  const medal = spec.medalMark;
  const medalSize = 66;
  const medalWidth = medal?.naturalWidth ? medalSize + 12 : 0;
  const square = destination === "square";
  if (medalWidth) {
    const x = square ? width - inset - medalSize : logo.align === "right" ? logo.x - wordmarkWidth - medalSize - 14 : logo.x + wordmarkWidth + 14;
    ctx.drawImage(medal, x, logo.y - 46, medalSize, medalSize);
  }
  if (subtitle) {
    const story = destination === "story";
    text(ctx, subtitle, square ? width - inset - medalWidth : inset, square ? logo.y : story ? layout.noteY : dateY + 46, story ? 30 : 32, night.sub, {
      align: square ? "right" : "left", maxWidth: square ? width - inset * 2 - wordmarkWidth - 42 - medalWidth : story ? width - 2 * inset - 380 : width - 2 * inset, weight: 600,
    });
  }
}

function fittedView(points, width, height) {
  if (points.length === 0) return EMPTY_VIEW;
  const cached = views.get(points);
  if (cached?.width === width && cached.height === height) return cached.view;
  // The symmetric margin leaves room above the route for the runner.
  const view = fitView(points, width, height, Math.min(160, width * 0.22, height * 0.22));
  views.set(points, { width, height, view });
  return view;
}

function paintTrail(ctx, route, view, w, h, progressM, color) {
  if (progressM === null) return;
  const segment = segmentAt(route, progressM);
  if (!segment || segment.length < 2) return;
  ctx.save();
  for (let i = 8; i >= 1; i--) {
    const distance = progressM - (8 + i * 7) * view.mpp;
    if (distance < segment[0].d) continue;
    const point = pointAt(route, distance);
    if (!point) continue;
    const { x, y } = project(view, w, h, point.lat, point.lon);
    if (x < 14 || x > w - 14 || y < 14 || y > h - 14) continue;
    ctx.globalAlpha = (9 - i) * 0.045;
    ctx.beginPath();
    ctx.arc(x, y, 2 + (9 - i) * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

// ---- 배경 한 번만 그리기 + 길을 따라가는 카메라 (인증 품질 2차, 2026-11-19) ----
// 배경(땅·지도·지명)은 전체 길이 보이는 화면을 BG_SCALE배 크게 한 번 그려 두고, 매 장면은 그 그림의 한 부분을 잘라 깐다.
// 그 위에 길·km 점·러너만 새로 그린다. 영상·GIF 만들기와 미리보기 재생이 빨라진다(남은 문제 ④).
const BG_MAX_PX = 2400;
// GIF처럼 장면마다 그림을 읽어 가는 일을 할 때만 배경 원본을 CPU 쪽 캔버스에 둔다(읽어 가는 시간이 절반으로 줄지만, 그림 한 장 만들기는 오히려 느려진다)
let cpuLayers = false;
export function useCpuLayers(on) { cpuLayers = Boolean(on); }
const bgCache = new WeakMap();   // route.pts → { key, layers: Map(mapOrNull → canvas), K, full }
const uiOf = (w, h) => Math.max(0.42, Math.min(1.5, Math.min(w, h) / 960));

function bgCanvas(width, height) {
  if (typeof document === "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  return canvas;
}

function backgroundLayer(spec, route, w, h, full, map, showPlace, K) {
  const key = [w, h, spec.theme ?? "game", showPlace ? 1 : 0, K, cpuLayers ? "cpu" : "", getMapStyle()].join("|");
  let entry = bgCache.get(route.pts);
  if (!entry || entry.key !== key) { entry = { key, layers: new Map() }; bgCache.set(route.pts, entry); }
  const id = map ?? "none";
  if (!entry.layers.has(id)) {
    const W = Math.round(w * K), H = Math.round(h * K);
    const canvas = bgCanvas(W, H);
    const c = canvas.getContext("2d", cpuLayers ? { willReadFrequently: true } : undefined);
    drawScene(c, {
      w: W, h: H, view: { ...full, mpp: full.mpp / K }, map, theme: spec.theme ?? "game", route: null,
      options: { ui: uiOf(w, h) * K, km: false, compass: false, scaleBar: false, credit: false, frame: false, grid: true, names: showPlace },
    });
    entry.layers.set(id, canvas);
  }
  return entry.layers.get(id);
}

// 카메라: 출발 뒤 러너 쪽으로 다가가 따라가고, 완주 전에 다시 길 전체로 물러난다. 사진(still)·움직임 줄이기에서는 전체 길.
function cameraView(full, route, runnerDistanceM, w, zoom) {
  if (!(zoom > 0)) return full;
  const target = Math.max(full.mpp * 0.42, 520 / w);   // 화면 너비에 약 520m 이상은 보이게
  if (target >= full.mpp) return full;
  const p = pointAt(route, runnerDistanceM);
  if (!p) return full;
  const z = zoom * zoom * (3 - 2 * zoom);
  return { ...full, lat: full.lat + (p.lat - full.lat) * z, lon: full.lon + (p.lon - full.lon) * z, mpp: full.mpp + (target - full.mpp) * z };
}

function paintMap(ctx, spec, route, mapBox, progressM, runnerDistanceM, character, showPlace, moving, zoom = 0) {
  const [x, y, w, h] = mapBox;
  const full = fittedView(route.pts, w, h);
  const view = cameraView(full, route, runnerDistanceM, w, zoom);
  const map = route.pts.length ? spec.map ?? null : null;
  const mapOpacity = spec.options?.mapOpacity ?? 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  const canCache = typeof document !== "undefined" || typeof OffscreenCanvas !== "undefined";
  const cached = canCache && !full.gridOnly && route.pts.length > 0;
  if (cached) {
    const K = Math.max(1, Math.min(full.mpp / Math.max(full.mpp * 0.42, 520 / w), BG_MAX_PX / Math.max(w, h)));
    const hiView = { ...full, mpp: full.mpp / K };
    const W = Math.round(w * K), H = Math.round(h * K);
    const c = project(hiView, W, H, view.lat, view.lon);
    const sw = w * view.mpp / hiView.mpp, sh = h * view.mpp / hiView.mpp;
    const put = layer => ctx.drawImage(layer, c.x - sw / 2, c.y - sh / 2, sw, sh, 0, 0, w, h);
    ctx.fillStyle = night.bg; ctx.fillRect(0, 0, w, h);
    if (!map || mapOpacity < 1) put(backgroundLayer(spec, route, w, h, full, null, showPlace, K));
    if (map && mapOpacity > 0) {
      ctx.save(); ctx.globalAlpha *= mapOpacity;
      put(backgroundLayer(spec, route, w, h, full, map, showPlace, K));
      ctx.restore();
    }
  }
  drawScene(ctx, {
    w, h, view, map, theme: spec.theme ?? "game", route, progressM, runnerDistanceM, character,
    options: {
      km: true, compass: false, scaleBar: false, credit: false, frame: false, grid: true,
      background: cached ? "skip" : undefined,
      names: showPlace, showKmNumbers: moving && spec.options?.showKmNumbers !== false, mapOpacity,
    },
  });
  if (moving) paintTrail(ctx, route, view, w, h, progressM, night.accent);
  ctx.restore();
}

function routeTime(points, distance) {
  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle].d <= distance) low = middle;
    else high = middle;
  }
  const a = points[low];
  const b = points[high];
  if (!Number.isFinite(a?.t) || !Number.isFinite(b?.t)) return null;
  if (b.d === a.d) return a.t;
  return a.t + (b.t - a.t) * clamp((distance - a.d) / (b.d - a.d));
}

function playbackStats(run, points, segment, progressM, progress) {
  const distance = Math.max(0, run.distanceM || 0);
  const duration = Math.max(0, run.durationSec || 0);
  const average = run.avgPaceSecPerKm ?? (distance > 0 ? duration * 1000 / distance : 0);
  if (progress === 0 || progress === 1) {
    return { distance: distance * progress, duration: duration * progress, pace: progress ? average : 0 };
  }

  const start = points[0];
  const end = points.at(-1);
  const timeSpan = end?.t - start?.t;
  let elapsed = progress;
  let pace = average;
  if (Number.isFinite(start?.t) && Number.isFinite(end?.t) && timeSpan > 0 && end.d > start.d) {
    const at = routeTime(segment, progressM);
    if (at !== null) elapsed = clamp((at - start.t) / timeSpan);
    const left = Math.max(segment[0].d, progressM - 150);
    const right = Math.min(segment.at(-1).d, progressM + 150);
    const before = routeTime(segment, left);
    const after = routeTime(segment, right);
    if (right - left >= 50 && before !== null && after > before) {
      pace = (after - before) * 1000 / (right - left);
    }
  }
  return { distance: distance * progress, duration: duration * elapsed, pace };
}

function distanceNumber(ctx, distance, x, y, size, unitSize, maxWidth) {
  const number = kmText(distance);
  const unitWidth = textWidth(ctx, "km", unitSize);
  const available = maxWidth - unitWidth - 14;
  const naturalWidth = textWidth(ctx, number, size, 900, true);
  const numberWidth = Math.min(available, naturalWidth);
  text(ctx, number, x, y, size * numberWidth / naturalWidth, night.text, { weight: 900, italic: true });
  text(ctx, "km", x + numberWidth + 14, y, unitSize, night.accent, { weight: 900 });
}

function hideNote(route) {
  if (route?.hideAll || route?.allHidden) return "달린 길 전체 가림";
  const ends = [route?.startHidden && "출발", route?.endHidden && "도착"].filter(Boolean);
  if (ends.length) return ends.join("·") + " 가림";
  return route?.hiddenM > 0 ? "길 일부 가림" : "";
}

function record(ctx, stats, growth, runnerType, layout, moving, numbers = DEFAULT_NUMBERS, weekNth = null) {
  const { inset, width, destination, distanceY, distanceSize, unitSize, metricsY, growthY, runnerTypeY } = layout;
  if (numbers.distance) distanceNumber(ctx, stats.distance, inset, distanceY, distanceSize, unitSize, width - 2 * inset);
  const story = destination === "story";
  const metrics = [];
  if (numbers.time) metrics.push(["시간", durationText(stats.duration)]);
  if (numbers.pace) metrics.push([moving ? "지금 페이스" : "평균 페이스", stats.pace > 0 ? paceText(stats.pace) + " /km" : "—"]);
  if (numbers.week && weekNth > 0) metrics.push([K.week, K.weekValue(weekNth)]);
  // 성장 결과가 있을 때만("성장 반영 전" 같은 앱 안 상태 글씨는 공유 그림에 넣지 않는다)
  if (!story && growth?.value) metrics.push([K.grewMetric, growth.value]);
  for (const [i, [label, value]] of metrics.entries()) {
    const x = inset + i * (story ? 315 : 300);
    text(ctx, label, x, metricsY - 48, 34, night.sub, { maxWidth: 260 });
    if (value) text(ctx, value, x, metricsY, 49, !story && growth?.value && value === growth.value ? night.accent : night.text, { maxWidth: 265, italic: true });
  }
  if (runnerType) text(ctx, runnerType, inset, runnerTypeY, 28, night.sub, { weight: 600, maxWidth: width - 2 * inset });
  if (story && growth?.value) {
    panel(ctx, inset, growthY - 60, width - inset * 2, 88, 29, "rgba(255,255,255,.09)", "rgba(255,255,255,.14)");
    text(ctx, growth.label, inset + 26, growthY, 41, night.text, { maxWidth: 700 });
    if (growth.value) text(ctx, growth.value, width - inset - 26, growthY, 46, night.accent, { align: "right" });
  }
}

function popText(ctx, value, [x, y, w, h]) {
  const cx = x + w / 2;
  const cy = y + h * .48;
  ctx.font = "900 108px " + FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineWidth = 12;
  ctx.lineJoin = "round";
  ctx.strokeStyle = night.ink;
  ctx.strokeText(value, cx, cy);
  ctx.fillStyle = night.accent;
  ctx.fillText(value, cx, cy);
}

// 영상 마지막 장면: 지도 위를 어둡게 덮고 내 러너(서 있는 모습) + "오늘의 러너" + 외형 단계 이름. 비교·순위·링크 없음.
function finale(ctx, spec, layout, [x, y, w, h], k, persistent = false) {
  const e = persistent ? 1 : k * k * (3 - 2 * k);
  ctx.save();
  ctx.globalAlpha = 0.72 * e;
  ctx.fillStyle = night.bg;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = e;
  const img = spec.character?.stand ?? spec.character?.img;
  const iw = img?.naturalWidth ?? img?.width, ih = img?.naturalHeight ?? img?.height;
  const label = spec.stageName ? "오늘의 러너: " + spec.stageName : "오늘의 러너";
  const textY = y + h * 0.86;
  if (iw > 0 && ih > 0) {
    const petEnd = spec.character?.petEnd;
    const pet = (k < 0.45 ? petEnd?.sit : k < 0.7 ? petEnd?.rise ?? petEnd?.greet : petEnd?.greet) ?? petEnd?.stand;
    const petWidth = pet?.naturalWidth ?? pet?.width;
    const petHeight = pet?.naturalHeight ?? pet?.height;
    const petScale = petWidth > 0 && petHeight > 0 ? (petEnd.scale ?? 0.52) : 0;
    const petAspect = petScale ? petWidth / petHeight : 0;
    const H = Math.min(h * 0.68, 620, (w - 2 * layout.inset) / (iw / ih + petScale * petAspect));
    const W = H * iw / ih, ph = H * petScale, pw = ph * petAspect;
    const left = x + (w - W - pw) / 2, ground = textY - 60 + (1 - e) * 30;
    ctx.drawImage(img, left, ground - H, W, H);
    if (petScale) ctx.drawImage(pet, left + W, ground - ph, pw, ph);
  }
  const size = 52;
  const tw = textWidth(ctx, label, size, 900);
  const fit = Math.min(1, (w - 2 * layout.inset) / (tw + 60));
  panel(ctx, x + (w - (tw + 60) * fit) / 2, textY - size * fit - 8, (tw + 60) * fit, (size + 36) * fit, 24 * fit, "rgba(255,255,255,.12)", "rgba(255,255,255,.2)");
  text(ctx, label, x + w / 2, textY + 8 * fit, size * fit, night.text, { align: "center", weight: 900 });
  ctx.restore();
}

// 스토리의 아래 작은 글씨 한 줄: 날짜·시간대·가림 안내를 이어 쓴다(위 250px·아래 300px 비움). 장면 이름은 같은 줄 오른쪽(sceneY).
function infoRow(ctx, spec, layout, note) {
  const run = spec.run ?? {};
  const date = recordDay(run)?.replaceAll("-", ".");
  let x = layout.inset;
  const y = layout.infoY;
  if (date) {
    text(ctx, date, x, y, 30, night.text);
    x += textWidth(ctx, date, 30, 800) + 16;
    const period = timeOfDay(run.startedAt, undefined, run.utcOffsetMinutes);
    if (period) { text(ctx, period, x, y, 24, night.sub, { weight: 600 }); x += textWidth(ctx, period, 24, 600) + 16; }
  }
  if (note) text(ctx, note, x, y, 22, night.sub, { weight: 600 });
}

// 모든 공유 그림 구석의 작은 표시. 끌 수 없고, 유료로 끄는 길도 없다(research/53 방안 6).
function brandMark(ctx, layout) {
  const story = layout.destination === "story";
  text(ctx, K.brand, story ? layout.width - layout.inset : layout.width / 2, layout.brandY, 26, night.sub, { align: story ? "right" : "center", weight: 700 });
}

/**
 * 같은 값이면 renderCard가 똑같은 그림을 그리는 시점의 이름. GIF 만들 때 같은 그림을 다시 그리지 않으려고 쓴다.
 * 길이 있는 장면에서 출발 전(INTRO_END 전), "완주!" 구간, 마지막 장면이 다 나온 뒤가 가만히 있는 구간이다. 그 밖은 시점마다 다르다고 본다.
 */
export function frameKey(spec, t) {
  const time = clamp(t);
  if (spec.still || !(spec.route?.pts?.length)) return "t" + time;
  if (time < INTRO_END) return "intro";
  if (time >= RUN_END && time < FINISH_END) return "done";
  if (time >= FINISH_END + 0.08) return "end";
  return "t" + time;
}

export function renderCard(ctx, spec, t) {
  night = CARD_STYLES[spec.style] ?? CARD_STYLES.cozy;
  const runnerType = shortenRunnerType(spec.runnerType);
  const layout = cardLayout(spec.size, Boolean(runnerType));
  const { width, height, stillRunner } = layout;
  const scale = (spec.size?.[0] ?? width) / width;
  const { mapBox = layout.mapBox, hideNote: showNote = true, showPlace = false } = spec.options ?? {};
  const hidden = spec.route?.hideAll || spec.route?.allHidden;
  const route = hidden ? { ...spec.route, pts: [], segments: [] } : spec.route;
  const points = route?.pts ?? [];
  const run = spec.run ?? {};
  const time = clamp(t);
  const running = clamp((time - INTRO_END) / (RUN_END - INTRO_END));
  const progress = running * .75 + smooth(running) * .25;
  const progressM = playbackDistance(route, progress);
  const moving = time >= INTRO_END && time < RUN_END;
  const reducedMotion = spec.options?.reducedMotion;
  const runnerDistance = time === 1 && spec.still
    ? playbackDistance(route, stillRunner) : progressM;
  const bearing = points.length > 1 ? pointAt(route, runnerDistance)?.bearingDeg : null;
  const stats = playbackStats(run, points, segmentAt(route, progressM), progressM, points.length ? progress : 1);
  // 한 장 그림의 기본 장면은 도착 장면(러너를 크게, 펫 마중): 영상의 마지막 장면과 같은 결(research/53 5장 1번). 지도 위 작은 러너는 그리지 않는다.
  const hasCharacter = spec.character?.stand || spec.character?.img;
  const stillArrival = Boolean(spec.still && hasCharacter && points.length);
  const character = points.length && spec.character && !stillArrival ? {
    img: spec.character.img, heightPx: layout.runnerHeight,
    flip: Math.sin((bearing ?? 90) * Math.PI / 180) < -.15,
    bob: moving && !reducedMotion ? (time - INTRO_END) * 30 % 1 : 0,
    // 움직임 컷: 8초 영상에서 초당 약 1.6걸음(컷 13장/초). 움직임 줄이기면 첫 컷
    phase: moving && !reducedMotion ? (time * STEPS) % 1 : 0,
  } : null;

  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = night.bg;
  ctx.fillRect(0, 0, width, height);
  // 그림 틀은 가운데 창이 있다: 카드 내용을 그 창 안에 줄여 넣고 틀을 맨 위에 덮는다(로고·거리·시간·날짜가 틀에 가리지 않게)
  const safe = spec.frame && spec.frame !== "none" ? frameSafe(spec.frame, width, height) : null;
  if (safe) {
    ctx.save();
    const k = Math.min(safe.w / width, safe.h / height);
    ctx.translate(safe.x + (safe.w - width * k) / 2, safe.y + (safe.h - height * k) / 2);
    ctx.scale(k, k);
    ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
  }
  if (points.length || hidden) {
    const animated = !spec.still && !reducedMotion && !hidden;
    const zoom = animated ? Math.min(clamp((time - INTRO_END) / 0.1), clamp((RUN_END - time) / 0.08)) : 0;
    paintMap(ctx, spec, route, mapBox, progress === 1 ? null : progressM, runnerDistance, character, showPlace, moving, zoom);
  }
  shade(ctx, layout, mapBox);
  const ending = !spec.still && time >= FINISH_END;
  if (!points.length || ending || stillArrival) {
    if (hasCharacter) {
      const arrival = !points.length ? (time >= FINISH_END ? 1 : 0.4) : stillArrival ? 1 : clamp((time - FINISH_END) / 0.08);
      finale(ctx, spec, layout, mapBox, arrival, !points.length || stillArrival);
    } else if (!hidden && !points.length) {
      text(ctx, CERT_EXPORT.noRoute, width / 2, height * .38, 42, night.sub, { align: "center" });
    }
  }
  header(ctx, spec, layout, showPlace);
  if (spec.isSampleRoute) {
    const x = width - layout.inset;
    const y = (layout.dateY ?? layout.logo.y) + 100;
    const label = "견본 길";
    const labelWidth = textWidth(ctx, label, 26, 700);
    panel(ctx, x - labelWidth - 14, y - 29, labelWidth + 28, 40, 9, night.panel);
    text(ctx, label, x, y, 26, night.text, { align: "right", weight: 700 });
  }
  if (points.length && time < INTRO_END) popText(ctx, "출발!", mapBox);
  if (points.length && time >= RUN_END && time < FINISH_END) popText(ctx, "완주!", mapBox);
  // 마지막 장면에서는 숫자를 거리·시간·페이스 3개로만 둔다(성장 숫자는 빼고, research/44 7번)
  record(ctx, stats, ending ? null : spec.growth, runnerType, layout, moving, numbersOf(spec), spec.weekNth);
  const note = showNote ? hideNote(route) : "";
  if (layout.infoY) infoRow(ctx, spec, layout, note);
  else if (note) text(ctx, note, layout.inset, Math.min(layout.bottom + 53, height - layout.inset * .55), 22, night.sub, { weight: 600 });
  if (time >= FINISH_END && sceneIsVisible(spec.scene, route)) {
    text(ctx, spec.scene.label, width - layout.inset, layout.sceneY, 25, night.sub, { align: "right", weight: 600 });
  }
  if (spec.map && (spec.options?.mapOpacity ?? 1) > 0 && points.length && !fittedView(points, mapBox[2], mapBox[3]).gridOnly) {
    const [x, y, w, h] = mapBox;
    const creditX = Math.min(x + w - 18, width - layout.inset);
    const creditY = Math.min(y + h + 5, layout.distanceY - layout.distanceSize * .77);
    const credit = creditOf(spec.map);
    const creditW = Math.min(Math.max(282, textWidth(ctx, credit, 18, 500)), Math.max(282, w - 26));
    panel(ctx, creditX - creditW - 8, creditY - 23, creditW + 17, 32, 8, night.panel);
    text(ctx, credit, creditX, creditY, 18, night.text, { align: "right", maxWidth: creditW, weight: 500 });
  }
  brandMark(ctx, layout);
  if (safe) ctx.restore();
  if (spec.frame && spec.frame !== "none") drawFrameSkin(ctx, spec.frame, width, height);
  ctx.restore();
}

export function renderStill(ctx, spec) {
  return renderCard(ctx, { ...spec, still: true }, 1);
}

// ---- 내 러너 스티커: 투명 PNG(캐릭터 + 펫 + 고른 숫자 1~2개 + 작은 표시). 지도·장소·길은 넣지 않는다. ----
export const STICKER_SIZE = [900, 1200];

/** 스티커에 쓰는 숫자 글(최대 2개): 거리, 시간, 이번 주 n번째, 페이스 순서로 켜 둔 것 */
export function stickerNumbers(spec) {
  const n = numbersOf(spec), run = spec.run ?? {};
  const parts = [];
  if (n.distance) parts.push(kmText(Math.max(0, run.distanceM || 0)) + " km");
  if (n.time) parts.push(durationText(run.durationSec || 0));
  if (n.week && spec.weekNth > 0) parts.push(K.weekSticker(spec.weekNth));
  if (n.pace) {
    const pace = run.avgPaceSecPerKm ?? (run.distanceM > 0 ? run.durationSec * 1000 / run.distanceM : 0);
    parts.push(paceText(pace) + " /km");
  }
  return parts.slice(0, 2);
}

function outlined(ctx, value, x, y, size, weight = 900) {
  ctx.font = weight + " " + size + "px " + FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(6, size * .16);
  ctx.strokeStyle = "rgba(12,14,17,.88)";
  ctx.strokeText(value, x, y);
  ctx.fillStyle = "#fff";
  ctx.fillText(value, x, y);
}

export function renderSticker(ctx, spec) {
  night = CARD_STYLES[spec.style] ?? CARD_STYLES.cozy;
  const [W, H] = STICKER_SIZE;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  const img = spec.character?.stand ?? spec.character?.img;
  const iw = img?.naturalWidth ?? img?.width, ih = img?.naturalHeight ?? img?.height;
  const numbers = stickerNumbers(spec);
  const ground = numbers.length ? 880 : 1010;
  if (iw > 0 && ih > 0) {
    const petEnd = spec.character?.petEnd;
    const pet = petEnd?.greet ?? petEnd?.stand ?? petEnd?.sit;
    const pw0 = pet?.naturalWidth ?? pet?.width, ph0 = pet?.naturalHeight ?? pet?.height;
    const petScale = pw0 > 0 && ph0 > 0 ? (petEnd.scale ?? 0.52) : 0;
    const petAspect = petScale ? pw0 / ph0 : 0;
    const height = Math.min(ground - 40, (W - 60) / (iw / ih + petScale * petAspect));
    const width = height * iw / ih, ph = height * petScale, pw = ph * petAspect;
    const left = (W - width - pw) / 2;
    ctx.drawImage(img, left, ground - height, width, height);
    if (petScale) ctx.drawImage(pet, left + width, ground - ph, pw, ph);
  }
  if (numbers[0]) outlined(ctx, numbers[0], W / 2, ground + 130, numbers[0].length > 10 ? 96 : 130);
  if (numbers[1]) outlined(ctx, numbers[1], W / 2, ground + 215, 68, 800);
  outlined(ctx, K.brand, W / 2, H - 36, 32, 700);
  ctx.restore();
}
