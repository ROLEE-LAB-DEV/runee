import { setTimeout as sleep } from 'node:timers/promises';
import { until } from './browser.mjs';

// These helpers execute inside the app tab through Runtime.evaluate.
export function findControl(label, scope, action) {
  const root = document.querySelector(scope);
  if (!root) return false;
  const button = [...root.querySelectorAll('button, a[href], [role="button"]')].find(el => {
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    return (text === label || el.getAttribute('aria-label') === label)
      && el.getClientRects().length && getComputedStyle(el).visibility === 'visible'
      && !el.matches(':disabled, [aria-disabled="true"]');
  });
  if (button && action) button.click();
  return Boolean(button);
}

export async function flow(page, url, only, step) {
  const requested = id => !only || only.has(id);
  const has = (...ids) => ids.some(requested);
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
  const home = async () => {
    const current = await page.eval("({ route: document.body?.dataset.route, immersive: Boolean(document.body?.dataset.immersive) })");
    if (current.route === 'home') return;
    if (current.immersive) await navigate('#/home');
    else await control('홈', '#tabs');
    await route('home');
  };
  const to = async (id, label, scope = '#tabs') => {
    await control(label, scope);
    await route(id);
  };

  // A failed group ends at the broken step. Start independent groups from home.
  const group = async task => {
    try { await task(); }
    catch (error) {
      if (error.name !== 'SmokeStepError') throw error;
    }
  };
  const check = (id, label, action) => step(label, requested(id), action);
  const progress = "document.querySelector('.rn-onboarding__dots')?.getAttribute('aria-label')";

  if (has('onboarding', 'home')) await group(async () => {
    let current;
    const readProgress = async expected => {
      const label = await wait(progress, '처음 설정 진행 단계');
      const [, total, index] = label.match(/^전체 (\d+)단계 중 (\d+)단계$/) ?? [];
      if (Number(index) !== expected) throw new Error(`처음 설정 ${expected}단계를 읽지 못했어요. (${label})`);
      current = label;
      return Number(total);
    };
    let count;
    await check('onboarding', '처음 설정 01', async () => {
      await navigate('');
      await route('onboarding');
      count = await readProgress(1);
      if (!Number.isInteger(count) || count < 2 || count > 40) throw new Error(`처음 설정 단계 수를 읽지 못했어요. (${current})`);
    });
    const advance = async () => {
      // 처음 설정의 연속 누름 방지 시간(300ms)을 지난 뒤 다음 단추를 누른다.
      await sleep(310);
      const next = await page.eval(`(() => {
        const page = document.querySelector('.rn-onboarding');
        const name = page.querySelector('#rn-onboarding-name');
        const answer = page.querySelector('[role="group"] button.rn-choice:not(.rn-onboarding__picture-choice)');
        // 생년월일(필수, 친선전 2차): 만 14세 이상인 날짜를 고른다
        const birth = [...page.querySelectorAll('.rn-friends__birth-row select')];
        if (birth.length === 3) { const year = String(new Date().getFullYear() - 30); [[birth[0], year], [birth[1], '5'], [birth[2], '5']].forEach(([select, value]) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); }); }
        for (const [input, text] of [[name, '점검러너']]) {   // 7차: 처음 설정에 펫 단계가 없다
          if (input) {
            input.value = text;
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
        answer?.click();
        page.querySelector('button[data-build="a"]')?.click();   // 체격 고르기 단계(2026-11-29): 미리 고른 것이 없어서 점검 도구가 한쪽을 누른다
        const bodyTab = page.querySelector('#rn-onboarding-tab-bodyType');   // 체형도 그림을 보고 꼭 고른다(캐릭터 만들기 한 화면, 2026-12-02): 체형 탭을 열어 첫 그림을 누른다
        if (bodyTab && !page.dataset.smokeBody) { bodyTab.click(); page.querySelector('.rn-onboarding__picture-choice')?.click(); page.dataset.smokeBody = '1'; }
        return page.querySelector('footer button')?.textContent.trim()
          ?? [...page.querySelectorAll('button')].at(-1)?.textContent.trim();
      })()`);
      if (!['다음', '캐릭터 만들기', '나중에', '연결하지 않고 넘어가기', '연결하지 않고 시작하기', '시작하기'].includes(next)) {
        throw new Error(`처음 설정 진행 버튼을 찾지 못했어요. (${next})`);
      }
      await control(next, '.rn-onboarding');
    };
    for (let index = 2; index <= count; index++) {
      await check('onboarding', `처음 설정 ${String(index).padStart(2, '0')}`, async () => {
        const previous = current;
        await advance();
        await wait(`Boolean((${progress}) && (${progress}) !== ${JSON.stringify(previous)})`, '다음 설정 단계');
        await readProgress(index);
      });
    }
    await check('onboarding', '첫 선물', async () => {
      // 마지막 단계가 첫 선물 화면이다(단추: 주간 목표 고르기·홈으로, 2026-12-06). 넘기지 않고 저장만 본다
      await heading('첫 선물');
      await wait("window.runee?.store.get('app')?.onboarded && window.runee.store.get('character')?.name === '점검러너'", '처음 설정 저장');
    });
    await step('홈 (첫 설정 직후)', requested('home') || requested('onboarding'), async () => {
      await control('홈으로', '#screen');
      await route('home');
      await heading('점검러너 님, 안녕하세요');
    });
    if (!only) {
      await check('run', '오늘의 훈련 (기록 없음)', async () => {
        await to('run', '달리기');
        // 견본·파일 가져오기는 "더 보기" 안으로 내려갔다(2026-11-25 달리기 탭 정리, copy/track.js moreTitle)
        await wait("[...document.querySelectorAll('#screen summary')].some(el => el.textContent.trim().startsWith('더 보기'))", '‘더 보기’(견본·파일 가져오기)');
      });
    }
  });

  if (only && [...only].every(id => id === 'onboarding')) return;
  await group(async () => {
    await check('home', '홈 (active 견본)', async () => {
      // Navigate using the actual server URL, then reload after writing the fixture.
      await navigate('');
      await wait('Boolean(window.runee?.ctx?.engine)', '앱 초기화');
      await page.eval(`(async () => {
        const { loadSample } = await import(new URL('./core/sample.js', location.href));
        loadSample(window.runee.store, 'active', window.runee.ctx.engine);
      })()`);
      const previous = await page.eval('performance.timeOrigin');
      await page.send('Page.reload');
      await wait(`performance.timeOrigin !== ${previous} && window.runee?.store.get('app')?.sample === 'active'`, 'active 견본 다시 읽기');
      await route('home');
      await heading('새벽바람 님, 안녕하세요');
    });

    if (has('growth', 'wardrobe', 'goals', 'shop')) await group(async () => {
      await check('growth', '성장', () => to('growth', '캐릭터'));
      for (const [id, label] of [['wardrobe', '꾸미기'], ['goals', '목표'], ['shop', '상점']]) {
        if (requested(id)) await check(id, label, () => to(id, label, '.rn-subnav'));
      }
    });
    if (has('contests', 'battle')) await group(async () => {
      await check('contests', '대회', async () => {
        await to('contests', '대회');
        await control('대결 보기', '#screen', false);
      });
      if (!requested('battle')) return;
      await check('battle', '대결 출전', async () => {
        await to('battle', '대결 보기', '#screen');
        await wait("document.querySelector('.rg-entry')?.textContent.includes('오늘 공식 대결')", '공식 대결 출전');
      });
      await check('battle', '대결 작전', async () => {
        await control('작전 고르기');
        await heading('작전 고르기');
        await page.eval(`document.querySelector('[aria-label="작전"] button')?.click()`);
      });
      await check('battle', '대결 관전', async () => {
        await control('출발');
        await heading('대결 관전');
      });
      await check('battle', '대결 결과', async () => {
        await control('결과 바로 보기');
        await heading('대결 결과');
        await wait("window.runee.store.get('battles')?.some(b => b.contestId === 'daily' && b.official === true)", '공식 대결 결과 저장');
      });
      await step('대회 목록으로 복귀', false, async () => {
        await control('닫고 출전 화면으로', '#screen');
        await to('contests', '대회');
      });
    });

    if (has('run', 'share')) await group(async () => {
      await check('run', '오늘의 훈련 (active 견본)', async () => {
        await home();
        // 홈 추천 단추 이름이 바뀌었고(오늘의 훈련 → 달리기 시작, 견본 기록은 셈하지 않음), 숨은 배지 알림 창이 아래 탭을 가릴 수 있다(2026-12-06)
        await page.eval("[...document.querySelectorAll('dialog[open] button, .rn-sheet button')].find(b => b.textContent.trim() === '닫기')?.click()");
        await to('run', '달리기');
        await control('인증 만들기', '#screen', false);
      });
      if (!requested('share')) return;
      await check('share', '인증 만들기', () => to('share', '인증 만들기', '#screen'));
      await check('share', '인증 PNG 완료', async () => {
        // 인증 화면에 "새 펫을 만날 수 있어요" 창이 뜨면 나중에로 닫는다(2026-12-06)
        await wait(`(() => {
          const later = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '나중에' && b.getClientRects().length);
          if (later) { later.click(); window.__smokePetLater = (window.__smokePetLater || 0) + 1; return false; }   // 창은 늦게 올라온다
          const box = document.querySelector('.j4-confirm input');
          if (!box) return false;
          if (!box.checked) box.click();
          return box.checked;
        })()`, '가려진 결과 확인');
        await control('저장', 'body', true, 25_000);
        await wait(`Boolean(document.querySelector('.j4-result img')) ||
          (${findControl})('계속', 'body', true)`, '저장 안내 또는 인증 결과');
        await heading('그림을 만들었어요');   // 옛 제목 'PNG 만들기 완료'(2026-12-06 고침). 저장 뒤 펫 만남 창이 뜰 수 있다
        await wait(`(async () => {
          const image = document.querySelector('.j4-result img');
          if (!image?.complete || !image.naturalWidth) return false;
          const file = await fetch(image.src).then(response => response.blob());
          if (file.type !== 'image/png' || file.size <= 8) return false;
          const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
          if (!signature.every((byte, index) => byte === [137, 80, 78, 71, 13, 10, 26, 10][index])) return false;
          image.scrollIntoView({ block: 'center' });
          return true;
        })()`, '생성한 PNG 그림');
      });
      await step('오늘의 훈련으로 복귀', false, async () => {
        // 인증을 저장하면 펫 만남 창이 늦게 뜰 수 있다(2026-12-06): 나중에로 닫고 돌아간다
        for (let i = 0; i < 8; i++) {
          await sleep(400);
          if (await page.eval("(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '나중에' && b.getClientRects().length); b?.click(); return Boolean(b); })()")) { await sleep(500); break; }
        }
        await to('run', '오늘의 훈련으로', '#screen');
      });
    });

    if (has('records', 'settings')) await group(async () => {
      await check('records', '내 기록', async () => {
        if (await page.eval("Boolean(document.body?.dataset.immersive)")) await home();
        await to('records', '내 기록');
        await heading('내 기록');
      });
      if (requested('settings')) await check('settings', '설정', async () => {
        await to('settings', '설정', '#screen');
        await heading('설정');
      });
    });
  });
}
