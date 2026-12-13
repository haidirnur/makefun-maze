// shots.js — staged scenes for screenshots, reached with ?shot=<name>.
// Each scene is reached by actually playing the simulation: the keeper
// walks real corridors under the real rules (oil burns, steps count, the
// map fills), so a screenshot is a true render of the game's own code.

import { findPath } from './maze.js';
import { createRun, startFloor, stepWorld, dropChalk, fireFlare } from './world.js';

const DT = 1 / 30;

// Steer the keeper along the shortest corridor path to a cell, stepping the
// world until arrival or the step budget runs out. Returns steps taken.
function walkTo(run, targetX, targetY, maxSteps = 4000) {
  const floor = run.floor;
  let taken = 0;
  while (taken < maxSteps && run.phase === 'playing') {
    const player = floor.player;
    if (Math.floor(player.x) === targetX && Math.floor(player.y) === targetY &&
        Math.hypot(targetX + 0.5 - player.x, targetY + 0.5 - player.y) < 0.3) {
      break;
    }
    const path = findPath(
      floor.maze,
      Math.floor(player.x),
      Math.floor(player.y),
      targetX,
      targetY,
    );
    if (!path || path.length < 2) break;
    const [nextX, nextY] = path[1];
    const dx = nextX + 0.5 - player.x;
    const dy = nextY + 0.5 - player.y;
    stepWorld(run, { dx, dy, sprint: false }, DT);
    taken++;
  }
  return taken;
}

function walkToShard(run, shard) {
  return walkTo(run, shard.x, shard.y);
}

// Cover: deep in floor 3, every shard gathered, the EXIT gate open and its
// beacon lit, map largely charted, oil and steps mid-run.
function stageCover(seed) {
  const run = createRun(seed, 'delve');
  startFloor(run, 2);
  run.score = 1250;
  run.floor.player.invulnerable = 9999; // staging only: keep the walk clean
  for (const shard of [...run.floor.shards]) walkToShard(run, shard);
  // Head for the exit but stop a few corridors short so the gate, its label
  // and the beacon share the frame with the keeper.
  const floor = run.floor;
  const path = findPath(
    floor.maze,
    Math.floor(floor.player.x),
    Math.floor(floor.player.y),
    floor.exit.x,
    floor.exit.y,
  );
  if (path && path.length > 6) {
    const chalkAt = path[path.length - 9];
    walkTo(run, chalkAt[0], chalkAt[1]);
    dropChalk(run);
    const stop = path[path.length - 4];
    walkTo(run, stop[0], stop[1]);
  }
  // A flare thrown at the gate: light wide, wraiths stunned, exit in frame.
  fireFlare(run);
  run.floor.player.invulnerable = 0;
  run.message = 'The exit gate grinds open — follow the beacon!';
  run.messageUntil = run.totalTime + 60;
  return run;
}

// Title over a live floor-1 backdrop with some map already inked.
function stageTitle(seed) {
  const run = createRun(seed, 'delve');
  startFloor(run, 0);
  run.floor.player.invulnerable = 9999;
  const shard = run.floor.shards[0];
  if (shard) walkTo(run, shard.x, shard.y, 900);
  run.floor.player.invulnerable = 0;
  run.phase = 'title';
  return run;
}

// Mid-exploration on floor 2: one shard taken, chalk on a junction, the
// map half-filled, a wraith somewhere in the dark.
function stageExplore(seed) {
  const run = createRun(seed, 'delve');
  startFloor(run, 1);
  run.score = 640;
  run.floor.player.invulnerable = 9999;
  const [first, second] = run.floor.shards;
  if (first) walkToShard(run, first);
  dropChalk(run);
  if (second) {
    const path = findPath(
      run.floor.maze,
      Math.floor(run.floor.player.x),
      Math.floor(run.floor.player.y),
      second.x,
      second.y,
    );
    if (path && path.length > 8) {
      const stop = path[Math.floor(path.length * 0.55)];
      walkTo(run, stop[0], stop[1]);
    }
  }
  run.floor.player.invulnerable = 0;
  run.message = 'Ember shard taken — 2 to go. +6s oil.';
  run.messageUntil = run.totalTime + 60;
  return run;
}

// Floor 1 honestly cleared: shards gathered, gate reached, summary shown.
function stageClear(seed) {
  const run = createRun(seed, 'delve');
  startFloor(run, 0);
  run.floor.player.invulnerable = 9999;
  for (const shard of [...run.floor.shards]) walkToShard(run, shard);
  walkTo(run, run.floor.exit.x, run.floor.exit.y);
  run.floor.player.invulnerable = 0;
  return run;
}

export function stageShot(name, seed) {
  switch (name) {
    case 'cover':
      return stageCover(seed);
    case 'title':
      return stageTitle(seed);
    case 'explore':
      return stageExplore(seed);
    case 'clear':
      return stageClear(seed);
    default:
      return null;
  }
}

export function shotFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('shot');
  if (!name) return null;
  const seed = Number.parseInt(params.get('seed') ?? '7', 10) || 7;
  return { name, seed };
}
