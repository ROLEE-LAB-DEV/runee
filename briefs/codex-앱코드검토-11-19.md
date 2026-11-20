# Codex 지시: 오늘 바뀐 앱 코드 검토 (읽기 전용, 2026-11-19 밤)

너는 runee 웹 앱의 코드 검토자다. **파일을 고치거나 만들지 말고 읽기만 한다.** 답은 한국어로, 마지막 메시지에 전부 쓴다.

## 배경
- `app/`은 빌드 없는 순수 HTML·CSS·JS(ES 모듈) 웹 앱이다. 폴더와 방 사이의 약속은 `app/README.md`.
- 오늘 여러 작업 방이 동시에 고쳤다: 화면(`app/screens/`, `app/core/`, `app/design/`), 달리기 동작·경주 화면(`app/game/`, `app/character/`), 인증(`app/run/`). 그래서 **방 사이의 이음새**(store 키 모양, 함수 이름·인자, 불러오는 순서, 비동기 경합)에서 버그가 나기 쉽다.
- 바뀐 파일: `git diff --name-only HEAD -- app`의 JS·CSS·HTML 46개와, 새 파일 `app/core/appearance.js`, `badges.js`, `contest-log.js`, `onboarding-data.js`, `permissions.js`, `pet.js`, `app/game/lib/scene.js`, `app/run/lib/skin-preview.js`, `skins.js`, `app/run/tools/check-runners.html`. `git diff HEAD -- app`으로 바뀐 내용을 본다(그림 파일은 무시).
- 시험은 통과한다: `node --test engine/test/`(122), `node --test app/run/test/*.test.js`(140). 시험이 잡지 못한 것을 찾는 것이 목적이다.

## 찾을 것 (심각한 순서로)
1. 화면이 깨지거나 멈추는 오류: 정의되지 않은 값, 없는 함수 호출, 잘못된 import 경로, 처음 상태(자료 없음)에서만 나는 오류, 예전에 저장된 자료(옛 store 모양, 예: `settings.artPack`, 옛 아이템 id, 옛 펫 id)를 읽을 때의 오류.
2. 자료가 틀리게 저장되는 것: 땀방울·장비·배지·펫 친밀도·대회 기록장이 두 번 쌓이거나 안 쌓이는 경우, 저장 도중 실패 시 반쯤만 바뀌는 경우.
3. 방 사이 약속 위반: `app/README.md`에 적힌 함수 모양·store 키와 실제 코드가 다른 곳.
4. 원칙 위반 문구: `app/README.md` 10절의 쓰지 않는 말(측정, 부상 위험, 근력, 과훈련, 실패, 놓쳤어요 등), 쉰 날수를 숫자로 보여 주기, 한도 화면의 상점 안내, 돈으로 성능 장비를 파는 흔적(원칙 5: 능력치 장비는 팔지 않는다).
5. 성능: 매 프레임 큰 그림을 다시 그리거나, 같은 그림을 여러 번 받는 곳.

## 답의 모양
- 먼저 읽을 5줄.
- 표: 번호 | 심각도(높음/중간/낮음) | 파일:줄 | 무엇이 문제인가 | 어떤 상황에서 터지나(구체적 입력·상태) | 고치는 방법 한 줄.
- 확실하지 않은 것은 [미확인]으로 따로. 추측으로 개수를 채우지 않는다. 문제가 없으면 없다고 쓴다.
