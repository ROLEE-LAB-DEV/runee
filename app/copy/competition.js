export const competition = {
  viewBattle: '대결 보기',
  battlesLater: '리그·컵 대결은 다음 업데이트에서 열려요.',
  recordsLater: '기록 대회 신청은 다음 업데이트에서 열려요.',
  recordPending: '신청은 다음 업데이트에서 열려요.',
  viewGuide: '안내 보기',
  viewContestGuide: name => `${name} 안내 보기`,
  standing: ({ ahead, of }) => `예상 기록이 같은 리그 ${of}명 중 ${ahead}명보다 빨라요.`,
  aheadCount: ({ ahead, of }) => `내 리그 ${of}명 기준 · ${ahead}명보다 빠른 예상 기록`,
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
