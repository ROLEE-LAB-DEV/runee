(() => {
  "use strict";

  const { CONFIG, course, makeField, assignRealRecords, withStartDelays, simulate, analyze, commentary } = window.RaceEngine;
  const phone = document.querySelector("#phone");
  const screen = document.querySelector("#screen");
  const steps = Array.from(document.querySelectorAll(".steps li"));
  const params = new URLSearchParams(location.search);
  const strategyNames = Object.keys(CONFIG.strategies);
  const colors = ["#5142df", "#c0445e", "#137d6e", "#b36419", "#2266af", "#823a94", "#63771c", "#885931"];
  const laneOrder = [1, 2, 3, 4, 0, 5, 6, 7];
  const laneNumbers = laneOrder.map((_, i) => laneOrder.indexOf(i) + 1);
  const terrain = {
    flat: { name: "평지", color: "#aeb3ce" },
    up: { name: "오르막", color: "#6454db" },
    down: { name: "내리막", color: "#548e9b" },
    kick: { name: "막판 스퍼트 구간", color: "#a493f1" },
  };
  const images = Object.fromEntries(CONFIG.samples.map(({ id, image: src }) => {
    const image = new Image();
    image.src = src;
    return [id, image];
  }));
  const choose = (list, value, fallback) => list.includes(value) ? value : fallback;
  const newSeed = () => Date.now() >>> 0;
  const seedParam = params.get("seed");
  let seed = seedParam !== null && seedParam !== "" && Number.isFinite(Number(seedParam))
    ? Number(seedParam) >>> 0 : newSeed();
  const importedStats = readStats(params.get("stats"));
  const samples = importedStats ? CONFIG.samples.map(sample => sample.id === "me"
    ? { ...sample, stats: importedStats, tagline: "", detail: "앱에서 가져온 능력치" } : sample) : CONFIG.samples;
  const gearEnabled = params.get("gear") === "1";
  let selected = importedStats ? samples.find(sample => sample.id === "me")
    : samples.find(sample => sample.id === params.get("char")) ?? samples[0];
  let courseKind = choose(CONFIG.courseKinds, params.get("course"), CONFIG.courseKinds[0]);
  let strat = choose(strategyNames, params.get("strat"), "균형");
  let characterDist = CONFIG.dist;
  let combined = params.get("mode") === "sum";
  let official = false;
  let realRecord = CONFIG.combined.initial;
  let field = makeField({ me: selected, courseKind, seed });
  let stage = 0;
  let frame = 0;
  let playback;
  const history = [];
  const number = new Intl.NumberFormat("ko-KR");
  const raceDistance = () => combined ? CONFIG.combined.dist : characterDist;
  const distanceLabel = () => (raceDistance() / 1000) + "km";
  const raceTitle = () => combined ? "합산 대회 맛보기" : "새벽 " + distanceLabel() + " 컵";
  const requestedSpeed = Number(params.get("speed"));
  const initialSpeed = requestedSpeed >= 0.25 && requestedSpeed <= 30 ? requestedSpeed : 1;
  const readyMessage = "출발선에 섰습니다";
  const countdownSeconds = 1.5;
  const lowTank = 30;
  const finishHold = 0.85;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function readStats(value) {
    const parts = value?.split(",");
    if (parts?.length !== 5 || !parts.every(part => /^\d+(?:\.\d+)?$/.test(part.trim()))) return null;
    const stats = parts.map(Number);
    return stats.every(stat => stat >= 0 && stat <= 100) ? stats : null;
  }

  function formatTime(seconds, fractional = false) {
    const units = fractional ? Math.round(seconds * 10) : Math.floor(seconds) * 10;
    const whole = Math.floor(units / 10);
    const formatted = Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
    return fractional ? formatted + "." + units % 10 : formatted;
  }

  function timeGap(seconds) {
    return seconds < 0.1 ? "0.1초 미만" : "+" + seconds.toFixed(1) + "초";
  }

  function combinedBreakdown(delay, finishTime) {
    const delayTenths = Math.round(delay * 10);
    const finishTenths = Math.round(finishTime * 10);
    // 화면에 표시한 세 값도 소수 첫째 자리까지 합이 맞게 한다.
    const runTime = (finishTenths - delayTenths) / 10;
    return "출발 대기 " + formatTime(delay, true) + " + 달린 시간 " + formatTime(runTime, true) +
      " = 결승 기록 " + formatTime(finishTime, true);
  }

  function distanceGap(meters) {
    return number.format(Math.ceil(meters)) + "m";
  }

  function strategyDescription(name) {
    return name === "추입" ? "초반 속도를 아끼고 80% 지점부터 길게 가속해요" : CONFIG.strategies[name];
  }

  function picture(entrant, className = "") {
    return '<img class="' + className + '" src="' + entrant.image + '" alt="" draggable="false">';
  }

  function chip(index) {
    return '<span class="runner-chip" style="--runner:' + colors[index] + '" aria-hidden="true">' + laneNumbers[index] + "</span>";
  }

  const mineLabel = '<span class="mine-label">나</span>';
  const activeClass = active => active ? " is-active" : "";
  const pressed = active => ' aria-pressed="' + active + '"';
  const button = (text, action, className = "primary") =>
    '<button type="button" class="' + className + '" data-action="' + action + '">' + text + "</button>";
  const choiceButton = (text, action, value, active) =>
    '<button type="button" class="choice-button' + activeClass(active) + '"' +
    pressed(active) + ' data-action="' + action + '" data-value="' + value + '">' + text + '</button>';

  function render(nextStage, markup, preserveScroll = false) {
    const scrollTop = preserveScroll ? screen.scrollTop : 0;
    stage = nextStage;
    phone.dataset.stage = String(stage);
    steps.forEach((item, i) => {
      if (i === stage - 1) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
      item.classList.toggle("is-done", i < stage - 1);
    });
    screen.innerHTML = markup;
    screen.scrollTop = scrollTop;
  }

  function terrainAt(grade, fraction) {
    if (grade > 0) return terrain.up;
    if (grade < 0) return terrain.down;
    return fraction >= CONFIG.RP.final_from ? terrain.kick : terrain.flat;
  }

  function profile(crs) {
    // 같은 경사와 색이 이어지는 구간을 한 선으로 그린다.
    const groups = [];
    let elevation = 0;
    crs.grades.forEach((grade, i) => {
      const tone = terrainAt(grade, i / crs.steps);
      let previous = groups.at(-1);
      if (!previous || previous.grade !== grade || previous.tone !== tone) {
        previous = { start: i, end: i, floor: elevation, roof: elevation, grade, tone };
        groups.push(previous);
      }
      elevation += grade / crs.steps;
      previous.end++;
      previous.roof = elevation;
    });
    const top = Math.max(0.003, ...groups.map(group => group.roof));
    return groups.map(group => ({
      x1: group.start / crs.steps * 100, x2: group.end / crs.steps * 100,
      y1: 78 - group.floor / top * 58, y2: 78 - group.roof / top * 58,
      color: group.tone.color,
    }));
  }

  function mapMarkup(segments, dots = false) {
    return '<div class="profile" aria-hidden="true">' + segments.map(segment =>
      '<span class="profile-line" style="--x:' + segment.x1 + '%;--y:' + segment.y1 +
      '%;--w:' + (segment.x2 - segment.x1) + '%;--dy:' + (segment.y2 - segment.y1) +
      '%;--terrain:' + segment.color + '"></span>'
    ).join("") + (dots ? colors.map((color, i) =>
      '<span class="profile-dot' + (i === 0 ? ' profile-me' : '') + '" style="--runner:' + color + '"></span>'
    ).join("") : "") + "</div>";
  }

  const profiles = Object.fromEntries(CONFIG.courseKinds.map(kind =>
    [kind, profile(course(CONFIG.dist, kind))]
  ));
  const courseDescriptions = { 평지: "고른 길", 언덕: "중간에 오르내림", 막판언덕: "결승 전 오르막" };

  function updateRealRecords() {
    const group = assignRealRecords([selected, ...field], realRecord, seed);
    screen.querySelector("#real-time").textContent = formatTime(realRecord);
    screen.querySelector("#real-record").setAttribute("aria-valuetext", formatTime(realRecord));
    screen.querySelectorAll(".field-score").forEach((element, i) => {
      element.textContent = formatTime(group[i + 1].realTime);
    });
  }

  function entry(preserveSelector = false) {
    const rails = [".character-rail", ".course-options", ".field"];
    const railPositions = rails.map(selector => preserveSelector ? screen.querySelector(selector)?.scrollLeft ?? 0 : 0);
    const focused = preserveSelector && document.activeElement?.dataset.action;
    render(1, '<div class="entry page">' +
      '<p class="entry-guide">내 캐릭터를 고르고 → 작전을 정하고 → 경주를 지켜봐요</p>' +
      '<div class="choice-group entry-type" role="group" aria-label="출전 방식">' +
      choiceButton("연습(다시 하기 가능)", "entry-type", "practice", !official) +
      choiceButton("공식 출전(하루 3번, 결과 고정)", "entry-type", "official", official) + '</div>' +
      '<div class="choice-group" role="group" aria-label="대회 종류">' +
      choiceButton("캐릭터 대회", "mode", "character", !combined) +
      choiceButton("합산 대회 맛보기", "mode", "combined", combined) + '</div>' +
      '<header class="page-heading"><span class="wordmark">runee</span><h1>' + raceTitle() +
      ' <small>(가상 대회)</small></h1></header>' +
      (gearEnabled ? '<p class="screen-note">장비 보정은 이 시제품에서 아직 계산하지 않아요</p>' : '') +
      (combined ? '<section class="real-record"><label for="real-record">이번 주 실제로 달린 5km 기록</label>' +
        '<output id="real-time" for="real-record"></output>' +
        '<input id="real-record" type="range" min="' + CONFIG.combined.min + '" max="' + CONFIG.combined.max +
        '" value="' + realRecord + '" aria-describedby="real-help">' +
        '<div class="range-limits"><span>' + formatTime(CONFIG.combined.min) + '</span><span>' +
        formatTime(CONFIG.combined.max) + '</span></div>' +
        '<p id="real-help"><strong>내 기록을 바꾸면 상대 기록도 다시 정해져요</strong><br>' +
        '건강 앱에서 가져온 기록이라고 가정해요(시제품이라 직접 고릅니다)<br>나이·성별 보정은 시제품에서 생략해요.</p></section>' : '') +
      '<section aria-labelledby="character-title"><h2 id="character-title">캐릭터 고르기</h2>' +
      '<div class="character-rail" aria-label="캐릭터 7명">' + samples.map(sample =>
        '<button type="button" class="character-option' + activeClass(sample === selected) + '"' +
        pressed(sample === selected) + ' data-action="character" data-value="' + sample.id + '">' +
        picture(sample) + '<span>' + sample.name + '</span></button>'
      ).join("") + '</div>' +
      '<div class="character-sheet"><div class="portrait">' + picture(selected) + '</div>' +
      '<div class="character-details"><h3>' + selected.name + '</h3>' +
      (selected.tagline ? '<p class="character-tag">' + selected.tagline + '</p>' : '') +
      '<p class="character-detail">' + selected.detail + '</p>' +
      '<dl class="stats">' + CONFIG.statNames.map((name, i) =>
        '<div><dt>' + name + '</dt><dd><meter min="0" max="100" value="' + selected.stats[i] +
        '" aria-label="' + name + '"></meter><b>' + selected.stats[i] + '</b></dd></div>'
      ).join("") + '</dl><p class="condition">컨디션 <b>' + selected.cond + '</b></p></div></div></section>' +
      '<section aria-labelledby="course-title"><h2 id="course-title">코스 고르기</h2>' +
      (combined ? '<p class="course-distance">5km</p>' : '<div class="choice-group distance-options" role="group" aria-label="거리">' +
        CONFIG.distances.map(dist => '<button type="button" class="choice-button' + activeClass(characterDist === dist) + '"' +
          pressed(characterDist === dist) + ' data-action="distance" data-value="' + dist + '">' +
          (dist / 1000) + 'km</button>').join("") + '</div>') +
      '<div class="course-options">' + CONFIG.courseKinds.map(kind =>
        '<button type="button" class="course-option' + activeClass(courseKind === kind) + '"' +
        pressed(courseKind === kind) + ' data-action="course" data-value="' + kind + '">' +
        mapMarkup(profiles[kind]) + '<strong>' + kind + '</strong><small>' + courseDescriptions[kind] + '</small></button>'
      ).join("") + '</div></section>' +
      '<section aria-labelledby="field-title"><h2 id="field-title">함께 달릴 상대 <small>7명</small></h2>' +
      '<ul class="field">' + field.map((entrant, i) =>
        '<li>' + picture(entrant) + chip(i + 1) + '<b>' + entrant.name + '</b><span class="field-score">' +
        entrant.stats.reduce((total, value) => total + value, 0) + '점</span></li>'
      ).join("") + '</ul></section>' +
      '<div class="page-actions">' + button("작전 고르기", "tactics") + '</div></div>', preserveSelector);
    rails.forEach((selector, i) => { screen.querySelector(selector).scrollLeft = railPositions[i]; });
    if (combined) updateRealRecords();
    if (["character", "course", "mode", "distance", "entry-type"].includes(focused)) {
      screen.querySelector('[data-action="' + focused + '"][aria-pressed="true"]').focus({ preventScroll: true });
    }
  }

  function tactics(preserve = false) {
    const focused = preserve && document.activeElement?.dataset.action === "strategy";
    render(2, '<div class="tactics page">' +
      '<header class="page-heading"><p class="eyebrow">' + raceTitle() + ' · ' + courseKind +
      '</p><h1>어떤 작전으로 달릴까요?</h1></header>' +
      '<div class="strategy-choices"><div class="strategy-options" aria-label="작전 선택">' + strategyNames.map(name =>
        '<button type="button" class="strategy-option' + activeClass(name === strat) + '"' +
        pressed(name === strat) + ' data-action="strategy" data-value="' + name + '">' +
        '<span class="choice-dot" aria-hidden="true"></span><span><strong>' + name +
        '</strong><small>' + strategyDescription(name) + '</small></span></button>'
      ).join("") + '</div>' +
      '<p class="screen-note">바로 앞 선수 뒤에서 달리면 체력을 아끼고(바람막이), 막판 가속 때 앞이 막힐 수도 있어요(작전과 상관없이 모두 해당)</p></div>' +
      '<section class="strategy-distribution" aria-labelledby="distribution-title">' +
      '<h2 id="distribution-title">상대 7명의 작전</h2><dl>' + strategyNames.map(name =>
        '<div><dt>' + name + '</dt><dd>' + field.filter(entrant => entrant.strat === name).length + '명</dd></div>'
      ).join("") + '</dl></section><div class="page-actions">' +
      '<p class="start-guide" id="start-guide">‘출발!’을 누르면 바로 경주가 시작돼요.</p>' +
      button("출발!", "start") + button("출전 화면으로", "entry", "secondary") + '</div></div>', preserve);
    screen.querySelector('[data-action="start"]').setAttribute("aria-describedby", "start-guide");
    if (focused) screen.querySelector('.strategy-option[aria-pressed="true"]').focus({ preventScroll: true });
  }

  function start(speed = initialSpeed) {
    const group = [{ ...selected, strat }, ...field];
    const entrants = combined ? withStartDelays(assignRealRecords(group, realRecord, seed)) : group;
    const result = simulate({ entrants, courseKind, dist: raceDistance(), seed });
    const win = result.times[result.order[0]];
    const timeScale = win / CONFIG.watchSeconds;
    const cutoff = win + 4 * timeScale;
    const lastFinish = Math.max(...result.times);
    const lines = commentary(result.events, entrants, 0);
    const markers = [];
    for (let meters = 1000; meters < result.course.dist; meters += 1000) markers.push(meters);
    markers.push(result.course.dist);
    const countdownLeft = speed >= 2 ? 0 : countdownSeconds;
    const kickStart = Math.ceil(CONFIG.RP.final_from * result.course.steps) * result.course.dist / result.course.steps;
    const styles = getComputedStyle(phone);

    render(3, '<div class="watch"><header class="watch-summary">' +
      '<div class="watch-facts"><strong id="terrain-name">평지</strong><span><b id="remaining"></b> 남음</span>' +
      '<time id="race-clock">0:00</time></div>' + mapMarkup(profiles[courseKind], true) +
      '</header><div class="watch-scene"><canvas id="track" width="390" height="560" role="img" ' +
      'aria-label="캐릭터 8명이 달리는 코스"></canvas><div id="countdown" class="countdown" aria-hidden="true"' +
      (countdownLeft ? '' : ' hidden') + '>3</div></div>' +
      '<div class="watch-info"><div class="race-message" role="status" id="race-message">' + readyMessage + '</div>' +
      '<div class="live-heading"><h2>실시간 순위</h2><label class="watch-tank">내 체력 ' +
      '<meter id="tank" min="0" max="100" low="' + lowTank + '" optimum="100" value="100"></meter></label></div>' +
      '<ol class="live-ranking" aria-label="실시간 순위">' + laneOrder.map(i =>
        '<li class="' + (i === 0 ? "is-mine" : "") + '"><b class="live-rank">—</b>' +
        chip(i) + '<strong>' + entrants[i].name + '</strong>' + (i === 0 ? mineLabel : "") +
        '<span class="live-gap"></span></li>'
      ).join("") + '</ol><div class="watch-buttons">' + button("건너뛰기", "skip", "secondary") +
      button(speed + "배 속도", "speed", "secondary") + '</div></div></div>');
    const canvas = screen.querySelector("#track");
    playback = {
      result, entrants, speed, timeScale, cutoff: Math.min(cutoff, lastFinish), shortened: cutoff < lastFinish,
      lines, markers, canvas, context: canvas.getContext("2d"),
      previous: null, countdownLeft, time: 0, displayTime: 0, lineIndex: 0, hideLineAt: 0,
      kickStart, previousDistance: 0, dashDistance: 0, showFinishUntil: 0, order: null,
      phases: entrants.map((_, i) => i * 2.17), segments: profiles[courseKind],
      finishRanks: entrants.map((_, i) => result.order.indexOf(i) + 1),
      medalColors: [1, 2, 3].map(rank => [
        styles.getPropertyValue("--medal-" + rank + "-bg").trim(),
        styles.getPropertyValue("--medal-" + rank + "-ink").trim(),
      ]),
      ranking: screen.querySelector(".live-ranking"),
      rows: entrants.map((_, i) => {
        const element = screen.querySelector(".live-ranking li:nth-child(" + laneNumbers[i] + ")");
        return { element, rank: element.querySelector(".live-rank"), gap: element.querySelector(".live-gap") };
      }),
      dots: Array.from(screen.querySelectorAll(".profile-dot")),
      remaining: screen.querySelector("#remaining"), terrain: screen.querySelector("#terrain-name"),
      clock: screen.querySelector("#race-clock"), countdown: screen.querySelector("#countdown"),
      message: screen.querySelector("#race-message"), tank: screen.querySelector("#tank"),
    };
    tick(performance.now());
  }

  function findPosition(times, t, step) {
    if (t < times[0]) return { distance: 0, speed: 0, index: 0, fraction: 0, finished: false, waiting: true };
    let lo = 1;
    let hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (times[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    const index = lo - 1;
    if (lo === times.length) return { distance: index * step, speed: 0, index, fraction: 0, finished: true };
    const before = times[index];
    const duration = times[lo] - before;
    const fraction = (t - before) / duration;
    return { distance: (index + fraction) * step, speed: step / duration, index, fraction, finished: false };
  }

  function updateRanking(p, order) {
    if (order.every((i, position) => p.order?.[position] === i)) return;
    order.forEach((i, position) => {
      const { element, rank } = p.rows[i];
      rank.textContent = position + 1;
      p.ranking.append(element);
      if (p.order && p.order[position] !== i && !reducedMotion.matches) {
        element.animate([{ opacity: 0.68 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
      }
    });
    p.order = order;
  }

  function showRaceMessage(p, text, mine = false, animated = false) {
    const line = document.createElement("span");
    line.textContent = text;
    if (animated) line.className = "race-message-new";
    p.message.classList.toggle("is-mine", mine);
    p.message.replaceChildren(line);
  }

  function tick(now) {
    const p = playback;
    if (!p) return;
    const dt = p.previous === null || document.hidden ? 0 : Math.min(0.1, (now - p.previous) / 1000);
    p.previous = now;
    const countdownUsed = Math.min(p.countdownLeft, dt * p.speed);
    p.countdownLeft -= countdownUsed;
    p.displayTime += dt;
    const previousTime = p.time;
    p.time = Math.min(p.cutoff, p.time + (dt * p.speed - countdownUsed) * p.timeScale);
    p.countdown.hidden = p.countdownLeft <= 0;
    p.countdown.textContent = Math.ceil(p.countdownLeft * 2);
    const { course: crs, perStep, tankPct } = p.result;
    const states = perStep.map(times => findPosition(times, p.time, crs.dist / crs.steps));
    const me = states[0];
    // 막판에 더 이동한 만큼만 더해 줄무늬가 구간 경계에서 튀지 않게 한다.
    p.dashDistance += me.distance - p.previousDistance +
      (Math.max(0, me.distance - p.kickStart) - Math.max(0, p.previousDistance - p.kickStart)) * 0.65;
    p.previousDistance = me.distance;
    const grade = crs.grades[Math.min(me.index, crs.steps - 1)];
    const atStart = p.time === 0;
    const order = atStart ? laneOrder : states.map((_, i) => i).sort((a, b) =>
      states[b].distance - states[a].distance ||
      (states[a].finished && states[b].finished
        ? p.finishRanks[a] - p.finishRanks[b] : perStep[a][0] - perStep[b][0] || laneNumbers[a] - laneNumbers[b])
    );
    const ranks = states.map((_, i) => order.indexOf(i) + 1);
    const leader = order[0];
    if (!atStart) updateRanking(p, order);
    p.rows.forEach(({ gap }, i) => {
      if (atStart) return;
      if (i === leader) gap.textContent = "선두";
      else if (states[i].finished && states[leader].finished) {
        gap.textContent = timeGap(p.result.times[i] - p.result.times[leader]);
      } else {
        gap.textContent = "+" + distanceGap(states[leader].distance - states[i].distance);
      }
      if (states[i].finished) gap.textContent += " · 도착";
      else if (states[i].waiting) gap.textContent += " · 출발 대기";
    });
    states.forEach(({ distance }, i) => {
      const percent = distance / crs.dist * 100;
      const line = p.segments.find(segment => percent <= segment.x2) ?? p.segments.at(-1);
      const fraction = (percent - line.x1) / (line.x2 - line.x1);
      p.dots[i].style.left = percent + "%";
      p.dots[i].style.top = (line.y1 + fraction * (line.y2 - line.y1)) + "%";
    });
    p.remaining.textContent = number.format(me.finished ? 0 : Math.ceil(crs.dist - me.distance)) + "m";
    p.clock.textContent = formatTime(p.time);
    p.terrain.textContent = me.finished ? "결승선 통과" : terrainAt(grade, me.index / crs.steps).name;
    const previousTank = me.index ? tankPct[0][me.index - 1] : 100;
    p.tank.value = me.finished ? previousTank : previousTank + (tankPct[0][me.index] - previousTank) * me.fraction;
    p.tank.classList.toggle("is-low", p.tank.value < lowTank);
    if (p.message.textContent === readyMessage && p.countdownLeft === 0) showRaceMessage(p, "경주가 시작됐습니다", false, true);
    let latestLine;
    while (p.lineIndex < p.lines.length && p.lines[p.lineIndex].time <= p.time) {
      latestLine = p.lines[p.lineIndex++];
    }
    const arrivals = p.result.order.filter(i => previousTime < p.result.times[i] && states[i].finished);
    if (arrivals.length) {
      const text = arrivals.map(i => p.entrants[i].name + " " + p.finishRanks[i] + "위").join(" · ");
      showRaceMessage(p, "결승! " + text, arrivals.includes(0), true);
      p.showFinishUntil = p.displayTime + finishHold;
      p.hideLineAt = p.displayTime + 2.5;
    } else if (latestLine && p.displayTime >= p.showFinishUntil) {
      showRaceMessage(p, latestLine.text, latestLine.mine, true);
      p.hideLineAt = p.displayTime + 2.5;
    }
    if (p.hideLineAt && p.displayTime >= p.hideLineAt) {
      showRaceMessage(p, me.waiting ? "내 캐릭터는 출발 대기 중입니다" : "경주가 진행 중입니다");
      p.hideLineAt = 0;
    }
    states.forEach((runner, i) => {
      if (!runner.finished && !runner.waiting && p.countdownLeft <= 0) {
        p.phases[i] += dt * (6 + 2 * runner.speed) * Math.min(p.speed, 2);
      }
    });
    if (p.context) drawTrack(p, states, ranks, grade);
    if (p.time >= p.cutoff && p.displayTime >= p.showFinishUntil) finish(p.shortened);
    else frame = requestAnimationFrame(tick);
  }

  function drawTrack(p, states, ranks, grade) {
    const { canvas, context: ctx } = p;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const meDistance = states[0].distance;
    const camera = w * 0.45;
    const scale = 5;
    const laneTop = 79;
    const mineLane = laneNumbers[0] - 1;
    const markerRoom = 15;
    const laneSpacing = (h - laneTop - 19 - markerRoom) / (laneOrder.length - 1);
    const laneFoot = lane => laneTop + lane * laneSpacing + (lane >= mineLane ? markerRoom : 0);
    const shoulder = laneTop - laneSpacing * 0.8;
    const angle = Math.sign(grade) * 0.07;

    ctx.fillStyle = "#dfeaff";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff5d7";
    ctx.beginPath();
    ctx.arc(w * 0.77, h * 0.095, 20, 0, Math.PI * 2);
    ctx.fill();
    function skyline(color, base, spacing, drift, heights) {
      const period = spacing * heights.length;
      const shift = (meDistance * drift) % period;
      ctx.fillStyle = color;
      for (let x = -shift; x < w; x += period) {
        heights.forEach((height, i) => {
          const left = x + i * spacing;
          ctx.fillRect(left, base - height, spacing - 3, height);
          if (i % 3 === 1) ctx.fillRect(left + 6, base - height - 5, spacing - 15, 5);
        });
      }
    }
    skyline("#bbcce7", shoulder + 12, 32, 0.10, [24, 43, 19, 30, 48, 24]);
    skyline("#a2b9d3", shoulder + 17, 49, 0.25, [28, 15, 37, 21, 29]);

    ctx.save();
    ctx.translate(camera, shoulder);
    ctx.rotate(-angle);
    ctx.translate(-camera, -shoulder);
    ctx.fillStyle = "#a7c4ad";
    ctx.fillRect(-80, shoulder - 14, w + 160, h);
    ctx.fillStyle = "#b7c2dc";
    ctx.fillRect(-80, shoulder, w + 160, h);
    ctx.fillStyle = "#edf2ff";
    ctx.fillRect(-80, shoulder, w + 160, 3);
    const dashPeriod = 78;
    const dashShift = p.dashDistance * scale % dashPeriod;
    for (let lane = 0; lane < laneOrder.length - 1; lane++) {
      const middle = lane === 3;
      const y = (laneFoot(lane) + laneFoot(lane + 1)) / 2;
      ctx.globalAlpha = middle ? 0.95 : 0.35;
      for (let x = -dashPeriod - dashShift; x < w + dashPeriod; x += dashPeriod) {
        ctx.fillRect(x, y, middle ? 40 : 27, middle ? 2 : 1);
      }
    }
    ctx.globalAlpha = 1;
    const treePeriod = 132;
    for (let x = 27 - meDistance * 2.4 % treePeriod; x < w + treePeriod; x += treePeriod) {
      ctx.fillStyle = "#6d665e";
      ctx.fillRect(x - 2, shoulder - 20, 4, 19);
      ctx.fillStyle = "#598680";
      ctx.beginPath();
      ctx.ellipse(x, shoulder - 26, 11, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const startX = camera + 3 - meDistance * scale;
    if (startX >= -4) {
      ctx.fillStyle = "#f9faff";
      ctx.fillRect(startX, shoulder, 3, h);
    }
    for (const meters of p.markers) {
      const x = camera + (meters - meDistance) * scale;
      if (x < -80 || x > w + 80) continue;
      const finishLine = meters === p.result.course.dist;
      ctx.fillStyle = "#555687";
      ctx.fillRect(x - 2, shoulder - 31, 4, 30);
      ctx.fillStyle = "#fafbff";
      ctx.fillRect(x - 23, shoulder - 43, 46, 20);
      ctx.fillStyle = "#292850";
      ctx.font = 'bold 11px "Malgun Gothic", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(finishLine ? "결승" : (meters / 1000) + "km", Math.max(23, Math.min(w - 23, x)), shoulder - 29);
      if (finishLine) {
        for (let tile = 0; tile * 8 < h; tile++) {
          ctx.fillStyle = tile % 2 ? "#303051" : "#fafbff";
          ctx.fillRect(x - 8, shoulder + tile * 8, 8, 8);
          ctx.fillStyle = tile % 2 ? "#fafbff" : "#303051";
          ctx.fillRect(x, shoulder + tile * 8, 8, 8);
        }
      }
    }
    ctx.restore();

    let myHead;
    const finishBadges = [];
    laneOrder.forEach((i, lane) => {
      const runner = states[i];
      const stagger = (-19 + lane * 2.5) * Math.max(0, 1 - runner.distance / 4);
      const x = camera + (runner.distance - meDistance) * scale + stagger;
      const laneY = laneFoot(lane);
      const y = laneY - (Math.max(0, Math.min(w, x)) - camera) * Math.sin(angle);
      const finishRank = p.finishRanks[i];
      const finishColors = p.medalColors[finishRank - 1] ?? ["#fff", "#242445"];
      if (x < 19 || x > w - 19) {
        const left = x < 19;
        const offset = meDistance - runner.distance;
        const gap = (offset < 0 ? "−" : "+") + distanceGap(Math.abs(offset));
        const title = ranks[i] + "위 " + (runner.finished ? "도착" : runner.waiting ? "대기" : gap);
        const [bg, fg] = runner.finished ? finishColors : [colors[i], "#fff"];
        drawBadge(ctx, left ? "◀ " + title : title + " ▶", left ? 4 : w - 4, y, bg, fg,
          left ? "left" : "right");
        return;
      }
      const image = images[p.entrants[i].id];
      const perspective = 0.9 + 0.1 * lane / (laneOrder.length - 1);
      const spriteHeight = 63 * perspective * (p.entrants[i].heightRatio ?? 1) * (i === 0 ? 1.1 : 1);
      const spriteWidth = image.naturalWidth && image.naturalHeight
        ? image.naturalWidth / image.naturalHeight * spriteHeight : spriteHeight / 2;
      const motion = !runner.finished && !runner.waiting && p.countdownLeft <= 0;
      const bob = motion ? Math.sin(p.phases[i]) * 2 : 0;
      const tilt = motion ? Math.sin(p.phases[i]) * 0.036 : 0;
      ctx.fillStyle = i === 0 ? colors[0] : "#464e70";
      ctx.beginPath();
      ctx.ellipse(x, y + 1, i === 0 ? 24 : 17 * perspective, i === 0 ? 4 : 3, 0, 0, Math.PI * 2);
      ctx.fill();
      if (image.complete && image.naturalWidth) {
        ctx.save();
        ctx.translate(x, y + bob);
        ctx.rotate(tilt);
        ctx.drawImage(image, -spriteWidth / 2, -spriteHeight, spriteWidth, spriteHeight);
        ctx.restore();
      }
      const name = p.entrants[i].name;
      ctx.font = 'bold 11px "Malgun Gothic", sans-serif';
      const left = x - spriteWidth / 2 - 8;
      const fitsLeft = left >= ctx.measureText(name).width + 33;
      drawBadge(ctx, name, fitsLeft ? left : x + spriteWidth / 2 + 8, y + bob - 3, "#fff", "#242445",
        fitsLeft ? "right" : "left", colors[i], lane + 1);
      const head = { x: x + Math.sin(tilt) * spriteHeight, y: y + bob - Math.cos(tilt) * spriteHeight };
      if (runner.finished) {
        finishBadges.push({ ...head, text: (i === 0 ? "나 · " : "") + finishRank + "위", colors: finishColors });
      } else if (i === 0) {
        myHead = head;
      }
    });
    if (myHead) drawMineMarker(ctx, myHead);
    finishBadges.forEach(badge => {
      drawBadge(ctx, badge.text, badge.x, Math.max(12, badge.y - 13), ...badge.colors);
    });
  }

  function drawMineMarker(ctx, { x, y }) {
    const tip = y - 3;
    ctx.fillStyle = colors[0];
    ctx.beginPath();
    ctx.roundRect(x - 11, tip - 19, 22, 15, 5);
    ctx.moveTo(x - 4, tip - 5);
    ctx.lineTo(x + 4, tip - 5);
    ctx.lineTo(x, tip);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = 'bold 11px "Malgun Gothic", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("나", x, tip - 8);
  }

  function drawBadge(ctx, text, x, y, bg, fg, align = "center", dot, bib) {
    ctx.font = 'bold 11px "Malgun Gothic", sans-serif';
    ctx.textAlign = "center";
    const width = ctx.measureText(text).width + (dot ? 29 : 16);
    if (align === "left") x += width / 2;
    if (align === "right") x -= width / 2;
    x = Math.max(width / 2 + 4, Math.min(ctx.canvas.clientWidth - width / 2 - 4, x));
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - 10, width, 20, 7);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.fillText(text, x + (dot ? 7 : 0), y + 4);
    if (dot) {
      const bibX = x - width / 2 + 10;
      ctx.fillStyle = dot;
      ctx.beginPath();
      ctx.arc(bibX, y, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 8px "Malgun Gothic", sans-serif';
      ctx.fillStyle = "#fff";
      ctx.fillText(bib, bibX, y + 3);
    }
  }

  function finish(shortened = false) {
    if (!playback) return;
    cancelAnimationFrame(frame);
    const { result, entrants, finishRanks } = playback;
    playback = null;
    const rank = finishRanks[0];
    const analysis = analyze(result, entrants, 0, courseKind);
    const best = result.times[result.order[0]];
    const realOrder = combined ? entrants.map((_, i) => i).sort((a, b) => entrants[a].realTime - entrants[b].realTime) : [];
    const realRank = i => realOrder.findIndex(runner => entrants[runner].realTime === entrants[i].realTime) + 1;
    const dist = result.course.dist;
    const myRecord = combined ? entrants[0].realTime : null;
    const participants = entrants.map(({ id, name, stats, cond, strat, realTime }, i) =>
      [id, name, stats, cond, i === 0 ? null : strat, realTime]
    );
    const conditions = JSON.stringify([seed, courseKind, dist, combined, official, participants]);
    history.unshift({ conditions, strat, rank, courseKind, combined, dist,
      name: entrants[0].name, realRecord: myRecord, finishTime: result.times[0] });
    if (history.length > 5) history.pop();
    const medal = rank <= 3 ? " medal-" + rank : "";
    render(4, '<div class="result results page">' +
      '<header class="result-heading' + medal + '"><p class="eyebrow">' + raceTitle() + ' · ' +
      courseKind + '</p><h1>' + rank + '위 <small>/ ' + entrants.length + '명</small></h1>' +
      '<p><b>' + formatTime(result.times[0], true) + '</b> · ' + strat + '</p></header>' +
      (shortened ? '<p class="screen-note">선두 도착 후 남은 구간은 생략하고 결과를 보여 드려요</p>' : '') +
      (combined ? '<p class="screen-note">실제 기록이 빠를수록 먼저 출발해요. 캐릭터의 능력치와 작전으로 앞뒤가 바뀔 수 있어요.</p>' : '') +
      '<section class="reason"><h2>순위가 이렇게 나온 이유</h2><p>' + analysis.reason + '</p></section>' +
      '<section aria-labelledby="split-title"><h2 id="split-title">구간별 내 순위</h2><ol class="splits">' +
      analysis.sections.map((section, i) => {
        const delta = section.startRank - section.endRank;
        const change = i === 0 ? '' : '<span class="split-change ' +
          (delta > 0 ? 'gained' : delta < 0 ? 'lost' : '') + '">' +
          (delta > 0 ? '▲ ' + delta : delta < 0 ? '▼ ' + -delta : '→') + '</span>';
        return '<li><span>' + section.name + '</span><strong>' + section.endRank + '위 ' + change +
          '</strong><small>구간 기록 ' + section.timeRank + '위</small></li>';
      }).join("") + '</ol></section>' +
      '<section aria-labelledby="result-title"><h2 id="result-title">전체 순위</h2>' +
      '<table class="results-table' + (combined ? ' is-combined' : '') + '"><thead><tr><th scope="col">순위</th><th scope="col">선수</th>' +
      '<th scope="col">작전</th><th scope="col">기록</th><th scope="col">' +
      (combined ? '실제 기록 순위' : '1위와 차이') + '</th></tr></thead><tbody>' +
      result.order.map((i, place) => {
        const entrant = entrants[i];
        const time = result.times[i];
        const rowClass = i === 0 ? ' class="is-mine"' : '';
        return '<tr' + rowClass + '><td>' + (place + 1) + '</td><th scope="row">' + chip(i) + entrant.name +
          (i === 0 ? mineLabel : "") + '</th><td>' + entrant.strat + '</td><td>' + formatTime(time, true) +
          '</td><td>' + (combined ? realRank(i) + "위" : place === 0 ? "—" : timeGap(time - best)) + '</td></tr>' +
          (combined ? '<tr class="result-breakdown' + (i === 0 ? ' is-mine' : '') + '"><td colspan="5">' +
            combinedBreakdown(entrant.delay, time) + '</td></tr>' : '');
      }).join("") + '</tbody></table></section>' +
      '<div class="page-actions result-actions">' +
      (official ? '<p class="screen-note">공식 출전 결과예요. 하루 3번까지 출전할 수 있어요(시제품은 횟수를 세지 않아요)</p>'
        : button("같은 조건으로 다시", "replay") + button("작전 바꿔 다시", "tactics", "secondary")) +
      button("새 대회", "new", official ? "primary" : "secondary") + '</div>' +
      '<section aria-labelledby="history-title"><h2 id="history-title">이번 결과와 이전 결과</h2>' +
      '<table class="history-table"><thead><tr><th scope="col">대회</th><th scope="col">캐릭터</th><th scope="col">코스</th>' +
      '<th scope="col">작전</th><th scope="col">순위</th></tr></thead><tbody>' +
      history.map((race, i) => '<tr><td>' + (i === 0 ? "이번 판" :
        race.conditions === conditions && race.strat !== strat ? "작전 비교" : "이전 판") +
        '</td><td>' + race.name + (race.combined ? '<small>실제 ' + formatTime(race.realRecord) +
          '<br>결승 ' + formatTime(race.finishTime, true) + '</small>' : '') +
        '</td><td>' + (race.combined ? "합산 · " : "") + (race.dist / 1000) + 'km ' + race.courseKind +
        '</td><td>' + race.strat + '</td><td>' + race.rank + '위</td></tr>'
      ).join("") + '</tbody></table></section>' +
      '<details class="race-rules"><summary>이 규칙이 어떻게 돌아가나요?</summary>' +
      '<h2>능력치가 하는 일</h2><dl>' + CONFIG.statNames.map((name, i) =>
        '<div><dt>' + name + '</dt><dd>' + CONFIG.statExplanations[i] + '</dd></div>'
      ).join("") + '</dl><h2>작전마다 다른 점</h2><dl>' + strategyNames.map(name =>
        '<div><dt>' + name + '</dt><dd>' + strategyDescription(name) + '</dd></div>'
      ).join("") + '</dl></details></div>');
  }

  const actions = {
    "entry-type": value => { official = value === "official"; entry(true); },
    mode: value => { combined = value === "combined"; entry(true); },
    distance: value => { characterDist = Number(value); entry(true); },
    character: id => {
      selected = samples.find(sample => sample.id === id);
      field = makeField({ me: selected, courseKind, seed });
      entry(true);
    },
    course: kind => {
      courseKind = kind;
      field = makeField({ me: selected, courseKind, seed });
      entry(true);
    },
    strategy: name => { strat = name; tactics(true); },
    entry: () => entry(),
    tactics: () => tactics(),
    start: () => start(),
    skip: finish,
    speed: (_, target) => {
      playback.speed = playback.speed === 1 ? 2 : 1;
      if (playback.speed >= 2) playback.countdownLeft = 0;
      target.textContent = playback.speed + "배 속도";
    },
    replay: () => start(),
    new: () => {
      const next = newSeed();
      seed = next === seed ? (next + 1) >>> 0 : next;
      field = makeField({ me: selected, courseKind, seed });
      entry();
    },
  };

  screen.addEventListener("click", event => {
    const target = event.target.closest("button[data-action]");
    if (target) actions[target.dataset.action](target.dataset.value, target);
  });
  screen.addEventListener("input", event => {
    if (event.target.id !== "real-record") return;
    realRecord = Number(event.target.value);
    updateRealRecords();
  });
  document.addEventListener("visibilitychange", () => {
    if (stage === 3) playback.previous = null;
  });

  if (params.get("auto") === "1") {
    start();
  } else {
    entry();
  }
})();
