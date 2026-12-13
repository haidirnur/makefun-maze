// render.js — everything the player sees: the lantern-lit maze viewport,
// the map that fills as you explore, the timed-and-counted HUD, and the
// title / floor-clear / win / lose screens. Canvas 2D, drawn fresh each
// frame from world state; no images, no fonts beyond the system stack.

import { isWall, cellIndex } from './maze.js';
import { FLOORS, DIFFICULTIES, lanternRadius, compassTarget, shardsTaken, formatClock } from './world.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const PANEL_X = 884;
const CELL = 46;

const PALETTE = {
  ink: '#0b1020',
  deep: '#10182e',
  panel: '#141d38',
  panelEdge: '#2c3a63',
  stone: '#33506b',
  stoneTop: '#4a7191',
  stoneEdge: '#1d3247',
  floorA: '#1c2a44',
  floorB: '#18253c',
  gold: '#ffb935',
  ember: '#ff7a2f',
  parchment: '#f2e3c2',
  mist: '#9fb4d8',
  exit: '#3ddc97',
  danger: '#ff5470',
  wraith: '#cfe6ff',
};

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, value, x, y, size, color, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

// Clickable regions, shared with main.js so drawing and hit-testing agree.
export function titleButtons() {
  return [
    { id: 'diff-keeper', x: 300, y: 470, w: 200, h: 54, label: '1 · KEEPER' },
    { id: 'diff-delve', x: 516, y: 470, w: 200, h: 54, label: '2 · DELVE' },
    { id: 'diff-abyss', x: 732, y: 470, w: 200, h: 54, label: '3 · ABYSS' },
    { id: 'start', x: 466, y: 544, w: 300, h: 62, label: 'LIGHT THE LANTERN' },
  ];
}

export function endButtons() {
  return [
    { id: 'again', x: 466, y: 520, w: 300, h: 60, label: 'DELVE AGAIN' },
    { id: 'title', x: 466, y: 592, w: 300, h: 48, label: 'TITLE' },
  ];
}

function drawButton(ctx, button, active, hoverId) {
  const hovered = hoverId === button.id;
  roundRect(ctx, button.x, button.y, button.w, button.h, 12);
  ctx.fillStyle = active ? PALETTE.gold : hovered ? '#24335c' : PALETTE.panel;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = active ? '#ffe1a1' : PALETTE.panelEdge;
  ctx.stroke();
  text(ctx, button.label, button.x + button.w / 2, button.y + button.h / 2 + 1, 20,
    active ? '#23160a' : PALETTE.parchment, 'center', 800);
}

function cameraFor(floor) {
  const worldW = floor.maze.cols * CELL;
  const worldH = floor.maze.rows * CELL;
  let camX = floor.player.x * CELL - PANEL_X / 2;
  let camY = floor.player.y * CELL - VIEW_H / 2;
  camX = Math.max(0, Math.min(Math.max(0, worldW - PANEL_X), camX));
  camY = Math.max(0, Math.min(Math.max(0, worldH - VIEW_H), camY));
  if (worldW < PANEL_X) camX = (worldW - PANEL_X) / 2;
  if (worldH < VIEW_H) camY = (worldH - VIEW_H) / 2;
  return { camX, camY };
}

