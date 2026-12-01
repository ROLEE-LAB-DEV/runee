import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canvasPoint, editFor, hitBox, limitRunnerHeight, lockupMove, moveBox, passingTap, reduceShareEdit, rememberShareStyle, runnerSizePatch, snapRunner, stickerEdit } from '../lib/share-edit.js';
import { stickerTone } from '../lib/share-rules.js';

test('옛 설정에서는 흰 글씨와 작은 러너를 쓰고 고른 벌과 설정을 기억한다', () => {
  assert.equal(stickerTone(), 'white');
  assert.deepEqual(stickerEdit({}, false), { runnerSize: 'small', petHidden: true, flip: false });
  const style = rememberShareStyle({ lettering: 'white' }, { stickerTone: 'ink', runnerSize: 'none', petHidden: false }, 'sticker');
  assert.equal(stickerTone(style.stickerTone), 'ink');
  assert.equal(style.lettering, 'white');
  assert.deepEqual(stickerEdit(style, true), { runnerSize: 'none', petHidden: false, flip: true });
  assert.equal(rememberShareStyle(style, { stickerTone: 'auto' }).stickerTone, 'ink');
});

test('판마다 편집을 따로 기억하고 같은 값은 기록하지 않는다', () => {
  const empty = {};
  const change = (panels, template, patch) => reduceShareEdit(panels, template, { type: 'change', patch });
  const diary = change(empty, 'diary', { runnerX: 60, runnerHeight: 410, flip: true });
  const both = change(diary, 'photo', { layout: 'stack', lettering: 'ink', lockupY: .25 });
  assert.equal(editFor(both, 'diary').value.runnerX, 60);
  assert.equal(editFor(both, 'photo').value.lockupY, .25);
  assert.equal(editFor(both, 'poster').value.layout, 'large');
  assert.equal(change(both, 'photo', { lettering: 'ink' }), both);
  const home = reduceShareEdit(both, 'diary', { type: 'home' });
  assert.equal(editFor(home, 'diary').value.runnerX, 0);
  assert.equal(editFor(home, 'diary').value.runnerHeight, null);
  assert.equal(editFor(home, 'diary').value.flip, true);
  assert.equal(editFor(home, 'photo'), editFor(both, 'photo'));
});

test('지나감은 짧게 한 손가락으로 톡 했을 때만 작게, 없음, 크게로 돌고 크기를 기억한다', () => {
  const tap = { elapsed: 110, moved: false, multiple: false };
  let panels = {}, style = {};
  for (const size of ['small', 'none', 'large']) {
    const { value } = editFor(panels, 'passing', style);
    assert.equal(passingTap(value, { ...tap, elapsed: 400 }), null);
    assert.equal(passingTap(value, { ...tap, moved: true }), null);
    assert.equal(passingTap(value, { ...tap, multiple: true }), null);
    const patch = passingTap(value, tap);
    assert.deepEqual(patch, runnerSizePatch(size));
    panels = reduceShareEdit(panels, 'passing', { type: 'change', patch }, style);
    style = rememberShareStyle(style, patch, 'passing');
    assert.equal(editFor({}, 'passing', style).value.runnerSize, size);
  }
  style = rememberShareStyle(style, { ...runnerSizePatch('medium'), template: 'passing', silhouette: true }, 'passing');
  assert.equal(editFor({}, 'passing', style).value.runnerSize, 'medium');
  assert.equal(editFor({}, 'passing', style).value.silhouette, true);
  assert.equal(editFor({}, 'sticker', style).value.silhouette, false);
  assert.equal(rememberShareStyle(style, { template: 'poster' }).template, 'passing');
});

test('러너 크기는 판마다 기억하고 지나감은 옛 공용 크기에 영향을 받지 않는다', () => {
  const sizeOf = (panel, style) => editFor({}, panel, style).value.runnerSize;
  let style = { runnerSize: 'small' };
  assert.equal(sizeOf('passing', style), 'large');
  assert.equal(sizeOf('passing', { runnerSize: 'none' }), 'large');
  for (const panel of ['photo', 'sticker', 'route', 'then-now']) {
    style = rememberShareStyle(style, runnerSizePatch('none'), panel);
    assert.equal(sizeOf('passing', style), 'large');
    assert.equal(sizeOf(panel, style), 'none');
  }
  style = rememberShareStyle(style, runnerSizePatch('small'), 'passing');
  assert.equal(sizeOf('passing', style), 'small');
  assert.equal(sizeOf('photo', style), 'none');
  assert.equal(sizeOf('sticker', style), 'none');
  assert.equal(sizeOf('route', style), 'none');
  style = rememberShareStyle(style, runnerSizePatch('small'), 'photo');
  assert.equal(sizeOf('sticker', style), 'none');
  style = rememberShareStyle(style, runnerSizePatch('small'), 'sticker');
  assert.equal(sizeOf('photo', style), 'small');
});

