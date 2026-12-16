export const healthCopy = storeName => ({
  get intro() { return `${storeName()}에서 달린 기록을 읽어 와요.`; },
  // 처음 설정 중에는 지난 기록에서 내 평소 달리기를 읽고, 가입한 뒤에는 그 뒤에 달린 기록을 가져온다
  button: '달린 기록 가져오기',
  buttonBaseline: '평소 달리기 수준 알아보기',
  baselineRule: '지난 기록은 평소 수준을 아는 데만 써요.',
  /** 평소 달리기 한 줄: 기록 수·기간·평소 속도·시간 */
  baseline: b => `지난 기록 ${b.count}개(${shortDate(b.from)}~${shortDate(b.to)})를 읽었어요. 평소 1km에 ${paceText(b.paceSecPerKm)}, 한 번에 ${b.usualMinutes}분쯤 달렸네요.`,
  baselineFew: n => `지난 기록 ${n}개를 읽었어요. 기록이 적어서 처음 몇 번은 보통 강도로 봐요.`,
  baselineNone: '지난 달리기 기록이 없어요. 달릴수록 내 기준이 잡혀요.',
  baselineOld: '오래된 기록이라 참고로만 써요. 다시 달리면 기준이 새로 잡혀요.',
  working: '기록을 읽는 중이에요',
  get none() { return '가져올 새 달리기 기록이 없어요.'; },
  get noneIos() { return `가져올 새 기록이 없거나 ${storeName()} 권한이 꺼져 있어요.`; },
  get noHealth() { return `${storeName()}가 이 폰에 없어요. 설치한 뒤 다시 눌러 주세요.`; },
  get denied() { return `달린 기록을 읽지 못했어요. 앱에 있는 기록은 그대로예요. ${storeName()}에서 허용한 뒤 다시 눌러 주세요.`; },
  get failed() { return `${storeName()}에서 기록을 읽지 못했어요. 앱에 있는 기록은 그대로예요. 잠시 뒤 다시 눌러 주세요.`; },
  added: n => `달린 기록 ${n}개를 가져왔어요.`,
  // 가져온 수와 반영할 수가 다르면 둘 다 말한다(6km + 100m를 "1개를 가져왔어요"라고 했다, 2026-12-17 반박 검사)
  addedPending: (n, waiting = n) => waiting < n ? `달린 기록 ${n}개를 가져왔어요. ${waiting}개는 홈에서 성장에 반영할 수 있어요.` : `달린 기록 ${n}개를 가져왔어요. 홈에서 성장에 반영할 수 있어요.`,
  manualNote: n => `직접 입력한 기록 ${n}개는 뺐어요.`,
  mergedNote: n => `겹치는 기록 ${n}개는 하나로 합쳤어요.`,
  routesDropped: n => `기록은 저장됐어요. 공간이 모자라 달린 길 ${n}개는 빠졌어요. 공간을 비운 뒤 다시 가져오면 길이 채워져요.`,
  applyDeferred: '기록은 저장됐어요. 공간을 비운 뒤 홈에서 성장에 반영할 수 있어요.',
  galaxyWatch: '갤럭시 워치는 삼성 헬스 앱에서 헬스 커넥트 연결을 켜 두면 기록이 넘어와요.',
  webSoon: '폰 앱에서 쓸 수 있어요.',
});

const shortDate = iso => { const [, m, d] = String(iso).split('-'); return `${Number(m)}월 ${Number(d)}일`; };
const paceText = sec => `${Math.floor(sec / 60)}분${sec % 60 ? ` ${sec % 60}초` : ''}`;
