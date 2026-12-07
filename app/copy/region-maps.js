// 권역(시·도) 지도 받기 문구 (2026-12-07). 기준: design/D1-말투기준.md (본문 48자 안쪽, 단추 10자 안쪽, 오류는 세 마디).
// 의학·측정 표현 없음. 받기를 고르지 않아도 달리기·인증은 그대로 된다는 것을 늘 함께 알린다.
// 0바이트는 0MB로, 아주 작은 값만 0.1MB로 올려 적는다(12-07 폰: 받기 전에 "합계 0.1MB"로 보이던 것)
export const mb = bytes => { const v = (bytes > 0 ? bytes : 0) / 1048576; return `${v === 0 ? '0' : v < 0.1 ? '0.1' : v < 10 ? v.toFixed(1) : Math.round(v)}MB`; };

export const regionMaps = {
  mb,
  // 달리기 전 묻는 카드
  askTitle: '이 근처 지도',
  ask: name => `이 근처(${name}) 지도가 아직 없어요. 받을까요?`,
  size: bytes => `약 ${mb(bytes)} · 한 번 받으면 통신 없이 써요.`,
  privacy: '서버에는 지역 이름만 가요. 내 위치는 보내지 않아요.',
  get: '받기',
  skip: '지도 없이 달리기',
  cellular: '지금 모바일 데이터예요. 데이터 요금이 들 수 있어요.',
  wifi: '와이파이로 받아요.',
  unknownNet: '와이파이가 아니면 데이터 요금이 들 수 있어요.',
  progress: (done, total) => `지도 받는 중 · ${mb(done)} / ${mb(total)}`,
  background: '받는 동안 달리기를 시작해도 돼요.',
  autoStart: name => `${name} 지도를 받고 있어요.`,
  done: name => `${name} 지도를 받았어요.`,
  // 달린 뒤 결과·인증 화면에서 한 번 더
  offer: name => `${name} 지도를 받으면 이 인증에 지도가 그려져요.`,
  offerGet: '지도 받기',
  offerLater: '괜찮아요',
  redrawn: '지도를 넣어 다시 그렸어요.',
  // 실패: 무엇이 됐나 · 그대로인 것 · 할 일
  fail: {
    offline: '연결이 안 돼서 지도를 받지 못했어요.',
    space: '저장 공간이 모자라 지도를 받지 못했어요.',
    broken: '받은 지도가 온전하지 않아 쓰지 않았어요.',
    missing: '이 지역 지도는 아직 받을 수 없어요.',
    aborted: '지도 받기를 멈췄어요.',
    other: '지도를 받지 못했어요.',
  },
  failKeep: '달리기와 인증은 그대로 돼요.',
  failDo: {
    offline: '연결을 확인하고 다시 시도해 주세요.',
    space: '공간을 비운 뒤 다시 시도해 주세요.',
    broken: '잠시 뒤 다시 시도해 주세요.',
    missing: '받을 수 있게 되면 설정에서 받을 수 있어요.',
    aborted: '설정 > 지도 받기에서 다시 받을 수 있어요.',
    other: '잠시 뒤 다시 시도해 주세요.',
  },
  retry: '다시 시도',
  close: '닫기',
  // 설정 > 지도 받기
  settings: {
    title: '지도 받기',
    intro: '지역 지도를 받아 두면 그 지역 인증에 지도가 그려져요.',
    bundled: '앱에 들어 있어요',
    installed: bytes => `받음 · ${mb(bytes)}`,
    notYet: bytes => `약 ${mb(bytes)}`,
    update: '새 판 있음',
    get: '받기',
    remove: '지우기',
    removeTitle: name => `${name} 지도 지우기`,
    removeBody: '지운 뒤에도 다시 받을 수 있어요. 지난 인증은 그대로예요.',
    removed: name => `${name} 지도를 지웠어요.`,
    total: bytes => bytes > 0 ? `받은 지도 합계 ${mb(bytes)}` : '아직 받은 지도가 없어요.',
    autoGet: '다음부터 묻지 않고 받기',
    autoGetHint: '지도가 없는 곳에서 달리기 탭을 열면 알아서 받아요.',
    autoUpdate: '와이파이에서 지도 자동 업데이트',
    autoUpdateHint: '받은 지역만, 와이파이일 때 새 판으로 바꿔요.',
    privacy: '받을 때 서버로 가는 것은 지역 이름뿐이에요. 위치는 폰 안에서만 써요.',
    source: '지도 © OpenMapTiles © OpenStreetMap contributors',
    off: '지금은 지도를 받을 수 없어요.',
  },
};
