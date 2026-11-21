# 폰 연결 점검 도구 (2026-11-21)

폰을 PC에 꽂기만 하면 설치부터 화면 흐름·뒤로 가기·화면 껐다 켜기까지 대부분 자동으로 돌아가요. 쓰는 것은 이미 깔린 `adb`(`C:\Users\user\android-dev\sdk\platform-tools`)와 Node뿐이고, 새 프로그램은 필요 없어요.

## 사용자가 할 일 (한 번만)

1. 폰 **설정 → 휴대전화 정보 → 소프트웨어 정보 → 빌드번호**를 일곱 번 눌러 개발자 모드를 켜요.
2. **설정 → 개발자 옵션 → USB 디버깅**을 켜요.
3. USB 케이블로 PC에 꽂고, 폰에 "이 컴퓨터의 USB 디버깅을 허용할까요?"가 뜨면 **항상 허용 체크 → 허용**. USB 모드는 "파일 전송".
4. 화면 잠금은 **점검하는 동안만 "없음"(또는 켠 채로 두기)** 으로 해 두세요. PIN이 걸려 있으면 화면을 껐다 켜는 시험이 잠금 화면에서 멈춰요.
5. APK가 오래됐다면 먼저 `mobile` 폴더에서 `npm run build:debug`(`app/안드로이드-시험하기.md`).

## 나머지를 도는 한 명령

```powershell
node tools/phone/run.mjs
```

순서대로 이렇게 해요.

1. 폰 연결·기기 정보(기종, 안드로이드, **웹뷰 버전**, 헬스 커넥트 설치 여부)
2. `mobile/out/runee-debug.apk` 설치(`install -r`), 위치 권한 미리 허용
3. 앱 자료를 지우고 새로 실행(처음 켠 폰 상태)
4. **화면 흐름 점검**(`tools/smoke`의 흐름을 폰 웹뷰에 그대로): 처음 설정 → **헬스 커넥트 허락 창**(폰 자체 화면은 `uiautomator`로 읽어 "모두 허용 → 허용"을 눌러요) → 지난 8주 가져오기 → 성장 연출 → 다시 가져오기(중복 없음) → 위치 기록(가짜 강변 길을 흘려 넣음) → 인증 공유·저장(폰 공유 창은 캡처하고 뒤로 가기로 닫음) → 백업·요약 내보내기
5. **버튼·상태 시험**: 뒤로 가기(팝업이 닫히는지, 앞 화면으로 가는지), 화면 껐다 켜기, 다른 앱(설정) 갔다 오기 — 앱이 다시 시작됐는지 기록
6. `logcat`을 앱 것만 걸러 저장(충돌·웹뷰 콘솔 오류 개수 포함)

결과는 `tools/phone/결과/날짜/`(git 제외)에 남고, 한눈에 보는 것은 **`요약.md`** 예요.

| 파일 | 내용 |
| --- | --- |
| `요약.md` | 기기 정보 + ✅/❌ 한 줄씩 + 실패한 흐름 단계 |
| `흐름점검.md`, `폰-NN.png` | 화면 흐름 점검 보고서와 단계별 폰 화면 캡처 |
| `조작기록.md`, `조작-NN-누르기전.png`, `공유창-NN.png` | 폰 자체 화면에서 무엇을 눌렀는지(누르기 전 캡처 포함), 공유 창이 뜬 캡처 |
| `앱로그.txt` | 앱 것만 거른 logcat |
| `기기정보.md` | 기종·안드로이드·웹뷰 |

## 부분만 돌리기

```powershell
node tools/phone/run.mjs info                 # 연결과 기기 정보만
node tools/phone/run.mjs install              # APK 설치만
node tools/phone/run.mjs smoke --km 3         # 흐름 점검만(위치 기록을 강변 3km로)
node tools/phone/run.mjs buttons              # 뒤로 가기·화면 껐다 켜기·다른 앱 시험만(앱 자료는 그대로)
node tools/phone/run.mjs all --fresh          # 앱 자료를 지우고 처음 설정부터 흐름 점검
node tools/phone/run.mjs all --no-install     # 설치 건너뛰기
node tools/phone/run.mjs ui                   # 지금 폰 화면의 글자·단추 목록(허락 창 점검용)
node tools/phone/run.mjs shot                 # 폰 화면 캡처
node tools/phone/run.mjs gfx --seconds 15     # 폰에서 직접 쓰는 동안 밀린 프레임 재기(경주 화면 등)
```

