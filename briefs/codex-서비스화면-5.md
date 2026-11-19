먼저 `briefs/codex-서비스화면-공통.md`를 읽고 따른다(문구 규칙, 부품, 파일 밖은 고치지 않기). 그리고 `design/ui/실제앱-점검.md`의 1절(S2, S3, S4, S11, S15)과 시안 `design/ui/시안/01a-캐릭터만들기-외관.html`, `01b-캐릭터만들기-체형.html`, `02-홈.html`의 스타일을 읽는다. 고칠 파일은 **`app/screens/onboarding.js`(+css)와 `app/screens/home.js`(+css)** 뿐이다.

## onboarding.js
- S2 소개 3장: 가운데 작은 아이콘 대신 `rn-stage`(높이 약 340) 안에 캐릭터 그림(`ctx.character.render`, 서 있는 자세, 3장 모두 `ctx.character.options.defaultCharacter`나 기본 look. 2장째는 달리기 자세 `pose:'run'`). 배경 그림 `app/assets/ui/bg-home-dawn.jpg`가 있으면 무대 배경으로(`background: url(...) center 62% / cover, var(--grad-dawn)` — 파일이 없어도 그라데이션만 보이게 CSS 쉼표 대체값 필수. 존재하지 않는 파일은 `<img>`로 요청하지 말 것(404 방지), CSS background로만). 제목 `--fs-24` 900, 설명 `rn-sub`.
- S3 체형 고르기: 두 선택지를 가로 두 칸(`rn-grid-2`)의 `rn-choice`로. 각 칸에 그 체형 1단계 그림(높이 약 150)을 크게. 이름·제목 글자 금지(화면 읽기용 `aria-label`만, 지금처럼 `labels.BODY_TYPES`). 고른 칸은 주색 테두리·체크(`aria-pressed`)와 칸 아래 작은 띠 "고른 몸". "시작할 때 → 자란 모습" 비교는 위쪽 큰 미리보기 무대 아래에 작은 상자 두 개(고른 체형의 1단계와 5단계)로 한 번만 보여 준다. 설명 문구는 정확히 "달린 기록에 따라 캐릭터의 모습이 조금씩 달라져요."로 바꾸고 "건강하고 탄탄해져요" 문구는 지운다. 360px 폭 폰에서도 두 칸이 한 화면에 보여야 한다.
- S6(일부): 선택지가 1개뿐인 묶음/항목(예: 얼굴이 "기본" 하나)은 숨긴다. 얼굴·피부·안경·수염을 한 단계로 합쳐 전체 단계를 줄인다(소개 3 + 머리 1 + 얼굴·피부·안경·수염 1 + 체형 1 + 이름 1).
- S7 첫 선물: 위쪽에 캐릭터를 크게(`rn-stage`), 아래에 아이템 `rn-slot` 3열, 각 칸 `rn-anim-pop` + `style="animation-delay"`를 칸 순서대로(0.1초 간격).
## home.js
- S4: 주인공 카드에 장면. 시안 02의 `.hero`처럼: 배경 `app/assets/ui/bg-home-dawn.jpg`(CSS background, 쉼표 대체값 `var(--grad-dawn)`), 아래쪽 어두운 그라데이션 위에 이름(28px 900, 흰 글자)·단계 점(`●●○○○`)·다음 단계 막대(`engine.stageProgress`)와 "다음 문턱까지 N.N"을 카드 안 왼쪽 아래에. 캐릭터 높이 약 260, 발밑 `rn-stage__floor`. 말풍선은 오른쪽 위. 기존 카드 밖 이름·단계 줄은 제거.
- S11: "새 기록이 들어왔어요" 카드는 하나의 누르는 카드(`rn-card--sun`, 카드 전체가 button)로: 제목, "5.2km · 32분", 오른쪽 화살표, 누르면 기존 "성장에 반영하기"가 하던 일(`ctx.applyRun` 시트)을 한다. "오늘의 훈련 보기"는 작은 글자 링크(`rn-btn--ghost rn-btn--sm`)로 카드 아래에.
- S15: 인사말 `--fs-20`, 360px 폭에서 한 줄(이름이 길면 말줄임).
공통: 새 색 직접 쓰기 금지, 의학적 표현 금지. 끝나면 `node --input-type=module --check`로 문법을 본다.
