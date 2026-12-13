// maze.js — seeded maze generation and grid pathfinding for EMBERVAULT.
// A maze is a plain object: { cols, rows, walls } where walls is a Uint8Array
// in row-major order, 1 = solid stone, 0 = open floor. Cell coordinates are
// integers; the centre of cell (x, y) sits at (x + 0.5, y + 0.5) in the
// continuous space the player moves through.

// Small deterministic PRNG (mulberry32) so a seed always builds the same vault.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function isWall(maze, x, y) {
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return true;
  return maze.walls[cellIndex(maze, x, y)] === 1;
}

export function isOpen(maze, x, y) {
  return !isWall(maze, x, y);
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// Recursive-backtracker carve on the odd lattice, then braid a few loops so a
// wrong turn is a detour rather than a dead stop. cols/rows should be odd.
export function generateMaze(cols, rows, seed, braidChance = 0.12) {
  const rng = makeRng(seed);
  const walls = new Uint8Array(cols * rows).fill(1);
  const maze = { cols, rows, walls, seed };
  const stack = [[1, 1]];
  walls[cellIndex(maze, 1, 1)] = 0;
  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx * 2;
      const ny = cy + dy * 2;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && isWall(maze, nx, ny)) {
        options.push([nx, ny, cx + dx, cy + dy]);
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const [nx, ny, wx, wy] = options[Math.floor(rng() * options.length)];
    walls[cellIndex(maze, wx, wy)] = 0;
    walls[cellIndex(maze, nx, ny)] = 0;
    stack.push([nx, ny]);
  }
  // Braiding: knock through some interior walls that join two open cells.
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (!isWall(maze, x, y)) continue;
      const joinsH = isOpen(maze, x - 1, y) && isOpen(maze, x + 1, y);
      const joinsV = isOpen(maze, x, y - 1) && isOpen(maze, x, y + 1);
      if ((joinsH || joinsV) && rng() < braidChance) {
        walls[cellIndex(maze, x, y)] = 0;
      }
    }
  }
  return maze;
}

// Breadth-first distances from a start cell; -1 where unreachable.
export function distanceField(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [[sx, sy]];
  dist[cellIndex(maze, sx, sy)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [cx, cy] = queue[head];
    const d = dist[cellIndex(maze, cx, cy)];
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (isOpen(maze, nx, ny) && dist[cellIndex(maze, nx, ny)] === -1) {
        dist[cellIndex(maze, nx, ny)] = d + 1;
        queue.push([nx, ny]);
      }
    }
  }
  return dist;
}

// Shortest cell path from (sx, sy) to (tx, ty), inclusive, or null.
export function findPath(maze, sx, sy, tx, ty) {
  if (isWall(maze, tx, ty)) return null;
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [[sx, sy]];
  prev[cellIndex(maze, sx, sy)] = -1;
  for (let head = 0; head < queue.length; head++) {
    const [cx, cy] = queue[head];
    if (cx === tx && cy === ty) break;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (isOpen(maze, nx, ny) && prev[cellIndex(maze, nx, ny)] === -2) {
        prev[cellIndex(maze, nx, ny)] = cellIndex(maze, cx, cy);
        queue.push([nx, ny]);
      }
    }
  }
  const target = cellIndex(maze, tx, ty);
  if (prev[target] === -2) return null;
  const path = [];
  for (let at = target; at !== -1; at = prev[at]) {
    path.push([at % maze.cols, Math.floor(at / maze.cols)]);
  }
  path.reverse();
  return path;
}

export function openNeighbours(maze, x, y) {
  let count = 0;
  for (const [dx, dy] of DIRS) if (isOpen(maze, x + dx, y + dy)) count++;
  return count;
}

// Every open cell, as [x, y] pairs.
export function openCells(maze) {
  const cells = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (isOpen(maze, x, y)) cells.push([x, y]);
    }
  }
  return cells;
}

// Pick the cell farthest (by corridor distance) from a start, optionally
// restricted to dead ends. Ties break toward the far corner for drama.
export function farthestCell(maze, dist, deadEndsOnly = false) {
  let best = null;
  let bestScore = -1;
  for (const [x, y] of openCells(maze)) {
    const d = dist[cellIndex(maze, x, y)];
    if (d < 0) continue;
    if (deadEndsOnly && openNeighbours(maze, x, y) !== 1) continue;
    const score = d * 1000 + x + y;
    if (score > bestScore) {
      bestScore = score;
      best = [x, y];
    }
  }
  return best;
}
