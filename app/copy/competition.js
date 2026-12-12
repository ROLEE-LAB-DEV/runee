export const competition = {
  viewBattle: '대결 보기',
  battlesLater: '리그·컵 대결은 다음 업데이트에서 열려요.',
  recordsLater: '기록 대회 신청은 다음 업데이트에서 열려요.',
  recordPending: '신청은 다음 업데이트에서 열려요.',
  viewGuide: '안내 보기',
  viewContestGuide: name => `${name} 안내 보기`,
  // 0명일 때(2026-12-12 2달째): "10명 중 0명보다 빨라요"는 어색해서, 리그에 막 올라온 사람에게 "아직 뒤쪽"으로 담백하게
  standing: ({ ahead, of }) => ahead > 0 ? `예상 기록이 같은 리그 ${of}명 중 ${ahead}명보다 빨라요.`
    : `예상 기록은 같은 리그 ${of}명 가운데 아직 뒤쪽이에요. 달릴수록 따라잡아요.`,
  // 2026-12-12(대결 공정감): 경기 전 예상을 둔 기록은 "보통 a~b위"를 문장으로. 예전 기록(forecast 없음)은 그대로
  aheadCount: ({ ahead, of, forecast }) => forecast ? `경기 전에는 보통 ${competition.rankRange(forecast)}쯤으로 봤어요.`
    : ahead > 0 ? `내 리그 ${of}명 기준 · ${ahead}명보다 빠른 예상 기록`
      : `내 리그 ${of}명 기준 · 예상 기록은 아직 뒤쪽`,
  /** 경기 전 예상 순위 범위(같은 판을 미리 여러 번 달려 본 분포에서 80% 이상) */
  rankRange: ({ low, high }) => low === high ? `${low}위` : `${low}~${high}위`,
  forecastPending: '이번 상대들과 미리 달려 보는 중이에요.',
  forecast: ({ low, high, runs, rivals }) => `이번 상대 ${rivals}명과 미리 ${runs}번 달려 보니 보통 ${competition.rankRange({ low, high })}쯤 했어요.`,
  planRange: (range) => `이 작전이면 보통 ${competition.rankRange(range)}쯤 해요.`,
  /** 결과 화면 한 줄: 경기 전 예상과 이번 순위를 한 문장으로 */
  forecastResult: (rank, { low, high }) => {
    const range = competition.rankRange({ low, high });
    if (rank < low) return `미리 달려 볼 때는 보통 ${range}쯤이었는데, 그보다 잘 달렸어요!`;
    if (rank > high) return `미리 달려 볼 때는 보통 ${range}쯤이었는데, 이번엔 ${rank - high}계단 아래로 들어왔어요.`;
    return `미리 달려 본 대로 ${range} 안에 들었어요.`;
  },
  settling: '막 올라왔으니 처음 세 경기는 바로 아래에서 달리던 러너들도 섞여 달려요.',
  settlingLineup: '이번엔 새로 만난 러너 4명과 바로 아래에서 달리던 러너 3명이 함께 달려요.',
  /** 라이벌과의 차이(2026-12-12 2~4주차): "· 54.9초 뒤"는 누가 뒤인지 헷갈려서 문장으로. gap = 나 − 라이벌(양수면 내가 늦음) */
  rivalSentence: (name, seconds, expected = false) => {
    const gap = Math.round(Math.abs(seconds) * 10) / 10;
    if (gap === 0) return `라이벌 ${name}, 같은 ${expected ? '예상 기록' : '기록'}이에요`;
    return expected ? `라이벌 ${name}보다 예상 기록이 ${gap}초 ${seconds > 0 ? '느려요' : '빨라요'}`
      : `라이벌 ${name}보다 ${gap}초 ${seconds > 0 ? '늦었어요' : '빨랐어요'}`;
  },
  gap: (seconds) => {
    const gap = Math.round(Math.abs(seconds) * 10) / 10;
    return gap === 0 ? '같은 기록' : `${gap}초 ${seconds > 0 ? '뒤' : '앞'}`;
  },
  rival: (name, gap) => competition.rivalSentence(name, gap, true),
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
  growthResting: '쉬어 가는 중이에요. 다시 달리면 4주 전과 견줘 보여 드려요. 리그·배지는 그대로예요.',
  growthRegaining: '다시 올라오는 중이에요. 4주 전만큼 오르면 견줘 보여 드려요.',
  expectedRiver: '강변 5km 예상 기록',
  meanStats: '평균 능력치',
  runDays: '최근 4주 달린 날',
  days: count => `${count}일`,
  collectionSkin: name => `한정 스킨 「${name}」`,
  podium: '시상대',
  thisMatch: '이번 경기', ofPlayers: n => '위 / ' + n + '명', leagueCompare: '경기 전 예상',
  personalFinish: '내 기록',
  rivalTag: '라이벌',
  medal: '메달',
  medalWon: name => `${name} 땄어요`,
  otherMedalsWon: names => `${names.join(', ')}도 땄어요`,
  medalEquipped: '장착했어요',
  medalCapped: '장비 효과 최대치라 일부만 더해져요',
  changeMedal: '메달은 꾸미기에서 바꿀 수 있어요.',
  confirm: '확인',
};
