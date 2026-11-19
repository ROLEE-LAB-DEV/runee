(() => {
  const { screens, el, go, toast, icon, bar, reviewBadge, tabs, sheet } = RUNEE;
  const { gear, items, pets, me, stats, gearCap, refreshGearBonuses, forgeSpare, shop, runs, weeklyKm, totals, certs, newRun } = RUNEE_DATA;
  const equipment = [['shoe', '신발'], ['outfit', '의류'], ['acc', '액세서리']];
  const historySlots = [['medal', '훈장'], ['tattoo', '문신'], ['charm', '기념 장신구']];
  const gradeTone = { 보통: 'gray', 좋음: 'mint', 뛰어남: 'blue', 최고: 'gold', 특별: 'event',
    흔함: 'gray', 드묾: 'mint', 희귀: 'blue', 전설: 'gold' };
  const materialFor = { 신발: '밑창 조각', 의류: '원단', 액세서리: '금속 장식' };
  const hiddenTattoos = new Set();
  const purchased = new Set();
  let spareAvailable = true;
  const card = (...children) => el('section', { class: 'card' }, children);
  const title = text => el('h2', {}, text);
  const muted = text => el('p', { class: 'muted' }, text);
  const footnote = text => el('p', { class: 'muted app3-note' }, text);
  const line = (...children) => el('div', { class: 'line' }, children);
  const pill = (text, tone) => el('span', { class: 'pill ' + tone }, text);
  const button = (text, onclick, style = 'primary', attrs = {}) => el('button', {
    type: 'button', class: 'button ' + style, onclick, ...attrs
  }, text);
  const itemById = id => items.find(item => item.id === id);
  const detail = id => go('itemdetail', { id });
  const plus = value => '+' + value.toFixed(2).replace(/0$/, '');
  const effectText = effect => effect.stat + ' ' + plus(effect.v);
  const grade = item => pill(item.grade, gradeTone[item.grade]);
  const mark = (label, tone = 'gray') => icon(null, [label, tone]);
  const km = value => value.toFixed(1) + ' km';
  const dateLabel = date => date.replace('-', '월 ').replace(/^0/, '') + '일';

  function itemArt(item, label = item.slot || item.name) {
    const tone = gradeTone[item.grade] || 'gray';
    const fallback = mark(label[0], tone);
    const hidden = item.hideable && hiddenTattoos.has(item.id);
    const picture = item.img ? el('img', { src: item.img, alt: '', hidden }) : fallback;
    picture.hidden = Boolean(hidden);
    const art = el('span', { class: 'item-art item-art-' + tone, 'aria-hidden': 'true' }, picture);
    if (item.img) {
      picture.addEventListener('error', () => {
        fallback.hidden = picture.hidden;
        picture.replaceWith(fallback);
      });
    }
    if (item.hideable) {
      art.dataset.tattoo = item.id;
      art.append(el('span', { class: 'muted', hidden: !hidden }, '숨김'));
    }
    return art;
  }

  function slotCard([key, label]) {
    const item = itemById(gear[key]);
    const next = item || items.find(entry => entry.slot === label);
    return el('button', {
      type: 'button', class: 'card item-slot' + (item ? '' : ' item-empty'), onclick: () => detail(next.id)
    }, el('span', { class: 'muted' }, label), itemArt(next, label),
    el('strong', {}, item?.name || '비어 있음'),
    item ? grade(item) : el('span', { class: 'slot-action' }, '고르기 ›'),
    item && el('span', { class: 'item-effects' },
      item.effects.map(effect => el('span', {}, effectText(effect)))));
  }

  function collectionCard(item) {
    const locked = item.owned === false;
    return el('button', {
      type: 'button', class: 'card item-slot' + (locked ? ' item-locked' : ''), onclick: () => detail(item.id)
    }, itemArt(item), el('strong', {}, item.name),
    el('span', { class: 'chips' }, grade(item), locked && pill('잠김', 'gray')),
    muted(locked ? item.how : item.got ? '획득 · ' + item.got : item.rarity));
  }

  function tattooSwitch(root, item) {
    const toggle = el('button', {
      type: 'button', class: 'switch', role: 'switch', 'aria-label': '그림 끄기',
      onclick: () => {
        if (hiddenTattoos.has(item.id)) hiddenTattoos.delete(item.id);
        else hiddenTattoos.add(item.id);
        const hidden = hiddenTattoos.has(item.id);
        for (const art of root.querySelectorAll('[data-tattoo="' + item.id + '"]')) {
          art.firstElementChild.hidden = hidden;
          art.lastElementChild.hidden = !hidden;
        }
        update();
      }
    });
    function update() {
      const hidden = hiddenTattoos.has(item.id);
      toggle.setAttribute('aria-checked', String(hidden));
      toggle.textContent = hidden ? '켜짐' : '꺼짐';
    }
    update();
    return line(el('div', {}, el('strong', {}, '그림 끄기'), muted('성능은 그대로예요')), toggle);
  }

  function petCard() {
    const pet = pets.find(entry => entry.id === gear.pet);
    return card(title('펫'),
      el('div', { class: 'app3-item-line' }, itemArt(pet), el('div', {},
        muted('지금 함께 달리는 펫'), el('strong', {}, pet.name))),
      line(muted('친밀도'), el('strong', {}, pet.bondStage + ' / ' + pet.bondMax + '단계')),
      bar(pet.bondStage, pet.bondMax, '펫 친밀도', 'mint'),
      muted('함께 달린 시간으로만 친해져요. 쉬어도 줄지 않아요'),
      muted('펫 보정 · ' + pet.stat + ' ' + plus(pet.bonus)),
      el('ul', { class: 'app3-list' }, pets.filter(entry => !entry.owned).map(entry =>
        el('li', { class: 'app3-item-line item-locked' }, itemArt(entry), el('div', { class: 'app3-fill' },
          el('strong', {}, entry.name), muted(entry.how)), pill('잠김', 'gray')))));
  }

  screens.gear = {
    title: '장비·아이템',
    render(root) {
      const collection = items.filter(item => item.rarity);
      root.append(
        line(el('h1', {}, '장비·아이템'), button('대장간 ›', () => go('forge'), 'secondary app3-inline')),
        el('section', { class: 'item-grid', 'aria-label': '장비 3칸' }, equipment.map(slot => slotCard(slot))),
        card(line(title('장비 보정 총량'), el('strong', { class: 'week-total' },
          plus(gearCap.used) + ' / 상한 ' + plus(gearCap.total))),
        bar(gearCap.used, gearCap.total, '장비 보정 총량', 'mint'),
        muted('능력치 하나당 +' + gearCap.perStat + '까지, 합산 대회·기록 대회에서는 장비 효과가 0이에요')),
        card(title('이력 아이템'), muted('훈장·문신·기념 장신구는 종류마다 하나씩 낄 수 있어요'),
          el('div', { class: 'item-grid history-slots' }, historySlots.map(slot => slotCard(slot))),
          tattooSwitch(root, itemById(gear.tattoo))),
        card(title('이력 진열장'), el('div', { class: 'item-grid collection-grid' }, collection.map(collectionCard))),
        petCard(),
        button([itemArt(itemById('g-shoe-brand')), el('span', { class: 'app3-fill' }, '브랜드 용품 ›'), reviewBadge()],
          () => detail('g-shoe-brand'), 'secondary app3-item-line'),
        footnote('이력 아이템과 펫의 성능, 최고 등급은 돈으로 살 수 없어요. 달리기·대회로만 얻어요.')
      );
    }
  };

  screens.itemdetail = {
    title: '아이템 상세',
    render(root, params) {
      const item = itemById(params.id) || itemById(gear.shoe);
      const random = item.random.includes('무작위');
      const equipped = Object.values(gear).includes(item.id);
      const alternatives = equipment.some(([, label]) => label === item.slot)
        ? items.filter(entry => entry.slot === item.slot && entry !== item && !entry.brand)
        : [];
      root.append(
        card(el('div', { class: 'item-detail-art' }, itemArt(item)),
          el('h1', {}, item.name), el('div', { class: 'chips' }, grade(item), pill(item.slot + ' 칸', 'gray'),
            item.brand && pill('브랜드 용품', 'blue'), item.owned === false && pill('아직 없어요', 'gray'))),
        card(title('효과'), el('dl', { class: 'race-rules' }, item.effects.map((effect, index) =>
          el('div', {}, el('dt', {}, item.rarity ? '능력치' : (index === 0 ? '주 능력치' : '부 능력치')),
            el('dd', {}, effectText(effect))))),
          el('strong', { class: 'item-roll' }, random ? '무작위 수치 — 확률 공개' : '확정 수치'),
          item.random !== '확정 수치' && muted(item.random),
          item.enh != null && muted('강화 단계 +' + item.enh + ' / 최대 +' + item.enhMax)),
        card(title('얻는 법'), el('p', {}, item.brand ? '가상브랜드가 발급한 1회용 코드로 받은 장비' : item.how),
          item.got && muted('얻은 날 · ' + item.got), item.rarity && muted(item.rarity), item.note && muted(item.note)),
        item.brand && card(line(title('브랜드 용품 안내'), reviewBadge()),
          el('p', {}, '수치는 같은 칸 유료 장비와 같아요. 게임 안 수치는 실제 제품의 성능과 관계없어요.'),
          el('p', {}, '캐릭터 대회에서만 효과가 있어요.'),
          muted('돈으로 산 실물과 무작위 수치가 만나는 방식은 법 검토 중이라 확정 수치로 보여 줘요.')),
        item.hideable && card(tattooSwitch(root, item)),
        button(equipped ? '빼기' : '장착하기', () => toast(equipped ? '뺐어요(설명용 시안)' : '장착했어요(설명용 시안)'),
          'primary', { disabled: item.owned === false }),
        item.enh != null && button('대장간에서 강화', () => go('forge', { id: item.id }), 'secondary'),
        alternatives.length > 0 && card(title('같은 칸 장비'),
          el('div', { class: 'item-grid collection-grid' }, alternatives.map(collectionCard)))
      );
    }
  };

  screens.forge = {
    title: '대장간',
    render(root, params) {
      const choices = equipment.map(([key]) => itemById(gear[key])).filter(item => item?.enh != null);
      const requested = itemById(params.id);
      if (requested?.enh != null && !choices.includes(requested)) choices.push(requested);
      let item = choices.find(entry => entry.id === params.id) || choices[0];
      let pending;
      let result = '';
      let dismantleSelected = false;
      let dismantleResult = '';
      const panel = el('div', { class: 'app3-panel' });
      const materialCost = 2;
      const sweatCost = 40;
      const increment = 0.02;

      function enhance() {
        const select = el('select', { 'aria-label': '강화할 장비', disabled: pending != null,
          onchange: () => {
            item = itemById(select.value);
            result = '';
            enhance();
            panel.querySelector('select').focus();
          }
        }, choices.map(entry => el('option', { value: entry.id, selected: entry === item }, entry.name)));
        const material = materialFor[item.slot];
        const enough = me.materials[material] >= materialCost && me.sweat >= sweatCost;
        const atMax = item.enh >= item.enhMax;
        const busy = pending != null;
        const unowned = item.owned === false;
        const effect = item.effects[0];
        const equipped = equipment.some(([key]) => gear[key] === item.id);
        const stat = stats.find(entry => entry.name === effect.stat);
        const slotTotal = item.effects.reduce((sum, entry) => sum + entry.v, 0);
        const exceeds = (value, limit) => Math.round((value + increment) * 100) > Math.round(limit * 100);
        const atCap = exceeds(slotTotal, gearCap.slots[item.slot]) || (equipped &&
          (exceeds(gearCap.used, gearCap.total) || exceeds(stat.gear, gearCap.perStat)));
        const progress = busy && bar(100, 100, '강화 진행', 'mint');
        if (progress) {
          progress.classList.add('forge-progress');
          progress.removeAttribute('aria-valuenow');
        }
        const action = button(busy ? '강화하고 있어요…' : '강화하기', () => {
          pending = setTimeout(() => {
            pending = undefined;
            const before = effect.v;
            effect.v = Number((before + increment).toFixed(2));
            item.enh += 1;
            me.materials[material] -= materialCost;
            me.sweat -= sweatCost;
            refreshGearBonuses();
            result = '+' + item.enh + '이 되었어요! ' + effect.stat + ' ' + plus(before) + ' → ' + plus(effect.v);
            enhance();
            panel.querySelector('[role="status"]').focus();
            toast(result);
          }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700);
          result = '';
          enhance();
          panel.querySelector('[role="status"]').focus();
        }, 'primary', { disabled: unowned || !enough || atMax || atCap || busy });
        panel.replaceChildren(card(title('강화할 장비'), select,
          el('div', { class: 'app3-item-line' }, itemArt(item), el('div', {}, grade(item),
            el('p', {}, item.effects.map(effectText).join(' / ')))),
          line(muted('현재 +' + item.enh), el('strong', {}, atMax ? '최대 단계' : '다음 +' + (item.enh + 1))),
          !atMax && el('p', {}, '필요 · ' + material + ' ' + materialCost + '개 · 땀방울 ' + sweatCost),
          muted('내 보유량 · ' + material + ' ' + me.materials[material] + '개 · 땀방울 ' + me.sweat),
          !atMax && !atCap && muted('단계마다 ' + effect.stat + ' ' + plus(increment) + ' · 강화는 반드시 성공해요'),
          !atMax && atCap && muted('장비 보정 상한에 닿았어요'),
          unowned && muted('장비를 얻은 뒤에 강화할 수 있어요'),
          !unowned && !enough && !atMax && muted('재료는 달리기·주간 목표·대회·분해로 얻어요 · 돈으로 사지 않아요'),
          action,
          progress,
          el('p', { class: 'forge-status', role: 'status', tabindex: '-1', hidden: !busy && !result },
            busy ? '장비를 강화하고 있어요' : result)));
      }

      function dismantle() {
        const action = button('재료 3개로 바꾸기', () => {
          spareAvailable = false;
          dismantleSelected = false;
          me.materials[forgeSpare.material] += 3;
          dismantleResult = forgeSpare.material + ' 3개를 얻었어요';
          dismantle();
          panel.querySelector('[role="status"]').focus();
          toast(dismantleResult);
        }, 'primary', { disabled: !spareAvailable || !dismantleSelected });
        panel.replaceChildren(card(title('분해할 장비'),
          spareAvailable ? el('label', { class: 'app3-item-line forge-choice' },
            el('input', { type: 'radio', name: 'dismantle-spare', checked: dismantleSelected, onchange: () => {
              dismantleSelected = true;
              action.disabled = false;
            } }), itemArt(forgeSpare), el('strong', { class: 'app3-fill' }, forgeSpare.name), grade(forgeSpare)) :
            muted('분해할 여분 장비가 없어요'),
          el('p', {}, '안 쓰는 장비 하나를 ' + forgeSpare.material + ' 3개로 바꿔요'),
          muted('내 보유량 · ' + forgeSpare.material + ' ' + me.materials[forgeSpare.material] + '개'),
          action, dismantleResult && el('p', { class: 'forge-status', role: 'status', tabindex: '-1' }, dismantleResult)));
      }

      function promotion() {
        panel.replaceChildren(card(line(title('승급'), pill('잠김', 'gray')),
          el('p', {}, '그다음 버전에서 열려요'),
          muted('재련 · 그다음 버전, 무료 재료로만, 확률 공개 뒤에')));
      }

      const menu = tabs('대장간 작업', ['강화', '분해', '승급(그다음)'], panel, 0, index => {
        if (pending != null) {
          clearTimeout(pending);
          pending = undefined;
        }
        [enhance, dismantle, promotion][index]();
      });
      root.append(menu, panel, footnote('재료와 땀방울은 달리기·주간 목표·대회로 얻어요. 돈으로 팔지 않아요.'));
      return () => clearTimeout(pending);
    }
  };

  screens.shop = {
    title: '상점',
    render(root) {
      let closeSheet;
      const panel = el('div', { class: 'app3-panel' });
      const sweatList = el('div', { class: 'app3-panel' });
      const balance = el('strong');
      let currentTab = 0;
      const won = price => price.toLocaleString('ko-KR') + '원';

      function productCard(product, isSweat = false) {
        const price = isSweat ? product.price + ' 땀방울' : won(product.price);
        const owned = purchased.has(product.name);
        const enough = !isSweat || me.sweat >= product.price;
        const openingButton = button(owned ? '구매함' : enough ? '구매하기' : '땀방울 부족', () => {
          closeSheet = sheet(root, '구매 확인', [
            el('p', {}, product.name + ' · ' + price),
            muted(isSweat ? '땀방울로 이 꾸미기 상품을 받아요.' : '가격과 상품이 정해져 있어요. 설명용 시안이라 실제 결제는 없어요.'),
            button('구매하기', () => {
              if (isSweat) me.sweat -= product.price;
              purchased.add(product.name);
              closeSheet(false);
              renderProducts(currentTab);
              renderSweat();
              const updated = (isSweat ? sweatList : panel).querySelectorAll('.shop-product');
              [...updated].find(row => row.dataset.product === product.name)?.focus();
              toast(isSweat ? '땀방울로 구매했어요' : '구매했어요(설명용 시안, 실제 결제 없음)');
            })
          ]);
        }, isSweat ? 'secondary app3-inline' : 'primary app3-inline', { disabled: owned || !enough });
        return el('div', { class: 'shop-product', tabindex: '-1', 'data-product': product.name },
          product.img ? itemArt(product) : mark(product.mark, product.tone),
          el('div', { class: 'app3-fill' }, el('strong', {}, product.name), el('p', { class: 'muted' }, price)),
          openingButton);
      }

      function renderSweat() {
        balance.textContent = '보유 ' + me.sweat;
        sweatList.replaceChildren(...shop.sweat.map(product => productCard(product, true)));
      }

      function renderProducts(index) {
        currentTab = index;
        const category = shop.categories[index];
        if (category) {
          panel.replaceChildren(card(line(title(category.name), pill('확정 상품', 'mint')),
            el('div', { class: 'app3-panel' }, category.products.map(product => productCard(product)))));
          return;
        }
        const { itemId, price, goal, done } = shop.performance;
        const item = itemById(itemId);
        panel.replaceChildren(card(line(title('성능 장비'), pill('그다음 버전', 'gray')),
          el('div', { class: 'app3-item-line' }, itemArt(item), el('div', { class: 'app3-fill' },
            el('strong', {}, item.name), muted('심폐력 보정')), pill('잠김', 'gray')),
          el('p', {}, '확정 수치(주·부 능력치 고정), 뛰어남 등급까지만. 같은 물건을 주간 목표 4주 누적으로 달려서도 얻을 수 있어요.'),
          el('p', {}, '가격 ' + price + '(예정)'),
          line(muted('달려서 얻는 방법 · 주간 목표'), el('strong', {}, goal + '주 중 ' + done + '주')),
          bar(done, goal, '달려서 얻는 진행', 'mint')));
      }

      const menu = tabs('상점 상품 종류', [...shop.categories.map(category => category.name), '성능 장비(그다음)'],
        panel, 0, renderProducts);
      menu.classList.add('shop-tabs');
      renderSweat();
      root.append(
        el('section', { class: 'card shop-intro' }, el('h1', {}, 'runee 상점'),
          el('p', {}, '가격은 원화 그대로예요. 유료 재화(보석·코인)는 없어요. 확률 상품(뽑기·상자)도 없어요.')),
        el('details', { class: 'card shop-excluded', open: true }, el('summary', {}, '이건 돈으로 안 팔아요'),
          el('ul', { class: 'chips app3-list' }, shop.excluded.map(label => el('li', { class: 'pill gray' }, label)))),
        menu, panel,
        card(el('ul', { class: 'app3-list shop-later' }, shop.later.map(label =>
          el('li', { class: 'line' }, muted(label), pill('그다음 버전', 'gray')))),
        line(muted('대회 참가비 · 열지 않아요'), reviewBadge())),
        card(line(title('땀방울 상점'), pill([icon('sweat'), balance], 'mint')), sweatList,
          muted('땀방울은 돈으로 살 수 없고 돈으로 바꿀 수도 없어요')),
        footnote('이용자끼리 사고팔거나 선물하는 길은 없어요. 현금으로 바꾸는 길도 없어요')
      );
      return () => closeSheet?.(false);
    }
  };

  function weeklyChart() {
    const max = Math.max(...weeklyKm);
    return el('ul', { class: 'week-chart records-chart', 'aria-label': '최근 8주 동안 주별 달린 거리' },
      weeklyKm.map((value, index) => {
        const ago = weeklyKm.length - index - 1;
        const label = ago ? ago + '주 전' : '이번 주';
        return el('li', { class: ago ? '' : 'today', 'aria-label': label + ' ' + km(value) },
          el('span', { class: 'day-km' }, value.toFixed(1)),
          el('div', { class: 'day-track' }, el('span', { style: '--height: ' + value / max * 100 + '%' })),
          el('strong', {}, label));
      }));
  }

  function recordRoute() {
    const ns = 'http://www.w3.org/2000/svg';
    const sketch = document.createElementNS(ns, 'svg');
    sketch.setAttribute('viewBox', '0 0 330 125');
    sketch.setAttribute('role', 'img');
    sketch.setAttribute('aria-label', '강변을 왕복하는 견본 경로');
    const path = document.createElementNS(ns, 'polyline');
    path.setAttribute('points', certs.route.map(([x, y]) => [x * 330, y * 125].join(',')).join(' '));
    path.setAttribute('class', 'record-route-line');
    sketch.append(path);
    return el('div', { class: 'route-sketch record-route' }, sketch);
  }

  screens.records = {
    title: '내 기록',
    render(root) {
      let closeSheet;
      const metrics = (run) => km(run.km) + ' · ' + run.time + ' · ' + run.pace + ' /km';
      function openRun(run) {
        if (run.today) {
          go('growth', { id: newRun.id });
          return;
        }
        closeSheet = sheet(root, dateLabel(run.date) + ' 달리기', [
          el('p', {}, metrics(run)),
          recordRoute(), muted('견본 경로'),
          el('p', {}, '성장 · ' + run.gain),
          button('인증 만들기', () => {
            closeSheet(false);
            go('cert', { date: run.date });
          })
        ]);
      }

      root.append(
        el('dl', { class: 'item-grid record-totals', 'aria-label': '달리기 요약' },
          el('div', { class: 'card' }, el('dt', {}, '이번 달 거리'), el('dd', {}, km(totals.month))),
          el('div', { class: 'card' }, el('dt', {}, '이번 달 횟수'), el('dd', {}, totals.runsMonth + '회')),
          el('div', { class: 'card' }, el('dt', {}, '누적'), el('dd', {}, km(totals.km), el('small', {}, totals.time)))),
        card(line(title('주별 거리'), muted('km')), weeklyChart()),
        card(title('달리기 목록'), pill('건강 데이터 저장소에서 읽은 기록', 'mint'),
          muted('직접 입력한 기록은 대회에 쓰지 않아요'),
          el('ul', { class: 'app3-list run-log' }, runs.map(run => el('li', {},
            button([line(el('strong', {}, dateLabel(run.date)), el('span', { class: 'chips' },
              run.today && pill('NEW', 'coral'), run.cert && pill('인증함', 'mint'))),
            el('span', { class: 'run-log-metrics' }, metrics(run)),
            el('span', { class: 'run-log-gain' }, run.gain)], () => openRun(run),
            'secondary run-log-entry' + (run.today ? ' today' : '')))))),
        card(title('내 신발장'), el('div', { class: 'app3-item-line' }, itemArt(forgeSpare),
          el('div', {}, el('strong', {}, '러닝화 A · 누적 184km'),
            muted('직접 등록한 신발 · 성능 없음')))),
        footnote('건강 기록을 광고·구매 권유·협찬사 제공에 쓰지 않아요')
      );
      return () => closeSheet?.(false);
    }
  };
})();
