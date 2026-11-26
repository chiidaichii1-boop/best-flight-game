// Keyboard and mouse controls for Kestrel Ridge Run.
//
// Keyboard is the primary control: W/S throttle, A/D bank, arrows pitch,
// Shift full throttle, P pause, R restart, M mute, T title screen. The
// mouse steers too: hold the left button (or just move it) and the plane
// banks toward the cursor and pitches with it, so the game plays with
// keyboard and mouse together. Clicks also pick missions on the title
// screen; the click position is exposed for the menu to read.

export class Controls {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.roll = 0; // -1 (left) .. 1 (right)
    this.pitch = 0; // -1 (down) .. 1 (up)
    this.throttleUp = false;
    this.throttleDown = false;
    this.throttleFull = false;
    this.throttleIdle = false;
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseSteering = false;
    this.mouseDown = false;
    this.clickedAt = null; // {x, y} of the last click, consumed by the game
    this.onKey = null; // game hooks single presses (P, R, M, T, 1/2/3)

    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      this.keys.add(event.code);
      if (this.onKey) this.onKey(event.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
        event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });

    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = (event.clientX - rect.left) * (canvas.width / rect.width);
      this.mouseY = (event.clientY - rect.top) * (canvas.height / rect.height);
      this.mouseSteering = true;
    });
    canvas.addEventListener('mousedown', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseDown = true;
      this.clickedAt = {
        x: (event.clientX - rect.left) * (canvas.width / rect.width),
        y: (event.clientY - rect.top) * (canvas.height / rect.height),
      };
      this.mouseX = this.clickedAt.x;
      this.mouseY = this.clickedAt.y;
      this.mouseSteering = true;
    });
    window.addEventListener('mouseup', () => {
      this.mouseDown = false;
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  consumeClick() {
    const click = this.clickedAt;
    this.clickedAt = null;
    return click;
  }

  // Recompute the continuous controls from the current keys and mouse.
  // Keyboard wins when it is held; otherwise the mouse steers.
  poll() {
    const key = (code) => this.keys.has(code);
    let roll = 0;
    let pitch = 0;
    if (key('KeyA') || key('ArrowLeft')) roll -= 1;
    if (key('KeyD') || key('ArrowRight')) roll += 1;
    if (key('ArrowUp')) pitch += 1;
    if (key('ArrowDown')) pitch -= 1;

    if (roll === 0 && pitch === 0 && this.mouseSteering) {
      const centreX = this.canvas.width / 2;
      const centreY = this.canvas.height * 0.55;
      roll = Math.max(-1, Math.min(1, (this.mouseX - centreX) / 260));
      pitch = Math.max(-1, Math.min(1, (centreY - this.mouseY) / 220));
      // A still mouse means level flight: fade the mouse input out.
      if (Math.abs(roll) < 0.04 && Math.abs(pitch) < 0.04) {
        roll = 0;
        pitch = 0;
      }
    }
    this.roll = roll;
    this.pitch = pitch;
    this.throttleUp = key('KeyW');
    this.throttleDown = key('KeyS');
    this.throttleFull = key('ShiftLeft') || key('ShiftRight');
    this.throttleIdle = key('ControlLeft') || key('ControlRight');
  }
}
