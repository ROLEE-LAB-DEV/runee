import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { renderWav } from '../../../tools/render-sfx.mjs';
import { EFFECT_NOTES } from '../sfx.js';

test('안드로이드 버튼·사건 소리는 Web Audio를 열지 않고 네이티브로 보낸다', async t => {
  const calls = [];
  const originalAudio = globalThis.AudioContext;
  const originalCapacitor = globalThis.Capacitor;
  let contexts = 0;
  globalThis.AudioContext = class { constructor() { contexts++; } };
  globalThis.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    registerPlugin(name) {
      assert.equal(name, 'RuneeMusic');
      return { playEffect: options => calls.push(options) };
    },
  };
  t.after(() => {
    if (originalAudio === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = originalAudio;
    if (originalCapacitor === undefined) delete globalThis.Capacitor;
    else globalThis.Capacitor = originalCapacitor;
  });
  const sfx = await import('../sfx.js?android-test');
  const target = new EventTarget();
  sfx.installUnlock(target);
  assert.equal(sfx.play('sport-tap', {}), false);
  target.dispatchEvent(new Event('pointerdown'));
  assert.equal(sfx.play('sport-tap', {}), true);
  assert.equal(sfx.play('cozy-confirm', {}), true);
  assert.equal(sfx.play('growth', {}, { duckMusic: true }), true);
  assert.equal(sfx.play('medal', { sound: false }), false);
  assert.equal(sfx.play('toString', {}), false);
  sfx.hold(true);
  assert.equal(sfx.play('gift', {}, { duckMusic: true }), false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(contexts, 0);
  assert.deepEqual(calls, [
    { kind: 'sport-tap', duckMusic: false },
    { kind: 'cozy-confirm', duckMusic: false },
    { kind: 'growth', duckMusic: true },
  ]);
});

test('모든 안드로이드 효과음이 웹과 같은 음표 정의에서 만들어진 WAV와 일치한다', () => {
  const directory = new URL('../../assets/sfx/', import.meta.url);
  assert.deepEqual(readdirSync(directory).sort(), Object.keys(EFFECT_NOTES).map(kind => kind + '.wav').sort());
  for (const [kind, notes] of Object.entries(EFFECT_NOTES)) {
    const wav = readFileSync(new URL(kind + '.wav', directory));
    assert.deepEqual(wav, renderWav(notes), kind);
    assert.ok(wav.subarray(44).some(byte => byte !== 0), kind);
  }
});
