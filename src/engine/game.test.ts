import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { aiAction, newMemo } from './ai';
import {
  applyAction, createGame, findSets, isValidSet, reinforcementsFor, risingValue, setValue, territoryCount,
  type AiLevel, type Card, type GameState, type PlayerConfig,
} from './game';
import { MAP, TERRITORY_COUNT, WELT_FEHLER } from './map';
import { winProbability } from './odds';
import { createRng } from './rng';

// Die leichte KI würfelt mit Math.random – festgelegt, damit jeder Lauf gleich ist
beforeEach(() => {
  vi.spyOn(Math, 'random').mockImplementation(createRng(42));
});
afterEach(() => {
  vi.restoreAllMocks();
});

const ai = (level: AiLevel, name: string = level): PlayerConfig => ({ name, kind: 'ai', level });

/** Eine ganze Partie nur mit Computergegnern */
function playOut(g: GameState, maxSteps = 20000): GameState {
  const memo = newMemo();
  for (let i = 0; i < maxSteps && g.phase.kind !== 'ended'; i++) g = applyAction(g, aiAction(g, memo));
  return g;
}

describe('Karte', () => {
  test('ist gültig und vollständig verbunden, Nachbarn gelten in beide Richtungen', () => {
    expect(WELT_FEHLER).toEqual([]);
    expect(TERRITORY_COUNT).toBeGreaterThan(0);
    // Jedes Gebiet gehört zu genau einem Kontinent
    expect(MAP.continents.flatMap((k) => k.territories).sort((a, b) => a - b)).toEqual(MAP.territories.map((t) => t.id));
    expect(MAP.figures.length).toBeGreaterThanOrEqual(6);
    const seen = new Set([0]);
    const queue = [0];
    while (queue.length) for (const n of MAP.territories[queue.shift()!].neighbors) if (!seen.has(n)) (seen.add(n), queue.push(n));
    expect(seen.size).toBe(TERRITORY_COUNT);
    for (const t of MAP.territories) for (const n of t.neighbors) expect(MAP.territories[n].neighbors).toContain(t.id);
  });

  test('Kreise liegen im Bild ihrer Gruppe', () => {
    for (const t of MAP.territories) {
      const im = MAP.images[MAP.continents[t.continent].image];
      expect(t.center.x).toBeGreaterThanOrEqual(im.x);
      expect(t.center.x).toBeLessThanOrEqual(im.x + im.width);
      expect(t.center.y).toBeGreaterThanOrEqual(im.y);
      expect(t.center.y).toBeLessThanOrEqual(im.y + im.height);
    }
  });

  test('Kartensymbole kommen aus der Welt', () => {
    const g = createGame([ai('easy'), ai('easy')], 4);
    for (const c of g.deck) if (c.territory !== null) expect(c.symbol).toBe(MAP.territories[c.territory].symbol);
    expect(g.deck.filter((c) => c.symbol === 'joker').length).toBe(2);
  });

  test('Figuren: gewählte bleiben, die übrigen bekommen freie', () => {
    const g = createGame([{ ...ai('easy'), figure: 2 }, ai('easy'), { ...ai('easy'), figure: 2 }, ai('easy')], 5);
    expect(g.players[0].figure).toBe(2);
    const figs = g.players.map((p) => p.figure);
    expect(new Set(figs).size).toBe(4);
  });
});

describe('Spielbeginn', () => {
  test('Gebiete werden gleichmäßig verteilt, Startarmeen stimmen', () => {
    const g = createGame([ai('easy'), ai('easy'), ai('easy')], 1);
    const counts = [0, 1, 2].map((p) => territoryCount(g, p));
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    expect(g.phase.kind).toBe('setup');
    if (g.phase.kind !== 'setup') return;
    for (let p = 0; p < 3; p++) expect(g.phase.remaining[p] + territoryCount(g, p)).toBe(35);
  });

  test('zufällige Aufstellung startet direkt mit dem ersten Zug', () => {
    const g = createGame([ai('easy'), ai('easy')], 2, { setup: 'random' });
    expect(g.phase.kind).toBe('reinforce');
    const total = g.armies.reduce((s, a) => s + a, 0);
    expect(total).toBe(80);
  });

  test('Aufstellung reihum in Dreierschritten', () => {
    let g = createGame([ai('easy'), ai('easy')], 3);
    const first = g.current;
    const t = g.owner.indexOf(first);
    g = applyAction(g, { type: 'place', territory: t, count: 2 });
    expect(g.current).toBe(first);
    g = applyAction(g, { type: 'place', territory: t });
    expect(g.current).not.toBe(first);
    expect(g.armies[t]).toBe(4);
  });
});