function drawMazeViewport(ctx, run, now) {
  const floor = run.floor;
  const { maze } = floor;
  const { camX, camY } = cameraFor(floor);
  const shakeX = floor.shake > 0 ? (Math.random() - 0.5) * 14 * floor.shake : 0;
  const shakeY = floor.shake > 0 ? (Math.random() - 0.5) * 14 * floor.shake : 0;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, PANEL_X, VIEW_H);
  ctx.clip();
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(0, 0, PANEL_X, VIEW_H);
  ctx.translate(-camX + shakeX, -camY + shakeY);

  const x0 = Math.max(0, Math.floor(camX / CELL) - 1);
  const y0 = Math.max(0, Math.floor(camY / CELL) - 1);
  const x1 = Math.min(maze.cols - 1, Math.ceil((camX + PANEL_X) / CELL) + 1);
  const y1 = Math.min(maze.rows - 1, Math.ceil((camY + VIEW_H) / CELL) + 1);

  // Floors first: checkerboard flagstones with the odd crack and puddle glint.
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (isWall(maze, x, y)) continue;
      ctx.fillStyle = (x + y) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
      ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      const h = hash2(x, y);
      if (h > 0.86) {
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x * CELL + 8 + h * 20, y * CELL + 10);
        ctx.lineTo(x * CELL + 18 + h * 14, y * CELL + 24);
        ctx.lineTo(x * CELL + 12 + h * 22, y * CELL + 38);
        ctx.stroke();
      } else if (h < 0.07) {
        ctx.fillStyle = 'rgba(120,180,255,0.13)';
        ctx.beginPath();
        ctx.ellipse(x * CELL + 23, y * CELL + 26, 14, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Chalk marks the player dropped to remember a junction.
  ctx.strokeStyle = 'rgba(242,227,194,0.9)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const key of floor.chalk) {
    const cx = (key % maze.cols) * CELL + CELL / 2;
    const cy = Math.floor(key / maze.cols) * CELL + CELL / 2;
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy - 11);
    ctx.lineTo(cx + 11, cy + 11);
    ctx.moveTo(cx + 11, cy - 11);
    ctx.lineTo(cx - 11, cy + 11);
    ctx.stroke();
  }

  // Walls as raised stone blocks: dark body, lit top face, gold-flecked seams.
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!isWall(maze, x, y)) continue;
      const px = x * CELL;
      const py = y * CELL;
      ctx.fillStyle = PALETTE.stoneEdge;
      ctx.fillRect(px, py, CELL, CELL);
      ctx.fillStyle = PALETTE.stone;
      ctx.fillRect(px + 2, py + 2, CELL - 4, CELL - 4);
      ctx.fillStyle = PALETTE.stoneTop;
      ctx.fillRect(px + 2, py + 2, CELL - 4, 12);
      if (hash2(x * 3, y * 7) > 0.78) {
        ctx.fillStyle = 'rgba(255,185,53,0.5)';
        ctx.fillRect(px + 8 + hash2(x, y) * 26, py + 22 + hash2(y, x) * 14, 3, 3);
      }
    }
  }

  // Gate and shards draw after the walls so the EXIT label and beacon are
  // never buried under a neighbouring stone block.
  drawExitGate(ctx, run, now);
  for (const shard of floor.shards) if (!shard.taken) drawShard(ctx, shard, now);
  for (const wraith of floor.wraiths) drawWraith(ctx, wraith, now);
  drawKeeper(ctx, run, now);

  // Memory of the maze: cells the lantern has already charted stay readable
  // in cool half-light; uncharted stone sinks into silhouette. The map
  // visibly fills in the viewport itself, not only in the panel.
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!floor.explored.has(cellIndex(maze, x, y))) {
        ctx.fillStyle = 'rgba(4,6,16,0.62)';
        ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }
  }

  // Lantern darkness: bright at the keeper, deep blue-black at the edges,
  // so unexplored corridors are silhouettes rather than a blank.
  const px = floor.player.x * CELL;
  const py = floor.player.y * CELL;
  const radius = lanternRadius(floor) * CELL;
  const flicker = 1 + Math.sin(now * 9) * 0.015 + Math.sin(now * 23.7) * 0.01;
  const grad = ctx.createRadialGradient(px, py, radius * 0.25, px, py, radius * flicker);
  grad.addColorStop(0, 'rgba(6,8,20,0)');
  grad.addColorStop(0.55, 'rgba(6,8,20,0.10)');
  grad.addColorStop(0.85, 'rgba(5,7,18,0.42)');
  grad.addColorStop(1, 'rgba(4,6,16,0.62)');
  ctx.fillStyle = grad;
  ctx.fillRect(camX - 20, camY - 20, PANEL_X + 40, VIEW_H + 40);

  // Warm pool of light right around the flame.
  const warm = ctx.createRadialGradient(px, py, 4, px, py, CELL * 2.1);
  warm.addColorStop(0, 'rgba(255,190,80,0.30)');
  warm.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = warm;
  ctx.beginPath();
  ctx.arc(px, py, CELL * 2.1, 0, Math.PI * 2);
  ctx.fill();

  if (floor.hurtFlash > 0) {
    ctx.fillStyle = `rgba(255,60,90,${floor.hurtFlash * 0.35})`;
    ctx.fillRect(camX - 20, camY - 20, PANEL_X + 40, VIEW_H + 40);
  }
  ctx.restore();

  // Compass needle at the viewport edge of the keeper's light.
  drawCompass(ctx, run, camX, camY);
}

