import assert from 'node:assert/strict';
import test from 'node:test';
import { drawBattleCard } from '../lib/share.js';

test('결과 그림에 시상대 세 명과 내 착장·메달을 그리고 상대 이름은 기본으로 가린다', (t) => {
  const images = [];
  const labels = [];
  const graphics = {
    createLinearGradient: () => ({ addColorStop() {} }),
    beginPath() {}, roundRect() {}, fill() {}, fillRect() {},
    drawImage(image) { images.push(image); },
    fillText(label) { labels.push(label); },
  };
  const canvas = { getContext: () => graphics };
  globalThis.document = { createElement: () => canvas };
  t.after(() => { delete globalThis.document; });
  const places = ['first', 'second', 'third', 'me'].map((id, i) => ({
    id, rank: i + 1, name: `${id} 이름`, timeSec: 1200 + i,
  }));
  const runners = new Map(places.map(({ id }) => [id, { id, width: 160, height: 400 }]));
  const medal = { id: 'medal' };
  const data = { course: { name: '강변 5km' }, places, at: '2026-11-21T00:00:00Z', official: true };

  for (const me of [places[3], places[0]]) {
    images.length = labels.length = 0;
    assert.equal(drawBattleCard({ ...data, me }, { runners, medal }), canvas);
    const onPodium = me.rank <= 3;   // 입상 없는 순위(4위)에는 시상대 메달을 그리지 않는다(2026-11-24)
    assert.deepEqual(new Set(images), new Set([runners.get('first'), runners.get('second'), runners.get('third'), runners.get(me.id), ...(onPodium ? [medal] : [])]));
    assert.equal(images.filter(image => image === medal).length, onPodium ? 1 : 0);
    assert.ok(labels.some(label => label.includes(me.name)));
    assert.ok(places.every(place => place.id === me.id || !labels.includes(place.name)));
  }

  labels.length = 0;
  drawBattleCard({ ...data, me: places[3] }, { runners, medal, hideNames: false });
  assert.ok(places.slice(0, 3).every(place => labels.includes(place.name)));
});
