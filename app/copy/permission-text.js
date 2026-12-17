// 권한 설명 문구 — 플랫폼 공통 한 곳 (2026-11-21).
// 앱 안 안내 창(core/permissions.js), iOS Info.plist(`mobile/scripts/apply-permission-copy.mjs`가 이 값을 써 넣음),
// 헬스 커넥트 개인정보 안내 페이지(`mobile/scripts/sync-web.mjs`가 만듦)가 모두 이 파일을 읽는다. 문구를 고칠 때는 여기만 고친다.
// 이 파일은 import 없이 순수 값만 둔다(node 스크립트에서도 불러짐). 말투는 design/D1-말투기준.md(해요체).

export const STORE_NAME = { android: '헬스 커넥트', ios: '건강 앱' };

export const SETTINGS_PERMISSIONS = {
  heading: '권한 안내',
  required: '가져올 때 필요',
  optional: '사용하는 기능에 따라 선택',
  locationNeeded: '러니로 직접 기록하려면 위치가 필요해요. 워치 기록만 가져오면 없어도 돼요.',
  healthTitle: '달린 기록 읽기',
  healthNeeded: '워치 기록을 가져올 때 필요해요.',
  photo: '인증 이미지·영상을 저장하거나 보낼 때 써요. 처음 저장할 때 물어요.',
  // 2026-12-18: 지금은 평균 심박을 기록에 저장만 하고 엔진이 쓰지 않는다(engine/에 avgHeartRate 없음). 실제에 맞춤
  heartRate: ['심박', '허용하면 기록에 평균 심박도 저장해요. 지금은 성장을 계산할 때 쓰지 않아요.'],
  notifications: ['알림', '안드로이드에서 기록하는 동안 시간과 거리를 보여 줘요. 기록을 끝내면 사라져요. 알림을 꺼도 기록돼요.'],
  webSoon: '폰 앱에서 쓸 수 있어요',          // 브라우저(웹) 화면에서만 붙는다
  androidOnly: '안드로이드 앱에서 쓸 수 있어요', // 아이폰 앱의 알림 칸
  keepUsing: '선택 권한을 거부해도 앱을 계속 쓸 수 있어요.',
  details: [
    '러니로 처음 기록할 때 위치를 물어요. 사진은 처음 인증을 저장할 때 안내해요.',
    '워치 기록을 처음 가져올 때 달린 기록 읽기를 물어요. 심박과 워치에 저장된 달린 길은 따로 고를 수 있어요.',
    '안드로이드에서 달린 기록 읽기를 허용하면, 앱을 열 때 최근 5주 안에 새로 달린 기록을 읽어 와요. 직접 눌러야 성장에 반영돼요.',
    '안드로이드에서 달리기를 기록할 때 알림을 물어요.',
  ],
};

export const LOCATION = {
  title: '위치', ask: '위치를 써도 될까요?',
  // 한 줄 요약: iOS NSLocationWhenInUseUsageDescription
  short: '달리는 동안 달린 길을 이 기기에 기록해요. 공유할 때는 출발·도착 근처가 가려져요.',
  notice: [SETTINGS_PERMISSIONS.locationNeeded, '달린 길은 이 기기에만 저장돼요. 공유할 때는 출발·도착 근처가 자동으로 가려져요.', '허용하지 않아도 견본 기록과 파일 가져오기는 쓸 수 있어요.'],
  androidNotice: '화면이 꺼져도 기록돼요. 알림에는 시간과 거리가 보여요. 알림을 거부해도 기록돼요.',
  how: '브라우저 주소창 왼쪽의 자물쇠(또는 설정 아이콘)를 누르고 "위치"를 "허용"으로 바꿔 주세요.',
  howApp: '폰 설정 → 앱 → runee → 권한 → 위치에서 허용해 주세요.',
};

export const PHOTO = {
  title: '사진(저장·공유)', ask: '인증 이미지를 저장하거나 보내도 될까요?',
  // iOS NSPhotoLibraryAddUsageDescription
  short: '만든 인증 그림과 영상을 사진 보관함에 저장해요.',
  notice: ['만든 인증 이미지·영상은 이 기기에 내려받거나 다른 앱으로 보내요.', '웹에서는 따로 허락 창이 뜨지 않아요. 폰 앱에서는 공유 창에서 저장할 곳을 골라요.'],
  how: '웹에서는 따로 허락할 것이 없어요. 파일 저장은 브라우저의 다운로드 설정을 따라요.',
};

/** 건강 기록 읽기. store = 플랫폼의 저장소 이름(헬스 커넥트 / 건강 앱) */
export const health = store => ({
  title: SETTINGS_PERMISSIONS.healthTitle, ask: `${store}에서 달린 기록을 읽어도 될까요?`,
  // iOS NSHealthShareUsageDescription
  short: `달린 시간과 거리를 ${store}에서 읽어 캐릭터 성장에 반영해요. 가입하기 전의 기록은 내 평소 달리기를 아는 데만 써요. 읽기만 하고, 건강 기록은 광고나 구매 권유에 쓰지 않아요.`,
  notice: [
    SETTINGS_PERMISSIONS.healthNeeded,
    `달린 시간과 거리를 ${store}에서 읽어요. 읽기만 하고, ${store}에 쓰지는 않아요.`,
    '가입한 날부터의 기록은 성장에 반영해요. 그 전날까지의 기록은 내 평소 달리기를 아는 데 써요.',
    ...(store === STORE_NAME.android ? [
      // 2026-12-18: 실제 읽는 범위에 맞춤(health-import.js: 자동 5주, 누를 때 가입 8주 전부터 최대 104주, 기준 기록이 없으면 52주까지)
      `허용하면 앱을 열 때 최근 5주 안에 새로 달린 기록을 ${store}에서 읽어 와요. 직접 눌러야 성장에 반영돼요.`,
      '가져오기를 누르면 가입하기 8주쯤 전 기록부터 읽어요. 평소 기록이 모자라면 1년 전까지 찾아봐요.',
      '심박과 달린 길, 30일 넘은 기록은 선택이에요. 거부해도 최근 기록은 가져올 수 있어요.',
    ] : ['심박과 달린 길은 선택이에요.']),
    '건강 기록은 광고, 구매 권유, 협찬사 제공에 쓰지 않아요.',
  ],
  how: `${store}의 "앱 권한"(또는 앱별 접근 설정)에서 runee를 골라 허용해 주세요.`,
});

/** 권한 목록 — 어느 플랫폼 항목이 어느 문구를 쓰는지(결과 문서의 표와 같다) */
export const MANIFEST_MAP = [
  { need: '위치(러니로 직접 기록할 때 필요)', android: 'ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION, FOREGROUND_SERVICE, FOREGROUND_SERVICE_LOCATION, POST_NOTIFICATIONS', ios: 'NSLocationWhenInUseUsageDescription', text: 'LOCATION.short' },
  { need: '건강 기록 읽기', android: 'health.READ_EXERCISE, READ_DISTANCE, READ_HEART_RATE, READ_EXERCISE_ROUTES(선택, 안드로이드 14+), READ_HEALTH_DATA_HISTORY', ios: 'NSHealthShareUsageDescription', text: 'health(store).short' },
  { need: '사진 저장', android: '(필요 없음 — 공유 창 사용)', ios: 'NSPhotoLibraryAddUsageDescription', text: 'PHOTO.short' },
];