- **기본 실행은 폰의 runee 앱 자료를 지켜요.** 처음 설정부터 도는 흐름 점검은 `--fresh`를 붙일 때만 돌고, 그때는 앱 자료를 지워요(먼저 설정 → 백업 파일 만들기).
- 폰이 둘 이상이면 `--serial 기기번호`(또는 환경 변수 `RUNEE_SERIAL`). adb 위치가 다르면 `RUNEE_ADB`.
- 이미 앱을 열어 둔 채 `node tools/smoke/run.mjs --phone`으로 흐름 점검만 직접 돌릴 수도 있어요(결과는 `--out 폴더`).

## 어떻게 동작하나

- **웹뷰 원격 조종**: 디버그 앱의 웹뷰는 폰 안에 소켓 `webview_devtools_remote_<앱 프로세스>`를 열어요. `adb forward tcp:0 localabstract:…`로 PC 포트에 잇고 `http://127.0.0.1:포트/json/list`에서 앱 페이지를 찾아 크롬 개발 도구 프로토콜(CDP)로 조종해요(`tools/phone/webview.mjs`). PC 크롬용 연결부(`tools/smoke/browser.mjs`)와 같은 `Cdp` 클래스를 그대로 써서, 점검 흐름(`tools/smoke/flow-native.mjs`)은 PC 크롬·폰 웹뷰 어느 쪽이든 같아요: `node tools/smoke/run.mjs --native`(PC 크롬 + 가짜 폰 플러그인) / `--phone`(진짜 폰).
- **위치 흉내**: CDP `Emulation.setGeolocationOverride`로 가짜 점을 1초 안팎 간격으로 흘려요(`tools/smoke/route.mjs`). 실제 GPS 대신 앱이 읽는 위치만 바꾸는 거라 폰을 들고 걷지 않아도 "달리는 중 → 끝 → 저장 → 인증 카드"가 돼요.
- **폰 자체 화면 조작**: 점검이 도는 동안 2초마다 앞 화면의 앱을 봐서, 앱이 아닌 화면(헬스 커넥트·권한 창)이 앞에 있으면 `uiautomator dump`로 글자를 읽고 "허용" 계열만 눌러요("허용 안 함"·"거부"는 절대 안 눌러요). 누르기 전 캡처와 누른 글자를 `조작기록.md`에 남겨요. 공유 창(chooser)이 뜨면 캡처한 뒤 뒤로 가기로 닫아요.

## 폰 없이 확인할 수 있는 것

- `node tools/phone/selftest.mjs` — adb 출력·uiautomator XML·웹뷰 소켓 읽기 자체 시험(폰 필요 없음).
- `node tools/smoke/run.mjs --native --width 412` — 같은 흐름을 PC 크롬에서 가짜 폰 플러그인으로.
- `node tools/smoke/perf.mjs` — 느린 폰 흉내 성능(CPU 4배). 자세한 것은 `tools/smoke/README.md`.

## 알아 둘 한계

- 폰 실기기 경로(`tools/phone/run.mjs`의 adb·웹뷰 연결·허락 창 누르기·뒤로 가기·화면 끄기)는 이 PC에 폰이 없어 **실제로 돌려 보지 못했어요.** 첫 실행에서 폰 기종마다 허락 창 글자·`dumpsys` 출력이 다르면 `ui.mjs`·`adb.mjs`의 글자·정규식을 고쳐야 할 수 있어요(`node tools/phone/run.mjs ui`로 화면 글자를 보면 쉬워요).
- 진짜 폰의 헬스 커넥트는 기록이 있는 만큼만 읽혀요. 가져오기 개수는 검사하지 않고 결과 글만 남겨요.
- 화면을 끈 채 위치 기록은 앱이 아직 지원하지 않아요(1차 범위 밖).
