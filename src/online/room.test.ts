import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiAction, newMemo } from '../engine/ai';
import { actor, type GameState } from '../engine/game';
import { MAP, MAP_ID } from '../engine/map';
import { createRng } from '../engine/rng';
import { HIDDEN_CARD, viewFor } from '../engine/view';
import { AWAY_TAKEOVER_MS, PAUSED_TTL_MS, RESUME_COUNTDOWN_MS, ROOM_TTL_MS } from './protocol';
import {
  act, aiControls, chooseFigure, configure, connected, createRoom, disconnected, expired, join, missingSeats, nextWake, pause, resume,
  roomInfo, RoomError, start, tick,
} from './room';

// Startspieler, Verteilung und leichte KI hängen an Math.random – festgelegt, damit jeder Lauf gleich ist
const seedRandom = (seed: number) => vi.spyOn(Math, 'random').mockImplementation(createRng(seed));
beforeEach(() => {
  seedRandom(42);
});
afterEach(() => {
  vi.restoreAllMocks();
});

let n = 0;
const tok = () => `t${++n}`;
/** Ein eigenes Gebiet des Spielers, der dran ist */
const ownTerritory = (g: GameState) => g.owner.indexOf(actor(g));

describe('Online-Raum', () => {
  it('Beitreten, Gastgeber, Einstellungen und Start', () => {
    const d = createRoom('ABCDE', 0);
    const a = join(d, ' Anna ', undefined, tok);
    const b = join(d, 'Ben', undefined, tok);
    expect([a.seat, b.seat]).toEqual([0, 1]);
    expect(d.host).toBe(0);
    expect(d.seats[0].name).toBe('Anna');

    expect(() => configure(d, 1, 3, [])).toThrow(RoomError);
    expect(() => configure(d, 0, 7, [])).toThrow('2 bis 6');
    configure(d, 0, 3, [{ kind: 'open', level: 'medium' }, { kind: 'open', level: 'medium' }, { kind: 'ai', level: 'hard' }], {
      options: { setup: 'random', goal: 'quick', cardValues: 'unsinn' },
    });
    expect(d.count).toBe(3);
    expect(d.seats[2]).toMatchObject({ kind: 'ai', level: 'hard', name: 'Gelb' });
    expect(d.options).toEqual({ setup: 'random', goal: 'quick', cardValues: 'rising' });
    expect(() => join(d, 'Cleo', undefined, tok)).toThrow('voll');

    // Wiedereinstieg mit Kennzeichen – auch ohne Namen
    expect(join(d, '', b.token, tok).seat).toBe(1);

    expect(() => start(d, 1, 0)).toThrow(RoomError);
    start(d, 0, 0);
    expect(d.game?.players.map((p) => p.kind)).toEqual(['human', 'human', 'ai']);
    expect(d.game?.options.setup).toBe('random');
    expect(() => join(d, 'Dora', undefined, tok)).toThrow('läuft');
  });

  it('Figuren: jeder Mensch bekommt eine freie, keine doppelt', () => {
    const d = createRoom('ABCDE', 0);
    join(d, 'Anna', undefined, tok);
    join(d, 'Ben', undefined, tok);
    expect([d.seats[0].figure, d.seats[1].figure]).toEqual([0, 1]);
    expect(() => chooseFigure(d, 1, 0)).toThrow('hat schon Anna');
    expect(() => chooseFigure(d, 1, MAP.figures.length)).toThrow('gibt es nicht');
    chooseFigure(d, 1, 3);
    configure(d, 0, 3, [{ kind: 'open', level: 'medium' }, { kind: 'open', level: 'medium' }, { kind: 'ai', level: 'easy' }]);
    start(d, 0, 0);
    const figs = d.game!.players.map((p) => p.figure);
    expect(figs.slice(0, 2)).toEqual([0, 3]);
    expect(new Set(figs).size).toBe(3);
    expect(() => chooseFigure(d, 0, 4)).toThrow('läuft');
  });

  it('nur wer dran ist, darf handeln', () => {
    const d = createRoom('ABCDE', 0);
    join(d, 'Anna', undefined, tok);
    join(d, 'Ben', undefined, tok);
    configure(d, 0, 2, []);
    start(d, 0, 0);
    const g = d.game!;
    const other = actor(g) === 0 ? 1 : 0;
    expect(() => act(d, other, { type: 'place', territory: g.owner.indexOf(other) }, 1)).toThrow('nicht dran');
    expect(() => act(d, actor(g), { type: 'place', territory: g.owner.indexOf(other) }, 1)).toThrow(RoomError);
    act(d, actor(g), { type: 'place', territory: ownTerritory(g) }, 1);
    expect(d.game).not.toBe(g);
  });

  it('KI spielt ihre Plätze, abwesende Menschen übernimmt sie nach 60 s – bis zum Spielende', () => {
    const d = createRoom('ABCDE', 0);
    join(d, 'Anna', undefined, tok);
    join(d, 'Ben', undefined, tok);
    configure(d, 0, 3, [{ kind: 'open', level: 'medium' }, { kind: 'open', level: 'medium' }, { kind: 'ai', level: 'hard' }], {
      options: { setup: 'random', goal: 'quick' },
    });
    start(d, 0, 0);
    // Ben geht – nach 60 s spielt die KI für ihn, Anna spielt selbst (hier mit KI-Zügen)
    disconnected(d, 1, 0);
    expect(nextWake(d)).toBeLessThanOrEqual(AWAY_TAKEOVER_MS);
    const memo = newMemo();
    let now = 0;
    for (let i = 0; i < 20000 && d.game!.phase.kind !== 'ended'; i++) {
      if (actor(d.game!) === 0 && aiControls(d, 1)) act(d, 0, aiAction(d.game!, memo), ++now);
      else {
        now = Math.max(now + 1, nextWake(d));
        tick(d, now);
      }
    }
    expect(aiControls(d, 1)).toBe(true);
    expect(d.game!.phase.kind).toBe('ended');
  });

  it('KI wartet ihre Zeit ab und plant jeden Spielstand nur einmal', () => {
    const starters = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      seedRandom(seed);
      const d = createRoom('ABCDE', 0);
      join(d, 'Anna', undefined, tok);
      configure(d, 0, 2, [{ kind: 'open', level: 'medium' }, { kind: 'ai', level: 'medium' }], { options: { setup: 'random' } });
      start(d, 0, 0);
      starters.add(actor(d.game!));
      // Beginnt Anna, setzt sie alles und beendet ihren Zug, bis die KI dran ist
      while (actor(d.game!) !== 1) {
        const { phase } = d.game!;
        if (phase.kind === 'reinforce' && phase.armies > 0) act(d, 0, { type: 'place', territory: ownTerritory(d.game!), count: phase.armies }, 1);
        else act(d, 0, { type: phase.kind === 'attack' ? 'endAttack' : phase.kind === 'fortify' ? 'endTurn' : 'endReinforce' }, 1);
      }
      const due = d.aiDueAt!;
      expect(due).toBeGreaterThan(1);
      // Verbindungswechsel verschieben den Wecker nicht
      connected(d, 0, 2);
      expect(d.aiDueAt).toBe(due);
      const g = d.game;
      expect(tick(d, due - 1)).toBe(false);
      expect(d.game).toBe(g);
      expect(tick(d, due)).toBe(true);
      expect(d.game!.seq).toBe(g!.seq + 1);
    }
    // Beide Fälle kamen vor: Mensch beginnt, KI beginnt
    expect(starters.size).toBe(2);
  });

  it('Rückkehr beendet die Übernahme; Lobby-Abgang macht den Platz frei', () => {
    const d = createRoom('ABCDE', 0);
    join(d, 'Anna', undefined, tok);
    join(d, 'Ben', undefined, tok);
    disconnected(d, 0, 0);
    expect(d.seats[0].kind).toBe('open');
    expect(d.host).toBe(1);

    const a = join(d, 'Anna', undefined, tok);
    configure(d, 1, 2, []);
    start(d, 1, 0);
    disconnected(d, a.seat, 0);
    tick(d, AWAY_TAKEOVER_MS);
    expect(aiControls(d, a.seat)).toBe(true);
    connected(d, a.seat, AWAY_TAKEOVER_MS + 5);
    expect(aiControls(d, a.seat)).toBe(false);
  });

  it('Sicht im Raum verrät keine fremden Karten, keinen Stapel und keinen Zufall', () => {
    const d = createRoom('ABCDE', 0);
    join(d, 'Anna', undefined, tok);
    configure(d, 0, 2, [{ kind: 'open', level: 'medium' }, { kind: 'ai', level: 'easy' }]);
    start(d, 0, 0);
    const g = d.game!;
    g.players[0].cards = [g.deck[0]];
    g.players[1].cards = [g.deck[1], g.deck[2]];
    const v = JSON.parse(JSON.stringify(viewFor(g, 0))) as GameState;
    expect(v.rng).toBe(0);
    expect(v.players[0].cards).toEqual([g.deck[0]]);
    expect(v.players[1].cards).toEqual([HIDDEN_CARD, HIDDEN_CARD]);
    expect(v.deck.every((c) => c.id === HIDDEN_CARD.id)).toBe(true);
    expect(v.deck.length).toBe(g.deck.length);
    expect(roomInfo(d, () => true, 0).mapId).toBe(MAP_ID);
  });
});

