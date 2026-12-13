// input.js — keyboard and mouse, folded into one small state object the
// world step reads each frame. WASD/arrows move, Shift sprints, Space fires
// a flare, C (or a click on the maze) drops chalk, P pauses, M mutes.

export function createInput(canvas, handlers) {
  const keys = new Set();
  const state = {
    dx: 0,
    dy: 0,
    sprint: false,
    mouseX: 0,
    mouseY: 0,
    mouseDown: false,
  };

  function refreshAxes() {
    const left = keys.has('arrowleft') || keys.has('a');
    const right = keys.has('arrowright') || keys.has('d');
    const up = keys.has('arrowup') || keys.has('w');
    const down = keys.has('arrowdown') || keys.has('s');
    state.dx = (right ? 1 : 0) - (left ? 1 : 0);
    state.dy = (down ? 1 : 0) - (up ? 1 : 0);
    state.sprint = keys.has('shift');
  }

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(key === ' ' ? 'space' : key);
    refreshAxes();
    if (key === ' ') handlers.onFlare?.();
    else if (key === 'c') handlers.onChalk?.();
    else if (key === 'p' || key === 'escape') handlers.onPause?.();
    else if (key === 'm') handlers.onMute?.();
    else if (key === 'r') handlers.onRestart?.();
    else if (key === 'enter') handlers.onConfirm?.();
    else if (key === '1') handlers.onDifficulty?.('keeper');
    else if (key === '2') handlers.onDifficulty?.('delve');
    else if (key === '3') handlers.onDifficulty?.('abyss');
  });

  window.addEventListener('keyup', (event) => {
    const key = event.key.toLowerCase();
    keys.delete(key === ' ' ? 'space' : key);
    refreshAxes();
  });

  window.addEventListener('blur', () => {
    keys.clear();
    refreshAxes();
  });

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  canvas.addEventListener('mousemove', (event) => {
    const point = canvasPoint(event);
    state.mouseX = point.x;
    state.mouseY = point.y;
    handlers.onHover?.(point.x, point.y);
  });

  canvas.addEventListener('mousedown', (event) => {
    const point = canvasPoint(event);
    state.mouseDown = true;
    handlers.onClick?.(point.x, point.y, event.button);
  });

  window.addEventListener('mouseup', () => {
    state.mouseDown = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return state;
}
