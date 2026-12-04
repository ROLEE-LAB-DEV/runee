// 앱 안의 방문 기록은 홈 → 현재 탭 → 그 탭에서 연 화면 순이다.
const HOME = '#/home';
const routeState = (hash, depth, tab = null) => ({ hash, depth, tab });

export function installNavigation({ browser, web, render, layer, closeLayer, exit }) {
  const { history, location } = browser;
  const hash = () => location.hash || HOME;
  const read = () => history.state?.runeeNav;
  const write = (method, state) => history[method]({ runeeNav: state }, '', state.hash);
  let state = read();
  let pendingTab;
  let dismissingLayer = false;
  let afterDismiss;

  function start() {
    if (state?.hash === hash() && !state.boundary) return;
    const initial = hash();
    if (web) write('replaceState', { hash: HOME, boundary: true });
    const home = routeState(HOME, 0);
    write(web ? 'pushState' : 'replaceState', home);
    state = initial === HOME ? home : routeState(initial, 1);
    if (state !== home) write('pushState', state);
  }

  function show(next, { replace = false, quiet = false, resetScroll = false } = {}) {
    state = next;
    write(replace ? 'replaceState' : 'pushState', state);
    return render({ quiet, resetScroll });
  }

  function openTab({ target, tab }) {
    const home = target === HOME;
    return show(routeState(target, home ? 0 : 1, tab), { replace: home, quiet: true, resetScroll: true });
  }

  function navigate(target, { tab, parentTab = state.tab, quiet = false, resetScroll = false, replace = false } = {}) {
    if (dismissingLayer) {
      afterDismiss = () => navigate(target, { tab, parentTab, quiet, resetScroll, replace });
      return;
    }
    if (tab || target === HOME) {
      const dest = { target, tab: tab ?? 'home' };
      if (state.depth === 1 && state.tab === tab && !state.layer && target === state.hash) {
        return show(state, { replace: true, quiet: true, resetScroll: true });
      }
      if (state.depth || state.layer) {
        if (pendingTab) { pendingTab = dest; return; }
        pendingTab = dest;
        history.go(-state.depth - Number(Boolean(state.layer)));
        return;
      }
      return openTab(dest);
    }
    if (target === state.hash) return render({ quiet, resetScroll });
    const replacesScreen = replace && !state.layer;
    const next = { ...routeState(target, state.depth + (replacesScreen ? 0 : 1), parentTab),
      previousHash: replacesScreen ? state.previousHash : state.hash };
    return show(next, { replace: replace || state.layer, quiet, resetScroll });
  }

  // dialog, 공통 시트, 달리기 가져오기 영역이 열려 있는 동안 뒤로 갈 자리 하나를 둔다.
  // 창이 여러 겹이어도 한 번에 맨 위 한 겹만 닫는다.
  function syncLayer() {
    if (pendingTab || dismissingLayer) return;
    if (layer()) {
      if (!state.layer) {
        state = { ...state, layer: true };
        write('pushState', state);
      }
    } else if (state.layer) {
      dismissingLayer = true;
      history.back();
    }
  }

  function pop() {
    const destination = read();
    if (pendingTab) {
      state = destination;
      const tab = pendingTab;
      pendingTab = null;
      dismissingLayer = false;
      openTab(tab);
      return;
    }
    if (state.layer && destination?.hash === state.hash && !destination.layer && !destination.boundary) {
      state = destination;
      if (!dismissingLayer) closeLayer(layer());
      dismissingLayer = false;
      const next = afterDismiss;
      afterDismiss = null;
      if (next) next();
      else syncLayer();
      return;
    }
    if (destination?.boundary) {
      state = routeState(HOME, 0, 'home');
      write('pushState', state);
      return;
    }
    if (!destination || destination.hash !== hash()) {
      // 주소창·링크가 직접 바꾼 해시도 앱 안에서 뒤로 갈 수 있게 한다.
      state = { ...routeState(hash(), state.depth + 1, state.tab), previousHash: state.hash };
      write('replaceState', state);
      render({ quiet: true });
      return;
    }
    if (destination.hash === state.hash && destination.depth === state.depth && destination.layer === state.layer) return;
    state = destination;
    render({ back: true, quiet: true });
  }

  function back({ native = false } = {}) {
    if (layer() && !state.layer) return closeLayer(layer());
    if (state.layer || state.depth) history.back();
    else if (native) exit?.();
  }

  start();
  browser.addEventListener('popstate', pop);
  browser.addEventListener('hashchange', pop);
  return { navigate, back, syncLayer, tab: () => state.tab, previousHash: () => state.previousHash };
}
