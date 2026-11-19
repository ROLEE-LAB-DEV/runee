# Codex 지시문 공통 부분 (서비스 화면 방)

너는 runee(한국 성인 대상 러닝 게임 웹 앱)의 화면 파일을 만든다. 프로젝트 맨 위(이 폴더)가 작업 폴더다. 순수 HTML·CSS·자바스크립트(ES 모듈)만 쓴다. 바깥 라이브러리, 빌드 단계, 인터넷 자원, 새 프로그램 설치는 금지다. 앱은 `python -m http.server`로 열린다(포트 8803, 서버는 이미 떠 있을 수 있으니 따로 띄우지 마라).

## 먼저 읽을 파일 (읽기만)
- `app/README.md` (약속: store 자료 모양, ctx, 화면 이름)
- `app/core/app.js` (뼈대·ctx), `app/core/ui.js` (공통 도우미), `app/core/labels.js`, `app/core/catalog.js` (아이템·대회·상점 견본 목록), `app/core/sample.js` (견본 자료 모양), `app/core/store.js`
- `app/design/tokens.css`, `app/design/components.css`, `app/design/icons.css` (색·글자·간격·부품. 이 클래스와 변수만 쓴다)
- `app/character/options.js`(선택지 모양), `engine/index.js`(`applyRun`, `stageOf`, `stageProgress`, `displayStats`, `gearBonus`)
- 같은 일을 먼저 한 시제품(참고만, 베끼지 말고 새 구조로): `prototype/app/js/screens-*.js`

## 화면 파일 약속
각 화면은 `app/screens/<이름>.js`에 아래를 내보낸다.
```js
export function mount(container, ctx) {
  // container 안에 화면을 그린다. 처음에 container.replaceChildren(...)
  return { unmount() { /* store.subscribe로 받은 해제 함수들을 부른다, 캐릭터 controller.destroy() 등 */ } };
}
```
- `ctx`: `store, navigate(route, params), route, params, character, engine, catalog, labels, ui, toast, applyRun(runId), ownedItems(), stageNow(), reload(), refreshModuleStatus()`. `ctx.character`는 진짜 모듈일 수도 임시 모듈일 수도 있다. 쓰는 법은 같다: `ctrl = ctx.character.render(el, characterData, { pose: 'stand'|'run'|'portrait', size: 높이px })` → `{ update(newData, newOpts), destroy(), ready }`. 선택지 `ctx.character.options.hair` 등은 `[{ id, name, hex? }]` 배열.
- 값이 바뀔 화면은 `ctx.store.subscribe(key, fn)`을 쓰되 `unmount`에서 해제한다. 간단히 `store.set` 뒤에 화면 일부를 다시 그려도 된다.
- 화면 전용 스타일이 필요하면 `app/screens/<이름>.css`를 만들고 `ctx.ui.loadCss(import.meta.url, '<이름>.css')`로 붙인다. 색·글자 크기·간격·둥글기는 반드시 `var(--c-...)`, `var(--fs-..)`, `var(--sp-..)`, `var(--r-..)` 같은 tokens.css 변수를 쓴다. 새 색을 직접 쓰지 않는다. 공통 부품(`rn-card`, `rn-btn`, `rn-badge`, `rn-stat`, `rn-seg`, `rn-chip`, `rn-list`/`rn-item`, `rn-slot`, `rn-stage`, `rn-sheet`, `rn-switch`, `rn-choice`, `rn-swatch`, `rn-note`, `rn-empty`, `rn-coin`, 아이콘 `rn-icon rn-i-이름`)을 먼저 쓴다.
- `ui.js`의 도우미(`h`, `button`, `card`, `badge`, `soon`, `note`, `empty`, `sheet`, `toast`, `header`, `statBar`, `slotBox`, `itemImg`, `icon`, `placeholder`)를 쓴다. `h('div', {class:'x', onclick: fn}, '글', 자식...)`는 요소를 만든다. 사용자 글(이름 등)을 `innerHTML`에 넣지 않는다(`textContent`나 `h`의 글자 자식 사용).
- 화면 맨 바깥 요소는 `<div class="rn-page">`. 화면 폭은 390px 기준 폰이고 탭 막대가 아래에 있어서 `#screen`이 알아서 아래 여백을 둔다. 아래쪽 끝 내용까지 잘리지 않아야 한다.
- 접근성: 눌리는 것은 `<button>`, 눌림 영역 44px 이상, 이미지에 `alt`, 상태는 색만으로 구분하지 않기.

