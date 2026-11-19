(() => {
  const { screens, el, go, toast, icon, bar, nextId, reviewBadge } = RUNEE;
  const { certs, races, raceLink, me, raceCourses } = RUNEE_DATA;
  const raceGearCap = 3;
  const card = (...children) => el('section', { class: 'card' }, children);
  const muted = text => el('p', { class: 'muted' }, text);
  const pill = (text, tone) => el('span', { class: 'pill ' + tone }, text);
  const button = (text, onclick, style = 'primary') => el('button', {
    type: 'button', class: 'button ' + style, onclick
  }, text);

  function tabs(label, labels, panel, initial, onSelect) {
    const tabList = el('div', { class: 'segmented', role: 'tablist', 'aria-label': label });
    panel.id = nextId('panel');
    panel.setAttribute('role', 'tabpanel');
    panel.tabIndex = 0;
    const buttons = labels.map((text, index) => el('button', {
      type: 'button', role: 'tab', id: nextId('tab'), 'aria-controls': panel.id,
      onclick: () => select(index),
      onkeydown: event => {
        const indexes = { ArrowLeft: (index + labels.length - 1) % labels.length,
          ArrowRight: (index + 1) % labels.length, Home: 0, End: labels.length - 1 };
        const next = indexes[event.key];
        if (!Number.isInteger(next)) return;
        event.preventDefault();
        select(next);
        buttons[next].focus();
      }
    }, text));
    function select(index) {
      buttons.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
      });
      panel.setAttribute('aria-labelledby', buttons[index].id);
      onSelect(index);
    }
    tabList.append(...buttons);
    select(initial);
    return tabList;
  }

  function sheet(root, title, contents) {
    const phone = root.parentElement;
    const previous = document.activeElement;
    const background = [...phone.children].filter(node => node.matches('header, main, nav'));
    const titleId = nextId('sheet-title');
    const closeButton = button('닫기', () => close(), 'secondary');
    const body = el('section', {
      class: 'bottom-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId
    }, el('h2', { id: titleId, tabindex: '-1' }, title), contents, closeButton);
    const overlay = el('div', {
      class: 'sheet-overlay', onclick: event => { if (event.target === overlay) close(); },
      onkeydown: event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
        if (event.key !== 'Tab') return;
        const controls = body.querySelectorAll('button, a[href]');
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === body.firstChild)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }, body);
    function close(restoreFocus = true) {
      if (!overlay.isConnected) return;
      overlay.remove();
      background.forEach(node => { node.inert = false; });
      if (restoreFocus) previous.focus();
    }
    background.forEach(node => { node.inert = true; });
    phone.append(overlay);
    body.firstChild.focus();
    return close;
  }

  Object.assign(RUNEE, { tabs, sheet });

  function miniMap(options, distance, run) {
    const width = 360;
    const height = 440;
    const canvas = el('canvas', {
      class: 'cert-map', width, height, role: 'img',
      'aria-label': '강변을 왕복하는 견본 경로를 캐릭터가 달리는 미니맵'
    });
    const ctx = canvas.getContext('2d');
    const xs = certs.route.map(([x]) => x);
    const ys = certs.route.map(([, y]) => y);
    const fitAxis = (values, size) => {
      const min = Math.min(...values);
      const span = Math.max(...values) - min;
      return value => size * (span ? 0.12 + 0.76 * (value - min) / span : 0.5);
    };
    const fitX = fitAxis(xs, width);
    const fitY = fitAxis(ys, height);
    const points = certs.route.map(([x, y]) => ({ x: fitX(x), y: fitY(y) }));
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
      lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    }
    const total = lengths[lengths.length - 1];
    const avatar = new Image();
    let lastDistance;

    const visibleRange = () => options.hideEnds ? [total * 0.1, total * 0.9] : [0, total];
    function slice(from, to) {
      const out = [at(from)];
      points.forEach((point, i) => { if (lengths[i] > from && lengths[i] < to) out.push({ ...point, i }); });
      out.push(at(to));
      return out;
    }
    function position(progress) {
      const [lo, hi] = visibleRange();
      return at(lo + Math.min(Math.max(0, progress), 1) * (hi - lo));
    }
    function at(length) {
      const i = lengths.findIndex((value, index) => index > 0 && value >= length);
      const from = points[i - 1];
      const to = points[i];
      const fraction = (length - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
      return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction, i };
    }

    function line(path, color, weight) {
      ctx.beginPath();
      path.forEach(({ x, y }, i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.stroke();
    }

    function dot(x, y, radius, color) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    function arrow(progress) {
      const point = position(progress);
      const from = points[point.i - 1];
      const to = points[point.i];
      ctx.save();
      ctx.translate(point.x, point.y);
      ctx.rotate(Math.atan2(to.y - from.y, to.x - from.x));
      line([{ x: -4, y: -5 }, { x: 2, y: 0 }, { x: -4, y: 5 }], '#13273d', 2.5);
      ctx.restore();
    }

    function draw(progress) {
      const kilometers = (run.km * progress).toFixed(1);
      if (kilometers !== lastDistance) distance.textContent = lastDistance = kilometers;
      if (!ctx) return;
      ctx.fillStyle = '#112239';
      ctx.fillRect(0, 0, width, height);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-15, 450);
      ctx.bezierCurveTo(100, 336, 86, 220, 173, 177);
      ctx.bezierCurveTo(238, 145, 242, 157, 285, 66);
      ctx.quadraticCurveTo(304, 30, 374, 10);
      ctx.strokeStyle = '#193d55';
      ctx.lineWidth = 48;
      ctx.stroke();
      ctx.strokeStyle = '#244d63';
      ctx.lineWidth = 31;
      ctx.stroke();
      for (let x = 0; x < width; x += 24) line([{ x, y: 0 }, { x, y: height }], '#ffffff13', 1);
      for (let y = 0; y < height; y += 24) line([{ x: 0, y }, { x: width, y }], '#ffffff13', 1);
      const [lo, hi] = visibleRange();
      const shown = slice(lo, hi);
      line(shown, '#0c1726', 12);
      line(shown, '#c6e6ee', 7);
      const runner = position(progress);
      line(slice(lo, lo + Math.min(Math.max(0, progress), 1) * (hi - lo)), '#ff896e', 7);
      [0.23, 0.42, 0.66, 0.8].forEach(arrow);
      if (options.pet && progress > 0.04) {
        const pet = position(progress - 0.04);
        dot(pet.x, pet.y, 8, '#102039');
        dot(pet.x, pet.y, 5, '#80e9c4');
      }
      dot(runner.x, runner.y, 19, '#ff896e');
      dot(runner.x, runner.y, 16, '#ffdfd1');
      if (avatar.naturalWidth && RUNEE.state.bodyChange) {
        const crop = avatar.naturalWidth * 0.44;
        ctx.save();
        ctx.clip();
        ctx.drawImage(avatar, (avatar.naturalWidth - crop) / 2, avatar.naturalHeight * 0.035,
          crop, crop, runner.x - 16, runner.y - 16, 32, 32);
        ctx.restore();
      }
      dot(45, 47, 26, '#12283f');
      ctx.fillStyle = '#d3e8f2';
      ctx.font = 'bold 15px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('N', 45, 37);
      line([{ x: 39, y: 56 }, { x: 45, y: 44 }, { x: 51, y: 56 }], '#80e9c4', 2);
    }

    let elapsed = 0;
    let lastTime;
    let frame;
    let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const paint = () => draw(Math.min(elapsed / 8000, 1));
    function tick(now) {
      if (lastTime !== undefined) elapsed = (elapsed + now - lastTime) % 9000;
      lastTime = now;
      paint();
      frame = requestAnimationFrame(tick);
    }
    const pause = button('', () => {
      playing = !playing;
      updatePlayback();
    }, 'secondary');
    function updatePlayback() {
      cancelAnimationFrame(frame);
      lastTime = undefined;
      if (playing) frame = requestAnimationFrame(tick);
      pause.textContent = playing ? '일시정지' : '계속 재생';
    }
    const replay = button('다시 재생', () => {
      elapsed = 0;
      playing = true;
      paint();
      updatePlayback();
    }, 'secondary');
    avatar.onload = paint;
    avatar.src = me.stageImgs[3];
    paint();
    updatePlayback();
    return {
      canvas, pause, replay, paint,
      stop() {
        cancelAnimationFrame(frame);
        avatar.onload = null;
      }
    };
  }

  function samples() {
    const variants = [
      { label: '이야기(세로)', file: 'cert-story.png' },
      { label: '피드(정사각)', file: 'cert-feed.png', style: 'cert-square' },
      { label: '스티커(투명)', file: 'cert-sticker.png', style: 'cert-checker' },
      ...certs.userSamples
    ];
    const image = (file, alt) => el('img', { src: 'assets/' + file, alt, loading: 'lazy' });
    const preview = (file, alt, style = '') =>
      el('div', { class: 'cert-sample ' + style }, image(file, alt), el('small', { class: 'ai-badge' }, 'AI 생성'));
    const motion = (file, alt) => el('details', { class: 'cert-motion-sample' },
      el('summary', {}, '움직이는 견본 보기'), image(file, alt));
    const panel = el('div');
    const choices = tabs('견본 형식', variants.map(({ label }) => label), panel, 0, index => {
      const { label, file, style, feed, gif } = variants[index];
      if (!RUNEE.state.bodyChange) {
        panel.replaceChildren(muted('몸 변화 표현이 꺼져 있어서 캐릭터가 나오는 견본은 숨겼어요. 아래 스위치를 켜면 보여요.'));
        return;
      }
      panel.replaceChildren(preview(file, label + (feed ? ' 이야기' : ' 인증 그림 견본'), style));
      if (feed) panel.append(el('details', { class: 'cert-motion-sample' },
        el('summary', {}, '피드 견본 보기'), preview(feed, label + ' 피드', 'cert-square')));
      if (gif) panel.append(motion(gif, label + ' 움직이는 이야기'));
    });
    choices.classList.add('cert-sample-tabs');
    return card(el('h2', {}, '견본 그림 보기'), choices, panel,
      muted('방 E가 만든 인증 그림 견본이에요. 그림 속 캐릭터는 AI로 만든 그림이에요'),
      RUNEE.state.bodyChange && motion('story.gif', '움직이는 미니맵 인증 견본'));
  }

  screens.cert = {
    title: '미니맵 인증',
    render(root, params) {
      const previous = RUNEE_DATA.runs?.find(run => !run.today && run.date === params.date);
      const run = previous ? { ...previous, date: '2026.' + previous.date.replace('-', '.') } : certs;
      const options = { hideEnds: true, place: false, pet: true };
      const distance = el('strong', { 'aria-hidden': 'true' });
      const map = miniMap(options, distance, run);
      const place = el('span', { class: 'cert-place', hidden: true }, '○○구 강변');
      const warning = el('p', { class: 'muted cert-warning', role: 'status', hidden: true }, '집 근처가 드러날 수 있어요');
      function setting(label, key) {
        const toggle = el('button', {
          type: 'button', class: 'switch', role: 'switch', 'aria-label': label,
          'aria-checked': String(options[key]), onclick: () => {
            options[key] = !options[key];
            toggle.setAttribute('aria-checked', String(options[key]));
            toggle.textContent = options[key] ? '켜짐' : '꺼짐';
            place.hidden = !options.place;
            warning.hidden = options.hideEnds;
            map.paint();
          }
        }, options[key] ? '켜짐' : '꺼짐');
        return el('div', { class: 'line cert-setting' }, el('strong', {}, label), toggle);
      }

      let closeSheet;
      let saveTimer;
      const status = el('p', { class: 'muted', role: 'status' });
      const progress = bar(100, 100, '영상 저장 진행');
      progress.classList.add('cert-export-progress');
      progress.removeAttribute('aria-valuenow');
      progress.hidden = true;
      const saveVideo = button('영상 저장', () => {
        saveVideo.disabled = true;
        status.textContent = '영상을 저장하고 있어요';
        progress.hidden = false;
        saveTimer = setTimeout(() => {
          progress.hidden = true;
          saveVideo.disabled = false;
          status.textContent = '영상을 저장했어요 (9:16, 약 9초 · 설명용 시안이라 실제로는 저장되지 않아요)';
        }, 2000);
      }, 'secondary');
      const share = button('바로 공유', () => {
        closeSheet = sheet(root, '바로 공유', ['스토리로 올리기', '카카오톡', '더 보기'].map(label =>
          button(label, () => {
            closeSheet();
            toast(label + ' · 설명용 시안이라 실제로 공유되지 않아요');
          }, 'secondary')));
      });

      root.append(
        el('div', { class: 'cert-intro' }, el('h1', {}, previous ? '미니맵 인증' : '오늘의 미니맵 인증'),
          muted(previous ? '선택한 기록을 견본 경로로 보여 줘요' : '달린 길을 캐릭터가 미니맵에서 달려요')),
        el('div', { class: 'cert-preview' },
          el('div', { class: 'cert-map-header' },
            el('div', { class: 'cert-distance', 'aria-hidden': 'true' }, distance, ' km'), place),
          map.canvas, RUNEE.state.bodyChange && el('small', { class: 'ai-badge' }, 'AI 생성'),
          el('div', { class: 'cert-strip' },
            el('div', { class: 'line' }, el('time', { datetime: run.date.replaceAll('.', '-') }, run.date),
              el('span', { class: 'cert-wordmark' }, 'runee')),
            el('strong', {}, run.km + 'km · ' + run.time),
            el('span', {}, '평균 페이스 ' + run.pace + ' (추정)'),
            el('span', { class: 'cert-gain' }, previous ? run.gain : '오늘 ' + run.gain + ' · 단계 ' + me.stage + ' 달성'))),
        el('div', { class: 'cert-controls' }, map.replay, map.pause),
        samples(),
        card(setting('출발·도착 가리기', 'hideEnds'), muted('켜 두면 출발·도착 가까운 구간은 선을 그리지 않아요'), warning,
          setting('장소 이름 넣기', 'place'), setting('펫과 같이 달리기', 'pet'),
          el('div', { class: 'line cert-setting' }, el('strong', {}, '몸 변화 표현'),
            el('button', {
              type: 'button', class: 'switch', role: 'switch', 'aria-label': '몸 변화 표현',
              'aria-checked': String(RUNEE.state.bodyChange),
              onclick: () => { RUNEE.state.bodyChange = !RUNEE.state.bodyChange; go('cert', params); }
            }, RUNEE.state.bodyChange ? '켜짐' : '꺼짐'))),
        el('div', { class: 'cert-export' },
          el('div', { class: 'cert-actions' }, button('그림 저장', () => {
            status.textContent = '그림을 저장했어요 (1080×1920, 설명용 시안이라 실제로는 저장되지 않아요)';
          }, 'secondary'), saveVideo, share),
          progress, status),
        el('div', { class: 'cert-privacy' }, [
          '경로는 내가 인증에 넣기로 했을 때만 써요',
          '이 화면의 그림은 모두 폰 안에서 만들어요(기본)',
          '건강 기록은 광고나 구매 권유에 쓰지 않아요'
        ].map(muted)),
        button('홈으로', () => go('home'), 'secondary')
      );
      return () => {
        map.stop();
        clearTimeout(saveTimer);
        closeSheet?.(false);
      };
    }
  };

  const kinds = {
    char: { label: '캐릭터 대회', tone: 'coral', description: '캐릭터 능력치로 겨뤄요. 장비 보정은 +3점 안에서 적용돼요. 맨몸 부문은 장비 효과 0.' },
    sum: { label: '합산 대회', tone: 'gold', description: '실제 기록과 캐릭터 능력치를 합쳐요. 장비 효과 0.' },
    rec: { label: '기록 대회', tone: 'mint', description: '실제 기록만 써요. 장비 효과 0.' }
  };
  const scales = { all: '전체', solo: '나 혼자/친구', crew: '크루', town: '동네(구)', nation: '시·전국', sponsor: '협찬' };
  const entered = new Set(['r04']);
  const dailyRace = races.find(race => race.id === 'r01');
  const gearLabel = race => race.kind === 'char' ? (race.bare ? '맨몸' : '장비 포함') : '장비 효과 0';
  const raceScale = race => {
    const scale = scales[race.scale];
    return race.scaleLabel === scale ? scale : scale + ' (' + race.scaleLabel + ')';
  };

  function raceCard(race) {
    const daily = race === dailyRace;
    const kind = kinds[race.kind];
    return el('button', {
      type: 'button', class: 'card race-entry' + (daily ? ' race-daily' : ''),
      onclick: () => go('racedetail', { id: race.id })
    },
    el('span', { class: 'race-entry-heading' }, daily && icon('races'), el('strong', {}, race.name),
      el('span', { 'aria-hidden': 'true' }, '›')),
    el('span', { class: 'chips' }, pill(kind.label, kind.tone), pill(gearLabel(race), race.bare ? 'mint' : 'gold'),
      entered.has(race.id) && pill('신청함', 'mint')),
    el('span', { class: 'muted' }, raceScale(race) + ' · ' + race.when),
    el('span', { class: 'race-reward-line' }, '대표 보상 ' + race.digital[0],
      race.review.length > 0 && el('small', { class: 'muted' }, ' · 실물·쿠폰 등은'), race.review.length > 0 && reviewBadge()));
  }

  let selectedKind = 'char';
  let selectedScale = 'all';
  screens.races = {
    title: '대회', tab: 'races',
    render(root) {
      const kindKeys = Object.keys(kinds);
      const panel = el('div', { class: 'race-results' });
      const description = muted('');
      const list = el('div', { class: 'race-list', 'aria-live': 'polite' });
      const filterGroup = el('div', { class: 'chips race-filters', role: 'group', 'aria-label': '대회 규모' });
      const filters = Object.entries(scales).map(([key, label]) => el('button', {
        type: 'button', class: 'pill race-filter',
        onclick: () => {
          selectedScale = key;
          showMatches();
        },
        'data-scale': key
      }, label));
      function showMatches() {
        description.textContent = kinds[selectedKind].description;
        const kindRaces = races.filter(race => race.kind === selectedKind);
        const available = new Set(['all', ...kindRaces.map(race => race.scale)]);
        if (!available.has(selectedScale)) selectedScale = 'all';
        for (const filter of filters) {
          filter.hidden = !available.has(filter.dataset.scale);
          filter.setAttribute('aria-pressed', String(filter.dataset.scale === selectedScale));
        }
        const matching = kindRaces.filter(race => selectedScale === 'all' || race.scale === selectedScale);
        list.replaceChildren(...matching.map(raceCard));
      }
      const choices = tabs('대회 종류', kindKeys.map(key => kinds[key].label), panel, kindKeys.indexOf(selectedKind), index => {
        selectedKind = kindKeys[index];
        showMatches();
      });
      choices.classList.add('race-kind-tabs');
      filterGroup.append(...filters);
      panel.append(description, filterGroup, list);
      root.append(choices, panel);
    }
  };

  function ruleLine(label, value) {
    return el('div', {}, el('dt', {}, label), el('dd', {}, value));
  }

  function gearRule(race) {
    if (race.kind !== 'char') return '장비 효과 0';
    if (race.bare) return '맨몸 · 장비 효과 0';
    return ['장비 포함', '+' + raceGearCap + '점 안', race.note].filter(Boolean).join(' · ');
  }

  function raceHref(race) {
    const params = new URLSearchParams({ char: 'me', course: raceCourses[race.id] || '평지' });
    return raceLink + '?' + params;
  }

  const extraConditions = {
    r03: '가입한 지 8주 이내인 사람', r11: '친구와 1:1로 참가',
    r12: '우리 크루에 가입한 사람', r13: '크루에 가입한 사람',
    r14: '4주 이상 쉬고 돌아온 사람', r15: '시즌 상위에 오른 사람'
  };
  const healthRule = '이 대회는 건강 데이터에서 읽은 실제 기록만 써요. 직접 입력한 기록은 쓰지 않아요';
  screens.racedetail = {
    title: '대회 상세',
    render(root, params) {
      const race = races.find(item => item.id === params.id) || dailyRace;
      const kind = kinds[race.kind];
      const characterRace = race.kind === 'char';
      const routeConsent = race.scale === 'town' || race.id === 'r25';
      const qr = race.id === 'r17';
      const sponsored = race.scale === 'sponsor' && !qr;
      let closeSheet;
      const joined = pill('신청함', 'mint');
      joined.hidden = !entered.has(race.id);
      const action = button(sponsored ? '접수 안내 보기' : qr ? 'QR로 참가하기' : characterRace ? '출전하기' : '참가하기', () => {
        if (sponsored) {
          closeSheet = sheet(root, '준비 중이에요', [el('p', {}, '협찬사가 주최하는 대회는 접수를 협찬사 웹에서 받아요.'),
            muted('이 시제품에서는 앱 안에서 신청되지 않아요(준비 중). 실물·쿠폰 보상은 검토 중이에요.')]);
        } else if (characterRace) {
          const { stats, gearCap } = RUNEE_DATA;
          closeSheet = sheet(root, '출전 확인', [
            el('p', {}, me.nickname + ' · 단계 ' + me.stage),
            el('dl', { class: 'race-stats' }, stats.map(stat => ruleLine(stat.name, stat.value))),
            el('p', {}, gearRule(race)),
            !race.bare && gearCap.used <= raceGearCap && el('p', {}, '내 장비 보정 합계 +' + gearCap.used),
            el('p', {}, '참가 무료'),
            el('a', { class: 'button primary sheet-link', href: raceHref(race) }, '경주 화면 열기')
          ]);
        } else {
          closeSheet = sheet(root, '참가 확인', [el('p', {}, healthRule),
            el('p', {}, gearRule(race)),
            routeConsent && el('p', {}, '경로를 인증에 넣기로 한 사람만(출발·도착 가리기 강제)'),
            qr && el('p', {}, '거점에서 QR을 찍고 참가해요. 경로를 내지 않아도 참가할 수 있어요'),
            button('신청하기', () => {
              entered.add(race.id);
              joined.hidden = false;
              closeSheet();
              toast('참가 신청했어요');
            })]);
        }
      });
      root.append(
        card(el('h1', {}, race.name), el('div', { class: 'chips' }, pill(kind.label, kind.tone), joined),
          muted(raceScale(race) + ' · ' + race.when), el('p', {}, race.concept)),
        card(el('h2', {}, '규칙 요약'), el('dl', { class: 'race-rules' },
          ruleLine('장비', gearRule(race)),
          ruleLine('빛나는 능력치', race.shines || (race.kind === 'rec' ? '능력치 사용 없음' : '지정된 능력치 없음')),
          ruleLine('실제 기록', characterRace ? '사용 안 함' : '건강 데이터에서 읽은 기록만'))),
        card(el('h2', {}, '디지털 보상(확정)'), el('p', {}, race.digital.join(' · '))),
        card(el('div', { class: 'line' }, el('h2', {}, '실물·쿠폰·상금'), race.review.length > 0 && reviewBadge()),
          el('p', {}, race.review.length ? race.review.join(' · ') : '없음'),
          race.review.length > 0 && muted('법 검토가 끝나기 전이라 확정이 아니에요')),
        card(el('h2', {}, '참가 조건'), el('p', {}, extraConditions[race.id] ||
          (characterRace ? '내 캐릭터로 참가' : '건강 데이터에서 읽은 실제 기록이 있는 사람')),
          routeConsent && el('p', {}, '경로를 인증에 넣기로 한 사람만(출발·도착 가리기 강제)'),
          qr && muted('거점에서 QR을 찍고 참가해요. 경로 없이도 참가할 수 있어요'),
          sponsored && muted('협찬사가 주최하는 대회는 접수를 협찬사 웹에서 해요(시제품에서는 준비 중)'),
          el('p', {}, '참가비 무료')),
        action,
        characterRace && !sponsored && muted('출전하면 경주 화면이 열려요')
      );
      return () => closeSheet?.(false);
    }
  };
})();
