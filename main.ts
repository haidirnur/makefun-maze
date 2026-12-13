// main.ts — hands EMBERVAULT in. Copies game/ and screenshots/ from this
// repository into the output directory and writes dossier.json with the
// kit's buildDossier, so the judge reads exactly the files that were
// entered. In the grader the output is /output; locally, point
// MAKEFUN_OUTPUT_DIR at a scratch folder instead:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps for this competition: 160 KiB of source text in the dossier, at most
// 4 screenshots of 256 KiB, and the game tree well inside the platform cap.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryTree(): void {
  if (!existsSync(join(repoRoot, 'game', 'index.html'))) {
    throw new Error('game/index.html is missing — nothing to hand in');
  }
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  const shotsDir = join(repoRoot, 'screenshots');
  if (existsSync(shotsDir)) {
    cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });
  }
}

function writeDossier(): void {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(
    `embervault: game/, screenshots/ and dossier.json (${dossier.length} bytes) written to ${outputDir}`,
  );
}

try {
  copyEntryTree();
  writeDossier();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`embervault: dossier refused (${err.limit}): ${err.message}`);
  } else {
    console.error('embervault: hand-in failed:', err);
  }
  process.exit(1);
}
