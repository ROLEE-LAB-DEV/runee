// 무대 배경 (2026-11-24 밤샘 그림, 같은 날 아침 사용자 결정으로 켬).
//   홈 무대 = B "저녁 골목"(bg-stage-alley-dusk), 순간 배경(성장·펫 만남·메달) = A "새벽 강변" 결 3장. 쓰지 않는 후보(bg-stage-river-dawn)는 app에서 뺐다(원본은 art/밤샘/6-배경/원본/).
//   끄려면 ENABLED=false: stageBg()는 늘 null이고 예전 그라데이션으로 돌아간다.
//   홈 무대는 --rn-stage-bg 변수로 받는다(screens/home.css .home-stage). 순간 연출은 --rn-moment-bg 변수: 성장(run/lib/growth-moment.js)·펫 만남(screens/pet-meet.js)·메달(screens/medal-moment.js).
export const ENABLED = true;
export const HOME = 'bg-stage-alley-dusk.jpg';
export const MOMENT = { growth: 'bg-moment-growth.jpg', pet: 'bg-moment-pet.jpg', medal: 'bg-moment-medal.jpg' };

/** 배경 그림 주소(완전한 주소: 스타일시트의 var()에 담으면 상대 주소가 css 파일 기준으로 풀려 그림을 못 찾는다). 꺼져 있으면 null. which: 'home' | 'growth' | 'pet' | 'medal' */
export function stageBg(which = 'home', enabled = ENABLED) {
  if (!enabled) return null;
  const file = which === 'home' ? HOME : MOMENT[which];
  return file ? new URL('../assets/ui/' + file, import.meta.url).href : null;
}
