// 화면 스타일 고르기 문구(2026-11-22 디자인 방). 이름은 성별이 아니라 결로 붙인다.
export const UI_STYLE = {
  stepTitle: '화면 스타일을 골라요',
  stepBody: '색과 모양만 달라요. 설정에서 바꿀 수 있어요.',
  settingTitle: '화면 스타일',
  settingInfo: ['화면 색·모양·버튼 소리가 바뀌어요.', '인증 이미지는 만들 때 따로 고를 수 있어요.'],
  cardLabel: '인증 스타일',
  sport: { name: '베이직', desc: '어두운 바탕에 굵은 숫자. 기록이 먼저 보여요.' },
  cozy: { name: '포근', desc: '밝고 둥근 화면. 캐릭터가 먼저 보여요.' },
  preview: style => `${UI_STYLE[style]?.name ?? ''} 스타일 홈 화면 미리보기`,
};
