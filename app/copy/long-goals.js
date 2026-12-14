// 오래 쓴 사람이 다음에 쫓을 것(2026-12-12, 3달째 이후 경험). 화면 문구만 둔다. 계산은 core/long-goals.js.
import { josa } from './josa.js';

// 원칙 9: 특정 거리·시간·강도를 하라고 지시하지 않는다. "남았어요"로만 말하고, 기록은 "내 기록"으로 보여 준다.
export const LONG_GOALS = {
  title: '다음 목표',
  info: ['받을 배지와 기념, 펫과 친해지는 단계 가운데 가까운 것부터 보여 줘요.', '달린 날과 거리 기념은 표시로만 남아요. 능력치는 달려야 올라요.'],
  left: (left, unit) => unit === '땀방울' ? `땀방울 ${left.toLocaleString('ko-KR')} 남았어요` : `${left.toLocaleString('ko-KR')}${unit} 남았어요`,
  badge: name => name,
  days: goal => `달린 날 ${goal.toLocaleString('ko-KR')}일`,
  km: goal => `누적 ${goal.toLocaleString('ko-KR')}km`,
  pet: (name, label) => `${josa(name, '과/와')} ${label} 사이`,
  collection: (count, title) => `배지 ${count}개를 모으면 받는 칭호 「${title}」`,
  hiddenLeft: n => `아직 못 찾은 숨은 배지가 ${n}개 있어요.`,
  allDone: '지금 있는 배지는 다 모았어요. 달린 날과 거리 기념은 계속 이어져요.',
  reward: reward => `${reward}도 함께 받아요`,
  records: '내 기록',
  longest: km => `가장 길게 달린 날은 ${km}km예요.`,
  best5k: pace => `5km 넘게 달린 날 가운데 가장 빠른 페이스는 1km에 ${pace}예요.`,
  totals: (days, km) => `지금까지 ${days.toLocaleString('ko-KR')}일 달렸고, 합치면 ${km.toLocaleString('ko-KR')}km예요.`,   // days는 달린 날 수("104일 동안"이면 기간으로 읽혀서 2026-12-13 고침)
  // 홈 막대 아래 한 줄: "누적 500km까지 38km 남았어요". 칭호 목표는 길어서 "배지 6개까지 1개 남았어요"
  homeLine: goal => `${goal.kind === 'collection' ? `배지 ${goal.goal}개` : goal.title}까지 ${LONG_GOALS.left(goal.left, goal.unit)}`,
  // 가장 높은 모습(9단계)에 닿은 뒤의 한 줄은 ko.js LOOK.top("달리는 동안 이 모습이 이어져요"), 여기는 오른 날만
  topSince: date => `${date}에 이 모습이 됐어요`,
};

// 쌓인 완주 선물을 한꺼번에 열 때(2026-12-12 3달째 이후): 81개를 열면 창이 3만 px 넘게 길어져서, 일곱 개 넘으면 합친 한 장 + "하나씩 보기"
export const GIFT_SUMMARY = {
  from: 7,
  sweat: n => `땀방울이 ${n.toLocaleString('ko-KR')} 늘었어요.`,
  gear: (n, parts) => `장비 ${n}개가 들어 있었어요.${parts ? ` ${parts}예요.` : ''}`,
  looks: (names, more) => `새 겉모습도 받았어요. ${more ? `${names.join(', ')} 말고도 ${more}개가 더 있어요.` : josa(names.join(', '), '이에요/예요') + '.'}`,
  /** 이미 같거나 더 좋은 것이 있어 땀방울로 받은 장비·겉모습 개수(2026-12-14): 211개를 열고 "장비 9개"만 보여 나머지가 어디 갔는지 몰랐다 */
  converted: n => `이미 있는 것과 겹친 ${n}개는 땀방울로 받았어요.`,
  sameGear: '같은 장비는 꾸미기 가방에서 한 줄로 묶여요.',
  each: n => `하나씩 보기 (${n}개)`,
};
