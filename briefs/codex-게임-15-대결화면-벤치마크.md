# Codex 지시: 대결 화면에 벤치마크 반영 (게임 방 15, 화면)

작업 폴더는 runee 프로젝트 맨 위. 쉬운 한국어. 설치·바깥 라이브러리 금지. **고칠 수 있는 곳: `app/game/`만.** 같은 시간에 다른 작업이 `engine/`을 고치고 있으니 그 폴더는 읽기만 한다.

읽을 것: `research/41-벤치마크-방별-전달사항.md`의 "디자인 방" 절(구경 연출·승패 카드·한도 화면), `app/game/index.js`, `lib/watch.js`, `lib/result.js`, `lib/data.js`, `game.css`, 그림 저장·공유 방식 참고 `app/run/lib/export.js`(**읽기만, import하지 않는다** — 같은 방식을 `app/game/lib/share.js`에 따로 만든다), 앱의 `ctx.setImmersive`(`app/core/app.js` 81줄).

## 할 일

1. **몰입 화면:** 관전·결과 연출 단계에서 `ctx.setImmersive?.(true)`, 출전·작전으로 돌아갈 때와 `unmount`에서 `ctx.setImmersive?.(false)`. `ctx.setImmersive`가 없으면(dev.html) 지금처럼 `document.body.dataset.immersive`를 쓴다.
2. **접전 연출만:** 엔진이 곧 `replay.closeFinish = { close, ids, gapSec, fromT }`를 준다(엔진 1.6. 아직 없으면 `replay.frames` 마지막 10%에서 1·2위의 결승 시간 차 ≤ 1.5초로 화면에서 계산하는 대체 코드를 둔다). `close`일 때만 `fromT`부터 재생 속도 0.5배 + 두 선수 쪽으로 확대(1.15배) + "접전!" 자막. 접전이 아니면 지금의 막판 연출만(느린 화면·확대 없음). 연출은 결과를 바꾸지 않는다. **"결과 바로 보기"는 언제나 눌린다**(느린 화면 중에도). 움직임 줄이기 설정이면 느린 화면·확대 끔.
3. **결과 한 장 그림:** `app/game/lib/share.js` — 캔버스로 1080×1350 PNG를 그린다: 위에 코스 이름·날짜, 큰 순위("2위"), 내 캐릭터(서 있는 그림, `ctx.character.image`가 있으면 그것, 없으면 견본 그림), 내 기록과 1위와의 차, 상위 3명 이름과 기록(내 줄 강조), 승부 구간 한 줄, 아래에 작은 "runee"와 "연습 상대와의 대결" 표시. 글꼴은 기기 글꼴(Pretendard, Noto Sans KR, Malgun Gothic). **상대 이름 가리기** 선택(기본 켬): 켜면 "연습 상대 1" 식으로. 결과 화면에 "결과 그림 저장·공유" 단추 → 미리보기(가리기 토글 포함) → 저장(폰은 `navigator.share`의 파일 공유, 안 되면 내려받기). 파일 이름 `runee-battle-YYYYMMDD-<코스>-<순위>.png`.
4. **한도 화면 원칙:** 대결 화면 어디에도 상점·결제 안내를 두지 않는다(지금 없는지 확인). 결과 보상 칸 문구는 그대로.
5. "연습 상대" 표시는 유지(서버 대결은 준비 중).
6. `node --input-type=module -e "import('./app/game/index.js').then(m=>console.log(typeof m.mount))"`가 function. `share.js`의 그림 그리기는 node에서 캔버스가 없으면 조용히 건너뛰게.

마지막 답변: 바꾼 파일, 항목별 반영, 브라우저에서 확인할 점(게임 방 Claude가 직접 본다).
