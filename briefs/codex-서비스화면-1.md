먼저 `briefs/codex-서비스화면-공통.md`를 끝까지 읽고 그 약속을 모두 따른다. 이 지시문은 만들 화면만 정한다.

# 이번에 만들 파일: `app/screens/onboarding.js`(+`onboarding.css`), `app/screens/settings.js`(+`settings.css`)

## onboarding (route `onboarding`)
처음 설정. 3분 안에 끝나게, 권한 요청은 하지 않는다("달린 기록을 가져올 때 허락을 물어볼게요" 한 줄 안내만). 위쪽에 단계 점(진행 표시)과 뒤로 가기, 아래쪽에 큰 다음 버튼(`rn-footer-cta`로 아래 붙임. 이 화면은 탭 막대가 없다).
1. 소개 3장(`ctx.catalog.INTRO`): 장마다 제목·글·간단한 그림(캐릭터를 `ctx.character.render`로 그리거나 아이콘). 오른쪽 위 "건너뛰기". 마지막 장 단추 "캐릭터 만들기".
2. 캐릭터 만들기: 위에 미리보기 무대(`rn-stage`, 캐릭터 높이 약 260px)를 고정하고 아래에서 고른다. 고를 때마다 `ctrl.update(draft)`로 바로 바뀐다. 순서는 `ctx.character.options.onboardingOrder`가 있으면 따르고(없으면 hair, hairColor, skin, face, eyewear, beard, bodyType), 화면에서는 묶어서 보여 준다: ① 헤어스타일·머리색 ② 얼굴·피부색 ③ 안경·수염 ④ 체형 ⑤ 이름. 선택지 `options.<키>`는 `[{id, name, hex?}]`; `hex`가 있으면 `rn-swatch` 동그라미, 없으면 `rn-choice` 또는 `rn-chip`. `null` id("없음")도 고를 수 있다. 선택지 목록이 비어 있으면 그 묶음은 건너뛴다.
3. 체형 고르기(④): `options.bodyType`(round 뚱뚱이 / slim 삐짝이) 두 장의 `rn-choice` 카드. 이름은 `ctx.labels.BODY_TYPES`에서 가져온다. 각 카드에 단계 1과 단계 5 미리보기를 나란히 작게 그려(`render(el, {...draft, bodyType, stage}, {size: 110})`) "이렇게 시작해서 이렇게 건강하고 탄탄해져요"를 보여 준다. 안내 한 줄(`rn-note`): "캐릭터의 몸은 게임 속 표현이에요. 실제 몸을 재는 값이 아니고, 설정에서 변화 표현을 끌 수 있어요." 어느 쪽이 더 낫다는 표현 금지.
4. 이름(⑤): 입력칸 1~8자(공백만은 불가, 기본값 '새벽바람'). 에러는 칸 아래 글로.
5. 완료: 저장 — `store.set('character', { id:'me', name, look, bodyType, stage:1, outfit:'basic', equipped:{shoes:'shoes-basic', top:'top-basic', accessory:'acc-band', medal:null, tattoo:null, charm:null, pet:'pet-dog'} })`, `store.set('app', {...app, onboarded:true})`, `store.get('inventory')`에 시작 아이템(`ctx.catalog.STARTER_IDS`)이 없으면 추가 `{id, got: ISO문자열, paid:false}`, `body`가 없으면 `ctx.engine.newBody?.()` 또는 0으로 채운 자료. 그다음 "첫 선물" 화면: 받은 아이템 4~5개를 `rn-slot`으로 보여 주고(`ctx.ui.slotBox`), "홈으로" 단추(`ctx.navigate('home')`)와 "첫 달리기 해 보기"(`ctx.navigate('run')`).
- `ctx.params.redo === '1'`이면 "캐릭터 다시 만들기": 기존 캐릭터를 draft로 시작하고 소개를 건너뛰며, 저장할 때 `stage`·`equipped`·`outfit`은 기존 값을 유지하고 look·bodyType·name만 바꾼다. "몸 상태는 그대로예요" 안내. 완료하면 `settings`로 돌아간다.
- 단계 이동 중 draft는 모듈 변수에 두면 된다(새로 고침하면 처음부터여도 된다).

## settings (route `settings`)
위에 제목 "설정", 뒤로 가기(`ctx.navigate('records')`). 섹션 카드:
1. **권한 안내**: 필수 — "달린 기록 읽기"(건강 데이터 저장소. 상태: 준비 중, 지금은 견본 기록과 파일로만). 선택 — 경로(지도·인증), 심박(강도 추정), 사진(꾸미기), 알림. 각 줄에 쉬운 설명 한 줄과 "그 기능을 처음 쓸 때 물어요", 상태(`settings.permissionsAsked[키]`가 true면 "허락했어요(견본)", 아니면 "아직 묻지 않았어요"). 선택 권한을 거부해도 계속 쓸 수 있다는 한 줄. 건강 기록을 광고·구매 권유·협찬사 제공에 쓰지 않는다는 한 줄.
2. **인증·경로**: 스위치 "공유할 때 출발·도착 구간 가리기"(`settings.hideRouteEnds`, 기본 켜짐), "인증 그림에 장소 이름 넣기"(`showPlaceName`, 기본 꺼짐). 가리기를 끄면 한 줄 경고("집 근처가 보일 수 있어요").
3. **몸 변화 표현**: 스위치 "몸 변화 표현 보이기"(`bodyChangeVisible`). 설명 "끄면 캐릭터 몸이 변하지 않은 모습으로 보여요. 능력치와 성장은 그대로예요."
4. **캐릭터**: "캐릭터 다시 만들기"(→ `navigate('onboarding', {redo:'1'})`).
5. **견본 자료(시연용)**: 지금 상태 표시(`store.get('app').sample`), 버튼 "처음 쓰는 사람으로 바꾸기" / "몇 주 달린 사람으로 바꾸기" — 확인 시트(`ctx.ui.sheet`) 후 `import { loadSample } from '../core/sample.js'`의 `loadSample(ctx.store, 'empty'|'active')` 호출, `navigate('home')`.
6. **자료 지우기**: 이 브라우저에 저장된 모든 자료 삭제. 확인 시트("되돌릴 수 없어요") 후 `ctx.store.clearAll()`, `location.hash='#/onboarding'`, `location.reload()`.
7. **계정**: "지금은 계정이 없고 자료가 이 기기에만 있어요." 계정 삭제 — 앱 안 경로(위 "자료 지우기")와 웹 요청 링크 자리(준비 중 배지) 둘 다 보여 준다.
8. **설명용 시안 안내**: "지금 앱은 개발 중인 설명용 시안이에요. 결제, 서버 대회, 건강 저장소 연결, 계정은 준비 중이고 견본 기록이 들어 있어요."
9. **개발 연결 상태**: `await ctx.refreshModuleStatus()`의 결과(`{이름: 상태}`)를 작은 표로. 마운트 후 비동기로 채운다. 버전 표시 "runee 시안 v0".
스위치는 `<input type="checkbox" class="rn-switch">`와 `<label>`로, 바꾸면 즉시 `store.set('settings', {...})` 저장 + `toast('저장했어요')`.