test('길 없는 지나감에서 짧게 톡 하면 작게 기억한 경우에도 없음과 크게만 오간다', () => {
  const tap = { elapsed: 100, largeOnly: true };
  const hidden = passingTap({ runnerSize: 'small' }, tap);
  assert.deepEqual(hidden, runnerSizePatch('none'));
  const large = passingTap(hidden, tap);
  assert.deepEqual(large, runnerSizePatch('large'));
  assert.deepEqual(passingTap(large, tap), hidden);
});

test('최근 열 번만 되돌리고 처음으로 돌린 동작도 되돌릴 수 있다', () => {
  let panels = {};
  for (let i = 1; i <= 12; i++) {
    panels = reduceShareEdit(panels, 'poster', { type: 'change', patch: { runnerY: i, petHidden: true } });
  }
  assert.equal(editFor(panels, 'poster').past.length, 10);
  for (let i = 0; i < 12; i++) panels = reduceShareEdit(panels, 'poster', { type: 'undo' });
  assert.equal(editFor(panels, 'poster').value.runnerY, 2);
  const reset = reduceShareEdit(panels, 'poster', { type: 'reset' });
  assert.deepEqual(editFor(reset, 'poster').value, editFor({}, 'poster').value);
  assert.deepEqual(reduceShareEdit(reset, 'poster', { type: 'undo' }), panels);
});

test('화면 좌표를 틀 안 그림 좌표로 바꿔 러너 상자 안과 밖을 판별한다', () => {
  const rect = { left: 20, top: 100, width: 270, height: 480 };
  const area = { x: 54, y: 96, scale: .4, width: 540, height: 960 };
  const box = { left: 400, right: 560, top: 900, bottom: 1180 };
  assert.deepEqual(canvasPoint({ clientX: 127, clientY: 328 }, rect, area), { x: 400, y: 900 });
  assert(hitBox(box, canvasPoint({ clientX: 127, clientY: 328 }, rect, area)));
  assert(!hitBox(box, canvasPoint({ clientX: 126, clientY: 328 }, rect, area)));
  assert(!hitBox(box, { x: 480, y: 1181 }));
  assert(!hitBox(null, { x: 480, y: 900 }));
});

test('가운데와 좌우 여백선에는 8px까지 붙고 이동은 그림 안에서 멈춘다', () => {
  const area = { left: 72, right: 1008, h: 1920 };
  const box = { left: 440, right: 600, top: 300, bottom: 600 };
  assert.deepEqual(snapRunner(box, { x: 12, y: 4 }, area), { x: 20, y: 4, guide: 540 });
  assert.deepEqual(snapRunner(box, { x: 11, y: 4 }, area), { x: 11, y: 4, guide: null });
  assert.deepEqual(snapRunner(box, { x: -374, y: 0 }, area), { x: -368, y: 0, guide: 72 });
  assert.deepEqual(snapRunner(box, { x: 415, y: 0 }, area), { x: 408, y: 0, guide: 1008 });
  assert.deepEqual(moveBox(box, { x: 900, y: -500 }, 1080, 1920), { x: 480, y: -300 });
});

test('러너 키는 그림 높이의 8%부터 55% 사이에서 바뀐다', () => {
  for (const h of [1080, 1350, 1920]) {
    assert.equal(limitRunnerHeight(0, h), .6 * h);
    assert.equal(limitRunnerHeight(h * 3, h), 1.8 * h);
    assert.equal(limitRunnerHeight(h, h), h);
  }
});


test('다음 기록에는 고른 스타일만 두고 제목과 사진, 손으로 옮긴 자리는 빼 둔다', () => {
  const style = rememberShareStyle({ template: 'diary' }, {
    template: 'photo', runnerSize: 'small', pace: true, lettering: 'ink', petHidden: false,
    title: '오늘 길', photo: {}, lockupX: .25, lockupY: .45,
  }, 'photo');
  assert.deepEqual(style, { template: 'diary', photoRunnerSize: 'small', pace: true, lettering: 'ink', petHidden: false });
  const base = editFor({}, 'photo', style).value;
  assert.equal(base.petHidden, false);
  assert.equal(base.lettering, 'ink');
  assert.equal(base.runnerSize, 'small');
  assert.equal(base.lockupX, null);
  assert.equal(editFor({}, 'photo').value.petHidden, true);
  const where = lockupMove({ x: .07, y: .15 }, { x: 108, y: 192 }, 1920);
  const edit = reduceShareEdit({}, 'photo', { type: 'change', patch: where }, style);
  assert.equal(editFor(edit, 'photo').value.lockupY, .25);
  const updated = reduceShareEdit(edit, 'photo', { type: 'change', patch: { lettering: 'white' } }, style);
  assert.deepEqual([editFor(updated, 'photo').value.lockupX, editFor(updated, 'photo').value.lockupY], [where.lockupX, where.lockupY]);
});
