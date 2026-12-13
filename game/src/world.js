// world.js — the run itself: floors, the lantern keeper, wraiths, shards,
// oil, steps and score. Pure logic with no DOM, so Node can simulate a whole
// descent headlessly and prove every floor is finishable.

import {
  generateMaze,
  distanceField,
  findPath,
  farthestCell,
  openCells,
  openNeighbours,
  isWall,
  cellIndex,
  makeRng,
} from './maze.js';

// Five floors down. Each is bigger, darker and hungrier than the last; the
// oil budget assumes you explore a little and sprint only when it matters.
export const FLOORS = [
  { name: 'The Threshold', cols: 21, rows: 15, oil: 72, wraiths: 1, shards: 3, braid: 0.16 },
  { name: 'Salt Galleries', cols: 25, rows: 17, oil: 84, wraiths: 2, shards: 3, braid: 0.13 },
  { name: 'The Drowned Stair', cols: 29, rows: 19, oil: 96, wraiths: 3, shards: 3, braid: 0.11 },
  { name: 'Emberworks', cols: 33, rows: 21, oil: 110, wraiths: 4, shards: 4, braid: 0.09 },
  { name: 'The Sunken Vault', cols: 37, rows: 23, oil: 128, wraiths: 5, shards: 4, braid: 0.07 },
];

export const DIFFICULTIES = {
  keeper: { label: 'Keeper', oilScale: 1.25, wraithSpeed: 1.55, hint: 'more oil, slower wraiths' },
  delve: { label: 'Delve', oilScale: 1.0, wraithSpeed: 1.9, hint: 'the intended descent' },
  abyss: { label: 'Abyss', oilScale: 0.8, wraithSpeed: 2.25, hint: 'thin oil, fast wraiths' },
};

const PLAYER_RADIUS = 0.3;
const WALK_SPEED = 4.6; // cells per second
const SPRINT_SPEED = 6.8;
const SPRINT_OIL_DRAIN = 1.9; // extra seconds of oil per second sprinting
const WRAITH_TOUCH_OIL = 8; // seconds of oil a wraith's touch burns away
const SHARD_OIL_BONUS = 6; // each ember shard feeds the lantern a little
const FLARE_SECONDS = 2.6;

export function createRun(seed, difficultyKey = 'delve') {
  const difficulty = DIFFICULTIES[difficultyKey] ?? DIFFICULTIES.delve;
  return {
    seed,
    difficultyKey,
    difficulty,
    floorIndex: 0,
    phase: 'title', // title | playing | floorclear | won | lost
    score: 0,
    totalSteps: 0,
    totalTime: 0,
    floorsCleared: 0,
    message: '',
    messageUntil: 0,
    floor: null,
  };
}