describe('Pause', () => {
  /** Zwei Menschen und eine KI, Spiel läuft */
  const room = (pausesAllowed = true) => {
    const d = createRoom('ABCDE', 0);
    join(d, 'Anna', undefined, tok);
    join(d, 'Ben', undefined, tok);
    configure(d, 0, 3, [{ kind: 'open', level: 'medium' }, { kind: 'open', level: 'medium' }, { kind: 'ai', level: 'easy' }], { pausesAllowed });
    start(d, 0, 0);
    return d;
  };
  const HOUR = 3_600_000;

  it('hält alles an: keine Züge, keine KI, keine Übernahme', () => {
    const d = room();
    pause(d, 1, 10);
    const g = d.game;
    expect(d.aiDueAt).toBeNull();
    const p = actor(g!);
    if (p < 2) expect(() => act(d, p, { type: 'place', territory: g!.owner.indexOf(p) }, 11)).toThrow('pausiert');
    disconnected(d, 1, 20);
    expect(tick(d, 5 * HOUR)).toBe(false);
    expect(d.game).toBe(g);
    expect(d.takeover).toEqual([]);
  });

  it('weiter geht es erst, wenn alle zurück sind, mit Countdown', () => {
    const d = room();
    pause(d, 0, 10);
    disconnected(d, 1, 20);
    expect(() => resume(d, false, HOUR)).toThrow('noch nicht alle');
    connected(d, 1, HOUR);
    expect(d.pause).toMatchObject({ by: 0, resumeAt: null }); // bewusste Pause endet nicht von selbst
    resume(d, false, HOUR);
    expect(nextWake(d)).toBe(HOUR + RESUME_COUNTDOWN_MS);
    tick(d, HOUR + 1000);
    expect(d.pause).toBeTruthy();
    tick(d, HOUR + RESUME_COUNTDOWN_MS);
    expect(d.pause).toBeNull();
  });

  it('ohne Fehlende weiterspielen: die KI übernimmt, bis sie zurück sind', () => {
    const d = room();
    pause(d, 0, 10);
    disconnected(d, 1, 20);
    resume(d, true, 100);
    tick(d, 100 + RESUME_COUNTDOWN_MS);
    expect(d.pause).toBeNull();
    expect(aiControls(d, 1)).toBe(true);
    connected(d, 1, 9000);
    expect(aiControls(d, 1)).toBe(false);
  });

  it('Countdown bricht ab, wenn jemand geht oder erneut pausiert', () => {
    const d = room();
    pause(d, 0, 0);
    resume(d, false, 100);
    disconnected(d, 1, 200);
    expect(d.pause?.resumeAt).toBeNull();
    connected(d, 1, 300);
    resume(d, false, 400);
    pause(d, 1, 500);
    expect(d.pause).toMatchObject({ by: 1, resumeAt: null });
  });

  it('pausiert von selbst, wenn alle weg sind, und läuft weiter, wenn alle zurück sind', () => {
    const d = room();
    disconnected(d, 0, 0);
    expect(d.pause ?? null).toBeNull();
    disconnected(d, 1, 10);
    expect(d.pause).toMatchObject({ by: null });
    const g = d.game;
    tick(d, HOUR);
    expect(d.game).toBe(g);
    connected(d, 0, HOUR);
    expect(d.pause?.resumeAt).toBeNull();
    expect(missingSeats(d)).toEqual([1]);
    connected(d, 1, HOUR + 5);
    expect(d.pause?.resumeAt).toBe(HOUR + 5 + RESUME_COUNTDOWN_MS);
  });

  it('kurzer Aussetzer des letzten Menschen: geht ohne Countdown weiter, vertretene Plätze zählen nicht', () => {
    const d = room();
    disconnected(d, 1, 0);
    tick(d, AWAY_TAKEOVER_MS);
    expect(d.takeover).toEqual([1]);
    disconnected(d, 0, AWAY_TAKEOVER_MS + 100);
    expect(d.pause).toBeTruthy();
    connected(d, 0, AWAY_TAKEOVER_MS + 2000);
    expect(d.pause).toBeNull();
    expect(aiControls(d, 1)).toBe(true);
  });

  it('nicht erlaubt: kein Pausieren, aber automatische Pause bis zum ersten Rückkehrer', () => {
    const d = room(false);
    expect(() => pause(d, 0, 0)).toThrow('nicht erlaubt');
    disconnected(d, 0, 0);
    disconnected(d, 1, 10);
    expect(d.pause).toBeTruthy();
    connected(d, 0, HOUR);
    const t = HOUR + RESUME_COUNTDOWN_MS;
    tick(d, t);
    expect(d.pause).toBeNull();
    expect(aiControls(d, 1)).toBe(false); // für Ben läuft die Minute neu
    tick(d, t + AWAY_TAKEOVER_MS);
    expect(aiControls(d, 1)).toBe(true);
  });

  it('pausierte Räume bleiben länger gespeichert', () => {
    const d = room();
    expect(expired(d, ROOM_TTL_MS)).toBe(true);
    pause(d, 0, 0);
    expect(expired(d, ROOM_TTL_MS)).toBe(false);
    expect(nextWake(d)).toBe(PAUSED_TTL_MS);
    expect(expired(d, PAUSED_TTL_MS)).toBe(true);
  });
});

