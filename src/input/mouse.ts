const DOUBLE_CLICK_MS = 450;

export type PointerState = {
  canvasX: number;
  canvasY: number;
  over: boolean;
  throwQueued: boolean;
  snapQueued: boolean;
  armThrowAt: number;
  planted: boolean;
};

export function attachPointer(canvas: HTMLCanvasElement): PointerState {
  const state: PointerState = {
    canvasX: 0,
    canvasY: 0,
    over: false,
    throwQueued: false,
    snapQueued: false,
    armThrowAt: 0,
    planted: false,
  };

  let buttons = 0;
  let lastPrimaryDown = 0;

  const locate = (event: MouseEvent): void => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
    state.canvasX = (event.clientX - rect.left) * scaleX;
    state.canvasY = (event.clientY - rect.top) * scaleY;
  };

  const primaryDown = (): void => {
    const now = performance.now();
    if (now - lastPrimaryDown < 40) return;
    lastPrimaryDown = now;
    if (state.armThrowAt !== 0 && now - state.armThrowAt <= DOUBLE_CLICK_MS) {
      state.armThrowAt = 0;
      state.throwQueued = false;
      state.snapQueued = true;
      return;
    }
    state.armThrowAt = now;
  };

  const watchButtons = (event: MouseEvent): void => {
    const next = event.buttons;
    if ((next & 1) !== 0 && (buttons & 1) === 0) primaryDown();
    if ((next & 2) === 0) state.planted = false;
    buttons = next;
  };

  canvas.addEventListener("pointermove", (event) => {
    locate(event);
    state.over = true;
    watchButtons(event);
  });
  canvas.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });
  canvas.addEventListener("pointerdown", (event) => {
    locate(event);
    state.over = true;
    if (event.button === 2) state.planted = true;
    if (event.button === 0) primaryDown();
    buttons = event.buttons;
  });
  canvas.addEventListener("mousedown", (event) => {
    locate(event);
    state.over = true;
    if (event.button === 2) state.planted = true;
    if (event.button === 0) primaryDown();
    buttons = event.buttons;
  });
  canvas.addEventListener("dblclick", (event) => {
    event.preventDefault();
  });
  window.addEventListener("pointerup", (event) => {
    if (event.button === 2 || (event.buttons & 2) === 0) state.planted = false;
    buttons = event.buttons;
  });
  window.addEventListener("mouseup", (event) => {
    if (event.button === 2 || (event.buttons & 2) === 0) state.planted = false;
    buttons = event.buttons;
  });
  canvas.addEventListener("pointercancel", () => {
    state.planted = false;
    buttons = 0;
  });
  canvas.addEventListener("pointerleave", (event) => {
    if (event.buttons === 0) state.over = false;
  });

  return state;
}

export function settleClicks(state: PointerState, now: number): void {
  if (state.armThrowAt !== 0 && now - state.armThrowAt >= DOUBLE_CLICK_MS) {
    state.throwQueued = true;
    state.armThrowAt = 0;
  }
}
