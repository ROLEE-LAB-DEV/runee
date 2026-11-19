/* 감독자 보정(검토 반영): 목록 합계와 요약 숫자를 맞추고 회복 주간 문구에 검토 딱지 안내를 붙인다 */
(function () {
  const d = window.RUNEE_DATA;
  const sum = d.runs.filter(r => r.date.startsWith('11-')).reduce((a, r) => a + r.km, 0);
  d.totals.month = Math.round(sum * 10) / 10;
  d.totals.runsMonth = d.runs.filter(r => r.date.startsWith('11-')).length;
  const r = d.races.find(x => x.id === 'r24');
  if (r) r.concept = '완주한 사람에게 협찬 이용권을 주는 방식을 검토 중이에요(확정 아님)';

  /* 펫 보정은 친밀도 단계에 맞춘다(5단계에서 최대 0.3) */
  d.pets.forEach(p => { if (p.owned) p.bonus = Math.round(0.06 * p.bondStage * 100) / 100; });
  d.refreshGearBonuses();
  /* 지구력 보상 이유: 추가 장시간 배분은 60분 초과(방 A)라 30분 문구를 바꾼다 */
  d.newRun.gains.forEach(g => { if (g.stat === '지구력') g.why = '쉬지 않고 이어서 달린 만큼 올랐어요'; });
  /* 장비가 적용되는 대회의 대표 보상은 성능 없는 디지털 보상만 */
  const set = (id, digital, review) => { const x = d.races.find(r => r.id === id); if (x) { x.digital = digital; if (review) x.review = review; } };
  set('r07', ['순위 훈장(성능 없음)', '재료 상자']);
  set('r15', ['전설 훈장(성능 없음)', '시즌 챔피언 칭호']);
  set('r23', ['브랜드 훈장(성능 없음)', '브랜드 외형']);
  set('r25', ['인증 틀'], []);
})();
