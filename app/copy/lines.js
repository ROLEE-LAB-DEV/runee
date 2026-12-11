// 캐릭터 혼잣말 40줄(research/44 3번). 순수 모듈.
// 규칙: 달리라는 말·지시 없음, 쉰 날수·놓친 날 이야기 없음, 날씨는 자료가 없어 쓰지 않는다.
// 조건 태그: t(시간대 morning·noon·evening·night), item(장착한 아이템 id), pet(펫 id), day(요일 0=일), type(러너 유형 id)
export const LINES = [
  // 시간대(10)
  { t: 'morning', s: '아침 공기가 상쾌해요.' },
  { t: 'morning', s: '기지개 한 번 켜고 시작해요.' },
  { t: 'morning', s: '오늘 하루도 천천히 열어 봐요.' },
  { t: 'noon', s: '햇볕이 따뜻하네요.' },
  { t: 'noon', s: '점심은 맛있게 드셨어요?' },
  { t: 'noon', s: '오늘 구름 모양이 재미있어요.' },
  { t: 'evening', s: '저녁 노을이 예쁠 것 같아요.' },
  { t: 'evening', s: '하루 수고 많으셨어요.' },
  { t: 'night', s: '밤공기가 조용하네요.' },
  { t: 'night', s: '오늘은 푹 쉬고 내일 봐요.' },
  // 장착한 아이템(10)
  { item: 'shoes-1', s: '이 러닝화, 발에 잘 맞아요.' },   // 첫날에도 어색하지 않게(2026-12-11, 옛 줄 '길이 잘 들었어요')
  { item: 'shoes-2', s: '쿠션 러닝화가 발에 착 붙어요.' },
  { item: 'shoes-3', s: '반발 러닝화가 통통 튀는 느낌이에요.' },
  { item: 'shoes-4', s: '안정 러닝화가 든든해요.' },
  { item: 'acc-headband', s: '헤어밴드가 오늘도 단단히 묶였어요.' },
  { item: 'acc-cap', s: '모자 챙을 한 번 고쳐 썼어요.' },
  { item: 'acc-sunglasses', s: '선글라스를 닦는 중이에요.' },
  { item: 'acc-watch', s: '시계가 반짝여요.' },
  { item: 'top-1', s: '러닝 티가 잘 마르는 날이에요.' },
  { item: 'top-3', s: '싱글렛이 시원해 보이죠?' },
  // 펫(6)
  { pet: 'pet-dog', s: '{name}도 꼬리를 흔들고 있어요.' },
  { pet: 'pet-dog', s: '{name}도 옆에서 졸고 있어요.' },
  { pet: 'pet-cat', s: '{name}도 햇볕 자리를 찾았어요.' },
  { pet: 'pet-cat', s: '{name}도 기지개를 켰어요.' },
  { pet: 'pet-bird', s: '{name}도 어깨 위에서 노래해요.' },
  { pet: 'pet-bird', s: '{name}도 깃털을 고르고 있어요.' },
  // 러너 유형(5)
  { type: 'steady', s: '한결같은 걸음이 제 장점이에요.' },
  { type: 'kick', s: '마지막에 힘이 솟는 편이에요.' },
  { type: 'hill', s: '언덕을 보면 괜히 든든해져요.' },
  { type: 'breath', s: '숨이 깊어진 느낌이 들어요.' },
  { type: 'balanced', s: '골고루 성장하는 중이에요.' },
  // 요일(4)
  { day: 1, s: '월요일이네요. 천천히 시작해요.' },
  { day: 3, s: '한 주의 한가운데예요.' },
  { day: 5, s: '금요일 저녁 기분이 나요.' },
  { day: 0, s: '일요일은 느긋하게 보내요.' },
  // 언제든(5)
  { s: '신발 끈을 다시 묶는 중이에요.' },
  { s: '물 한 모금 마시고 왔어요.' },
  { s: '오늘 하늘이 맑네요.' },
  { s: '길가에 작은 꽃이 피었어요.' },
  { s: '오늘도 함께라서 좋아요.' },
];

export const timeBand = (d = new Date()) => { const h = d.getHours(); return h >= 5 && h < 11 ? 'morning' : h < 17 ? 'noon' : h < 21 ? 'evening' : 'night'; };

/**
 * pickLine({ now, equipped, pet, type, used }) → 문장
 * used: 오늘 이미 보인 문장 배열(같은 날 반복 금지, 다 썼으면 처음부터).
 * 조건이 맞는 줄 가운데 아직 안 보인 것을 고른다. 고르는 순서는 날짜·횟수로 정해져 같은 입력이면 같은 줄이 나온다.
 */
export function pickLine({ now = new Date(), equipped = {}, pet = null, type = null, used = [], petName = '' } = {}) {
  const t = timeBand(now), day = now.getDay();
  const eq = new Set(Object.values(equipped || {}).filter(Boolean));
  const fits = l => (!l.t || l.t === t) && (!l.item || eq.has(l.item)) && (!l.pet || l.pet === pet) && (!l.type || l.type === type) && (l.day === undefined || l.day === day);
  let pool = LINES.filter(fits);
  const fresh = pool.filter(l => !used.includes(l.s));
  if (fresh.length) pool = fresh; else used.length = 0;
  const seed = now.getFullYear() * 400 + now.getMonth() * 31 + now.getDate() + used.length * 7;
  const line = pool[seed % pool.length].s;
  return line.replace('{name}', petName || '펫'); // 펫 이름은 이용자가 지은 것
}
