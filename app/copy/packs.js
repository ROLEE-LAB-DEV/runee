// 인물 꾸러미 받기 문구 (개발 방, 2026-11-28). 기준: design/D1-말투기준.md (본문 48자 안쪽, 단추 10자 안쪽, 오류는 세 마디)
const mb = bytes => { const v = bytes / 1048576; return `${v < 0.1 ? '0.1' : v < 10 ? v.toFixed(1) : Math.round(v)}MB`; };

export const packs = {
  mb,
  title: '옷 그림 받기',
  ask: bytes => `이 옷을 보려면 그림 ${mb(bytes)}를 받아요.`,
  askMany: (bytes, n) => `옷 그림 ${n}개, ${mb(bytes)}를 받아요.`,
  keep: '받은 그림은 이 폰에 남아 통신 없이도 보여요.',
  cellular: '지금 모바일 데이터예요. 데이터 요금이 들 수 있어요.',
  wifi: '와이파이로 받아요.',
  unknownNet: '와이파이가 아니면 데이터 요금이 들 수 있어요.',
  get: '받기', later: '나중에', retry: '다시 시도', close: '닫기', hide: '숨기기',
  checking: '받을 크기를 확인하고 있어요.',
  progress: (done, total) => `받는 중 · ${mb(done)} / ${mb(total)}`,
  done: '옷 그림을 받았어요.',
  // 실패: 무엇이 됐나 · 그대로인 것 · 할 일
  failTitle: '받지 못했어요',
  failKept: '지금 입은 옷은 그대로예요.',
  fail: {
    offline: '연결이 안 돼서 옷 그림을 받지 못했어요.',
    space: '저장 공간이 모자라 옷 그림을 받지 못했어요.',
    broken: '받은 그림이 온전하지 않아 쓰지 않았어요.',
    missing: '이 옷 그림을 아직 받을 수 없어요.',
    other: '옷 그림을 받지 못했어요.',
  },
  failDo: {
    offline: '연결을 확인하고 다시 시도해 주세요.',
    space: '공간을 비운 뒤 다시 시도해 주세요.',
    broken: '잠시 뒤 다시 시도해 주세요.',
    missing: '앱을 새 판으로 바꾼 뒤 다시 시도해 주세요.',
    other: '잠시 뒤 다시 시도해 주세요.',
  },
  // 옷장·옷 카드: 가졌지만 이 폰에 그림이 없는 옷
  needTag: '받아야 보여요',
  fetch: '그림 받기',
  // 앱을 열었을 때 입은 옷 그림이 없을 때(백업을 다른 폰에서 되살린 때)
  restoreTitle: '입은 옷 그림 받기',
  restoreBody: '이 폰에는 입은 옷 그림이 아직 없어요.',
  restoreNow: '그림을 받기 전에는 기본 반팔로 보여요.',
  // 몸 꾸러미(2026-12-10): 내 러너의 새 모습(4~9단계) 그림. 묻지 않고 받는다(약 2.5MB). 못 받아도 가진 그림으로 보인다
  body: {
    loading: '새 모습 그림을 받는 중이에요.',
    loadingSub: '받기 전에는 가장 가까운 모습으로 보여요.',
    failed: { offline: '새 모습 그림을 받지 못했어요.', space: '저장 공간이 모자라 새 모습 그림을 받지 못했어요.', broken: '받은 새 모습 그림이 온전하지 않았어요.', missing: '새 모습 그림을 아직 받을 수 없어요.', other: '새 모습 그림을 받지 못했어요.' },
    failedSub: '지금은 가장 가까운 모습으로 보여요. 연결되면 다시 받을 수 있어요.',
    retry: '다시 받기',
    // 설정 > 받은 그림 자료
    settingsTitle: '받은 그림 자료',
    settingsHint: '내 러너의 새 모습 그림이에요. 4단계부터 쓰는 그림을 이 폰에 받아 둬요.',
    settingsName: '내 러너 새 모습(4~9단계)',
    state: { ready: '받았어요', loading: '받는 중', waiting: '와이파이에서 받아요', idle: '아직 안 받았어요', failed: '받지 못했어요' },
    settingsGet: '받기',
    settingsNone: '이 판은 그림이 앱 안에 모두 있어요.',
  },
  // 헤어·체형을 바꿀 때: 입은 옷을 새 러너로 받아야 바꿀 수 있다
  hairTitle: '새 러너의 옷 그림 받기',
  hairAsk: bytes => `가진 옷을 새 러너로 보려면 그림 ${mb(bytes)}를 받아요.`,
  hairKept: '받기 전까지 지금 러너 그대로예요.',
};
