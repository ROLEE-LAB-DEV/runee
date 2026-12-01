// 친선전 도전장 카드 (2026-11-24, research/53 방안 4): 단톡방 판에는 내 러너 코드, 인스타 판에는 코드·QR 없음. 내 실제 달린 기록은 어디에도 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { renderChallenge, headline, CHALLENGE_SIZE } from '../../screens/challenge-card.js';
import * as runnerCode from '../runner-code.js';
import { cardCopy } from '../../copy/card.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
function fake() {
  const labels = [], images = [], calls = [];
  const ctx = new Proxy({ fillText(text, x, y) { labels.push(text); calls.push(['fillText', text, x, y]); }, drawImage(image) { images.push(image); }, createLinearGradient() { return { addColorStop() {} }; } },
    { get: (target, key) => target[key] ?? ((...args) => { calls.push([key, ...args]); }), set: () => true });
  return { ctx, labels, images, calls };
}
const person = { naturalWidth: 300, naturalHeight: 600 };
const friendImg = { naturalWidth: 280, naturalHeight: 560 };
const code = runnerCode.makeCode({ kind: 'd', name: '나', look: { person: 'm' }, outfit: 'basic', bodyType: 'round', stage: 2, stats: { cardio: 12, tempo: 12, endurance: 12, sprint: 12, legs: 12 }, gear: {} }, new Date('2026-11-24T00:00:00Z'));
const spec = variant => ({ variant, outcome: 'loss', gapSec: 0.43, courseName: '강변 5km', me: { name: '새벽바람', image: person }, friend: { name: '민수형', image: friendImg }, code });

test('도전장: 두 러너와 내가 붙인 친구 이름, 승패 한 줄, "내 폰에서 친구 러너 사본과 한 연습"이 들어간다', () => {
  const { ctx, labels, images } = fake();
  renderChallenge(ctx, spec('insta'));
  assert.deepEqual(images, [person, friendImg]);
  for (const text of ['민수형', '새벽바람', headline('loss'), '강변 5km · 0.4초 차이', cardCopy.challenge.practice, '러니', '러니 · 내 러너 키우기']) assert.ok(labels.includes(text), text);
  assert.deepEqual(CHALLENGE_SIZE, [1080, 1350]);
  assert.equal(headline('win'), '이번엔 내가 이겼어요');
  assert.equal(headline('loss'), '다음엔 내가 이긴다');
});

test('두 판은 그림이 거의 같다: 단톡방 판에는 "코드는 메시지에 같이 보냈어요" 한 줄만, 코드 글자는 어느 그림에도 없다. 인스타 판에는 그 줄도 없다', () => {
  const chat = fake(); renderChallenge(chat.ctx, spec('chat'));
  const insta = fake(); renderChallenge(insta.ctx, spec('insta'));
  assert.ok(chat.labels.includes(cardCopy.challenge.codeSent));
  assert.ok(!insta.labels.includes(cardCopy.challenge.codeSent));
  for (const frame of [chat, insta]) assert.ok(!frame.labels.some(label => label.includes('RC1-')));
  assert.deepEqual(chat.labels.filter(label => label !== cardCopy.challenge.codeSent), insta.labels);
  assert.ok(!insta.calls.some(([method]) => /qr/i.test(String(method))));
});

test('코드는 공유 글(text)에 넣어 그대로 복사해 붙이게 한다: 단톡방 판만, 인스타 판 글에는 코드가 없다', () => {
  const src = readFileSync(join(APP, 'screens/friends.js'), 'utf8');
  assert.ok(src.includes("variant === 'chat' ? code.shareText(text) : cardCopy.challenge.shareText"));
  assert.ok(src.includes("variant === 'chat' ? code.makeCode"));
  assert.ok(!cardCopy.challenge.shareText.includes('RC1'));
});

test('도전장에는 내 달린 거리·시간·페이스·경로·장소가 없고, 승패가 같으면 차이 글자도 없다', () => {
  for (const variant of ['chat', 'insta']) {
    const { labels } = fake(); const f = fake(); renderChallenge(f.ctx, spec(variant));
    assert.ok(!f.labels.some(label => /km\b|\/km|\d+:\d{2}|가림|OpenStreetMap/.test(label.replace('강변 5km', ''))), variant);
  }
  const draw = fake(); renderChallenge(draw.ctx, { ...spec('insta'), outcome: 'draw' });
  assert.ok(draw.labels.includes('강변 5km') && !draw.labels.some(label => label.includes('초 차이')));
});

test('도전장 문구는 담백하다: 놀림·재촉·벌 같은 말이 없다', () => {
  assert.doesNotMatch(JSON.stringify(cardCopy.challenge), /졌|꼴찌|패배|재도전하세요|벌칙|무너/);
  const src = readFileSync(join(APP, 'screens/friends.js'), 'utf8');
  assert.ok(src.includes("sendChallenge('chat')") && src.includes("sendChallenge('insta')"));
  assert.match(src, /variant === 'chat' \? code\.makeCode/);   // 코드는 단톡방 판에서만 만든다
});
