#!/usr/bin/env node
// 운영자용 행사 목록 검사 (2026-12-08, design/A16 5장·3-3). events.json을 저장소에 올리기 전에 돌린다.
//   node tools/events/check.mjs <events.json> [--now 2027-03-01]
// 앱과 같은 검사 함수(app/core/events.js의 checkFeed·checkEvent)를 불러 쓴다. 앱이 버릴 줄은 여기서도 "버림"으로 나온다.
// 5장 점검표의 ✱ 줄(보상 겉모습뿐·능력치 0·행사 전용·확정 지급·모두가 받음·과금 무관·조건 다섯 종류·실제 기록만·권한 없이·SNS 조건 없음·규칙 고정)을
// 자동으로 보고, 사람이 볼 줄(9·10·15~19·22·23)은 확인 목록으로 출력한다. 하나라도 "버림"이 있으면 끝 코드 1.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const nowArg = args.includes('--now') ? args[args.indexOf('--now') + 1] : null;
if (!file) {
  console.log('쓰는 법: node tools/events/check.mjs <events.json> [--now YYYY-MM-DD]');
  process.exit(2);
}
const root = resolve(new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '..', '..');
const ev = await import(pathToFileURL(resolve(root, 'app/core/events.js')).href);
const catalog = await import(pathToFileURL(resolve(root, 'app/core/catalog.js')).href);

const WHY = {
  shape: '모양이 행사가 아님', id: 'id 규칙(영문 소문자·숫자·- 2~40자)', kind: "kind는 'goal' 또는 'all'", rev: 'rev는 1 이상 정수',
  perf: '✱2 성능 행사는 원격으로 열지 않음(perf: true)', date: '✱10 날짜 꼴·없는 날', 'date-order': 'runTo가 runFrom보다 이름', span: '3-3의 6: 기간 60일 넘음',
  claim: '3-3의 6: claimTo는 runTo ~ runTo+30일', show: 'showFrom은 runFrom 전 30일 안', 'min-app': "minApp은 'v1' 꼴",
  'reward-count': '보상 개수(goal 1~3, all 1)', reward: '✱1·3 보상이 행사 보상 허용 목록 밖(상점·세트·배지·테스터·성능 아이템이거나 없음)',
  'goal-type': '✱8 조건 종류가 다섯 가지 밖', 'goal-n': '✱10 조건 n은 1 이상 정수', 'goal-range': '✱8 조건이 허용 범위 밖(2-2)',
  'goal-for-all': "'all'에는 조건을 두지 않음", 'joined-before': 'joinedBefore 날짜 꼴', text: '글자 길이(이름 20·설명 80·조건 80·채운 뒤 40·꼬리표 12자)',
  'too-many': '✱ 3-3의 8: 한 파일에 행사 10개·공지 5개까지', duplicate: '같은 id가 두 번', notice: '공지 모양(날짜·level·제목 30자·본문 300자·go는 contests/settings/inbox)',
};

let json;
try { json = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error('JSON을 읽지 못했어요:', e.message); process.exit(1); }
const size = Buffer.byteLength(JSON.stringify(json));
const feed = ev.checkFeed(json);
let bad = 0;
const say = (ok, text) => { if (!ok) bad++; console.log(`${ok ? '  통과' : '  버림'}  ${text}`); };

console.log(`\n# ${file}`);
say(size <= 64 * 1024, `크기 ${(size / 1024).toFixed(1)}KB (앱은 64KB 넘으면 버림)`);
if (!feed) { say(false, '✱ 3-3의 1: format이 1이 아니거나 updated(시각)가 없어 파일 전체를 버림'); process.exit(1); }
say(true, `format 1 · updated ${feed.updated}`);
console.log(`\n## 행사 ${feed.events.length}개 받아들임`);
const allowed = catalog.EVENT_REWARDS();
for (const e of feed.events) {
  const names = e.reward.map(id => catalog.itemById(id)?.name ?? id).join(' + ');
  console.log(`- ${e.id} (rev ${e.rev}, ${e.kind}) ${e.runFrom} ~ ${e.runTo}, 판정 ${e.claimTo}까지 · 「${e.text.name}」`);
  console.log(`    조건 ${e.goal ? `${e.goal.type} ${e.goal.n}` : e.joinedBefore ? `joinedBefore ${e.joinedBefore}` : '없음'} · 보상 ${names} (능력치 0, 확정 지급, 조건을 채운 모두)`);
  if (e.cancelled) console.log('    cancelled: 새 진행을 세지 않고 행사 칸에서 내린다(받은 것은 그대로)');
  if (nowArg && ev.isDay(nowArg)) console.log(`    ${nowArg} 기준 상태: ${ev.evaluate(e, {}, new Date(nowArg + 'T12:00:00+09:00')).state}`);
}
console.log(`\n## 공지 ${feed.notices.length}개 받아들임`);
for (const n of feed.notices) console.log(`- ${n.id} ${n.from} ~ ${n.to} (${n.level}) 「${n.title}」${n.go ? ' → ' + n.go : ''}`);
if (feed.dropped.length) {
  console.log(`\n## 앱이 버릴 줄 ${feed.dropped.length}개`);
  for (const d of feed.dropped) say(false, `${d.kind} ${d.id ?? '(id 없음)'}: ${WHY[d.why] ?? d.why}`);
}
console.log(`\n## 행사 보상 허용 목록(앱 안): ${allowed.join(', ')}`);
console.log(`
## 사람이 볼 것 (5장, 자동으로 못 봄)
- 9  주 2~4회 3~10km 뛰는 생활 러너가 평소대로 뛰면 채워지는가?
- 10 하루 몰아 뛰기·연속 날짜·속도·새벽·밤·폭염 시간대를 부르지 않는가?
- 15 "측정·부상·근력·칼로리 소모" 같은 말, "매일 30분" 같은 지시가 없는가?
- 16 못 채운 사람에게 실패 표시·마감 카운트다운("3일 남았어요!")이 없는가?
- 17 공지·행사 문구에 상점·결제 안내가 없는가?
- 18 동요체·신조어 외치기·영웅 서사·훈계가 없는가?
- 19 협찬 행사가 아닌가?(첫 버전은 열지 않음)
- 21 ✱ 이미 연 행사를 어렵게 바꾸거나 보상을 줄이지 않았는가?(앱은 무시하지만, 문구가 어긋나 보인다)
- 22 끝난 뒤 그 보상을 상점에서 팔 계획이 없는가?
- 23 행사 칸 [자세히]의 규칙 전문은 앱이 기간·조건·보상으로 만든다. how·desc가 조건과 맞는가?
- ·  updated는 지난번 올린 파일보다 늦은가?(이르면 앱이 파일 전체를 버린다)
`);
console.log(bad ? `결과: 버림 ${bad}건. 고친 뒤 다시 돌려 주세요.` : '결과: 자동 검사 통과. 위 "사람이 볼 것"을 확인한 뒤 올려 주세요.');
process.exit(bad ? 1 : 0);
