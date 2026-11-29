// input.js — the keyboard, the mouse and pointer lock. It owns which hotbar slot is selected and
// records edges (a click, a key press, a wheel notch); the game loop asks for what happened since
// the last frame and decides what it means.

const LOOK_SENSITIVITY = 0.0022;
const SLOT_COUNT = 7;

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    lookX: 0,
    lookY: 0,
    mineQueued: false,
    placeQueued: false,
    restartQueued: false,
    confirmQueued: false,
    selected: 0,
    slotChanged: false,
    locked: false,
  };

  const requestLock = () => {
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      const pending = canvas.requestPointerLock();
      if (pending && pending.catch) pending.catch(() => {});
    }
  };

  const selectSlot = (slot) => {
    const wrapped = ((slot % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT;
    if (wrapped === state.selected) return;
    state.selected = wrapped;
    state.slotChanged = true;
  };

  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 0) state.mineQueued = true;
    else if (event.button === 2) state.placeQueued = true;
    if (document.pointerLockElement !== canvas) requestLock();
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('click', () => requestLock());

  document.addEventListener('pointerlockchange', () => {
    state.locked = document.pointerLockElement === canvas;
  });
  document.addEventListener('mousemove', (event) => {
    if (document.pointerLockElement !== canvas) return;
    state.lookX += event.movementX;
    state.lookY += event.movementY;
  });

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (key === ' ' || key === 'r' || /^[1-7]$/.test(key)) event.preventDefault();
    if (event.repeat) return;
    keys.add(key);
    if (key === 'r') state.restartQueued = true;
    if (key === 'enter') state.confirmQueued = true;
    if (key === ' ' && document.pointerLockElement !== canvas) state.confirmQueued = true;
    const digit = Number.parseInt(key, 10);
    if (Number.isInteger(digit) && digit >= 1 && digit <= SLOT_COUNT) selectSlot(digit - 1);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  window.addEventListener('wheel', (event) => {
    if (document.pointerLockElement !== canvas) return;
    event.preventDefault();
    selectSlot(state.selected + (event.deltaY > 0 ? 1 : -1));
  }, { passive: false });

  return {
    requestLock,
    isLocked: () => state.locked,
    selectedSlot: () => state.selected,
    setSlot(slot) {
      selectSlot(slot);
      state.slotChanged = false;
    },
    /** Movement axes: forward is +1 while W is held, strafe is +1 while D is held. */
    movement() {
      return {
        forward: (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0),
        strafe: (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0),
      };
    },
    jumpHeld: () => keys.has(' '),
    /** Mouse movement since the last call, in radians. */
    takeLook() {
      const look = { yaw: state.lookX * LOOK_SENSITIVITY, pitch: state.lookY * LOOK_SENSITIVITY };
      state.lookX = 0;
      state.lookY = 0;
      return look;
    },
    takeClicks() {
      const clicks = { mine: state.mineQueued, place: state.placeQueued };
      state.mineQueued = false;
      state.placeQueued = false;
      return clicks;
    },
    /** True once after the selection changes, so the HUD can redraw. */
    takeSlotChange() {
      const changed = state.slotChanged;
      state.slotChanged = false;
      return changed;
    },
    takeRestart() {
      const restart = state.restartQueued;
      state.restartQueued = false;
      return restart;
    },
    takeConfirm() {
      const confirm = state.confirmQueued;
      state.confirmQueued = false;
      return confirm;
    },
    clear() {
      state.lookX = 0;
      state.lookY = 0;
      state.mineQueued = false;
      state.placeQueued = false;
      state.restartQueued = false;
      state.confirmQueued = false;
      state.slotChanged = false;
    },
  };
}
