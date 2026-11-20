// 캐릭터 그림 목록 (캐릭터 방이 그림을 만들 때마다 고친다).
// presets: 견본세트로 만든 완성 캐릭터 그림 (app/assets/character/preset/<id>/<pose>[-s].png)
// build: 새 방식(머리+몸 조립) 그림이 생기면 그 그림을 고르는 함수. 없으면 null을 돌려준다.
// items: 아이템 id → app/assets/items/ 안의 파일 (작은 것은 같은 이름에 -s)
export const manifest = {
  version: 'v1-preset',
  presets: { p01: true, p02: true, p03: true, p04: true, p05: true, p06: true },
  build: null,
  items: {
   ...Object.fromEntries([
    'shoes-1', 'shoes-2', 'shoes-3', 'shoes-4', 'shoes-5',
    'top-1', 'top-2', 'top-3', 'top-4', 'top-5',
    'acc-belt', 'acc-cap', 'acc-sunglasses', 'acc-watch', 'acc-headband',
    'medal-5k', 'medal-10k', 'medal-half', 'medal-full', 'medal-100days', 'medal-win',
    'tattoo-wing', 'tattoo-wave', 'tattoo-bolt', 'tattoo-mountain',
    'pet-dog', 'pet-cat', 'pet-rabbit', 'pet-bird', 'pet-turtle', 'pet-creature',
  ].map(id => [id, id + '.png'])),
  // B3 2차(.webp, -s 작은 것): 웰시코기·코리안 숏헤어 아이콘, 한정 겉모습 아이콘
  ...Object.fromEntries(['pet-corgi', 'pet-cat-ks', 'pet-maltese', 'pet-shiba', 'pet-jindo', 'pet-labrador', 'pet-poodle', 'pet-collie', 'pet-greyhound', 'pet-samoyed', 'pet-cat-cheese', 'pet-russian-blue', 'acc-dawn-cap', 'acc-seven-band', 'acc-newyear-band'].map(id => [id, id + '.webp'])),
  },
};