## 자료 (store 키)
`app`({onboarded, sample}), `character`, `body`, `runs`, `inventory`([{id, got, enh?}], 아이템 정보는 `ctx.ownedItems()`가 catalog와 합쳐 준다), `wallet`({sweat, materials}), `battles`, `certs`, `history`, `entries`, `settings`. 모양은 `app/README.md` 4절과 `app/core/sample.js`를 보라. 능력치 키는 `cardio, tempo, endurance, sprint, legs`. `ctx.labels.STATS[key].name`이 한국어 이름. 화면에 보이는 능력치는 `ctx.engine.displayStats(body)[key]`. 캐릭터가 입은 장비의 수치 보정은 `ctx.engine.gearBonus(equippedItemsArray).total`(장비는 `{slot, bonus}`).
`character.bodyChangeVisible`는 없다. 몸 변화 표현을 끄는 설정은 `store.get('settings').bodyChangeVisible`(false면 끄기)이고, 캐릭터를 그릴 때는 `{ ...character, bodyChangeVisible: settings.bodyChangeVisible !== false }`를 넘긴다.

## 문구 규칙 (어기면 안 된다)
- 쉬운 한국어, 높임말(~해요). 영어 낱말을 늘어놓지 않는다.
- 쓰지 않는 말: "측정", "부상 위험 예측", "근력", "치료", "다이어트", "살 빼기". "추정", "훈련 지표"로 쓴다. 특정 시간·강도의 운동을 지시하지 않는다("~분 달리세요", "더 빨리" 금지). 연속 기록을 못 지켰다고 벌주거나 죄책감을 주는 문구 금지(쉬는 날도 정상이다).
- 뚱뚱이·삐짝이는 귀엽고 정이 가게 쓴다(놀림·부끄러움 표현 금지). 이름은 `labels.BODY_TYPES`에서만 가져온다. 캐릭터의 몸은 게임 표현이지 실제 몸을 잰 값이 아니다.
- 몸 능력치는 달려서만 큰다. 앱을 열기만 하는 보상·성장은 만들지 않는다. 몸 능력치·땀방울·재료·확률 상품은 팔지 않는다. 유료 재화, 뽑기, 이용자 간 거래는 없다.
- 대회는 두 종류뿐이다: 캐릭터 대결, 기록 대회. 능력치와 실제 기록을 합산하는 대회는 만들지 않는다. 캐릭터 대결 보상은 게임 안의 것만. 기록 대회의 실물·쿠폰·상금은 "검토 중"으로만 표시(확정처럼 쓰지 않는다). 직접 입력한 기록은 대회에 쓰지 않는다.
- 아직 진짜가 아닌 것(결제, 서버 대회, 건강 저장소 연동, 계정)은 "준비 중"(`ui.soon()`)으로 표시하고 누르면 `toast`로 안내한다.
- 실제 브랜드 로고·이름 금지(가상 상표 "runee"만). 다른 서비스의 화면·그림·문구를 베끼지 않는다.
- 권한은 필수(달린 기록)와 선택(경로·심박·사진·알림)으로 나눠 알리고 "그 기능을 처음 쓸 때 물어요"라고 쓴다.

## 끝내기 전에 직접 확인
1. 만든 파일마다 `node --input-type=module --check < 파일`로 문법을 본다.
2. 브라우저는 못 쓰니 코드를 다시 읽어 `ctx`·`store` 이름, 없는 값(`null`)을 처리했는지(빈 상태: 기록 0개, 캐릭터 단계 1) 점검한다.
3. 지시받은 파일 밖은 고치지 않는다(`app/core/`, 다른 화면, `app/design/`, `app/character/`, `engine/` 읽기 전용). 코어에 필요한 변경이 있으면 마지막 답변에 "코어에 바랄 것"으로 적는다.
4. 마지막 답변에 만든 파일 목록과 하지 못한 것을 한국어로 짧게 적는다.
