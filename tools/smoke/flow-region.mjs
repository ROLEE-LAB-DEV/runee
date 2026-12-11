// 지도 공급 흐름 점검(2026-12-11, briefs/개발-지도공급-마무리.md 3·5번). 폰 흉내(--native)가 처음 설정·첫 기록을 마친 뒤에 돈다.
//  ① 부산(묶음 안 받은 권역): 달리기 탭에서 묻기 → 받기(실제 서버 v1/maps.json·busan 묶음만 읽음) → 달려서 저장 → 결과 지도가 "저장해 둔 지도"
//  ② 비행기 모드: 제주(안 받은 권역)에서 받기를 눌러도 달리기·인증은 그대로, 안내만
//  ③ 비행기 모드 + 한국 밖(도쿄): 묻는 카드 없이 달리고 → 결과 → 인증 만들기·공유가 "길·캐릭터만"으로 끝까지 됨
// 바깥으로 나간 요청은 브라우저 자원 목록(Resource Timing)으로 센다: 앱 주소 말고는 우리 저장소(runee-assets.ronlee.kr)뿐이어야 한다.
import { until } from './browser.mjs';
import { external } from './lib.mjs';
import { findControl } from './flow.mjs';
import { clearCalls, readCalls } from './fake-phone.mjs';
import { driveRoute, makeRoute } from './route.mjs';

const MAPS_BASE = 'https://runee-assets.ronlee.kr/v1';
const PLACES = {
  busan: { latitude: 35.1532, longitude: 129.1186 },   // 광안리
  jeju: { latitude: 33.4996, longitude: 126.5312 },     // 제주시청 부근
  tokyo: { latitude: 35.6595, longitude: 139.7005 },   // 한국 밖, 앱에 든 지도 없음(도쿄는 앱에 시험용 지도가 들어 있어 "앱에 넣어 둔 지도"로 그려진다)
};

