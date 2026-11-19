import { drawScene, fitView, pointAt, project } from "./mapdraw.js";
import { playbackDistance, segmentAt, visibleRoute } from "./geo.js";

import { cardLayout } from './card-layout.js';
import { sceneIsVisible } from './scenes.js';
import { timeOfDay } from './share-details.js';
import { shortenRunnerType } from './runner-type.js';

export function shareRoute(run, prepared, options) {
  return visibleRoute(prepared, { ...options, seed: run.id });
}

const CREDIT = "© OpenStreetMap contributors";
const FONT = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const INTRO_END = 0.08;
const RUN_END = 0.73;
const FINISH_END = 0.79;
const EMPTY_VIEW = { lat: 0, lon: 0, mpp: 5 };
const views = new WeakMap();

const night = {
  bg: "#20233f", ink: "#1b1d2e", text: "#fff", sub: "#deddee", accent: "#ffb08f",
};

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

function text(ctx, value, x, y, size, color, { align = "left", weight = 800, maxWidth } = {}) {
  ctx.font = weight + " " + size + "px " + FONT;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  if (maxWidth === undefined) ctx.fillText(value, x, y);
  else ctx.fillText(value, x, y, maxWidth);
}

function textWidth(ctx, value, size, weight = 900) {
  ctx.font = weight + " " + size + "px " + FONT;
  return ctx.measureText(value).width;
}

