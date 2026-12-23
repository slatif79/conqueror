import { test } from 'vitest';
import { aiAction, newMemo } from './ai';
import { applyAction, createGame, type AiLevel } from './game';

// Messung der KI-Stärke: SIM=600 npx vitest run src/engine/sim.test.ts --silent=false
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
test.skipIf(!env.SIM)('sim', () => {
  const N = Number(env.SIM);
  const wins: Record<string, number> = { easy: 0, medium: 0, hard: 0 };
  for (let seed = 0; seed < N; seed++) {
    const levels: AiLevel[] = ['easy', 'medium', 'hard'];
    const order = [0, 1, 2].map((i) => levels[(i + seed) % 3]);
    let g = createGame(order.map((l) => ({ name: l, kind: 'ai' as const, level: l })), 90000 + seed);
    const memo = newMemo();
    for (let i = 0; i < 20000 && g.phase.kind !== 'ended'; i++) g = applyAction(g, aiAction(g, memo));
    if (g.phase.kind === 'ended') wins[g.players[g.phase.winner].level]++;
  }
  console.log(JSON.stringify(wins));
}, 600000);