export async function flowRegion(page, browser, url, step, options = {}) {
  const { routeKm = 0.5, routeStepM = 3.5, routeIntervalMs = 700, notes = [] } = options;
  const note = text => notes.push(text);
  const wait = (expression, description, timeout) => until(async () => {
    try { return await page.eval(expression); } catch (error) {
      if (!/context was destroyed|Cannot find context/i.test(error.message)) throw error;
      return false;
    }
  }, description, timeout);
  const control = (label, scope = 'body', click = true, timeout) =>
    wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, ${click})`, `‘${label}’ 버튼`, timeout);
  const group = async task => { try { await task(); } catch (error) { if (error.name !== 'SmokeStepError') throw error; } };
  // 앱 주소(localhost) 밖으로 나간 요청(크롬 개발 도구가 본 것 모두, 막힌 것 포함). mark()부터 센다
  let markAt = 0;
  const mark = () => { markAt = external.urls.length; };
  const outside = async () => external.urls.slice(markAt);
  const airplane = async on => {
    await page.send('Network.setBlockedURLs', { urls: on ? ['https://*'] : [] });   // 앱 주소(localhost)는 그대로 열려 있고 바깥만 막는다
    external.blocked = on ? ['https://'] : [];
  };
  const origins = list => [...new Set(list.map(n => new URL(n).origin))];
  // 앱은 최근 10분 안의 위치를 그대로 쓴다(권역 판정용). 크롬이 앞 달리기(서울)의 위치를 들고 있으면 도시를 옮긴 것이 안 보이므로 점검에서는 maximumAge를 0으로 둔다
  const setHere = async place => {
    await page.send('Emulation.setGeolocationOverride', { ...place, accuracy: 8 });
    await page.eval(`(() => { const g = navigator.geolocation; if (g.__fresh) return; const orig = g.getCurrentPosition.bind(g);
      g.getCurrentPosition = (ok, err, opt) => orig(ok, err, { ...opt, maximumAge: 0 }); g.__fresh = true; })()`);
  };
  const reload = async () => {
    const r = await page.send('Page.navigate', { url: url + '#/home' });
    if (r.errorText) throw new Error(r.errorText);
    await wait("document.body?.dataset.route === 'home' && Boolean(document.querySelector('#screen .rn-mount > *'))", '홈 화면', 20_000);
    await page.eval(`window.RUNEE_MAPS_BASE = ${JSON.stringify(MAPS_BASE)}`);
  };
  const openRunTab = async () => {
    await control('달리기', '#tabs');
    await wait("document.body?.dataset.route === 'run' && Boolean(document.querySelector('#screen .rn-mount > *'))", '달리기 화면');
  };
  const runFrom = async place => {
    const savedBefore = await page.eval("(window.runee.store.get('runs') ?? []).filter(r => r.source === 'gps').length");
    await setHere(place);
    await openRunTab();
    await control('달리기 시작', '#screen');
    await wait("/위치를 기록하고 있어요|위치 신호를 잡는 중이에요/.test(document.body.textContent ?? '')", '위치 기록 시작 글', 15_000)
      .catch(async () => { const ok = await control('계속', '#device .rn-sheet', true, 3000).catch(() => false); if (!ok) throw new Error('위치 기록이 시작되지 않았어요.'); });
    await driveRoute((method, params) => page.send(method, params), makeRoute({ km: routeKm, stepM: routeStepM, start: place }), { intervalMs: routeIntervalMs });
    const pressed = await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '종료' && x.getClientRects().length); if (!b) return false; b.click(); setTimeout(() => b.click(), 400); return true; })()`);
    if (!pressed) throw new Error('달리는 중 화면에서 ‘종료’ 단추를 못 찾았어요.');
    await control('그래도 저장', '#screen', true, 8_000);
    await wait(`(window.runee.store.get('runs') ?? []).filter(r => r.source === 'gps').length > ${savedBefore}`, '달린 길 저장', 15_000);
  };
  const resultText = () => page.eval("document.querySelector('#screen')?.textContent.replace(/\\s+/g, ' ') ?? ''");

  await group(async () => { try {
    await step('지도 공급: 시작 전 정리', false, async () => {
      await reload();
      await page.send('Network.enable', {});
      mark();
    });

    // ① 부산: 묻기 → 받기 → 지도 든 결과
    await step('부산에서 달리기 탭 → 지도 묻기', true, async () => {
      await setHere(PLACES.busan);
      mark();
      await openRunTab();
      await wait("Boolean(document.querySelector('.rn-region-ask[data-region-id=\"busan\"]'))", '부산 지도 묻는 카드', 25_000);
      const text = await page.eval("document.querySelector('.rn-region-ask').textContent.replace(/\\s+/g, ' ')");
      if (!/지도 없이 달리기/.test(text) || !/받기/.test(text)) throw new Error(`묻는 카드에 받기·건너뛰기가 없어요: ${text}`);
      const hits = await outside();
      if (hits.length) throw new Error(`묻기만 했는데 바깥으로 요청이 나갔어요: ${hits.join(', ')}`);
      note(`부산 묻는 카드: ${text}`);
    });
    await step('부산 지도 받기 (실제 저장소)', true, async () => {
      mark();
      await control('받기', '.rn-region-ask');
      await wait("/부산 지도를 받았어요|지도를 받지 못했어요|못했어요/.test(document.querySelector('.rn-region-ask')?.textContent ?? '')", '받기 끝', 120_000);
      const text = await page.eval("document.querySelector('.rn-region-ask')?.textContent.replace(/\\s+/g, ' ') ?? ''");
      if (!/부산 지도를 받았어요/.test(text)) throw new Error(`받지 못했어요: ${text}`);
      const hits = await outside();
      const bad = hits.filter(n => !n.startsWith(MAPS_BASE + '/maps'));
      note(`부산 받기 요청 ${hits.length}건: ${hits.map(n => n.replace(MAPS_BASE, '')).join(', ')}`);
      if (bad.length || !hits.some(n => n.endsWith('/maps.json')) || !hits.some(n => /\/maps\/busan\/[a-f0-9]+\/busan-1\.ndjson\.gz$/.test(n))) {
        throw new Error(`받기 요청이 maps.json과 busan 묶음 둘이 아니에요: ${hits.join(', ')}`);
      }
      if (hits.some(n => /35\.1|129\.1|lat|lon/i.test(n.replace(MAPS_BASE, '')))) throw new Error('받기 주소에 좌표가 들어 있어요.');
    });
    await step('부산에서 달려 저장 → 결과 지도', true, async () => {
      await runFrom(PLACES.busan);
      await wait("/저장해 둔 지도|앱에 넣어 둔 지도/.test(document.querySelector('#screen')?.textContent ?? '')", '결과 화면 지도 출처', 30_000);
      const text = await resultText();
      if (!/저장해 둔 지도/.test(text)) throw new Error('받은 부산 지도가 결과 화면에 쓰이지 않았어요.');
      if (/부산 지도를 받으면/.test(text)) throw new Error('이미 받았는데 또 권하고 있어요.');
    });

    // ② 비행기 모드 + 안 받은 권역(제주)
    await step('비행기 모드: 제주에서 받기 → 실패 안내, 달리기는 그대로', true, async () => {
      await airplane(true);
      mark();
      await setHere(PLACES.jeju);
      // 달리기 탭은 이미 열려 있으니 다른 탭을 거쳐 다시 연다(묻는 카드는 달리기 탭을 열 때 만든다)
      await control('홈', '#tabs');
      await wait("document.body?.dataset.route === 'home'", '홈');
      await openRunTab();
      await wait("Boolean(document.querySelector('.rn-region-ask[data-region-id=\"jeju\"]'))", '제주 지도 묻는 카드(위치는 폰 안에서만 판정)', 25_000);
      await control('받기', '.rn-region-ask');
      await wait("/연결이 안 돼서|받지 못했어요/.test(document.querySelector('.rn-region-ask')?.textContent ?? '')", '실패 안내');
      const text = await page.eval("document.querySelector('.rn-region-ask').textContent.replace(/\\s+/g, ' ')");
      if (!/달리기와 인증은 그대로 돼요/.test(text)) throw new Error(`실패 안내에 "그대로"가 없어요: ${text}`);
      if (!(await page.eval(`(${findControl})('달리기 시작', '#screen', false)`))) throw new Error('받기에 실패했는데 달리기 시작 단추가 막혔어요.');
      note(`제주 비행기 모드 실패 안내: ${text}`);
    });

    // ③ 비행기 모드 + 한국 밖: 묻는 카드 없이 길·캐릭터만으로 끝까지
    await step('비행기 모드: 도쿄에서 달리기 탭 → 카드 없음', true, async () => {
      await setHere(PLACES.tokyo);
      await control('홈', '#tabs');
      await wait("document.body?.dataset.route === 'home'", '홈');
      mark();
      await openRunTab();
      await new Promise(r => setTimeout(r, 2500));
      const cards = await page.eval("document.querySelectorAll('.rn-region-ask, .rn-region-offer').length");
      if (cards) throw new Error('한국 밖인데 지도 받기 카드가 떴어요.');
    });
    await step('비행기 모드: 도쿄에서 달려 저장 → 결과', true, async () => {
      await runFrom(PLACES.tokyo);
      await wait("/이 근처 지도는 아직 앱에 없어요|지도 없음/.test(document.querySelector('#screen')?.textContent ?? '')", '지도 없음 안내', 30_000)
        .catch(async error => { const last = await page.eval("(() => { const r = (window.runee.store.get('runs') ?? []).filter(x => x.source === 'gps').at(-1); const p = r?.route?.[0] ?? r?.points?.[0] ?? null; return JSON.stringify({ n: (window.runee.store.get('runs') ?? []).length, keys: r ? Object.keys(r) : null, first: p }); })()");
          const text = await resultText();
          throw new Error(`${error.message} · 마지막 기록 ${last} · 화면 글 끝: ${text.slice(text.indexOf('지금 달린 길'), text.indexOf('지금 달린 길') + 900)}`); });
      const text = await resultText();
      const offer = await page.eval("document.querySelectorAll('.rn-region-ask, .rn-region-offer').length + [...document.querySelectorAll('.j4-map-ask, .j4-map-consent')].filter(e => !e.hidden && e.getClientRects().length).length");
      if (offer) throw new Error('한국 밖인데 지도 받기 카드·단추가 떴어요.');
      if (!/지도 없음/.test(text)) throw new Error('지도 출처 표시가 "지도 없음"이 아니에요.');
      note('도쿄 결과 화면: 격자·길·캐릭터만, 받기 카드 없음');
    });
    await step('비행기 모드: 도쿄 인증 만들기 → 공유', true, async () => {
      await control('인증 만들기', '#screen');
      await wait("document.body?.dataset.route === 'share'", '인증 만들기 화면');
      await wait(`(() => { const box = document.querySelector('.j4-confirm input'); if (!box) return false; if (!box.checked) box.click(); return box.checked; })()`, '가려진 결과 확인');
      await clearCalls(page);
      await control('공유하기', 'body', true, 25_000);
      await control('계속', '#device .rn-sheet', true, 4000).catch(() => {});
      await wait(`JSON.parse(sessionStorage.getItem('__phoneCalls') || '[]').some(c => c.plugin === 'Share')`, '공유 호출', 25_000);
      const file = (await readCalls(page)).filter(c => c.plugin === 'Filesystem' && c.method === 'writeFile').at(-1);
      if (!file?.info.base64Chars) throw new Error('비행기 모드에서 인증 그림이 비었어요.');
      const hits = await outside();
      note(`비행기 모드·한국 밖 구간 동안 바깥 요청 시도: ${hits.length}건${hits.length ? ' (' + origins(hits).join(', ') + ')' : ''}`);
      if (hits.length) throw new Error(`한국 밖 달리기·인증에서 바깥으로 요청이 나갔어요: ${hits.join(', ')}`);
    });
  } finally {
    await airplane(false).catch(() => {});
  } });
}
