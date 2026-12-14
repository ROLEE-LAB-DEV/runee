// "폰 앱 흉내" 흐름: 가짜 window.Capacitor(fake-phone.mjs)를 넣은 채 폰에서 쓰는 길을 차례로 밟는다.
// 처음 설정 → 헬스 커넥트에서 평소 달리기 읽기(가입 전 기록은 성장에 넣지 않는다, 2026-11-22) → 가입 뒤 기록의 성장 연출 → 다시 가져오기(중복 없음) → 위치 기록 → 인증 공유·저장 → 백업·요약 내보내기.
// 앱이 아직 못 고친 곳은 실패로 남기고(무엇이 실패인지 글로), 실패해도 다음 묶음은 이어서 돈다.
// 폰 실기기 웹뷰에서도 같은 흐름을 쓴다(fakePhone: false). 그때는 헬스 커넥트가 진짜 기록을 주므로 개수는 확인하지 않는다.
import { setTimeout as sleep } from 'node:timers/promises';
import { until } from './browser.mjs';
import { findControl } from './flow.mjs';
import { clearCalls, readCalls } from './fake-phone.mjs';
import { driveRoute, makeRoute } from './route.mjs';

export async function flowNative(page, url, step, options = {}) {
  const { fakePhone = true, routeKm = 0.5, routeStepM = 3.5, routeIntervalMs = 700, notes = [] } = options;   // 길 점 간격(m)·보내는 간격(ms). 3.5m/0.7초 = 5m/s(달리기 범위, run/lib/track.js MAX_SPEED_MS 8 아래)
  const note = (text) => notes.push(text);
  const wait = (expression, description, timeout) => until(async () => {
    try { return await page.eval(expression); }
    catch (error) {
      if (!/context was destroyed|Cannot find context/i.test(error.message)) throw error;
      return false;
    }
  }, description, timeout);
  const control = (label, scope = 'body', click = true, timeout) =>
    wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, ${click})`, `‘${label}’ 버튼`, timeout);
  const route = id => wait(`document.body?.dataset.route === ${JSON.stringify(id)}
    && Boolean(document.querySelector('#screen .rn-mount > *'))`, `${id} 화면`);
  const heading = label => wait(`Array.from(document.querySelectorAll('#screen h1, #screen h2, #screen h3')).some(
    el => el.textContent.trim() === ${JSON.stringify(label)})`, `‘${label}’ 제목`);
  const navigate = async hash => {
    const result = await page.send('Page.navigate', { url: url + hash });
    if (result.errorText) throw new Error(result.errorText);
  };
  const to = async (id, label, scope = '#tabs') => { await control(label, scope); await route(id); };
  const escape = async () => {
    for (const type of ['keyDown', 'keyUp']) {
      await page.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
  };
  const group = async task => {
    try { await task(); } catch (error) { if (error.name !== 'SmokeStepError') throw error; }
  };
  const progress = "document.querySelector('.rn-onboarding__dots')?.getAttribute('aria-label')";
  // 헬스 커넥트 단추: 처음 설정 중에는 '평소 달리기 수준 알아보기', 가입한 뒤에는 '달린 기록 가져오기'
  const HEALTH_BUTTONS = ['평소 달리기 수준 알아보기', '달린 기록 가져오기', '워치 기록 가져오기'];   // 2026-12-04부터 달리기 탭의 단추 이름은 '워치 기록 가져오기'(copy/track.js watchTitle)
  const isHealthButton = `(b => ${JSON.stringify(HEALTH_BUTTONS)}.includes(b.textContent.trim()))`;
  // 가져오기 단추 바로 아래 글(화면에 role=status 가 여럿이라 단추 기준으로 찾는다)
  const status = `(() => { const b = [...document.querySelectorAll('button')].find(${isHealthButton}); return (b?.parentElement.querySelector('[role="status"]') ?? b?.closest('.j4-run-compact')?.querySelector('p.rn-item__sub[role="status"]'))?.textContent.trim() ?? ''; })()`;   // 달리기 탭의 작은 배치(2026-12-04)는 결과 글이 단추 옆 칸 밖에 있다
  const calls = async (plugin, method) => (await readCalls(page)).filter(c => c.plugin === plugin && (!method || c.method === method));
  /** 달리기 탭 → (기록이 이미 있으면 가장 최근 기록 화면이 열리므로) 기록 추가 화면 */
  const openImport = async () => {
    await to('run', '달리기');
    const has = () => page.eval(`Boolean([...document.querySelectorAll('#screen button')].find(${isHealthButton}))`);
    if (!await has()) await control('기록 추가', '#screen');
    await wait(`Boolean([...document.querySelectorAll('#screen button')].find(${isHealthButton}))`, '기록 추가 화면');
  };
  const sheetOpen = "Boolean(document.querySelector('#device .rn-sheet'))";

  /** 시스템 허락 창 앞의 우리 안내 창이 뜨면 '계속'을 누른다(이미 물었으면 뜨지 않는다) */
  const continueNotice = async (timeout = 2500) => {
    try { await until(() => page.eval(sheetOpen), '안내 창', timeout); } catch { return false; }
    // 시트가 둘 이상일 수 있어 모든 시트에서 찾는다
    const click = `(() => { const b = [...document.querySelectorAll('#device .rn-sheet button')].find(x => x.textContent.trim() === '계속' && x.getClientRects().length); if (b) b.click(); return Boolean(b); })()`;
    try { await until(() => page.eval(click), '‘계속’ 버튼', 3000); } catch { return false; }
    return true;
  };

  /** 헬스 커넥트 단추를 누르고 결과 글을 돌려준다 */
  const importHealth = async scope => {
    const label = await page.eval(`[...document.querySelectorAll(${JSON.stringify(scope)} + ' button')].find(${isHealthButton})?.textContent.trim() ?? null`);
    await control(label ?? HEALTH_BUTTONS[0], scope);
    await continueNotice();
    return wait(`(() => { const t = ${status}; return t && !t.includes('읽는 중') ? t : false; })()`, '가져오기 결과 글', 20_000);
  };

  // ───── 1. 처음 설정 + 헬스 커넥트 연결 ─────
  let healthText = '';
  await group(async () => {
    let current;
    let count;
    const readProgress = async expected => {
      const label = await wait(progress, '처음 설정 진행 단계');
      const [, total, index] = label.match(/^전체 (\d+)단계 중 (\d+)단계$/) ?? [];
      if (Number(index) !== expected) throw new Error(`처음 설정 ${expected}단계를 읽지 못했어요. (${label})`);
      current = label;
      return Number(total);
    };
    await step('폰 흉내 처음 설정 01', true, async () => {
      if (fakePhone) await clearCalls(page).catch(() => {});
      await navigate('');
      await route('onboarding');
      count = await readProgress(1);
      const platform = await page.eval('window.Capacitor?.getPlatform?.() ?? "web"');
      if (fakePhone && platform !== 'android') throw new Error(`가짜 폰이 안 들어갔어요. (${platform})`);
      if (fakePhone) {
        await until(async () => (await calls('RuneeMusic', 'sync')).some(c => c.info.active === true),
          '첫 입력 전 배경음악 재생 요청');
      }
    });
    // 처음 설정의 연속 누름 방지 시간(300ms)을 지난 뒤 다음 단추를 누른다.
    const advance = () => sleep(310).then(() => page.eval(`(() => {
      const page = document.querySelector('.rn-onboarding');
      const name = page.querySelector('#rn-onboarding-name');
      const answer = page.querySelector('[role="group"] button.rn-choice:not(.rn-onboarding__picture-choice)');
      if (name) { name.value = '점검러너'; name.dispatchEvent(new Event('input', { bubbles: true })); }
      // 생년월일(필수, 친선전 2차): 만 14세 이상인 날짜를 고른다
      const birth = [...page.querySelectorAll('.rn-friends__birth-row select')];
      if (birth.length === 3) { const year = String(new Date().getFullYear() - 30); [[birth[0], year], [birth[1], '5'], [birth[2], '5']].forEach(([select, value]) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); }); }

      answer?.click();
      page.querySelector('button[data-build="a"]')?.click();   // 체격 고르기 단계(2026-11-29): 미리 고른 것이 없어서 점검 도구가 한쪽을 누른다
      // 체형도 그림을 보고 꼭 고른다(2026-12-02, flow.mjs와 같게. 2026-12-09에 폰 흉내 쪽에 빠진 것을 더함): 체형 탭을 열어 골라진 그림이 없으면 첫 그림을 누른다
      const bodyTab = page.querySelector('#rn-onboarding-tab-bodyType');
      if (bodyTab) { bodyTab.click(); const panel = page.querySelector('#rn-onboarding-tab-panel'); if (!panel?.querySelector('.rn-onboarding__picture-choice[aria-pressed="true"]')) panel?.querySelector('.rn-onboarding__picture-choice')?.click(); }
      return page.querySelector('footer button')?.textContent.trim() ?? [...page.querySelectorAll('button')].at(-1)?.textContent.trim();
    })()`)).then(next => {
      if (!['다음', '캐릭터 만들기', '나중에', '연결하지 않고 넘어가기', '연결하지 않고 시작하기', '시작하기'].includes(next)) throw new Error(`처음 설정 진행 버튼을 찾지 못했어요. (${next})`);
      return control(next, '.rn-onboarding');
    });
    for (let index = 2; index <= count; index++) {
      await step(`폰 흉내 처음 설정 ${String(index).padStart(2, '0')}`, true, async () => {
        const hasHealth = await page.eval(`Boolean([...document.querySelectorAll('.rn-onboarding button')].find(${isHealthButton}))`);
        if (hasHealth && !healthText) {
          healthText = await importHealth('.rn-onboarding');
          note(`처음 설정 헬스 커넥트(평소 달리기) 결과 글: ${healthText}`);
        }
        const previous = current;
        await advance();
        await wait(`Boolean((${progress}) && (${progress}) !== ${JSON.stringify(previous)})`, '다음 설정 단계');
        await readProgress(index);
      });
    }
    await step('폰 흉내 첫 선물', true, async () => {
      // 마지막 단계(헬스 커넥트 연결)는 위 반복이 넘어온 뒤에 보인다: 처음 설정이 짧아져(2026-11-24 설문 3문항) 마지막 화면에서도 단추를 찾는다
      const lastHealth = await page.eval(`Boolean([...document.querySelectorAll('.rn-onboarding button')].find(${isHealthButton}))`);
      if (lastHealth && !healthText) {
        healthText = await importHealth('.rn-onboarding');
        note(`처음 설정 헬스 커넥트(평소 달리기) 결과 글: ${healthText}`);
      }
      // 첫 선물 화면이 처음 설정의 마지막 단계가 됐다(2026-12-06, 단추 '주간 목표 고르기'·'홈으로'): 이미 와 있으면 넘기지 않는다
      const onGift = await page.eval(`[...document.querySelectorAll('#screen h1, #screen h2, #screen h3')].some(el => el.textContent.trim() === '첫 선물')`);
      if (!onGift) await advance();
      await heading('첫 선물');
      await wait("window.runee?.store.get('app')?.onboarded", '처음 설정 저장');
      if (!healthText) throw new Error('처음 설정에서 ‘평소 달리기 수준 알아보기’ 단추를 못 찾았어요.');
    });
    await step('폰 흉내 홈', false, async () => {
      await control('홈으로', '#screen');
      await route('home');
    });
  });
  if (!await page.eval("Boolean(window.runee?.store.get('app')?.onboarded)").catch(() => false)) return;

  // ───── 2. 지난 기록은 기준으로만 → 가입 뒤 기록의 성장 연출 ─────
  await group(async () => {
    await step('가져온 기록 확인 + 성장 연출', true, async () => {
      const runs = await page.eval(`(window.runee.store.get('runs') ?? []).filter(r => r.source === 'health').map(r => ({ id: r.id, d: r.distanceM, s: r.durationSec, m: r.recordingMethod, at: r.startedAt, src: r.sourceName }))`);
      note(`가져온 기록 ${runs.length}개 · 손 입력 ${runs.filter(r => r.m === 'manual').length}개 · ${runs.map(r => `${r.src}:${Math.round(r.d)}m:${r.m}`).join(', ')}`);
      if (fakePhone) {
        // 2026-12-04부터 너무 짧은 기록(300m 아래·2분 아래)은 지우지 않고 남기되 성장·목표에 세지 않는다(core/run-eligibility.js). 그래서 "없어야 한다"가 아니라 "반영 대기에 없어야 한다"로 본다.
        const shortWaiting = await page.eval(`(async () => { const { isWaitingRun } = await import(new URL('./core/run-eligibility.js', location.href));
          const settings = window.runee.store.get('settings'); return (window.runee.store.get('runs') ?? []).filter(r => r.source === 'health' && r.distanceM < 100 && isWaitingRun(r, settings)).length; })()`);
        if (shortWaiting) throw new Error('너무 짧은 기록(60m)이 성장 반영 대기에 들어왔어요.');
        if (runs.some(r => r.d >= 15000)) throw new Error('달리기가 아닌 기록(자전거)이 들어왔어요.');
        if (runs.length < 7) throw new Error(`가져온 기록이 적어요. (${runs.length}개, 기대 8개 안팎)`);
        const near = runs.filter((a, i) => runs.some((b, j) => i < j && Math.abs(Date.parse(a.at) - Date.parse(b.at)) < 5 * 60_000));
        if (near.length) throw new Error(`겹치는 기록 ${near.length}쌍이 둘 다 들어왔어요(같은 달리기를 두 앱이 올린 것). 성장에 두 번 반영돼요.`);
        if (!/손|직접/.test(healthText)) note('손 입력 기록 안내 문구가 가져오기 결과 글에 없어요.');
      }
      // 2026-11-22: 처음 설정에서 읽은 기록은 모두 가입 전의 것 → 성장에 넣지 않고(past) 내 기준으로만 쓴다
      const pastState = await page.eval(`(() => { const s = window.runee.store; const h = (s.get('runs') ?? []).filter(r => r.source === 'health'); const m = s.get('body')?.mastery ?? {};
        return { all: h.length, past: h.filter(r => r.past === true).length, applied: h.filter(r => r.applied).length, mastery: Object.values(m).reduce((a, b) => a + b, 0),
          button: [...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /성장에 반영하기$/.test(t)) ?? null }; })()`);
      note(`가입 전 기록 ${pastState.past}/${pastState.all}개가 기준으로만 들어옴 · 쌓은 기본기 합 ${pastState.mastery}`);
      if (pastState.past !== pastState.all || pastState.applied) throw new Error(`가입 전 기록이 성장 대상에 들어 있어요. (past ${pastState.past}/${pastState.all}, 반영됨 ${pastState.applied})`);
      if (pastState.mastery !== 0) throw new Error(`가입 전 기록으로 몸이 자랐어요. (쌓은 기본기 합 ${pastState.mastery})`);
      if (pastState.button) throw new Error(`가입 전 기록에 ‘${pastState.button}’ 단추가 떠요.`);
      if (fakePhone && !/평소 수준을 아는 데만/.test(healthText)) throw new Error('결과 글에 “지난 기록은 평소 수준을 아는 데만 써요”가 없어요.');
      if (fakePhone && !/평소 1km에/.test(healthText)) note('결과 글에 평소 속도 요약이 없어요.');
      // 가입한 지 두 달 된 사람을 흉내 낸다(가입 시각을 60일 앞으로): 같은 기록이 이제 가입 뒤의 것이라 성장 대상이 된다
      await page.eval(`(() => { const s = window.runee.store; const p = s.get('profile'); s.set('profile', { ...p, joinedAt: new Date(Date.now() - 60 * 86400000).toISOString() });
        window.runee.ctx.refreshBody(); window.runee.navigate('growth'); })()`);
      await new Promise(r => setTimeout(r, 500));
      await page.eval("window.runee.navigate('home')");
      await route('home');
      await new Promise(r => setTimeout(r, 500));
      // 가져온 기록이 여러 개면 홈 단추는 "달린 기록 N개 성장에 반영하기" 하나이고 창도 한 번만 떠야 한다(한 장 요약)
      const waitingCount = await page.eval("(window.runee.store.get('runs') ?? []).filter(r => !r.applied && !r.past && !r.pending).length");
      const batchLabel = await page.eval(`[...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /^달린 기록 \\d+개 성장에 반영하기$/.test(t)) ?? null`);
      // 2026-12-12 결과 화면 하나로: 홈의 반영 결과도 달리기 탭과 같은 결과 장면(<dialog class="j4-moment">)
      const RESULT = 'dialog.j4-moment[open], #device .rn-sheet';
      const resultOpen = `Boolean(document.querySelector(${JSON.stringify(RESULT)}))`;
      const closeResult = async () => {
        const closed = await page.eval(`(() => { const b = [...document.querySelectorAll('dialog.j4-moment[open] .j4-moment-actions button')].find(x => x.textContent.trim() === '닫기'); if (b) b.click(); return Boolean(b); })()`);
        if (!closed) await escape();
      };
      let applied = 0;
      if (batchLabel) {
        await page.eval(`(${findControl})(${JSON.stringify(batchLabel)}, '#screen', true)`);
        await wait(`Boolean(document.querySelector(${JSON.stringify(RESULT)}))`, '한 장 요약 창');
        applied = waitingCount;
        note(`성장 요약 한 장(${batchLabel}): ${await page.eval(`document.querySelector(${JSON.stringify(RESULT)})?.textContent.replace(/\\s+/g, ' ').trim().slice(0, 300)`)}`);
        await closeResult();
        await wait(`!${resultOpen}`, '한 장 요약 창 닫기');
        await new Promise(r => setTimeout(r, 400));
        if (await page.eval(`(${findControl})('성장에 반영하기', '#screen', false)`)) throw new Error('한 장 요약 뒤에도 기록마다 ‘성장에 반영하기’ 창이 또 떠요.');
      } else {
        for (let i = 0; i < 12; i++) {
          if (!await page.eval(`(${findControl})('성장에 반영하기', '#screen', true)`)) break;
          await wait(`Boolean(document.querySelector(${JSON.stringify(RESULT)}))`, '성장 연출 창');
          applied++;
          if (applied === 1) {
            const text = await page.eval(`document.querySelector(${JSON.stringify(RESULT)})?.textContent.replace(/\\s+/g, ' ').trim().slice(0, 200)`);
            note(`성장 연출 첫 창: ${text}`);
          }
          await closeResult();
          await wait(`!${resultOpen}`, '성장 연출 창 닫기');
          await page.eval('void 0');
          await new Promise(r => setTimeout(r, 400));
        }
        if (applied > 1) throw new Error(`기록 ${applied}개가 창 ${applied}번으로 나뉘어 떴어요(한 장 요약이어야 해요).`);
      }
      if (!applied) throw new Error('홈에 ‘성장에 반영하기’ 단추가 없어요(가져온 기록이 성장에 반영되지 않음).');
      note(`성장에 반영한 기록 ${applied}개`);
    });
  });

  // ───── 3. 다시 가져오기: 중복이 없어야 한다 ─────
  await group(async () => {
    await step('다시 가져오기(중복 없음)', true, async () => {
      await openImport();
      const before = await page.eval("(window.runee.store.get('runs') ?? []).length");
      const text = await importHealth('#screen');
      const after = await page.eval("(window.runee.store.get('runs') ?? []).length");
      note(`다시 가져오기 결과 글: ${text}`);
      if (fakePhone && after !== before) throw new Error(`같은 기록을 다시 가져왔더니 기록이 ${before}개 → ${after}개로 늘었어요.`);
    });
  });

  // ───── 4. 위치 기록(가짜 경로) ─────
  let recorded = false;
  await group(async () => {
    await step('위치 기록 시작', true, async () => {
      await openImport();
      await control('달리기 시작', '#screen');
      await continueNotice();
      // 첫 위치가 오기 전에는 "위치 신호를 잡는 중이에요"가 보인다(copy/track.js waiting). 가짜 경로는 다음 단계에서 넣으므로 둘 다 시작으로 본다
      await wait("/위치를 기록하고 있어요|위치 신호를 잡는 중이에요/.test(document.body.textContent ?? '')", '위치 기록 시작 글', 15_000);
    });
    await step('위치 기록 중(가짜 경로)', true, async () => {
      const points = makeRoute({ km: routeKm, stepM: routeStepM });
      await driveRoute((method, params) => page.send(method, params), points, { intervalMs: routeIntervalMs });
      const text = await page.eval("(document.querySelector('.j4-recording') ?? document.querySelector('#screen'))?.innerText.replace(/\\s+/g, ' ').trim().slice(0, 200)");   // .j4-recording은 화면에서 빠졌다(2026-12-14): 없으면 화면 글
      note(`위치 기록 화면 값(${(routeKm * 1000)}m 길): ${text}`);
      const drains = await calls('RuneeTrack', 'drain');
      note(`가짜 위치 서비스가 넘긴 점: ${drains.at(-1)?.info?.total ?? 0}개 (넘긴 횟수 ${drains.length})${drains.length ? ' · 마지막 ' + JSON.stringify(drains.at(-1).info.last) : ''}`);
    });
    await step('위치 기록 끝 → 저장', true, async () => {
      // 종료는 길게 누르거나 두 번 누른다(2026-12-04 달리는 중 화면, run/lib/hold-button.js). 점검은 3초 안에 두 번 누른다.
      const pressed = await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '종료' && x.getClientRects().length); if (!b) return false; b.click(); setTimeout(() => b.click(), 400); return true; })()`);
      if (!pressed) throw new Error('달리는 중 화면에서 ‘종료’ 단추를 못 찾았어요.');
      // 점검용 가짜 길(0.5km·약 1분 43초)은 2분·300m보다 짧아서 "그래도 저장" 확인이 뜬다(core/run-eligibility.js SHORT_RUN_*)
      await control('그래도 저장', '#screen', true, 8_000);
      await wait(`(window.runee.store.get('runs') ?? []).some(r => r.source === 'gps')`, '달린 길 저장', 15_000);
      recorded = true;
    });
  });

  // ───── 5. 인증 카드: 공유·저장은 시스템 공유 창으로 ─────
  await group(async () => {
    await step('인증 만들기(폰)', true, async () => {
      if (!recorded) throw new Error('위치 기록이 저장되지 않아 이 단계를 건너뛰어요.');
      await control('인증 만들기', '#screen');
      await route('share');
      await wait(`(() => {
        const box = document.querySelector('.j4-confirm input');
        if (!box) return false;
        if (!box.checked) box.click();
        return box.checked;
      })()`, '가려진 결과 확인');
    });
    await step('인증 공유하기 → 공유 창 호출', true, async () => {
      await clearCalls(page);
      await control('공유하기', 'body', true, 25_000);
      await continueNotice(15_000);   // 인증 그림을 만든 뒤에야 허락 안내가 떠서 오래 기다린다
      if (!fakePhone) {   // 실기기: 폰의 진짜 공유 창이 뜬다. 뜬 것은 tools/phone 이 앞 화면을 보고 확인·닫는다(조작기록.md)
        await sleep(5000);
        note('실기기: 공유하기를 눌렀어요. 공유 창이 떴는지는 조작기록.md 와 캡처로 확인해요.');
        return;
      }
      await wait(`JSON.parse(sessionStorage.getItem('__phoneCalls') || '[]').some(c => c.plugin === 'Share')`, '공유 호출', 20_000)
        .catch(async () => {
          const seen = (await readCalls(page)).map(c => `${c.plugin}.${c.method}`).join(',') || '호출 없음';
          const text = await page.eval("document.querySelector('.j4-caption[role=status]')?.textContent ?? ''");
          throw new Error(`공유하기를 눌렀는데 폰 공유 창(Share.share) 호출이 없어요. 호출: ${seen} · 화면 글: ${text}`);
        });
      const share = (await calls('Share', 'share')).at(-1);
      const file = (await calls('Filesystem', 'writeFile')).at(-1);
      note(`공유 호출: 파일 ${share.info.files}개, 이름 ${file?.info.path}, 변환 글자 수 ${file?.info.base64Chars}`);
      if (!file?.info.base64Chars) throw new Error('공유할 파일이 비어 있어요.');
    });
    await step('인증 저장하기 → 공유 창 호출', true, async () => {
      await clearCalls(page);
      await control('저장', 'body', true, 25_000);
      if (!fakePhone) { await sleep(5000); note('실기기: 저장하기를 눌렀어요(공유 창 → 조작기록.md).'); return; }
      await wait(`JSON.parse(sessionStorage.getItem('__phoneCalls') || '[]').some(c => c.plugin === 'Share' || c.method === 'anchor-download')`, '저장 호출', 20_000);
      if ((await calls('web', 'anchor-download')).length && !(await calls('Share')).length) {
        throw new Error('저장이 <a download> 로 가요. 폰 웹뷰에서는 저장되지 않아요.');
      }
    });
  });

  // ───── 6. 설정: 백업 파일·요약 내보내기 ─────
  await group(async () => {
    await step('설정 열기(폰)', false, async () => {
      if (await page.eval("Boolean(document.body?.dataset.immersive)")) { await navigate('#/home'); await route('home'); }
      await to('settings', '설정', '#screen');
      await heading('설정');
    });
    if (fakePhone) await step('배경음악 켬/끔', true, async () => {
      const toggle = "document.getElementById('rn-setting-music')";
      const saved = "window.runee.store.get('settings')?.music";
      const volume = "document.getElementById('rn-setting-music-volume')";
      const active = `JSON.parse(sessionStorage.getItem('__phoneCalls') || '[]')
        .filter(call => call.plugin === 'RuneeMusic' && call.method === 'sync').at(-1)?.info.active`;
      await wait(`${toggle}?.checked`, '기본 배경음악 켬');
      await page.eval("document.dispatchEvent(new PointerEvent('pointerdown'))");
      await page.eval(`${toggle}.click()`);
      await wait(`${saved} === false && ${volume}.disabled && ${active} === false`, '배경음악 끔 저장 및 정지 요청');
      await page.eval(`${toggle}.click()`);
      await wait(`${saved} === true && !${volume}.disabled && ${active} === true`, '배경음악 켬 저장 및 재생 요청');
      await page.eval(`(() => {
        const slider = ${volume};
        slider.value = 65;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await wait("window.runee.store.get('settings')?.musicVolume === 65", '배경음악 크기 저장');
    });
    for (const [label, what] of [['백업 파일 만들기', '백업 파일'], ['기록 요약 내려받기', '기록 요약']]) {
      await step(`${what} 내보내기`, true, async () => {
        await clearCalls(page);
        await control(label, '#screen');
        await new Promise(r => setTimeout(r, 1200));
        if (!fakePhone) { await sleep(4000); note(`${what}: 실기기에서 눌렀어요(공유 창 → 조작기록.md).`); return; }
        const share = (await calls('Share', 'share')).length;
        const anchor = (await calls('web', 'anchor-download'))[0];
        if (share) { note(`${what}: 폰 공유 창 호출됨`); return; }
        if (anchor) throw new Error(`${what}가 <a download>(${anchor.info.name})로만 가요. 폰 웹뷰에서는 저장되지 않으니 공유 창(native.saveFile)로 보내야 해요.`);
        throw new Error(`${what}를 눌렀는데 공유·내려받기 호출이 아무것도 없어요.`);
      });
    }
  });
}