describe('Verstärkung', () => {
  test('Gebiete / 3, mindestens 3, plus Kontinente', () => {
    const g = createGame([ai('easy'), ai('easy')], 4, { setup: 'random' });
    // Jeder Kontinent einmal: Spieler 0 besitzt genau ihn, Spieler 1 den Rest
    for (const k of MAP.continents) {
      g.owner = g.owner.map(() => 1);
      for (const t of k.territories) g.owner[t] = 0;
      const base = Math.max(3, Math.floor(k.territories.length / 3));
      expect(reinforcementsFor(g, 0)).toEqual({ base, continents: k.bonus, total: base + k.bonus });
      const rest = TERRITORY_COUNT - k.territories.length;
      expect(reinforcementsFor(g, 1).base).toBe(Math.max(3, Math.floor(rest / 3)));
    }
    // Fehlt ein Gebiet, gibt es keinen Bonus
    g.owner = g.owner.map(() => 1);
    for (const t of MAP.continents[0].territories.slice(1)) g.owner[t] = 0;
    expect(reinforcementsFor(g, 0).continents).toBe(0);
  });

  test('Setzen und Zurücknehmen', () => {
    let g = createGame([ai('easy'), ai('easy')], 5, { setup: 'random' });
    const t = g.owner.indexOf(g.current);
    const before = g.armies[t];
    g = applyAction(g, { type: 'place', territory: t, count: 2 });
    g = applyAction(g, { type: 'unplace', territory: t });
    expect(g.armies[t]).toBe(before + 1);
    expect(() => applyAction(g, { type: 'endReinforce' })).toThrow();
  });
});

describe('Karten', () => {
  const c = (id: number, symbol: Card['symbol'], territory: number | null = id): Card => ({ id, symbol, territory });
  test('gültige Sets', () => {
    expect(isValidSet([c(1, 'infantry'), c(2, 'infantry'), c(3, 'infantry')])).toBe(true);
    expect(isValidSet([c(1, 'infantry'), c(2, 'cavalry'), c(3, 'artillery')])).toBe(true);
    expect(isValidSet([c(1, 'infantry'), c(2, 'infantry'), c(3, 'cavalry')])).toBe(false);
    expect(isValidSet([c(1, 'infantry'), c(2, 'cavalry'), c(3, 'joker', null)])).toBe(true);
  });
  test('fünf Karten enthalten immer ein Set', () => {
    const syms: Card['symbol'][] = ['infantry', 'cavalry', 'artillery'];
    for (let mask = 0; mask < 3 ** 5; mask++) {
      const hand = Array.from({ length: 5 }, (_, i) => c(i, syms[Math.floor(mask / 3 ** i) % 3]));
      expect(findSets(hand).length).toBeGreaterThan(0);
    }
  });
  test('Werte steigen, feste Werte nach Symbol', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(risingValue)).toEqual([4, 6, 8, 10, 12, 15, 20, 25]);
    const g = createGame([ai('easy'), ai('easy')], 6, { cardValues: 'fixed' });
    expect(setValue(g, [c(1, 'artillery'), c(2, 'artillery'), c(3, 'joker', null)])).toBe(8);
    expect(setValue(g, [c(1, 'infantry'), c(2, 'cavalry'), c(3, 'joker', null)])).toBe(10);
    expect(setValue(g, [c(1, 'infantry'), c(2, 'infantry'), c(3, 'infantry')])).toBe(4);
  });
});

