# 앱 ID 바꾸는 순서 (2026-11-24, 출시 준비 묶음 2번)

> **2026-11-29 본기지: `app.runee.dev` → `app.runee.game`으로 바꿨다**(사용자 결정 `briefs/결정-2026-11-29.md`). 아래 순서에 없던 곳도 함께 바꿨다: 자바 파일은 4개(`RuneeTrackPlugin`·`RuneeTrackService` 포함)이고, 서비스 안의 동작 이름 5개(`…TRACK_START` 등), 그 경로를 읽는 시험 3개(`app/core/test/gps2`·`native-track`·`review56`), 폰 점검 도구 `tools/phone/adb.mjs`의 `PKG`. 다음에 또 바꿀 일이 있으면 `git grep "app.runee"`로 찾는다. 아래는 바꾸기 전의 안내 그대로다.

지금 앱 ID는 시험용 `app.runee.dev`다. **스토어 이름이 정해지면 비공개 시험 전에** 한 번만 바꾼다. 올린 뒤에는 못 바꾼다(바꾸면 다른 앱이 된다). 이번에는 바꾸지 않고, 바꿀 때의 순서만 적는다. `새ID`는 예를 들어 `app.runee` 같은 값이다.

## 먼저 알아 둘 것
- 폰 안의 자료(달린 기록·캐릭터)는 앱 ID와 앱 주소(`https://localhost`)에 묶여 있다. **ID를 바꾸면 새 앱은 옛 앱의 자료를 못 본다.** 지금 시험 폰에 쓰던 자료가 있으면 바꾸기 **전에** 옛 앱에서 설정 → 자료 옮기기 → 백업 파일 만들기를 해 둔다(달린 길도 옮기려면 "달린 길도 넣기"를 켠다).
- 새 ID는 소문자·숫자·점만 쓰고(`app.runee`), 점으로 두 칸 이상 나누며, 숫자로 시작하는 칸이 없어야 한다.
- 출시 앱 서명 열쇠(`mobile/keystore-release/`)는 ID와 상관없다(그대로 쓴다).

## 바꾸는 곳 (안드로이드)
1. `mobile/capacitor.config.json`: `"appId"` 한 줄.
2. `mobile/android/app/build.gradle`: `namespace = "…"`와 `applicationId "…"` 두 곳.
3. `mobile/android/app/src/main/res/values/strings.xml`: `package_name`, `custom_url_scheme` 두 줄.
4. 자바 파일의 폴더와 첫 줄: `mobile/android/app/src/main/java/app/runee/dev/` 안의 `MainActivity.java`, `RuneeMusicPlugin.java`를 새 ID 폴더(`app/runee/` 등)로 옮기고 각 파일 맨 위 `package …;`를 새 ID로 고친다. 폴더 모양이 ID와 같아야 한다.
5. `mobile/android/app/src/main/AndroidManifest.xml`에서 옛 ID가 적힌 곳이 있으면 바꾼다(`grep -rn "app.runee.dev" mobile/android/app/src` 로 남은 곳이 없는지 확인).
6. `mobile/ios/App/App.xcodeproj/project.pbxproj`의 `PRODUCT_BUNDLE_IDENTIFIER`(아이폰은 나중에, 안드로이드 ID와 같게 둔다).
7. 문서: `app/안드로이드-시험하기.md`의 `appId` 안내, `사업/스토어-등록-초안.md`.

## 바꾼 뒤 확인
1. `cd mobile && npm run build:debug`가 끝나는지, `npm run build:release`로 서명된 AAB가 나오는지.
2. 새 APK를 폰에 설치하면 옛 앱과 **따로 둘 다** 설치된다(ID가 다르므로). 옛 앱에서 만든 백업 파일을 새 앱의 설정 → 자료 옮기기 → 불러오기로 넣는다.
3. 새 앱에서 헬스 커넥트 권한 창과 설명 화면, 공유 창이 그대로 되는지 본다(권한 설명 화면은 `AndroidManifest.xml`의 `ACTION_SHOW_PERMISSIONS_RATIONALE`).
4. 옛 앱은 지운다.