function drawExitGate(ctx, run, now) {
  const floor = run.floor;
  const gx = floor.exit.x * CELL;
  const gy = floor.exit.y * CELL;
  const cx = gx + CELL / 2;
  const cy = gy + CELL / 2;
  if (floor.gateOpen) {
    const pulse = 0.5 + Math.sin(now * 4) * 0.5;
    const beam = ctx.createLinearGradient(cx, gy - CELL * 3.2, cx, gy + CELL);
    beam.addColorStop(0, 'rgba(61,220,151,0)');
    beam.addColorStop(1, `rgba(61,220,151,${0.35 + pulse * 0.25})`);
    ctx.fillStyle = beam;
    ctx.fillRect(cx - 13, gy - CELL * 3.2, 26, CELL * 4.2);
  }
  // Stone arch with a glowing doorway.
  ctx.fillStyle = '#24344f';
  roundRect(ctx, gx + 3, gy + 1, CELL - 6, CELL - 2, 8);
  ctx.fill();
  ctx.fillStyle = floor.gateOpen ? '#123f2c' : '#1a2438';
  roundRect(ctx, gx + 10, gy + 9, CELL - 20, CELL - 11, 6);
  ctx.fill();
  ctx.strokeStyle = floor.gateOpen ? PALETTE.exit : '#54678c';
  ctx.lineWidth = 3;
  roundRect(ctx, gx + 10, gy + 9, CELL - 20, CELL - 11, 6);
  ctx.stroke();
  if (floor.gateOpen) {
    ctx.fillStyle = PALETTE.exit;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 12);
    ctx.lineTo(cx + 9, cy + 2);
    ctx.lineTo(cx + 3, cy + 2);
    ctx.lineTo(cx + 3, cy + 13);
    ctx.lineTo(cx - 3, cy + 13);
    ctx.lineTo(cx - 3, cy + 2);
    ctx.lineTo(cx - 9, cy + 2);
    ctx.closePath();
    ctx.fill();
  } else {
    // Chained shut until every shard is found: padlock + shards still needed.
    ctx.strokeStyle = '#8fa3c8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gx + 8, gy + 14);
    ctx.lineTo(gx + CELL - 8, gy + CELL - 12);
    ctx.moveTo(gx + CELL - 8, gy + 14);
    ctx.lineTo(gx + 8, gy + CELL - 12);
    ctx.stroke();
    ctx.fillStyle = PALETTE.gold;
    roundRect(ctx, cx - 8, cy - 4, 16, 14, 3);
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy - 4, 6, Math.PI, 0);
    ctx.stroke();
  }
  // The way out is always labelled, open or chained; near the top wall the
  // label drops below the gate so it never clips out of the viewport.
  const labelY = gy < CELL ? gy + CELL + 4 : gy - 24;
  ctx.fillStyle = 'rgba(8,12,24,0.88)';
  roundRect(ctx, cx - 32, labelY, 64, 22, 6);
  ctx.fill();
  text(ctx, floor.gateOpen ? 'EXIT →' : 'EXIT 🔒', cx, labelY + 12, 15,
    floor.gateOpen ? PALETTE.exit : PALETTE.gold, 'center', 800);
}

