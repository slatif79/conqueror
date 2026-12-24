import { expect, it } from 'vitest';
import { aiAction, newMemo } from './ai';
import { applyAction, createGame, type GameState, type PlayerConfig } from './game';
import { MAP } from './map';
import { missionDeck, missionProgress, objective } from './missions';
import { viewFor } from './view';

function game(n = 3, seed = 12) {
  const players = Array.from({ length: n }, (_, i): PlayerConfig => ({
    name: String(i), level: 'medium', kind: 'ai',
  }));
  return createGame(players, seed, { goal: 'mission', setup: 'random' });
}

it('verteilt nur aktive Farben und zeigt online nur die eigene Mission bis zum Ende', () => {
  expect(() => game(2)).toThrow();
  for (let count = 3; count <= 6; count++) {
    const g = game(count);
    const cards = g.players.map(p => p.mission);
    const deck = missionDeck(count);
    expect(deck).toHaveLength(8 + count);
    expect(new Set(cards.map(c => JSON.stringify(c))).size).toBe(count);
    for (const card of cards) expect(deck).toContainEqual(card);
    const visible = viewFor(g, 1);
    expect(visible.players.map(p => p.mission).filter(Boolean)).toEqual([cards[1]]);
    g.phase = { kind: 'ended', winner: 1 };
    expect(viewFor(g, 1).players.map(p => p.mission)).toEqual(cards);
  }
});

it('prüft alle Kontinentpaare und verlangt gegebenenfalls einen unabhängigen dritten', () => {
  const g = game();
  for (const card of missionDeck(6)) {
    if (card.kind !== 'continents') continue;
    g.players[0].mission = card;
    g.owner.fill(1);
    const ids = [...card.required];
    if (card.extra) ids.push(MAP.continents.find(k => !ids.includes(k.id))!.id);
    for (const id of ids) {
      expect(missionProgress(g, 0)?.complete).toBe(false);
      for (const t of MAP.continents[id].territories) g.owner[t] = 0;
    }
    expect(missionProgress(g, 0)?.complete).toBe(true);
  }
});

it('setzt die eigene Farbe auf 24 Gebiete um', () => {
  const g = game();
  g.players[0].mission = { kind: 'eliminate', target: 0 };
  expect(objective(g, 0)).toEqual({ kind: 'territories' });
  g.owner.fill(1);
  g.owner.fill(0, 0, 23);
  expect(missionProgress(g, 0)?.complete).toBe(false);
  g.owner[23] = 0;
  expect(missionProgress(g, 0)?.complete).toBe(true);
});

it('belohnt die letzte Garnison sofort und die KI setzt gezielt eine Armee', () => {
  const g = game();
  g.current = 0;
  g.players[0].mission = { kind: 'garrison' };
  g.owner.fill(1);
  g.owner.fill(0, 0, 18);
  g.armies.fill(2);
  g.armies[17] = 1;
  const action = aiAction(g, newMemo());
  expect(action).toEqual({ type: 'place', territory: 17, count: 1 });
  expect(applyAction(g, action).phase).toEqual({ kind: 'ended', winner: 0 });
});

it('erkennt den Sieg eines Dritten, wenn dessen Zielarmee ausgeschaltet wird', () => {
  const g = game();
  g.current = 0;
  g.phase = { kind: 'attack' };
  g.players[0].mission = { kind: 'territories' };
  g.players[2].mission = { kind: 'eliminate', target: 1 };
  const to = MAP.territories[0].neighbors[0];
  g.owner.fill(2);
  g.owner[0] = 0;
  g.owner[to] = 1;
  g.armies[0] = 100;
  g.armies[to] = 1;
  const next = applyAction(g, { type: 'blitz', from: 0, to });
  expect(next.phase).toEqual({ kind: 'ended', winner: 2 });
  expect(next.armies[to]).toBeGreaterThan(0);
});

it('priorisiert bei vergleichbaren Angriffen den Missionsgegner auf jeder Stufe mit fester Planung', () => {
  const g = game();
  g.current = 0;
  g.phase = { kind: 'attack' };
  const [a, b] = MAP.territories[0].neighbors;
  g.owner.fill(1);
  g.owner[0] = 0;
  g.owner[b] = 2;
  g.armies.fill(1);
  g.armies[0] = 20;
  for (const level of ['medium', 'hard'] as const) {
    g.players[0].level = level;
    for (const t of [a, b]) {
      g.players[0].mission = { kind: 'eliminate', target: g.owner[t] };
      const action = aiAction(g, newMemo());
      expect(action.type === 'blitz' && g.owner[action.to]).toBe(g.owner[t]);
    }
  }
});

it.each([3, 4, 5, 6])('spielt eine Missionspartie mit %i Computergegnern bis zum Sieg', n => {
  let g: GameState = game(n, 100 + n);
  const memo = newMemo();
  for (let i = 0; i < 5000 && g.phase.kind !== 'ended'; i++)
    g = applyAction(g, aiAction(g, memo));
  expect(g.phase.kind === 'ended' && missionProgress(g, g.phase.winner)?.complete).toBe(true);
});
