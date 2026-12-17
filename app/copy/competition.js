// 0.1초 단위로 말하되, 실제 차이가 있으면 0이 아니라 0.1초로(결과표와 "같은 기록"이 어긋났다, 2026-12-17 버그 사냥 4-4)
const tenths = seconds => { const abs = Math.abs(Number(seconds) || 0); const r = Math.round(abs * 10) / 10; return r === 0 && abs > 1e-6 ? 0.1 : r; };

export const competition = {
  // 처음 대결하는 사람의 리그 줄(2026-12-14): 본 적 없는 아래 리그에서 올라왔다고 하지 않고 시작 칸만
  firstLeague: league => `${league}에서 시작해요`,
  viewBattle: '대결 보기',
  battlesLater: '리그·컵 대결은 다음 업데이트에서 열려요.',
  recordsLater: '기록 대회 신청은 다음 업데이트에서 열려요.',
  recordPending: '신청은 다음 업데이트에서 열려요.',
  viewGuide: '안내 보기',
  viewContestGuide: name => `${name} 안내 보기`,
  // 경기 전 예상(같은 리그 몇 명보다 빠름, 미리 달려 본 순위 범위)과 그 결과 비교 문구는 지웠다(2026-12-16 원칙 17: 결과를 미리 알려 주지 않는다)
  settling: '막 올라왔으니 처음 세 경기는 바로 아래에서 달리던 러너들도 섞여 달려요.',
  // 대결 땀방울(2026-12-12 경제 정리 1차): 그 주 첫 공식 대결 세 판에 5씩, 최근 7일 안에 달린 날이 있을 때만
  weekSweatLeft: n => `이번 주에 땀방울을 받는 공식 대결이 ${n}판 남았어요.`,
  // 안 달린 채 세 판을 치른 주도 끝나므로 "다 받았어요" 대신 "여기까지예요"(2026-12-17 결정 ㉯, 반박 검사 ⑮)
  weekSweatDone: '이번 주 대결 땀방울은 여기까지예요. 메달과 기록은 그대로 쌓여요.',
  waitingRun: '반영할 기록이 있어요.',
  goHome: '홈으로',
  // 실제 기준은 "최근 7일 안에 하루 10분 이상 달린 날"이다. "이번 주에 한 번"은 1.5km 9분처럼 안 되는 경우를 됨처럼 읽혔다(2026-12-17 반박 검사 ⑯)
  // 안 달린 채 치른 판도 그 주 세 판에 든다(2026-12-17 결정 ㉯). "다시 모여요"는 나중에 달리면 받을 것처럼 읽혀, 먼저 달려야 한다는 말로 바꿨다
  weekSweatRest: '10분 이상 달리고 나서 대결해야 땀방울을 받아요.',
  weekSweatCount: (n, of) => `이번 주 ${['첫', '두 번째', '세 번째', '네 번째', '다섯 번째'][n - 1] ?? n + '번째'} 판이에요. 땀방울은 한 주에 ${['한', '두', '세', '네', '다섯'][of - 1] ?? of} 판까지 받아요.`,
  weekSweatDoneAfter: '이번 주 대결 땀방울은 여기까지예요. 다음 주 월요일부터 다시 모여요.',
  recordSaved: '순위와 기록은 지난 대결에 남았어요.',
  practiceNoReward: '연습 판이라 보상은 없어요.',
  officialRecord: '공식 기록',
  /** 라이벌과의 차이(2026-12-12 2~4주차): "· 54.9초 뒤"는 누가 뒤인지 헷갈려서 문장으로. gap = 나 − 라이벌(양수면 내가 늦음) */
  rivalSentence: (name, seconds, expected = false) => {
    const gap = tenths(seconds);
    if (gap === 0) return `라이벌 ${name}, 같은 ${expected ? '예상 기록' : '기록'}이에요`;
    return expected ? `라이벌 ${name}보다 예상 기록이 ${gap}초 ${seconds > 0 ? '느려요' : '빨라요'}`
      : `라이벌 ${name}보다 ${gap}초 ${seconds > 0 ? '늦었어요' : '빨랐어요'}`;
  },
  gap: (seconds) => {
    const gap = tenths(seconds);
    return gap === 0 ? '같은 기록' : `${gap}초 ${seconds > 0 ? '뒤' : '앞'}`;
  },
  rival: (name, gap) => competition.rivalSentence(name, gap, true),
  /** 출전 화면 라이벌 줄(2026-12-17 원칙 17 결정): 예상 대신 이 코스에서 지난번 결과만. gap = 나 − 라이벌, 없으면 이름만 */
  rivalLast: (name, gap) => {
    if (!Number.isFinite(gap)) return `라이벌 ${name}`;
    const abs = tenths(gap);
    return abs === 0 ? `라이벌 ${name}, 지난번엔 같이 들어왔어요` : `라이벌 ${name}, 지난번엔 ${abs}초 ${gap > 0 ? '뒤졌어요' : '앞섰어요'}`;
  },
  rivalTrend: (gaps) => `라이벌과 지난 경기 · ${gaps.map(competition.gap).join(' → ')}`,
  rivalResult: ({ name, gapSec }) => competition.rivalSentence(name, gapSec),
  pastRank: rank => `4주 전의 나였다면 ${rank}위였을 거예요.`,
  pastTime: seconds => `4주 전의 나보다 ${seconds}초 빨랐어요.`,
  bestByCourse: '코스별 최고 기록',
  growthTitle: '4주 전과 지금',
  growthPast: '4주 전',
  growthNow: '지금',
  growthUnavailable: '시작하고 4주 뒤부터 비교할 수 있어요.',
  /** 쉬는 동안·되찾는 동안에는 줄어든 숫자를 표로 견주지 않는다(2026-12-12 2달째, 원칙 9-1) */
  // 2026-12-13: 내 리그 칸의 "쉬어 가는 중이에요. 리그·배지는 그대로예요."와 같은 말을 되풀이하지 않게 견주기 얘기만 남겼다
  growthResting: '다시 달리기 시작하면 4주 전과 견줘 보여 드릴게요.',
  growthRegaining: '다시 올라오는 중이에요. 4주 전만큼 오르면 견줘 보여 드려요.',
  expectedRiver: '강변 5km 예상 기록',
  meanStats: '평균 능력치',
  runDays: '최근 4주 달린 날',
  days: count => `${count}일`,
  collectionSkin: name => `한정 스킨 「${name}」`,
  podium: '시상대',
  thisMatch: '이번 경기', ofPlayers: n => '위 / ' + n + '명',
  personalFinish: '내 기록',
  rivalTag: '라이벌',
  medal: '메달',
  previousMedals: names => '지난 공식 대결 · ' + names.join(', '),
  medalWon: name => `${name} 땄어요`,
  otherMedalsWon: names => `${names.join(', ')}도 땄어요`,
  medalEquipped: '장착했어요',
  medalCapped: '장비 효과 최대치라 일부만 더해져요',
  changeMedal: '메달은 꾸미기에서 바꿀 수 있어요.',
  confirm: '확인',
};