function panel(ctx, x, y, w, h, radius, fill, stroke) {
  if (w <= 0 || h <= 0) return;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2));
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
  gradient.addColorStop(at(.17), "rgba(27,29,46,0)");
  gradient.addColorStop(at(.76), "rgba(27,29,46,0)");
  gradient.addColorStop(at(1), night.ink);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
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

  const date = /^\d{4}-\d{2}-\d{2}/.exec(run.startedAt)?.[0].replaceAll("-", ".");
  if (dateY && date) {
    text(ctx, date, inset, dateY, 42, night.text);
    const period = timeOfDay(run.startedAt);
    if (period) text(ctx, period, inset + textWidth(ctx, date, 42, 800) + 18, dateY, 27, night.sub, { weight: 600 });
  }
  const place = [...new Set([run.title, run.place].filter(Boolean))].join(" · ");
  const subtitle = [showPlace && place, nickname].filter(Boolean).join(" · ");
  if (subtitle) {
    const square = destination === "square";
    text(ctx, subtitle, square ? width - inset : inset, square ? logo.y : dateY + 46, 32, night.sub, {
      align: square ? "right" : "left", maxWidth: square ? width - inset * 2 - wordmarkWidth - 42 : width - 2 * inset, weight: 600,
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

function paintMap(ctx, spec, route, mapBox, progressM, runnerDistanceM, character, showPlace, moving) {
  const [x, y, w, h] = mapBox;
  const view = fittedView(route.pts, w, h);
  ctx.save();
  ctx.translate(x, y);
  drawScene(ctx, {
    w, h, view, map: route.pts.length ? spec.map ?? null : null,
    theme: spec.theme ?? "game", route, progressM, runnerDistanceM, character,
    options: {
      km: true, compass: false, scaleBar: false, credit: false, frame: false, grid: true,
      names: showPlace, showKmNumbers: moving && spec.options?.showKmNumbers !== false, mapOpacity: spec.options?.mapOpacity,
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
  const naturalWidth = textWidth(ctx, number, size);
  const numberWidth = Math.min(available, naturalWidth);
  text(ctx, number, x, y, size * numberWidth / naturalWidth, night.text, { weight: 900 });
  text(ctx, "km", x + numberWidth + 14, y, unitSize, night.accent, { weight: 900 });
}

function hideNote(route) {
  if (route?.hideAll || route?.allHidden) return "달린 길 전체 가림";
  const ends = [route?.startHidden && "출발", route?.endHidden && "도착"].filter(Boolean);
  if (ends.length) return ends.join("·") + " 가림";
  return route?.hiddenM > 0 ? "경로 일부 가림" : "";
}

function record(ctx, stats, growth, runnerType, layout, moving) {
  const { inset, width, destination, distanceY, distanceSize, unitSize, metricsY, growthY, runnerTypeY } = layout;
  distanceNumber(ctx, stats.distance, inset, distanceY, distanceSize, unitSize, width - 2 * inset);
  const story = destination === "story";
  const metrics = [
    ["시간", durationText(stats.duration)],
    [moving ? "지금 페이스" : "평균 페이스", stats.pace > 0 ? paceText(stats.pace) + " /km" : "—"],
  ];
  if (!story && growth) metrics.push([growth.label, growth.value]);
  for (const [i, [label, value]] of metrics.entries()) {
    const x = inset + i * (story ? 315 : 300);
    text(ctx, label, x, metricsY - 48, 34, night.sub, { maxWidth: 260 });
    if (value) text(ctx, value, x, metricsY, 49, i === 2 ? night.accent : night.text, { maxWidth: 265 });
  }
  if (runnerType) text(ctx, runnerType, inset, runnerTypeY, 28, night.sub, { weight: 600, maxWidth: width - 2 * inset });
  if (story && growth) {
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

export function renderCard(ctx, spec, t) {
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
  const character = points.length && spec.character ? {
    img: spec.character.img, heightPx: layout.runnerHeight,
    flip: Math.sin((bearing ?? 90) * Math.PI / 180) < -.15,
    bob: moving && !reducedMotion ? (time - INTRO_END) * 30 % 1 : 0,
  } : null;

  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = night.bg;
  ctx.fillRect(0, 0, width, height);
  if (points.length || hidden) {
    paintMap(ctx, spec, route, mapBox, progress === 1 ? null : progressM, runnerDistance, character, showPlace, moving);
  } else {
    text(ctx, "경로 기록 없음", width / 2, height * .38, 42, night.sub, { align: "center" });
  }
  shade(ctx, layout, mapBox);
  header(ctx, spec, layout, showPlace);
  if (spec.isSampleRoute) {
    const x = width - layout.inset;
    const y = (layout.dateY ?? layout.logo.y) + 100;
    const label = "견본 길";
    const labelWidth = textWidth(ctx, label, 26, 700);
    panel(ctx, x - labelWidth - 14, y - 29, labelWidth + 28, 40, 9, "rgba(27,29,46,.86)");
    text(ctx, label, x, y, 26, night.text, { align: "right", weight: 700 });
  }
  if (points.length && time < INTRO_END) popText(ctx, "출발!", mapBox);
  if (points.length && time >= RUN_END && time < FINISH_END) popText(ctx, "완주!", mapBox);
  record(ctx, stats, spec.growth, runnerType, layout, moving);
  const note = showNote ? hideNote(route) : "";
  if (note) text(ctx, note, layout.inset, Math.min(layout.bottom + 53, height - layout.inset * .55), 22, night.sub, { weight: 600 });
  if (time >= FINISH_END && sceneIsVisible(spec.scene, route)) {
    text(ctx, spec.scene.label, width - layout.inset, layout.sceneY, 25, night.sub, { align: "right", weight: 600 });
  }
  if (spec.map && (spec.options?.mapOpacity ?? 1) > 0 && points.length && !fittedView(points, mapBox[2], mapBox[3]).gridOnly) {
    const [x, y, w, h] = mapBox;
    const creditX = Math.min(x + w - 18, width - layout.inset);
    const creditY = Math.min(y + h + 5, layout.distanceY - layout.distanceSize * .77);
    panel(ctx, creditX - 290, creditY - 23, 299, 32, 8, "rgba(27,29,46,.86)");
    text(ctx, CREDIT, creditX, creditY, 18, night.text, { align: "right", maxWidth: 282, weight: 500 });
  }
  ctx.restore();
}

export function renderStill(ctx, spec) {
  return renderCard(ctx, { ...spec, still: true }, 1);
}