// Build one floor: maze, exit at the far end, shards in distant dead ends,
// wraiths spawned away from the door, everything the HUD needs to count.
export function startFloor(run, floorIndex) {
  const spec = FLOORS[floorIndex];
  const rng = makeRng(run.seed * 7919 + floorIndex * 104729 + 13);
  const maze = generateMaze(spec.cols, spec.rows, run.seed + floorIndex * 31337, spec.braid);
  const start = [1, 1];
  const dist = distanceField(maze, start[0], start[1]);
  const exit = farthestCell(maze, dist) ?? [spec.cols - 2, spec.rows - 2];

  // Shards: prefer far dead ends, spread apart, never on start or exit.
  const deadEnds = openCells(maze)
    .filter(([x, y]) => openNeighbours(maze, x, y) === 1)
    .filter(([x, y]) => !(x === start[0] && y === start[1]) && !(x === exit[0] && y === exit[1]))
    .sort((a, b) => dist[cellIndex(maze, b[0], b[1])] - dist[cellIndex(maze, a[0], a[1])]);
  const shards = [];
  for (const cell of deadEnds) {
    if (shards.length >= spec.shards) break;
    const spread = shards.every(
      (placed) => Math.abs(placed.x - cell[0]) + Math.abs(placed.y - cell[1]) >= 8,
    );
    if (spread && dist[cellIndex(maze, cell[0], cell[1])] >= 10) {
      shards.push({ x: cell[0], y: cell[1], taken: false, phase: rng() * Math.PI * 2 });
    }
  }
  // Fallback if dead ends ran dry: farthest open cells, still spread out.
  if (shards.length < spec.shards) {
    const far = openCells(maze)
      .filter(([x, y]) => dist[cellIndex(maze, x, y)] >= 12)
      .filter(([x, y]) => !(x === exit[0] && y === exit[1]))
      .sort((a, b) => dist[cellIndex(maze, b[0], b[1])] - dist[cellIndex(maze, a[0], a[1])]);
    for (const cell of far) {
      if (shards.length >= spec.shards) break;
      if (shards.some((s) => s.x === cell[0] && s.y === cell[1])) continue;
      if (shards.every((s) => Math.abs(s.x - cell[0]) + Math.abs(s.y - cell[1]) >= 8)) {
        shards.push({ x: cell[0], y: cell[1], taken: false, phase: rng() * Math.PI * 2 });
      }
    }
  }

  // Wraiths start far from the door so the first seconds are safe.
  const wraiths = [];
  const spawnPool = openCells(maze)
    .filter(([x, y]) => dist[cellIndex(maze, x, y)] >= 14)
    .filter(([x, y]) => !(x === exit[0] && y === exit[1]));
  for (let i = 0; i < spec.wraiths && spawnPool.length > 0; i++) {
    const pick = spawnPool.splice(Math.floor(rng() * spawnPool.length), 1)[0];
    wraiths.push({
      x: pick[0] + 0.5,
      y: pick[1] + 0.5,
      path: [],
      repathIn: rng() * 0.5,
      phase: rng() * Math.PI * 2,
      stun: 0,
    });
  }

  const oil = Math.round(spec.oil * run.difficulty.oilScale);
  run.floorIndex = floorIndex;
  run.floor = {
    spec,
    maze,
    start,
    exit: { x: exit[0], y: exit[1] },
    shards,
    wraiths,
    player: {
      x: start[0] + 0.5,
      y: start[1] + 0.5,
      cellX: start[0],
      cellY: start[1],
      facing: 0,
      invulnerable: 0,
      moving: false,
      sprinting: false,
    },
    oil,
    oilMax: oil,
    steps: 0,
    time: 0,
    flares: 2 + floorIndex,
    flareUntil: 0,
    chalk: new Set(),
    explored: new Set(),
    gateOpen: false,
    shake: 0,
    hurtFlash: 0,
    events: [],
  };
  revealAround(run.floor, run.floor.player.x, run.floor.player.y, lanternRadius(run.floor));
  run.phase = 'playing';
  run.message = `Floor ${floorIndex + 1} — ${spec.name}. Find ${shards.length} ember shards.`;
  run.messageUntil = run.totalTime + 4.5;
  return run.floor;
}

export function lanternRadius(floor) {
  const base = 4.6;
  const oilFrac = floor.oilMax > 0 ? floor.oil / floor.oilMax : 0;
  const shrinking = oilFrac < 0.25 ? 0.65 + oilFrac * 1.4 : 1;
  const flare = floor.time < floor.flareUntil ? 1.9 : 1;
  return base * shrinking * flare;
}

// The map fills as you go: every cell the lantern light touches is inked in.
export function revealAround(floor, px, py, radius) {
  const { maze } = floor;
  const r = Math.ceil(radius);
  const cx = Math.floor(px);
  const cy = Math.floor(py);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      const dx = x + 0.5 - px;
      const dy = y + 0.5 - py;
      if (dx * dx + dy * dy <= radius * radius) {
        floor.explored.add(cellIndex(maze, x, y));
      }
    }
  }
}

function collides(maze, x, y) {
  const r = PLAYER_RADIUS;
  const corners = [
    [x - r, y - r],
    [x + r, y - r],
    [x - r, y + r],
    [x + r, y + r],
  ];
  return corners.some(([cx, cy]) => isWall(maze, Math.floor(cx), Math.floor(cy)));
}