describe('Kampf', () => {
  test('Gewinnchancen', () => {
    expect(winProbability(1, 1)).toBeCloseTo(15 / 36, 5);
    expect(winProbability(10, 1)).toBeGreaterThan(0.99);
    expect(winProbability(5, 5)).toBeGreaterThan(0.4);
    expect(winProbability(5, 5)).toBeLessThan(0.6);
  });

  test('Eroberung: nachrücken, Karte am Zugende', () => {
    let g = createGame([ai('easy'), ai('easy')], 7, { setup: 'random' });
    const p = g.current;
    // Ein eigenes Gebiet mit gegnerischem Nachbarn stark machen
    const from = MAP.territories.find((t) => g.owner[t.id] === p && t.neighbors.some((n) => g.owner[n] !== p))!.id;
    const to = MAP.territories[from].neighbors.find((n) => g.owner[n] !== p)!;
    g.armies[from] = 60;
    g.armies[to] = 1;
    if (g.phase.kind === 'reinforce') g.phase.armies = 0;
    g = applyAction(g, { type: 'endReinforce' });
    g = applyAction(g, { type: 'blitz', from, to });
    expect(g.owner[to]).toBe(p);
    expect(g.phase.kind).toBe('occupy');
    if (g.phase.kind !== 'occupy') return;
    const max = g.phase.max;
    g = applyAction(g, { type: 'occupy', count: 999 });
    expect(g.armies[to]).toBe(max);
    expect(g.armies[from]).toBe(1);
    g = applyAction(g, { type: 'endAttack' });
    g = applyAction(g, { type: 'endTurn' });
    expect(g.players[p].cards.length).toBe(1);
    expect(g.current).not.toBe(p);
  });

  test('Verlegen nur über eigene Gebiete', () => {
    let g = createGame([ai('easy'), ai('easy')], 8, { setup: 'random' });
    if (g.phase.kind === 'reinforce') g.phase.armies = 0;
    g = applyAction(g, { type: 'endReinforce' });
    g = applyAction(g, { type: 'endAttack' });
    const p = g.current;
    const enemy = g.owner.findIndex((o) => o !== p);
    const own = g.owner.indexOf(p);
    g.armies[own] = 5;
    expect(() => applyAction(g, { type: 'fortify', from: own, to: enemy, count: 1 })).toThrow();
  });
});

describe('Computergegner', () => {
  test('Partien laufen bis zum Ende – alle Stufen, 2 bis 6 Spieler', () => {
    const levels: AiLevel[] = ['easy', 'medium', 'hard'];
    for (let n = 2; n <= 6; n++) {
      for (let seed = 0; seed < 3; seed++) {
        const g = playOut(createGame(Array.from({ length: n }, (_, i) => ai(levels[(i + seed) % 3], `KI ${i}`)), 100 * n + seed));
        expect(g.phase.kind).toBe('ended');
        expect(g.armies.every((a) => a >= 1)).toBe(true);
      }
    }
  });

  test('Schwer schlägt Leicht und Mittel meistens', () => {
    const wins = { easy: 0, medium: 0, hard: 0 };
    let turns = 0;
    const games = 90;
    for (let seed = 0; seed < games; seed++) {
      const order: AiLevel[] = (['easy', 'medium', 'hard'] as AiLevel[]).sort(() => 0.5 - ((seed * 7919) % 13) / 13);
      const g = playOut(createGame(order.map((l) => ai(l)), 5000 + seed));
      if (g.phase.kind === 'ended') wins[g.players[g.phase.winner].level]++;
      turns += g.turn;
    }
    console.log('Siege', wins, 'Ø Runden', (turns / games).toFixed(1));
    expect(wins.hard).toBeGreaterThan(wins.easy);
    expect(wins.hard).toBeGreaterThan(wins.medium);
  });
});

describe('Abwechselnde Länderwahl', () => {
  test.each([2, 3, 4, 5, 6])('mit %i Spielern, danach Dreiergruppen und Rest', n => {
    let g = createGame(Array.from({ length: n }, () => ai('easy')), 42, { setup: 'draft' });
    const memo = newMemo();
    expect(g.owner.every(o => o === -1)).toBe(true);
    for (let i = 0; i < TERRITORY_COUNT; i++) {
      expect(g.current).toBe((g.starter + i) % n);
      const action = aiAction(g, memo);
      expect(action.type).toBe('claim');
      g = applyAction(g, action);
      expect(() => applyAction(g, action)).toThrow();
    }
    expect(g.armies.every(a => a === 1)).toBe(true);
    expect(g.phase.kind).toBe('setup');
    while (g.phase.kind === 'setup') {
      const p = g.current;
      const batch = Math.min(3, g.phase.remaining[p]);
      expect(g.phase.batchLeft).toBe(batch);
      const territory = g.owner.indexOf(p);
      const before = g.armies[territory];
      g = applyAction(g, { type: 'place', territory, count: 99 });
      expect(g.armies[territory]).toBe(before + batch);
    }
    expect(g.phase.kind).toBe('reinforce');
    expect(g.current).toBe(g.starter);
  });
});
