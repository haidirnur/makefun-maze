// main.js — boot, the frame loop, screen flow and button wiring for
// EMBERVAULT. The world simulates in world.js, draws in render.js, hears
// input in input.js and sings through audio.js; this file conducts.

import { createRun, startFloor, stepWorld, dropChalk, fireFlare } from './world.js';
import { drawGame, titleButtons, endButtons, VIEW_W, VIEW_H } from './render.js';
import { createInput } from './input.js';
import * as audio from './audio.js';
import { stageShot, shotFromUrl } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');

const ui = {
  paused: false,
  muted: false,
  hoverId: null,
  best: loadBest(),
};

function loadBest() {
  try {
    return Number.parseInt(window.localStorage.getItem('embervault-best') ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(score) {
  if (score <= ui.best) return;
  ui.best = score;
  try {
    window.localStorage.setItem('embervault-best', String(score));
  } catch {
    // Storage may be unavailable; the run still counts on screen.
  }
}

let run = createRun(freshSeed(), 'delve');
startFloor(run, 0);
run.phase = 'title';
let staged = false;

const shot = shotFromUrl();
if (shot) {
  const stagedRun = stageShot(shot.name, shot.seed);
  if (stagedRun) {
    run = stagedRun;
    staged = true;
  }
}

function freshSeed() {
  return Math.floor(Math.random() * 1_000_000_000) + 1;
}

function announce(message) {
  if (statusLine) statusLine.textContent = message;
}

function beginRun() {
  const difficulty = run.difficultyKey;
  run = createRun(freshSeed(), difficulty);
  startFloor(run, 0);
  ui.paused = false;
  announce('Floor 1. Find the ember shards, then reach the exit gate.');
}

function descend() {
  if (run.phase !== 'floorclear') return;
  startFloor(run, run.floorIndex + 1);
  ui.paused = false;
  announce(`Floor ${run.floorIndex + 1}. ${run.floor.spec.name}.`);
}

function backToTitle() {
  const difficulty = run.difficultyKey;
  run = createRun(freshSeed(), difficulty);
  startFloor(run, 0);
  run.phase = 'title';
  ui.paused = false;
}

function handleEvents(events) {
  for (const event of events) {
    switch (event.type) {
      case 'step':
        audio.playStep(run.floor.player.sprinting);
        break;
      case 'shard':
        audio.playShard();
        announce(run.message);
        break;
      case 'gate-open':
        audio.playGateOpen();
        announce('The exit gate is open. Follow the beacon.');
        break;
      case 'wraith-hit':
        audio.playWraithHit();
        announce(run.message);
        break;
      case 'oil-low':
        audio.playOilLow();
        announce('Oil low — ten seconds of light left.');
        break;
      case 'floor-clear':
        audio.playFloorClear();
        announce(`Floor cleared. Score ${run.score}.`);
        break;
      case 'won':
        audio.playWon();
        saveBest(run.score);
        break;
      case 'lost':
        audio.playLost();
        saveBest(run.score);
        announce('The lantern dies. The vault keeps its ember.');
        break;
      default:
        break;
    }
    if (event.type === 'floor-clear' && run.phase === 'won') {
      audio.playWon();
      saveBest(run.score);
    }
  }
}

function buttonsForPhase() {
  if (run.phase === 'title') return titleButtons();
  if (run.phase === 'won' || run.phase === 'lost') return endButtons();
  if (run.phase === 'floorclear') {
    return [{ id: 'descend', x: 466, y: 520, w: 300, h: 60, label: 'DESCEND ↓' }];
  }
  if (ui.paused) return [{ id: 'resume', x: 490, y: 400, w: 300, h: 58, label: 'RESUME' }];
  return [];
}

function pressButton(id) {
  audio.ensureAudio();
  audio.playUiClick();
  if (id.startsWith('diff-')) {
    // Difficulty is read when the run begins, so just record the choice.
    run.difficultyKey = id.slice(5);
  } else if (id === 'start' || id === 'again') {
    beginRun();
  } else if (id === 'descend') {
    descend();
  } else if (id === 'title') {
    backToTitle();
  } else if (id === 'resume') {
    ui.paused = false;
  }
}

const input = createInput(canvas, {
  onFlare() {
    if (staged) return;
    audio.ensureAudio();
    if (fireFlare(run)) audio.playFlare();
  },
  onChalk() {
    if (staged) return;
    audio.ensureAudio();
    if (dropChalk(run)) audio.playChalk();
  },
  onPause() {
    if (run.phase === 'playing') ui.paused = !ui.paused;
  },
  onMute() {
    audio.ensureAudio();
    ui.muted = audio.toggleMute();
  },
  onRestart() {
    if (run.phase === 'playing' || run.phase === 'lost' || run.phase === 'won') beginRun();
  },
  onConfirm() {
    if (staged) return;
    audio.ensureAudio();
    if (run.phase === 'title') beginRun();
    else if (run.phase === 'floorclear') descend();
    else if (run.phase === 'won' || run.phase === 'lost') beginRun();
  },
  onDifficulty(key) {
    if (run.phase === 'title') run.difficultyKey = key;
  },
  onHover(x, y) {
    const hit = buttonsForPhase().find(
      (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h,
    );
    ui.hoverId = hit ? hit.id : null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  },
  onClick(x, y) {
    if (staged) return;
    audio.ensureAudio();
    const hit = buttonsForPhase().find(
      (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h,
    );
    if (hit) {
      pressButton(hit.id);
      return;
    }
    if (ui.paused && run.phase === 'playing') {
      ui.paused = false;
      return;
    }
    // Clicking the maze drops (or lifts) a chalk mark — mouse play matters.
    if (run.phase === 'playing' && x < 884 && dropChalk(run)) audio.playChalk();
  },
});

let lastTime = performance.now();
function frame(nowMs) {
  const now = nowMs / 1000;
  const dt = Math.min(0.05, Math.max(0, (nowMs - lastTime) / 1000));
  lastTime = nowMs;
  if (!staged && run.phase === 'playing' && !ui.paused && dt > 0) {
    // Two half-steps keep wall sliding smooth at any refresh rate.
    const half = dt / 2;
    handleEvents(stepWorld(run, input, half));
    if (run.phase === 'playing') handleEvents(stepWorld(run, input, half));
  }
  drawGame(ctx, run, ui, staged ? 12.5 : now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
