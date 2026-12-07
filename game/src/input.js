// Keyboard + mouse, read once a frame. The game polls this; nothing here
// knows about soccer, only about which keys and buttons are down.
//   Move: WASD or arrow keys.  Pass: Space.  Shoot: hold X, release to strike.
//   Sprint: hold Shift.  Switch player: Q or Tab.  Pause: Esc or P.
//   Mute: M.  Confirm / start: Enter or Space on the title screen.
//   Mouse: click anywhere on the pitch to pass toward that spot.
export const ACTION_PAUSE = 1;
export const ACTION_MUTE = 2;
export const ACTION_SWITCH = 4;
export const ACTION_CONFIRM = 8;
export const ACTION_RESTART = 16;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let click = null; // {x, y} in canvas CSS pixels, consumed by takeClick()
  let mouse = { x: -1, y: -1 };
  let shootHeld = false;
  let shootReleased = false;
  let passPressed = false;

  function isMove(code) {
    return (
      code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
      code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight'
    );
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (isMove(event.code)) event.preventDefault();
      return;
    }
    keys.add(event.code);
    if (isMove(event.code)) event.preventDefault();
    if (event.code === 'Space') {
      event.preventDefault();
      passPressed = true;
    }
    if (event.code === 'KeyX') shootHeld = true;
    if (event.code === 'Escape' || event.code === 'KeyP') actions |= ACTION_PAUSE;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
    if (event.code === 'KeyQ' || event.code === 'Tab') {
      event.preventDefault();
      actions |= ACTION_SWITCH;
    }
    if (event.code === 'Enter') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyR') actions |= ACTION_RESTART;
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    if (event.code === 'KeyX' && shootHeld) {
      shootHeld = false;
      shootReleased = true;
    }
  });

  window.addEventListener('blur', () => {
    keys.clear();
    shootHeld = false;
  });

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  canvas.addEventListener('mousedown', (event) => {
    click = canvasPoint(event);
  });
  canvas.addEventListener('mousemove', (event) => {
    mouse = canvasPoint(event);
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Movement vector from the keys, normalized, in field space. */
    readMove() {
      let x = 0;
      let y = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
      if (x !== 0 && y !== 0) {
        const inv = 1 / Math.hypot(x, y);
        x *= inv;
        y *= inv;
      }
      return { x, y };
    },
    sprinting() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
    },
    shootHeld() {
      return shootHeld;
    },
    /** True once when X is released; the game clears it by reading. */
    takeShootRelease() {
      const v = shootReleased;
      shootReleased = false;
      return v;
    },
    /** True once when Space is pressed; the game clears it by reading. */
    takePass() {
      const v = passPressed;
      passPressed = false;
      return v;
    },
    /** One-shot actions (pause, mute, switch, confirm, restart). */
    takeActions() {
      const v = actions;
      actions = 0;
      return v;
    },
    /** A mouse click since the last read, in canvas CSS pixels. */
    takeClick() {
      const v = click;
      click = null;
      return v;
    },
    mousePos() {
      return mouse;
    },
  };
}
