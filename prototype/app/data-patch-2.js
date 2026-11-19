(() => {
  const data = window.RUNEE_DATA;
  const art = name => ({ img: 'assets/' + name + '.png' });
  const effect = (stat, v) => ({ stat, v });
  const grades = ['보통', '좋음', '뛰어남', '최고', '특별'];
  const caps = { 신발: 1.05, 의류: 0.75, 액세서리: 0.45, 이력: 0.45, 펫: 0.30 };
  const equippedSlots = ['shoe', 'outfit', 'acc', 'medal', 'tattoo', 'charm'];
  const items = data.items;
  const find = id => items.find(item => item.id === id);
  const round = value => Math.round(value * 100) / 100;
  const patch = (id, fields) => Object.assign(find(id), fields);

  patch('g-shoe-1', {
    ...art('item-shoe-2'), effects: [effect('지속력', 0.75), effect('스퍼트', 0.15)]
  });
  patch('g-outfit-1', {
    ...art('item-top-1'), name: '통풍 러닝 셔츠', effects: [effect('지구력', 0.70)]
  });
  const performanceShoe = [effect('스퍼트', 0.75), effect('각력', 0.20)];
  patch('g-shoe-brand', { effects: performanceShoe });
  patch('g-acc-1', { ...art('item-acc-visor'), effects: [effect('심폐력', 0.40)] });

  const gearSamples = [
    ['item-shoe-1', '신발', '기본 러닝화', 0, '지속력', 0.65],
    ['item-shoe-3', '신발', '노을 러닝화', 2, '스퍼트', 0.75],
    ['item-shoe-4', '신발', '물빛 대회화', 3, '지속력', 1.02],
    ['item-shoe-5', '신발', '금빛 이벤트화', 4, '지속력', 1.05],
    ['item-top-2', '의류', '하늘빛 러닝 셔츠', 1, '지구력', 0.70],
    ['item-top-3', '의류', '민트 러닝 싱글렛', 2, '지구력', 0.72],
    ['item-top-4', '의류', '남빛 대회용 상의', 3, '지구력', 0.74],
    ['item-top-5', '의류', '금빛 이벤트 상의', 4, '지구력', 0.75],
    ['item-acc-glasses', '액세서리', '러닝 선글라스', 1, '심폐력', 0.35],
    ['item-acc-watch', '액세서리', '러닝 시계', 2, '심폐력', 0.40],
    ['item-acc-band', '액세서리', '러닝 헤어밴드', 0, '심폐력', 0.25],
    ['item-acc-belt', '액세서리', '러닝벨트', 1, '심폐력', 0.35]
  ];
  for (const [id, slot, name, rank, stat, value] of gearSamples) {
    items.push({
      id, slot, name, grade: grades[rank], ...art(id), owned: false, random: '확정 수치',
      effects: id === 'item-shoe-3' ? performanceShoe.map(entry => ({ ...entry })) : [effect(stat, value)],
      how: ['기본 장비 지급', '주간 목표 달성', '주간 목표 4주 누적', '시즌 대회 달성 보상', '이벤트 최종 보상'][rank]
    });
  }

  patch('h-med-1', {
    ...art('medal-5km'), name: '첫 5km 완주 훈장', how: '첫 5km 달리기 완주', effects: [effect('지속력', 0.15)]
  });
  patch('h-med-2', {
    ...art('medal-10km'), name: '10km 완주 훈장', how: '첫 10km 달리기 완주',
    effects: [effect('스퍼트', 0.15)], random: '확정 수치'
  });
  patch('h-tat-1', { ...art('tattoo-wing'), effects: [effect('스퍼트', 0.15)] });
  patch('h-tat-2', { ...art('tattoo-wave'), effects: [effect('지구력', 0.15)] });
  patch('h-charm-1', { ...art('item-acc-belt'), name: '벚꽃 완주 기념 벨트', effects: [effect('각력', 0.15)] });

  const historySamples = [
    ['medal-half', '훈장', '하프 완주 훈장', '희귀', '첫 하프 마라톤 완주', '지구력', '2026-11-01'],
    ['medal-full', '훈장', '풀코스 완주 훈장', '전설', '첫 풀코스 마라톤 완주', '지구력'],
    ['medal-100day', '훈장', '100일 달리기 훈장', '희귀', '뛴 날을 누적으로 100일 기록', '지속력'],
    ['medal-win', '훈장', '대회 우승 훈장', '전설', '오픈 컵 1위', '스퍼트'],
    ['tattoo-bolt', '문신', '번개 문양', '드묾', '캐릭터 대회 5회 완주', '스퍼트'],
    ['tattoo-mountain', '문신', '산 문양', '희귀', '언덕왕 컵 첫 완주', '각력']
  ];
  for (const [id, slot, name, grade, how, stat, got] of historySamples) {
    items.push({ id, slot, name, grade, how, got, ...art(id), owned: Boolean(got),
      effects: [effect(stat, 0.15)], random: '확정 수치', hideable: slot === '문신',
      rarity: got ? '이 훈장을 가진 사람 3%' : '아직 얻지 못했어요' });
  }

  const pets = data.pets;
  for (const [id, image] of [['p-dog', 'pet-dog'], ['p-cat', 'pet-cat'], ['p-bird', 'pet-bird']]) {
    Object.assign(pets.find(pet => pet.id === id), art(image));
  }
  for (const [kind, name, stat] of [
    ['turtle', '거북이', '지구력'], ['rabbit', '토끼', '스퍼트'], ['fox', '구름 여우', '각력']
  ]) {
    pets.push({ id: 'p-' + kind, name, stat, bonus: 0.30, owned: false, how: '그다음 이벤트', ...art('pet-' + kind) });
  }

  Object.assign(data.forgeSpare, art('item-shoe-1'));
  const shopArt = {
    '새벽 러닝복 세트': 'item-top-2', '노을 재킷 세트': 'item-jacket', '겨울 방한 세트': 'item-top-4',
    '한복 입은 강아지': 'pet-dog', '산책 모자 외형': 'item-acc-visor'
  };
  for (const product of [...data.shop.categories.flatMap(category => category.products), ...data.shop.sweat]) {
    if (shopArt[product.name]) Object.assign(product, art(shopArt[product.name]));
  }

  Object.assign(data.gearCap, { total: 3, perStat: 1.5, slots: caps });
  data.refreshGearBonuses = () => {
    const effects = equippedSlots.flatMap(slot => find(data.gear[slot])?.effects || []);
    const pet = pets.find(entry => entry.id === data.gear.pet);
    if (pet) effects.push(effect(pet.stat, pet.bonus));
    for (const stat of data.stats) {
      stat.gear = round(effects.reduce((sum, entry) => sum + (entry.stat === stat.name ? entry.v : 0), 0));
    }
    data.gearCap.used = round(data.stats.reduce((sum, stat) => sum + stat.gear, 0));
  };
  data.refreshGearBonuses();
})();
