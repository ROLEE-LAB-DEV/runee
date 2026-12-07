// 캐릭터 그림 목록 (캐릭터 방이 그림을 만들 때마다 고친다).
// items: 아이템 id → app/assets/items/ 안의 파일 (작은 것은 같은 이름에 -s)
export const manifest = {
  version: 'v1-preset',
  items: {
   ...Object.fromEntries([
    'shoes-1', 'shoes-2', 'shoes-3', 'shoes-4', 'shoes-5',
    'top-1', 'top-2', 'top-3', 'top-4', 'top-5',
    'acc-belt', 'acc-cap', 'acc-sunglasses', 'acc-watch', 'acc-headband',
    'medal-5k', 'medal-10k', 'medal-half', 'medal-full', 'medal-100days', 'medal-win',
    'tattoo-wing', 'tattoo-wave', 'tattoo-bolt', 'tattoo-mountain',
    'pet-dog', 'pet-cat', 'pet-rabbit', 'pet-bird', 'pet-turtle', 'pet-creature',
  ].map(id => [id, id + '.webp'])),   // 2026-11-23 상점 그림과 같은 결로 다시 그림(옛 .png는 남겨 둠, 안 씀)
  // B3 2차(.webp, -s 작은 것): 웰시코기·코리안 숏헤어 아이콘, 한정 겉모습 아이콘
  ...Object.fromEntries(['pet-corgi', 'pet-cat-ks', 'pet-maltese', 'pet-shiba', 'pet-jindo', 'pet-labrador', 'pet-poodle', 'pet-collie', 'pet-greyhound', 'pet-samoyed', 'pet-cat-cheese', 'pet-russian-blue', 'acc-dawn-cap', 'acc-seven-band', 'acc-newyear-band'].map(id => [id, id + '.webp'])),
  // 상점 그림 (아트 디렉터 방, 2026-11-23, design/G4 2·3장 결): 러닝복 세트·신발·바이저 스킨·펫 꾸미기·인증 틀·지도 테마. 384px, -s 192px
  'pet-bandana-buddy': 'pet-bandana-buddy.webp',   // 2026-11-24 밤샘 그림(자두색·하트 자수)
  ...Object.fromEntries(['patch-finish-5k', 'patch-finish-10k', 'patch-finish-half', 'patch-race-day', 'patch-crew-wave', 'patch-crew-mountain', 'patch-crew-bolt', 'patch-first-test'].map(id => [id, id + '.webp'])),   // 2026-11-24 밤샘 그림 가슴 패치 아이콘(+ 12-07 테스터 기념 첫 시험 패치)
  ...Object.fromEntries(['river-mint', 'cherry-pink', 'maple', 'dawn-slate', 'forest', 'city-mono'].map(k => ['outfit-' + k, `outfit-${k}.webp`])),   // 2026-11-24 밤샘 그림 2차 배색 러닝복
  ...Object.fromEntries(['lavender', 'olive', 'clay', 'stone'].map(k => ['skin-shoes-' + k, `skin-shoes-${k}.webp`])),
  ...Object.fromEntries(['night-river', 'first-snow', 'autumn-leaves'].map(k => ['frame-' + k, `frame-${k}-icon.webp`])),   // 인증 틀 상점 아이콘
  'outfit-basic': 'outfit-basic.webp',   // 2026-11-24 화면 그림 방이 넣은 기본 러닝복 아이콘
  'outfit-race': 'item-race-kit.webp',   // 5차: 그림 방이 만든 아이콘
  'outfit-halfzip': 'item-halfzip.webp',
  'outfit-jacket': 'item-jacket-hi.webp',
  // 출시 새 옷 3벌·머리 소품(2026-11-26, mobile/scripts/copy-coordi-art.py --icons가 그림 방 그림에서 만든다)
  'outfit-winter-ivory': 'item-winter-ivory.webp', 'outfit-charcoal-sage': 'item-charcoal-sage.webp', 'outfit-all-black': 'item-all-black.webp',
  'head-beanie-ivory': 'head-beanie-ivory.webp', 'head-cap-black': 'head-cap-black.webp', 'head-cap-cream': 'head-cap-cream.webp',
  'socks-navy': 'socks-navy.webp', 'socks-charcoal': 'socks-charcoal.webp', 'socks-sage': 'socks-sage.webp',   // 양말 색은 색 견본 원(그림 방 아이콘이 오면 바꾼다)   // 그림 방이 만드는 상점 아이콘(없으면 이름 첫 글자 자리표시)
  ...Object.fromEntries(['outfit-dawn', 'outfit-sunset', 'outfit-winter', 'skin-shoes-white', 'skin-shoes-neon', 'skin-shoes-black', 'skin-acc-red', 'skin-acc-blue',
    'pet-bandana-red', 'pet-bandana-yellow', 'pet-vest', 'frame-cloud', 'frame-cherry-s', 'frame-night-s'].map(id => [id, id + '.webp'])),
  'frame-map-dawn': 'theme-dawn.webp', 'frame-map-sunset': 'theme-sunset.webp', 'frame-map-snow': 'theme-snow.webp',   // 지도 테마 아이콘(밤샘 그림)
  'frame-night': 'frame-night-s.webp', 'frame-cherry': 'frame-cherry-s.webp',   // 돈 상점 견본 목록의 옛 id
  },
};
