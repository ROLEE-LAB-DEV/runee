(() => {
  const { screens, state, el, go, icon, bar, character, nextId, toast } = RUNEE;
  const { me, stats, condition, week, weekGoal, nextRace, newRun } = RUNEE_DATA;
  const statScale = 100;
  const card = (...children) => el('section', { class: 'card' }, children);
  const muted = text => el('p', { class: 'muted' }, text);
  const heading = text => el('h2', {}, text);
  const button = (text, action, style = 'primary') => el('button', {
    class: 'button ' + style, type: 'button', onclick: action
  }, text);
  const statGain = value => '+' + value.toFixed(1);

  function characterCard() {
    const stageStart = me.stageThresholds[me.stage - 1];
    const nextStageCopy = '다음 단계까지 ' + (me.nextStageAt - me.mastery).toFixed(1) + ' 남았어요';
    return el('section', { class: 'card profile' },
      state.bodyChange && el('div', { class: 'profile-art' }, el('div', { class: 'art-circle', 'aria-hidden': 'true' }),
        el('div', { class: 'art-floor', 'aria-hidden': 'true' }), character(me.stage, { class: 'breathing' })),
      el('div', { class: 'profile-copy' },
        el('p', { class: 'profile-title' }, me.title),
        el('h1', {}, me.nickname),
        el('div', { class: 'stage-dots', 'aria-hidden': 'true' },
          Array.from({ length: me.stageMax }, (_, index) =>
            el('span', { class: index < me.stage ? 'filled' : '' }))),
        el('p', { class: 'stage-name' }, '단계 ' + me.stage, state.bodyChange && ' · ' + me.stageName),
        el('p', {}, nextStageCopy),
        bar(Number((me.mastery - stageStart).toFixed(1)), me.nextStageAt - stageStart, nextStageCopy),
        el('p', { class: 'muted profile-shape' }, '처음 만들 때 고른 체형에서 시작했어요 · ',
          el('button', { class: 'shape-link', type: 'button', onclick: () => toast('체형 바꾸기는 준비 중이에요') }, '체형 바꾸기'))
      ));
  }

  function statsCard() {
    const { used, total } = RUNEE_DATA.gearCap;
    return card(heading('내 능력치'),
      el('div', { class: 'stats' }, stats.map(stat => el('details', { class: 'stat' },
        el('summary', {},
          el('span', { class: 'stat-name' }, stat.name),
          el('span', { class: 'stat-gear' }, statGain(stat.gear)),
          bar(stat.value, statScale, stat.name),
          el('strong', {}, stat.value),
          el('span', { class: 'expand-mark', 'aria-hidden': 'true' }, '›')),
        muted(stat.desc)))),
      el('div', { class: 'condition' },
        el('div', { class: 'pill mint' }, '컨디션 ', el('strong', {}, condition.label + ' ' + condition.value)),
        muted(condition.note)),
      muted('장비 보정 합계 +' + used + ' / 상한 +' + total)
    );
  }

  function weekCard() {
    const max = Math.max(1, ...week.map(day => day.km));
    const total = week.reduce((sum, day) => sum + day.km, 0);
    return card(el('div', { class: 'line' }, heading('이번 주 달린 기록'), el('strong', { class: 'week-total' }, total.toFixed(1) + ' km')),
      el('ul', { class: 'week-chart', 'aria-label': '요일별 달린 거리' },
        week.map(day => el('li', { class: day.today ? 'today' : '', 'aria-label': day.d + '요일 ' + day.km + ' km' + (day.today ? ', 오늘' : '') },
          el('span', { class: 'day-km' }, day.km),
          el('div', { class: 'day-track' }, el('span', { style: '--height: ' + day.km / max * 100 + '%' })),
          el('strong', {}, day.d)))),
      el('p', { class: 'week-goal' }, '주 ' + weekGoal.target + weekGoal.type + ' 중 ' + weekGoal.done + weekGoal.type),
      bar(weekGoal.done, weekGoal.target, '주간 목표 진행', 'mint'),
      muted('이용자가 정한 목표예요'),
      el('div', { class: 'chips' }, el('span', { class: 'pill gold' }, '연속 주간 ' + me.streakWeeks + '주'),
        el('span', { class: 'pill mint' }, '동결권 ' + me.freezeTickets + '장')));
  }

  function quickLink(key, label) {
    return button([icon(key), el('span', {}, label)], () => go(key), 'quick');
  }

  screens.home = {
    title: '홈', tab: 'home',
    render(root) {
      root.append(
        button([icon('growth'), el('span', {},
          el('strong', {}, '새 기록이 도착했어요'),
          el('span', {}, '오늘 ' + newRun.km + 'km를 달렸어요 · 성장 보고 보기 ›'))], () => go('newrun'), 'arrival'),
        characterCard(),
        statsCard(),
        weekCard(),
        button([icon('races'), el('span', {},
          el('strong', {}, nextRace.name + ' · ' + nextRace.kind),
          el('span', {}, nextRace.when.replace('토요일', '토') + ' (D-' + nextRace.dday + ')')),
          el('span', { class: 'race-link' }, '보러 가기 ›')], () => go('racedetail', { id: nextRace.id }), 'race-card'),
        el('div', { class: 'quick-links' }, quickLink('cert', '미니맵 인증 만들기'), quickLink('gear', '장비 보기'), quickLink('races', '대회 찾기'))
      );
    }
  };

  function routeMap() {
    const ns = 'http://www.w3.org/2000/svg';
    const sketch = document.createElementNS(ns, 'svg');
    sketch.setAttribute('viewBox', '0 0 330 144');
    sketch.setAttribute('role', 'img');
    sketch.setAttribute('aria-label', '출발과 도착이 안개로 가려진 강변 왕복 견본 경로');
    function shape(tag, attrs, parent = sketch) {
      const node = document.createElementNS(ns, tag);
      for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
      parent.append(node);
      return node;
    }
    const fogId = nextId('fog');
    const defs = shape('defs', {});
    const gradient = shape('radialGradient', { id: fogId }, defs);
    shape('stop', { offset: '55%', 'stop-color': '#fff7ef' }, gradient);
    shape('stop', { offset: '100%', 'stop-color': '#fff7ef', 'stop-opacity': 0 }, gradient);
    shape('path', { d: 'M-22 130C77 135 102 28 180 35S283 75 354 12', fill: 'none', stroke: '#b9e8da', 'stroke-width': 30 });
    shape('path', { d: 'M20 101L78 79L102 17M75 150L141 107L212 109L333 72M174 5L198 41L253 82L282 146', fill: 'none', stroke: '#fff8ed', 'stroke-width': 3 });
    shape('polyline', {
      points: '39,116 81,108 111,90 143,55 172,50 208,62 236,69 278,46 292,36 282,30 231,60 190,50 172,38 135,44 104,78 78,96 43,102',
      fill: 'none', stroke: '#a43b26', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
    });
    shape('ellipse', { cx: 34, cy: 108, rx: 62, ry: 40, fill: 'url(#' + fogId + ')' });
    return sketch;
  }

  screens.newrun = {
    title: '새 기록 도착',
    render(root) {
      root.append(
        el('section', { class: 'card run-hero' }, icon('growth'), el('h1', {}, '오늘 ', el('strong', {}, newRun.km + 'km'), '를 달렸어요'),
          el('dl', { class: 'run-metrics' }, [['거리', newRun.km + ' km'], ['시간', newRun.time], ['평균 페이스 (추정)', newRun.pace + ' /km']]
            .map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value))))),
        card(heading(newRun.route), el('div', { class: 'route-sketch' }, routeMap()), muted('집 근처는 가렸어요')),
        card(el('p', {}, newRun.source.replace('읽음', '읽은 기록이에요') + '(직접 입력이 아니에요)')),
        button('성장 보고 보기', () => go('growth', { id: newRun.id }))
      );
    }
  };

  function animateNumber(node, target, duration, format, isActive) {
    const start = performance.now();
    function tick(now) {
      if (!isActive()) return;
      const fraction = duration ? Math.min((now - start) / duration, 1) : 1;
      node.textContent = format(target * fraction);
      if (fraction < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function bodyStages(currentStage) {
    return Array.from({ length: me.stageMax }, (_, index) => {
      const stage = index + 1;
      const current = stage === currentStage;
      const future = stage > currentStage;
      const illustrated = Boolean(me.stageImgs[stage]);
      const label = '단계 ' + stage;
      const cardClass = current ? ' is-current' : future ? ' is-future' : '';
      const attrs = { 'aria-current': current ? 'step' : null };
      if (!state.bodyChange) return el('li', { ...attrs, class: 'body-step body-step-number' + cardClass }, label);
      if (!illustrated) return el('li', { ...attrs, class: 'body-step body-step-dot' + cardClass, 'aria-label': label });
      return el('li', { ...attrs, class: 'body-step body-step-picture' + cardClass },
        character(stage, { alt: '' }),
        el('strong', {}, label),
        el('span', {}, current ? '현재 모습' : future ? '앞으로의 모습' : '지나온 모습'));
    });
  }

  screens.growth = {
    title: '성장 보고',
    render(root) {
      let timers = [];
      let playback = 0;
      const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      function cancel() {
        timers.forEach(clearTimeout);
        timers = [];
        playback += 1;
      }
      function play() {
        cancel();
        const current = playback;
        const isActive = () => current === playback;
        const later = (delay, action) => timers.push(setTimeout(action, reduceMotion ? 0 : delay));
        const gains = newRun.gains.map(gain => {
          const before = stats.find(stat => stat.name === gain.stat).value;
          const after = before + gain.delta;
          const number = el('strong', { class: 'gain-number', 'aria-label': statGain(gain.delta) }, '+0.0');
          const meter = bar(before, statScale, gain.stat);
          const row = el('div', { class: 'gain-row' },
            el('div', { class: 'line' }, el('strong', {}, gain.stat), number),
            meter, muted(before + ' → ' + after.toFixed(1) + ' · ' + gain.why));
          return { row, number, meter, after, delta: gain.delta };
        });
        const { from, to } = newRun.mastery;
        const { from: previousStage, to: nextStage } = newRun.stageUp;
        const crossing = me.stageThresholds[nextStage - 1];
        const max = Math.max(to, me.nextStageAt);
        const masteryBar = bar(from, max, '숙련 평균');
        const masteryValue = el('strong', {}, from.toFixed(1));
        const threshold = el('span', { class: 'threshold', style: '--threshold: ' + crossing / max * 100 + '%' });
        // 단계 2 그림이 준비될 때까지 단계 1 그림을 사용합니다.
        const picture = el('div', { class: 'stage-art' });
        const announcement = el('p', { class: 'stage-announcement', role: 'status' });
        const strip = el('ol', { class: 'body-stages' });
        let currentStage = previousStage;
        function drawStage() {
          picture.hidden = !state.bodyChange;
          if (state.bodyChange) picture.replaceChildren(character(currentStage));
          const label = '단계 ' + currentStage;
          announcement.textContent = state.bodyChange && currentStage === nextStage
            ? label + ' · ' + me.stageName + '가 되었어요!'
            : label;
          strip.classList.toggle('numbers-only', !state.bodyChange);
          strip.replaceChildren(...bodyStages(currentStage));
        }
        drawStage();
        const stage = card(heading('외형 단계'),
          el('div', { class: 'line' }, el('span', {}, '숙련 평균'), masteryValue),
          el('div', { class: 'mastery-meter' }, masteryBar, threshold),
          muted('단계 ' + nextStage + ' 기준 ' + crossing),
          picture, announcement, muted('쉬어도 외형 단계는 내려가지 않아요'),
          el('section', { class: 'body-process' },
            el('h3', {}, '몸이 변해 가는 과정'),
            strip,
            muted('달린 기록으로 캐릭터의 몸이 바뀌는 게임 표현이에요. 실제 몸을 잰 값이 아니에요.')));
        stage.classList.add('stage-card');
        const materials = Object.entries(newRun.rewards.materials);
        const materialCount = materials.reduce((total, [, count]) => total + count, 0);
        const toggle = el('button', {
          type: 'button', class: 'switch', role: 'switch', 'aria-label': '몸 변화 표현', 'aria-checked': String(state.bodyChange),
          onclick: () => {
            state.bodyChange = !state.bodyChange;
            toggle.setAttribute('aria-checked', String(state.bodyChange));
            toggle.textContent = state.bodyChange ? '켜짐' : '꺼짐';
            drawStage();
          }
        }, state.bodyChange ? '켜짐' : '꺼짐');
        const sections = [
          card(heading('오늘의 성장 점수'),
            el('p', { class: 'formula' }, '오늘 달린 시간 × 나에게 힘든 정도 = 성장 점수'),
            el('div', { class: 'pill gold' }, '오늘의 힘든 정도 ', el('strong', {}, newRun.effortLabel)), muted(newRun.effortNote)),
          card(heading('무엇이 얼마 올랐나요'), gains.map(gain => gain.row)),
          card(heading('달려서 얻은 보상'), el('div', { class: 'chips' },
            el('span', { class: 'pill coral' }, icon('sweat'), '땀방울 +' + newRun.rewards.sweat),
            el('span', { class: 'pill mint' }, '재료 ' + materialCount + '개')),
            el('p', {}, materials.map(([name, count]) => name + ' +' + count).join(' · ')),
            muted('땀방울과 재료는 달리기·주간 목표·대회로만 얻어요')),
          card(el('div', { class: 'line' }, heading('하루 성장 한도'), el('strong', {}, newRun.daily.used / newRun.daily.cap * 100 + '%')),
            bar(newRun.daily.used, newRun.daily.cap, '하루 성장 한도', 'mint'),
            muted('한도를 넘으면 더 쌓이지 않아요. 무리해서 달릴 필요가 없어요.')),
          stage,
          el('div', { class: 'card line settings' }, el('strong', {}, '몸 변화 표현'), toggle),
          el('div', { class: 'report-actions' },
            button('오늘 인증 만들기', () => go('cert', { id: newRun.id })),
            button('홈으로', () => go('home'), 'secondary'))
        ];
        for (const section of sections) section.hidden = true;
        root.replaceChildren(
          el('div', { class: 'report-top line' }, el('h1', {}, '오늘의 성장 보고'),
            button('다시 보기', () => { play(); root.scrollTop = 0; root.querySelector('.report-top button').focus(); }, 'secondary replay')),
          ...sections
        );
        const delays = [0, 240, 630, 890, 1130, 2060, 2060];
        sections.forEach((section, index) => later(delays[index], () => {
          section.hidden = false;
          section.classList.add('reveal');
        }));
        later(305, () => {
          for (const { number, meter, after, delta } of gains) {
            meter.firstElementChild.style.setProperty('--fill', after + '%');
            meter.setAttribute('aria-valuenow', after);
            animateNumber(number, delta, reduceMotion ? 0 : 550, statGain, isActive);
          }
        });
        later(1210, () => {
          const start = performance.now();
          function tick(now) {
            if (!isActive()) return;
            const progress = reduceMotion ? 1 : Math.min((now - start) / 650, 1);
            const value = from + (to - from) * progress;
            const displayed = value < crossing ? Math.min(value, crossing - 0.1) : value;
            masteryValue.textContent = displayed.toFixed(1);
            masteryBar.firstElementChild.style.setProperty('--fill', value / max * 100 + '%');
            masteryBar.setAttribute('aria-valuenow', displayed.toFixed(1));
            if (currentStage === previousStage && value >= crossing) {
              currentStage = nextStage;
              drawStage();
              if (state.bodyChange) stage.classList.add('stage-flash');
            }
            if (progress < 1) requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        });
      }
      play();
      return cancel;
    }
  };
})();