function drawShard(ctx, shard, now) {
  const cx = shard.x * CELL + CELL / 2;
  const bob = Math.sin(now * 2.6 + shard.phase) * 4;
  const cy = shard.y * CELL + CELL / 2 + bob;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
  glow.addColorStop(0, 'rgba(255,150,50,0.55)');
  glow.addColorStop(1, 'rgba(255,122,47,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.ember;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 15);
  ctx.lineTo(cx + 10, cy);
  ctx.lineTo(cx, cy + 15);
  ctx.lineTo(cx - 10, cy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 15);
  ctx.lineTo(cx + 10, cy);
  ctx.lineTo(cx, cy + 2);
  ctx.lineTo(cx - 10, cy);
  ctx.closePath();
  ctx.fill();
}

function drawWraith(ctx, wraith, now) {
  const cx = wraith.x * CELL;
  const cy = wraith.y * CELL + Math.sin(wraith.phase) * 3;
  const stunned = wraith.stun > 0;
  ctx.save();
  ctx.globalAlpha = stunned ? 0.45 : 0.92;
  const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, 40);
  aura.addColorStop(0, 'rgba(160,210,255,0.4)');
  aura.addColorStop(1, 'rgba(160,210,255,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.wraith;
  ctx.beginPath();
  ctx.arc(cx, cy - 6, 14, Math.PI, 0);
  for (let i = 0; i <= 4; i++) {
    const wx = cx + 14 - i * 7;
    const wy = cy + 14 + Math.sin(wraith.phase * 1.7 + i * 1.6) * 4;
    ctx.lineTo(wx, wy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#12233d';
  const eyeY = cy - 8;
  if (stunned) {
    text(ctx, '× ×', cx, eyeY, 13, '#12233d', 'center', 800);
  } else {
    ctx.beginPath();
    ctx.arc(cx - 5, eyeY, 2.6, 0, Math.PI * 2);
    ctx.arc(cx + 5, eyeY, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 3.4, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawKeeper(ctx, run, now) {
  const player = run.floor.player;
  const cx = player.x * CELL;
  const cy = player.y * CELL;
  const blink = player.invulnerable > 0 && Math.floor(now * 14) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.45;
  // Shadow, cloak, hood, face — a small keeper with a big lantern.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 17, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  const sway = player.moving ? Math.sin(now * (player.sprinting ? 16 : 11)) * 2.4 : 0;
  ctx.fillStyle = '#7a3b2e';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 16);
  ctx.quadraticCurveTo(cx + 16, cy + 2, cx + 13 + sway, cy + 18);
  ctx.lineTo(cx - 13 + sway, cy + 18);
  ctx.quadraticCurveTo(cx - 16, cy + 2, cx, cy - 16);
  ctx.fill();
  ctx.fillStyle = '#96503c';
  ctx.beginPath();
  ctx.arc(cx, cy - 11, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4c99b';
  ctx.beginPath();
  ctx.arc(cx, cy - 9, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b1c12';
  const lookX = Math.cos(player.facing) * 2.4;
  const lookY = Math.sin(player.facing) * 1.6;
  ctx.beginPath();
  ctx.arc(cx - 2.6 + lookX, cy - 9 + lookY, 1.4, 0, Math.PI * 2);
  ctx.arc(cx + 2.6 + lookX, cy - 9 + lookY, 1.4, 0, Math.PI * 2);
  ctx.fill();
  // Lantern held out toward the facing direction.
  const lx = cx + Math.cos(player.facing) * 19;
  const ly = cy + 4 + Math.sin(player.facing) * 10 + Math.sin(now * 5) * 1.6;
  ctx.strokeStyle = '#3a2a18';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(player.facing) * 8, cy + 2);
  ctx.lineTo(lx, ly - 8);
  ctx.stroke();
  ctx.fillStyle = '#2e2114';
  roundRect(ctx, lx - 6, ly - 8, 12, 16, 3);
  ctx.fill();
  const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, 9);
  flame.addColorStop(0, '#fff3c4');
  flame.addColorStop(0.55, PALETTE.gold);
  flame.addColorStop(1, 'rgba(255,122,47,0.15)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.arc(lx, ly, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCompass(ctx, run, camX, camY) {
  const target = compassTarget(run);
  if (!target) return;
  const floor = run.floor;
  const px = floor.player.x * CELL - camX;
  const py = floor.player.y * CELL - camY;
  const tx = (target.x + 0.5) * CELL - camX;
  const ty = (target.y + 0.5) * CELL - camY;
  const angle = Math.atan2(ty - py, tx - px);
  const ringR = 52;
  const ax = px + Math.cos(angle) * ringR;
  const ay = py + Math.sin(angle) * ringR;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = target.kind === 'exit' ? PALETTE.exit : PALETTE.ember;
  ctx.strokeStyle = 'rgba(8,12,24,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(-8, -8);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// The side panel: floor, oil clock, steps, shards, score, and the map.
function drawPanel(ctx, run, ui, now) {
  const floor = run.floor;
  ctx.fillStyle = PALETTE.deep;
  ctx.fillRect(PANEL_X, 0, VIEW_W - PANEL_X, VIEW_H);
  ctx.fillStyle = PALETTE.panelEdge;
  ctx.fillRect(PANEL_X, 0, 3, VIEW_H);
  const x = PANEL_X + 24;
  const w = VIEW_W - PANEL_X - 48;

  text(ctx, 'EMBERVAULT', x, 34, 30, PALETTE.gold, 'left', 900);
  text(ctx, `Floor ${run.floorIndex + 1} / ${FLOORS.length} · ${floor.spec.name}`, x, 64, 17, PALETTE.mist);
  text(ctx, DIFFICULTIES[run.difficultyKey].label.toUpperCase(), x + w, 34, 15, PALETTE.mist, 'right', 800);

  // Oil is the timer: a burning bar plus a big readable clock.
  const oilFrac = Math.max(0, floor.oil / floor.oilMax);
  const lowOil = floor.oil <= 15;
  text(ctx, '⏳ OIL / TIME', x, 102, 16, lowOil ? PALETTE.danger : PALETTE.mist, 'left', 800);
  text(ctx, formatClock(floor.oil), x + w, 104, 38,
    lowOil && Math.floor(now * 3) % 2 === 0 ? PALETTE.danger : PALETTE.parchment, 'right', 900);
  roundRect(ctx, x, 126, w, 16, 8);
  ctx.fillStyle = '#0d1526';
  ctx.fill();
  if (oilFrac > 0.01) {
    const barGrad = ctx.createLinearGradient(x, 0, x + w, 0);
    barGrad.addColorStop(0, PALETTE.ember);
    barGrad.addColorStop(1, PALETTE.gold);
    roundRect(ctx, x + 2, 128, (w - 4) * oilFrac, 12, 6);
    ctx.fillStyle = lowOil ? PALETTE.danger : barGrad;
    ctx.fill();
  }

  // Counted run: steps, shards, flares, score in a 2×2 grid of stat cards.
  const taken = shardsTaken(floor);
  const cards = [
    ['👣 STEPS', String(floor.steps)],
    ['◆ SHARDS', `${taken} / ${floor.shards.length}`],
    ['✦ FLARES', String(floor.flares)],
    ['★ SCORE', String(run.score)],
  ];
  cards.forEach(([label, value], i) => {
    const cx = x + (i % 2) * (w / 2 + 6);
    const cy = 158 + Math.floor(i / 2) * 66;
    const cw = w / 2 - 6;
    roundRect(ctx, cx, cy, cw, 58, 10);
    ctx.fillStyle = PALETTE.panel;
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, label, cx + 14, cy + 17, 14, PALETTE.mist, 'left', 800);
    text(ctx, value, cx + 14, cy + 41, 26, PALETTE.parchment, 'left', 900);
  });

  drawMinimap(ctx, run, x, 306, w, 252, now);

  const target = compassTarget(run);
  const goalLine = floor.gateOpen
    ? '→ EXIT OPEN — follow the beacon!'
    : `→ ${floor.shards.length - taken} more shard${floor.shards.length - taken === 1 ? '' : 's'} to open the EXIT`;
  text(ctx, goalLine, x, 584, 17, floor.gateOpen ? PALETTE.exit : PALETTE.gold, 'left', 800);
  if (target) {
    const dist = Math.round(
      Math.hypot(target.x + 0.5 - floor.player.x, target.y + 0.5 - floor.player.y),
    );
    text(ctx, `Compass: ${target.kind === 'exit' ? 'exit gate' : 'nearest shard'} · ${dist} cells`, x, 608, 15, PALETTE.mist);
  }

  text(ctx, 'WASD / arrows move · Shift sprint (burns oil)', x, 648, 14.5, PALETTE.mist);
  text(ctx, 'Space flare · C / click chalk · P pause · M mute', x, 670, 14.5, PALETTE.mist);
  text(ctx, ui.muted ? '🔇 muted (M)' : '🔊 sound on (M)', x, 694, 14.5, PALETTE.mist);
  text(ctx, `Run ${formatClock(run.totalTime)} · ${run.totalSteps} steps`, x + w, 694, 14.5, PALETTE.mist, 'right');
}

// The map fills as you go: only lantern-seen cells are inked; the rest is
// blank parchment-dark. Player, shards, chalk and the exit ride on top.
function drawMinimap(ctx, run, x, y, w, h, now) {
  const floor = run.floor;
  const { maze } = floor;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = '#0d1526';
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, '🗺 MAP — fills as you go', x + 14, y + 20, 15, PALETTE.parchment, 'left', 800);
  const exploredPct = Math.round((floor.explored.size / (maze.cols * maze.rows)) * 100);
  text(ctx, `${exploredPct}% charted`, x + w - 14, y + 20, 15, PALETTE.gold, 'right', 800);

  const mapY = y + 36;
  const mapH = h - 48;
  const cell = Math.min((w - 20) / maze.cols, mapH / maze.rows);
  const mapW = cell * maze.cols;
  const ox = x + (w - mapW) / 2;
  const oy = mapY + (mapH - cell * maze.rows) / 2;

  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      if (!floor.explored.has(cellIndex(maze, cx, cy))) continue;
      ctx.fillStyle = isWall(maze, cx, cy) ? '#3d5a78' : '#22365a';
      ctx.fillRect(ox + cx * cell, oy + cy * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  ctx.strokeStyle = 'rgba(159,180,216,0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(ox, oy, mapW, cell * maze.rows);

  // Chalk crosses, shard diamonds, exit square, keeper dot with a pulse.
  ctx.strokeStyle = PALETTE.parchment;
  ctx.lineWidth = 1.6;
  for (const key of floor.chalk) {
    const cx = ox + ((key % maze.cols) + 0.5) * cell;
    const cy = oy + (Math.floor(key / maze.cols) + 0.5) * cell;
    ctx.beginPath();
    ctx.moveTo(cx - 3, cy - 3);
    ctx.lineTo(cx + 3, cy + 3);
    ctx.moveTo(cx + 3, cy - 3);
    ctx.lineTo(cx - 3, cy + 3);
    ctx.stroke();
  }
  for (const shard of floor.shards) {
    if (shard.taken || !floor.explored.has(cellIndex(maze, shard.x, shard.y))) continue;
    const cx = ox + (shard.x + 0.5) * cell;
    const cy = oy + (shard.y + 0.5) * cell;
    ctx.fillStyle = PALETTE.ember;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx + 4, cy);
    ctx.lineTo(cx, cy + 5);
    ctx.lineTo(cx - 4, cy);
    ctx.closePath();
    ctx.fill();
  }
  const exitSeen = floor.explored.has(cellIndex(maze, floor.exit.x, floor.exit.y));
  if (exitSeen || floor.gateOpen) {
    const ex = ox + floor.exit.x * cell;
    const ey = oy + floor.exit.y * cell;
    ctx.fillStyle = floor.gateOpen ? PALETTE.exit : PALETTE.gold;
    ctx.fillRect(ex - 1, ey - 1, cell + 2, cell + 2);
    text(ctx, 'EXIT', ex + cell / 2, Math.max(oy + 8, ey - 9), 12,
      floor.gateOpen ? PALETTE.exit : PALETTE.gold, 'center', 900);
  }
  const px = ox + floor.player.x * cell;
  const py = oy + floor.player.y * cell;
  const pulse = 6 + Math.sin(now * 5) * 2;
  ctx.strokeStyle = 'rgba(255,185,53,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.arc(px, py, 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawMessage(ctx, run) {
  if (!run.message || run.totalTime > run.messageUntil) return;
  ctx.font = '700 21px "Segoe UI", system-ui, sans-serif';
  const width = Math.min(PANEL_X - 48, ctx.measureText(run.message).width + 44);
  roundRect(ctx, (PANEL_X - width) / 2, VIEW_H - 64, width, 44, 12);
  ctx.fillStyle = 'rgba(10,15,30,0.88)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, run.message, PANEL_X / 2, VIEW_H - 41, 21, PALETTE.parchment, 'center', 700);
}

function dimScreen(ctx, alpha = 0.72) {
  ctx.fillStyle = `rgba(5,8,18,${alpha})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawTitle(ctx, run, ui, now) {
  dimScreen(ctx, 0.86);
  const cx = VIEW_W / 2;
  text(ctx, '🏮', cx, 96, 54, PALETTE.gold, 'center');
  text(ctx, 'EMBERVAULT', cx, 162, 84, PALETTE.gold, 'center', 900);
  text(ctx, 'Maze of the Last Lantern', cx, 216, 32, PALETTE.parchment, 'center', 700);
  const lines = [
    'Five floors of drowned stone. Your lantern oil is the clock,',
    'your steps are counted, and the map only fills where light has been.',
    'Gather every ember shard to unchain the EXIT gate —',
    'and do not let the wraiths drink your light.',
  ];
  lines.forEach((line, i) => text(ctx, line, cx, 268 + i * 30, 21, PALETTE.mist, 'center', 600));
  text(ctx, 'WASD / arrows move · Shift sprint · Space flare · C chalk · P pause · M mute',
    cx, 404, 18, PALETTE.parchment, 'center', 700);
  text(ctx, 'Choose your descent:', cx, 442, 18, PALETTE.mist, 'center', 700);
  for (const button of titleButtons()) {
    const isDiff = button.id.startsWith('diff-');
    const active = isDiff
      ? run.difficultyKey === button.id.slice(5)
      : button.id === 'start';
    drawButton(ctx, button, active, ui.hoverId);
  }
  const diff = DIFFICULTIES[run.difficultyKey];
  text(ctx, `${diff.label}: ${diff.hint}`, cx, 640, 17, PALETTE.gold, 'center', 700);
  if (ui.best > 0) text(ctx, `Best score: ${ui.best}`, cx, 672, 16, PALETTE.mist, 'center', 600);
  void now;
}

function drawFloorClear(ctx, run, ui) {
  dimScreen(ctx, 0.82);
  const cx = VIEW_W / 2;
  text(ctx, '⛩', cx, 170, 60, PALETTE.exit, 'center');
  text(ctx, `FLOOR ${run.floorIndex + 1} CLEARED`, cx, 240, 56, PALETTE.exit, 'center', 900);
  text(ctx, `${run.floor.spec.name} is behind you. The stair goes down…`, cx, 292, 23, PALETTE.parchment, 'center', 600);
  const stats = [
    `Oil left ${formatClock(run.floor.oil)}`,
    `Steps ${run.floor.steps}`,
    `Score ${run.score}`,
  ];
  stats.forEach((line, i) => text(ctx, line, cx, 348 + i * 36, 24, PALETTE.mist, 'center', 700));
  const next = FLOORS[run.floorIndex + 1];
  text(ctx, `Next: Floor ${run.floorIndex + 2} — ${next.name} · ${next.wraiths} wraiths · ${next.shards} shards`,
    cx, 478, 20, PALETTE.gold, 'center', 700);
  drawButton(ctx, { id: 'descend', x: 466, y: 520, w: 300, h: 60, label: 'DESCEND ↓' }, true, ui.hoverId);
  text(ctx, 'or press Enter', cx, 606, 16, PALETTE.mist, 'center', 600);
}

function drawEnd(ctx, run, ui, won) {
  dimScreen(ctx, 0.7);
  const cx = VIEW_W / 2;
  text(ctx, won ? '🏆' : '🕯', cx, 130, 62, PALETTE.gold, 'center');
  text(ctx, won ? 'THE VAULT IS YOURS' : 'THE LANTERN DIES', cx, 202, 58,
    won ? PALETTE.gold : PALETTE.danger, 'center', 900);
  text(ctx, won
    ? 'Five floors down, every gate opened, the ember heart claimed.'
    : `The oil ran out on Floor ${run.floorIndex + 1} — ${run.floor.spec.name}.`,
  cx, 252, 23, PALETTE.parchment, 'center', 600);
  const rows = [
    ['Floors cleared', `${run.floorsCleared} / ${FLOORS.length}`],
    ['Total time', formatClock(run.totalTime)],
    ['Total steps', String(run.totalSteps)],
    ['Final score', String(run.score)],
  ];
  rows.forEach(([label, value], i) => {
    text(ctx, label, cx - 170, 318 + i * 42, 23, PALETTE.mist, 'left', 600);
    text(ctx, value, cx + 170, 318 + i * 42, 26, PALETTE.parchment, 'right', 900);
  });
  if (ui.best > 0) {
    text(ctx, run.score >= ui.best ? '★ New best score!' : `Best score: ${ui.best}`,
      cx, 492, 19, PALETTE.gold, 'center', 700);
  }
  for (const button of endButtons()) {
    drawButton(ctx, button, button.id === 'again', ui.hoverId);
  }
}

function drawPaused(ctx, ui) {
  dimScreen(ctx, 0.6);
  const cx = VIEW_W / 2;
  text(ctx, '⏸ PAUSED', cx, 300, 56, PALETTE.parchment, 'center', 900);
  text(ctx, 'Press P or click to keep delving', cx, 356, 22, PALETTE.mist, 'center', 600);
  drawButton(ctx, { id: 'resume', x: 490, y: 400, w: 300, h: 58, label: 'RESUME' }, true, ui.hoverId);
}

// One entry point main.js calls every animation frame.
export function drawGame(ctx, run, ui, now) {
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (run.floor) {
    drawMazeViewport(ctx, run, now);
    drawPanel(ctx, run, ui, now);
    if (run.phase === 'playing') drawMessage(ctx, run);
  }
  if (run.phase === 'title') drawTitle(ctx, run, ui, now);
  else if (run.phase === 'floorclear') drawFloorClear(ctx, run, ui);
  else if (run.phase === 'won') drawEnd(ctx, run, ui, true);
  else if (run.phase === 'lost') drawEnd(ctx, run, ui, false);
  else if (ui.paused && run.phase === 'playing') drawPaused(ctx, ui);
}