// One simulation step. input = { dx, dy, sprint } with dx/dy in -1..1.
// Returns the events that fired this step (for sound and screen effects).
export function stepWorld(run, input, dt) {
  const floor = run.floor;
  if (!floor || run.phase !== 'playing') return [];
  const events = [];
  floor.events = events;
  floor.time += dt;
  run.totalTime += dt;
  const player = floor.player;

  // --- movement, axis separated so walls slide instead of stick ---
  const len = Math.hypot(input.dx, input.dy);
  player.moving = len > 0.01;
  player.sprinting = player.moving && input.sprint;
  if (player.moving) {
    const speed = player.sprinting ? SPRINT_SPEED : WALK_SPEED;
    const vx = (input.dx / len) * speed * dt;
    const vy = (input.dy / len) * speed * dt;
    if (!collides(floor.maze, player.x + vx, player.y)) player.x += vx;
    if (!collides(floor.maze, player.x, player.y + vy)) player.y += vy;
    player.facing = Math.atan2(input.dy, input.dx);
  }

  // --- steps are counted in cells entered, the run's honest odometer ---
  const cellX = Math.floor(player.x);
  const cellY = Math.floor(player.y);
  if (cellX !== player.cellX || cellY !== player.cellY) {
    player.cellX = cellX;
    player.cellY = cellY;
    floor.steps += 1;
    run.totalSteps += 1;
    events.push({ type: 'step', cellX, cellY });
  }

  revealAround(floor, player.x, player.y, lanternRadius(floor));

  // --- oil is the clock: it burns down, faster when you sprint ---
  floor.oil -= dt * (player.sprinting ? 1 + SPRINT_OIL_DRAIN : 1);
  if (floor.oil <= 10 && floor.oil + dt > 10) events.push({ type: 'oil-low' });
  if (floor.oil <= 0) {
    floor.oil = 0;
    run.phase = 'lost';
    events.push({ type: 'lost' });
    return events;
  }

  // --- shards feed the gate (and the lantern) ---
  for (const shard of floor.shards) {
    if (shard.taken) continue;
    if (Math.hypot(shard.x + 0.5 - player.x, shard.y + 0.5 - player.y) < 0.62) {
      shard.taken = true;
      floor.oil = Math.min(floor.oilMax, floor.oil + SHARD_OIL_BONUS);
      run.score += 150;
      const left = floor.shards.filter((s) => !s.taken).length;
      events.push({ type: 'shard', left });
      if (left === 0 && !floor.gateOpen) {
        floor.gateOpen = true;
        run.message = 'The exit gate grinds open — follow the beacon!';
        run.messageUntil = run.totalTime + 4.5;
        events.push({ type: 'gate-open' });
      } else {
        run.message = `Ember shard taken — ${left} to go. +${SHARD_OIL_BONUS}s oil.`;
        run.messageUntil = run.totalTime + 3;
      }
    }
  }

  // --- wraiths hunt by corridor, wander when the light is far away ---
  player.invulnerable = Math.max(0, player.invulnerable - dt);
  for (const wraith of floor.wraiths) {
    wraith.phase += dt * 3;
    if (wraith.stun > 0) {
      wraith.stun -= dt;
      continue;
    }
    wraith.repathIn -= dt;
    const wCellX = Math.floor(wraith.x);
    const wCellY = Math.floor(wraith.y);
    const nearPlayer =
      Math.abs(wCellX - cellX) + Math.abs(wCellY - cellY) <= 11 || floor.time < floor.flareUntil;
    if (wraith.repathIn <= 0) {
      wraith.repathIn = 0.45;
      if (nearPlayer) {
        wraith.path = findPath(floor.maze, wCellX, wCellY, cellX, cellY) ?? [];
      } else if (wraith.path.length <= 1) {
        const options = openCells(floor.maze).filter(
          ([x, y]) => Math.abs(x - wCellX) + Math.abs(y - wCellY) <= 6,
        );
        if (options.length > 0) {
          const target = options[Math.floor(Math.random() * options.length)];
          wraith.path = findPath(floor.maze, wCellX, wCellY, target[0], target[1]) ?? [];
        }
      }
    }
    if (wraith.path.length > 1) {
      const [tx, ty] = wraith.path[1];
      const gx = tx + 0.5;
      const gy = ty + 0.5;
      const dx = gx - wraith.x;
      const dy = gy - wraith.y;
      const d = Math.hypot(dx, dy);
      const speed = run.difficulty.wraithSpeed * (nearPlayer ? 1 : 0.55);
      if (d < 0.08) {
        wraith.path.shift();
      } else {
        wraith.x += (dx / d) * Math.min(d, speed * dt);
        wraith.y += (dy / d) * Math.min(d, speed * dt);
      }
    }
    const touch = Math.hypot(wraith.x - player.x, wraith.y - player.y);
    if (touch < 0.58 && player.invulnerable <= 0) {
      player.invulnerable = 1.6;
      wraith.stun = 2.2;
      floor.oil = Math.max(0, floor.oil - WRAITH_TOUCH_OIL);
      floor.shake = 0.45;
      floor.hurtFlash = 0.5;
      run.score = Math.max(0, run.score - 40);
      run.message = `A wraith claws the lantern — ${WRAITH_TOUCH_OIL}s of oil gone!`;
      run.messageUntil = run.totalTime + 3;
      events.push({ type: 'wraith-hit', oilLeft: floor.oil });
      if (floor.oil <= 0) {
        run.phase = 'lost';
        events.push({ type: 'lost' });
        return events;
      }
    }
  }

  floor.shake = Math.max(0, floor.shake - dt);
  floor.hurtFlash = Math.max(0, floor.hurtFlash - dt);

  // --- the way out: only through an opened gate ---
  if (
    floor.gateOpen &&
    cellX === floor.exit.x &&
    cellY === floor.exit.y &&
    Math.hypot(floor.exit.x + 0.5 - player.x, floor.exit.y + 0.5 - player.y) < 0.55
  ) {
    const timeBonus = Math.round(floor.oil) * 4;
    const stepBonus = Math.max(0, 300 - floor.steps);
    run.score += 400 + timeBonus + stepBonus;
    run.floorsCleared += 1;
    events.push({ type: 'floor-clear', timeBonus, stepBonus, floor: run.floorIndex });
    run.phase = run.floorIndex >= FLOORS.length - 1 ? 'won' : 'floorclear';
  }

  return events;
}