describe('Würfelwahl der Verteidigung', () => {
  function prepare() {
    const d = createRoom('ABCDE', 0);
    join(d, 'Anna', undefined, tok);
    join(d, 'Ben', undefined, tok);
    configure(d, 0, 2, [], { options: { setup: 'draft' } });
    start(d, 0, 0);
    const g = d.game!;
    expect(g.phase.kind).toBe('draft');
    g.phase = { kind: 'attack' };
    g.current = 0;
    g.owner.fill(1);
    g.owner[0] = 0;
    g.armies.fill(4);
    return { d, from: 0, to: MAP.territories[0].neighbors[0] };
  }
  it('bestätigt die letzte Wahl nach genau 10 Sekunden ohne Neustart der Frist', () => {
    const { d, from, to } = prepare();
    act(d, 0, { type: 'attack', from, to }, 100);
    expect(d.game!.phase).toMatchObject({ kind: 'defend', dice: 2 });
    expect(() => act(d, 0, { type: 'defend' }, 200)).toThrow();
    expect(() => act(d, 1, { type: 'selectDefense', dice: 3 }, 300)).toThrow();
    act(d, 1, { type: 'selectDefense', dice: 1 }, 5000);
    expect(nextWake(d)).toBe(10100);
    expect(tick(d, 10099)).toBe(false);
    expect(tick(d, 10100)).toBe(true);
    expect(d.game!.battle!.defDice).toHaveLength(1);
    expect(actor(d.game!)).toBe(0);
  });
  it('würfelt ohne Eingabe mit zwei Würfeln', () => {
    const { d, from, to } = prepare();
    act(d, 0, { type: 'attack', from, to }, 100);
    tick(d, 10100);
    expect(d.game!.battle!.defDice).toHaveLength(2);
  });
  it('lässt einen Blitzangriff sofort bestätigen', () => {
    const { d, from, to } = prepare();
    act(d, 0, { type: 'blitz', from, to }, 100);
    act(d, 1, { type: 'selectDefense', dice: 1 }, 300);
    act(d, 1, { type: 'defend' }, 400);
    expect(d.game!.battle!.defDice).toHaveLength(1);
    expect(d.aiDueAt).toBeNull();
  });
  it('wartet bei einer Armee nicht', () => {
    const { d, from, to } = prepare();
    d.game!.armies[to] = 1;
    act(d, 0, { type: 'attack', from, to }, 100);
    expect(d.game!.battle!.defDice).toHaveLength(1);
  });
});

it('erlaubt Missionen erst ab drei Plätzen und gibt nur die eigene Karte weiter', () => {
  const d = createRoom('ABCDE', 0);
  join(d, 'Anna', undefined, tok);
  configure(d, 0, 3, [], { options: { goal: 'mission' } });
  expect(d.options.goal).toBe('mission');
  configure(d, 0, 2, []);
  expect(d.options.goal).toBe('domination');
  configure(d, 0, 6, [], { options: { goal: 'mission' } });
  start(d, 0, 0);
  const visible = JSON.parse(JSON.stringify(viewFor(d.game!, 0))) as GameState;
  expect(visible.players[0].mission).toBeDefined();
  for (const other of visible.players.slice(1)) expect(other).not.toHaveProperty('mission');
});
