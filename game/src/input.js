// Keyboard and pointer input. Held keys and the pointer position are readable every
// frame; one-shot presses are queued and taken once by the loop, so a press between
// two frames is never lost and never counted twice.

export function createInput(canvas, toWorld) {
  const pointer = { x: 0, y: 0, down: false, justDown: false, justUp: false, rightJustDown: false, wheel: 0 };
  const held = new Set();
  let pressed = new Set();

  function updatePointer(event) {
    const rect = canvas.getBoundingClientRect();
    const point = toWorld(event.clientX - rect.left, event.clientY - rect.top, rect);
    pointer.x = point.x;
    pointer.y = point.y;
  }

  canvas.addEventListener('pointermove', updatePointer);
  canvas.addEventListener('pointerdown', (event) => {
    updatePointer(event);
    if (event.button === 2) pointer.rightJustDown = true;
    else {
      pointer.down = true;
      pointer.justDown = true;
    }
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointerup', (event) => {
    updatePointer(event);
    if (event.button !== 2) {
      pointer.down = false;
      pointer.justUp = true;
    }
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    pointer.wheel += Math.sign(event.deltaY);
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    held.add(event.code);
    pressed.add(event.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.code)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => {
    held.clear();
    pointer.down = false;
  });

  return {
    pointer,
    isHeld(code) {
      return held.has(code);
    },
    /** One-shot key presses since the last call. */
    takePressed() {
      const taken = pressed;
      pressed = new Set();
      return taken;
    },
    /** Per-frame pointer edges, cleared by the loop after reading. */
    takePointerEdges() {
      const edges = { justDown: pointer.justDown, justUp: pointer.justUp, rightJustDown: pointer.rightJustDown, wheel: pointer.wheel };
      pointer.justDown = false;
      pointer.justUp = false;
      pointer.rightJustDown = false;
      pointer.wheel = 0;
      return edges;
    },
  };
}