// Tools that change the route: chalk marks a junction so you never loop
// blind, a flare throws the light wide and stuns wraiths caught in it.
export function dropChalk(run) {
  const floor = run.floor;
  if (!floor || run.phase !== 'playing') return false;
  const key = cellIndex(floor.maze, floor.player.cellX, floor.player.cellY);
  if (floor.chalk.has(key)) floor.chalk.delete(key);
  else floor.chalk.add(key);
  return true;
}

export function fireFlare(run) {
  const floor = run.floor;
  if (!floor || run.phase !== 'playing' || floor.flares <= 0) return false;
  floor.flares -= 1;
  floor.flareUntil = floor.time + FLARE_SECONDS;
  for (const wraith of floor.wraiths) {
    if (Math.hypot(wraith.x - floor.player.x, wraith.y - floor.player.y) < 6) {
      wraith.stun = Math.max(wraith.stun, 2.8);
    }
  }
  revealAround(floor, floor.player.x, floor.player.y, lanternRadius(floor));
  return true;
}

// What the compass points at: the nearest untaken shard, else the open gate.
export function compassTarget(run) {
  const floor = run.floor;
  if (!floor) return null;
  if (floor.gateOpen) return { x: floor.exit.x, y: floor.exit.y, kind: 'exit' };
  let best = null;
  let bestDist = Infinity;
  for (const shard of floor.shards) {
    if (shard.taken) continue;
    const d = Math.hypot(shard.x + 0.5 - floor.player.x, shard.y + 0.5 - floor.player.y);
    if (d < bestDist) {
      bestDist = d;
      best = { x: shard.x, y: shard.y, kind: 'shard' };
    }
  }
  return best;
}

export function shardsTaken(floor) {
  return floor.shards.filter((s) => s.taken).length;
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
