export const HOLD_MS = 800;
const CONFIRM_MS = 3000;

// 포인터와 키를 분리해 다른 입력의 뗌이나 취소가 누르던 동작에 섞이지 않게 한다.
export function createHoldButton({ activate, confirm = () => {}, progress = () => {}, enabled = () => true,
  timers = globalThis, now = () => performance.now() }) {
  let held;
  let holdTimer;
  let confirmTimer;
  let armedAt = null;

  function clearConfirm() {
    timers.clearTimeout(confirmTimer);
    if (armedAt === null) return;
    armedAt = null;
    confirm(false);
  }

  function release(input = held) {
    if (held === undefined || held !== input) return;
    timers.clearTimeout(holdTimer);
    held = undefined;
    progress(false);
  }

  return {
    press(input) {
      if (held !== undefined || !enabled()) return;
      clearConfirm();
      held = input;
      progress(true);
      holdTimer = timers.setTimeout(() => {
        progress(false);
        if (enabled()) activate();
      }, HOLD_MS);
    },
    release,
    click(detail) {
      if (detail !== 0 || held !== undefined || !enabled()) return;
      if (armedAt !== null && now() - armedAt <= CONFIRM_MS) {
        clearConfirm();
        activate();
      } else {
        clearConfirm();
        armedAt = now();
        confirm(true);
        confirmTimer = timers.setTimeout(clearConfirm, CONFIRM_MS);
      }
    },
    cancel() {
      release();
      clearConfirm();
    },
  };
}

export function bindHoldButton(button, options, signal) {
  const hold = createHoldButton({
    ...options,
    enabled: () => !button.disabled,
    progress: on => { button.dataset.holding = on ? '1' : '0'; },
  });
  const listen = (type, handler) => button.addEventListener(type, handler, { signal });
  const pointer = event => `pointer:${event.pointerId}`;
  const key = event => event.key === ' ' || event.key === 'Enter';
  listen('pointerdown', event => {
    if (event.button !== 0 || event.isPrimary === false) return;
    // 터치의 묵시적 캡처를 풀어 단추 밖으로 밀었을 때도 pointerleave가 온다.
    if (button.hasPointerCapture?.(event.pointerId)) button.releasePointerCapture(event.pointerId);
    options.onInput?.();
    hold.press(pointer(event));
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) listen(type, event => hold.release(pointer(event)));
  listen('keydown', event => {
    if (!key(event)) return;
    event.preventDefault();
    if (event.repeat) return;
    options.onInput?.();
    hold.press(event.key);
  });
  listen('keyup', event => {
    if (!key(event)) return;
    event.preventDefault();
    hold.release(event.key);
  });
  listen('click', event => {
    if (event.detail === 0) options.onInput?.();
    hold.click(event.detail);
  });
  listen('contextmenu', event => event.preventDefault());
  listen('blur', hold.cancel);
  signal.addEventListener('abort', hold.cancel, { once: true });
  return hold;
}
