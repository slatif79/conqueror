// Spielregeln von Conqueror – rein funktional: applyAction(state, action) → neuer Zustand.
import { missionDeck, missionProgress, missionsAvailable, type Mission } from './missions';
import { MAP, TERRITORY_COUNT } from './map';
import { nextRandom, createRng, shuffle } from './rng';

export type PlayerKind = 'human' | 'ai';
export type AiLevel = 'easy' | 'medium' | 'hard';
export type CardSymbol = 'infantry' | 'cavalry' | 'artillery' | 'joker';

export const PLAYER_COLORS = ['#e8433f', '#3d7bf0', '#f2c230', '#3fbf6a', '#a65ee6', '#f08a2e'];
export const COLOR_NAMES = ['Rot', 'Blau', 'Gelb', 'Grün', 'Lila', 'Orange'];

export interface PlayerConfig {
  name: string;
  kind: PlayerKind;
  level: AiLevel;
  /** Spielfigur (Index in MAP.figures); fehlt sie, bekommt der Spieler eine freie */
  figure?: number;
}

export interface Card {
  id: number;
  /** Gebiet auf der Karte (Joker: null) */
  territory: number | null;
  symbol: CardSymbol;
}

export interface Player extends PlayerConfig {
  mission?: Mission;
  figure: number;
  color: string;
  cards: Card[];
  alive: boolean;
  /** Runde, in der der Spieler ausgeschieden ist */
  outInTurn: number | null;
}

export interface Options {
  /** steigend: 4, 6, 8, 10, 12, 15, 20 …  ·  fest: nach Symbolen 4/6/8/10 */
  cardValues: 'rising' | 'fixed';
  goal: 'domination' | 'quick' | 'mission';
  /** Startaufstellung: selbst verteilen oder zufällig */
  setup: 'manual' | 'random' | 'draft';
}

export const DEFAULT_OPTIONS: Options = { cardValues: 'rising', goal: 'domination', setup: 'manual' };

export const DEFENSE_MS = 10_000;
export type Phase =
  | { kind: 'draft' }
  | { kind: 'defend'; from: number; to: number; attackDice: number; blitz: boolean; keep: number; dice: number; deadline: number }
  | { kind: 'setup'; remaining: number[]; batchLeft: number }
  | { kind: 'reinforce'; armies: number; placed: Record<number, number>; returnToAttack: boolean }
  | { kind: 'attack' }
  | { kind: 'occupy'; from: number; to: number; min: number; max: number }
  | { kind: 'fortify' }
  | { kind: 'ended'; winner: number };

export interface Battle {
  id: number;
  attacker: number;
  defender: number;
  from: number;
  to: number;
  /** letzter Wurf */
  attDice: number[];
  defDice: number[];
  /** Verluste insgesamt (bei Blitzangriff über mehrere Würfe) */
  attLoss: number;
  defLoss: number;
  rounds: number;
  conquered: boolean;
}

export interface LogEntry {
  text: string;
  player: number | null;
}

export interface Stats {
  conquered: number;
  lost: number;
  cardsTraded: number;
}

export interface GameState {
  rng: number;
  players: Player[];
  owner: number[];
  armies: number[];
  current: number;
  turn: number;
  phase: Phase;
  deck: Card[];
  discard: Card[];
  tradeCount: number;
  options: Options;
  conqueredThisTurn: boolean;
  /** Wer die Aufstellung begonnen hat – beginnt auch den ersten Zug */
  starter: number;
  log: LogEntry[];
  battle: Battle | null;
  stats: Stats[];
  /** Laufende Nummer für jede Aktion (für Anzeige-Effekte) */
  seq: number;
  /** Zu welcher Karte der Spielstand gehört (zum Prüfen beim Fortsetzen) */
  mapId?: string;
}

export type Action =
  | { type: 'claim'; territory: number }
  | { type: 'selectDefense'; dice: number }
  | { type: 'defend' }
  | { type: 'place'; territory: number; count?: number }
  | { type: 'unplace'; territory: number }
  | { type: 'trade'; cards: number[] }
  | { type: 'endReinforce' }
  | { type: 'attack'; from: number; to: number; dice?: number }
  | { type: 'blitz'; from: number; to: number; keep?: number }
  | { type: 'occupy'; count: number }
  | { type: 'endAttack' }
  | { type: 'fortify'; from: number; to: number; count: number }
  | { type: 'endTurn' };

export class GameError extends Error {}
const fail = (msg: string): never => {
  throw new GameError(msg);
};

export const STARTING_ARMIES: Record<number, number> = { 2: 40, 3: 35, 4: 30, 5: 25, 6: 20 };
export const QUICK_GOAL = Math.ceil(TERRITORY_COUNT * 0.7);
export const SYMBOL_INFO: Record<CardSymbol, { name: string; icon: string }> = {
  infantry: { name: 'Fußvolk', icon: '🛡️' },
  cavalry: { name: 'Reiter', icon: '🐎' },
  artillery: { name: 'Kanone', icon: '💣' },
  joker: { name: 'Joker', icon: '⭐' },
};

// ---------- Hilfsfunktionen ----------

export const territoriesOf = (g: GameState, p: number) => g.owner.flatMap((o, t) => (o === p ? [t] : []));
export const territoryCount = (g: GameState, p: number) => g.owner.reduce((n, o) => n + (o === p ? 1 : 0), 0);
export const armyCount = (g: GameState, p: number) => g.owner.reduce((n, o, t) => n + (o === p ? g.armies[t] : 0), 0);

export function ownedContinents(g: GameState, p: number): number[] {
  return MAP.continents.filter((k) => k.territories.every((t) => g.owner[t] === p)).map((k) => k.id);
}

/** Verstärkung zu Zugbeginn: Gebiete / 3 (mind. 3) plus Kontinentboni */
export function reinforcementsFor(g: GameState, p: number): { base: number; continents: number; total: number } {
  const base = Math.max(3, Math.floor(territoryCount(g, p) / 3));
  const continents = ownedContinents(g, p).reduce((s, k) => s + MAP.continents[k].bonus, 0);
  return { base, continents, total: base + continents };
}

/** Wert des nächsten Kartentauschs (bei steigenden Werten) */
export function risingValue(n: number): number {
  const table = [4, 6, 8, 10, 12, 15];
  return n < table.length ? table[n] : 15 + 5 * (n - table.length + 1);
}

/** Ist das ein gültiges Set? Drei gleiche oder drei verschiedene; ein Joker ersetzt jedes Symbol. */
export function isValidSet(cards: Card[]): boolean {
  if (cards.length !== 3) return false;
  const syms = cards.map((c) => c.symbol).filter((s) => s !== 'joker');
  if (syms.length < 3) return true;
  const distinct = new Set(syms).size;
  return distinct === 1 || distinct === 3;
}

const FIXED_VALUE: Record<string, number> = { infantry: 4, cavalry: 6, artillery: 8, mixed: 10 };

/** Armeen für ein Set (ohne Gebietsbonus) */
export function setValue(g: GameState, cards: Card[]): number {
  if (g.options.cardValues === 'rising') return risingValue(g.tradeCount);
  const syms = cards.map((c) => c.symbol).filter((s) => s !== 'joker');
  // Joker zählen als das Symbol, das den höchsten Wert ergibt
  const valid = Object.keys(FIXED_VALUE).filter((o) =>
    o === 'mixed' ? new Set(syms).size === syms.length : syms.every((s) => s === o));
  return Math.max(...valid.map((o) => FIXED_VALUE[o]));
}

/** Alle gültigen Sets auf der Hand */
export function findSets(cards: Card[]): Card[][] {
  const sets: Card[][] = [];
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++)
      for (let k = j + 1; k < cards.length; k++) {
        const s = [cards[i], cards[j], cards[k]];
        if (isValidSet(s)) sets.push(s);
      }
  return sets;
}

export const mustTrade = (g: GameState) => g.phase.kind === 'reinforce' && g.players[g.current].cards.length >= 5;

/** Über eigene Gebiete erreichbare Ziele für das Verlegen */
export function fortifyTargets(g: GameState, from: number): number[] {
  const p = g.owner[from];
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length) {
    const t = queue.shift()!;
    for (const n of MAP.territories[t].neighbors) {
      if (seen.has(n) || g.owner[n] !== p) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  seen.delete(from);
  return [...seen];
}

export const attackTargets = (g: GameState, from: number) =>
  g.armies[from] < 2 ? [] : MAP.territories[from].neighbors.filter((n) => g.owner[n] !== g.owner[from]);

export const canAttackFrom = (g: GameState, t: number) => g.owner[t] === g.current && attackTargets(g, t).length > 0;

function cloneState(g: GameState): GameState {
  return {
    ...g,
    players: g.players.map((p) => ({ ...p, cards: p.cards.slice() })),
    owner: g.owner.slice(),
    armies: g.armies.slice(),
    deck: g.deck.slice(),
    discard: g.discard.slice(),
    log: g.log.slice(),
    stats: g.stats.map((s) => ({ ...s })),
    phase: g.phase.kind === 'setup' ? { ...g.phase, remaining: g.phase.remaining.slice() }
      : g.phase.kind === 'reinforce' ? { ...g.phase, placed: { ...g.phase.placed } }
      : { ...g.phase },
    seq: g.seq + 1,
  };
}

function roll(g: GameState): number {
  const [x, next] = nextRandom(g.rng);
  g.rng = next;
  return 1 + Math.floor(x * 6);
}

const log = (g: GameState, text: string, player: number | null = g.current) => {
  g.log.push({ text, player });
  if (g.log.length > 300) g.log.splice(0, g.log.length - 300);
};

const tname = (t: number) => MAP.territories[t].name;

// ---------- Spielbeginn ----------

export function createGame(configs: PlayerConfig[], seed: number, options: Partial<Options> = {}): GameState {
  if (configs.length < 2 || configs.length > 6) fail('2 bis 6 Spieler');
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const rng = createRng(seed);
  const n = configs.length;
  // Figuren: gewählte behalten, alle anderen bekommen der Reihe nach eine freie
  const taken = new Set<number>();
  const chosen = configs.map((c) => {
    const f = c.figure;
    if (f === undefined || f < 0 || f >= Math.max(MAP.figures.length, n) || taken.has(f)) return undefined;
    taken.add(f);
    return f;
  });
  const free = Array.from({ length: Math.max(MAP.figures.length, n) }, (_, i) => i).filter((i) => !taken.has(i));
  const players: Player[] = configs.map((c, i) => ({
    ...c, figure: chosen[i] ?? free.shift()!, color: PLAYER_COLORS[i], cards: [], alive: true, outInTurn: null,
  }));

  if (opts.goal === 'mission') {
    if (n < 3 || !missionsAvailable) fail('Geheime Missionen benötigen 3 bis 6 Spieler und sechs Kontinente.');
    const missions = shuffle(missionDeck(n), rng);
    players.forEach((pl, i) => { pl.mission = missions[i]; });
  }

  // Gebiete reihum zufällig verteilen, je eine Armee
  const order = shuffle(MAP.territories.map((t) => t.id), rng);
  const start = Math.floor(rng() * n);
  const owner = new Array<number>(TERRITORY_COUNT).fill(0);
  order.forEach((t, i) => (owner[t] = (start + i) % n));
  const armies = new Array<number>(TERRITORY_COUNT).fill(1);

  // Kartenstapel: jedes Gebiet eine Karte mit dem Symbol aus der Welt-Tabelle, dazu 2 Joker
  const cards: Card[] = MAP.territories.map((t) => ({ id: t.id, territory: t.id, symbol: t.symbol }));
  cards.push({ id: 1000, territory: null, symbol: 'joker' }, { id: 1001, territory: null, symbol: 'joker' });

  const remaining = players.map((_, p) => STARTING_ARMIES[n] - owner.filter((o) => o === p).length);

  const g: GameState = {
    rng: Math.floor(rng() * 0xffffffff),
    players,
    owner,
    armies,
    current: start,
    turn: 1,
    phase: { kind: 'setup', remaining, batchLeft: Math.min(3, remaining[start]) },
    deck: shuffle(cards, rng),
    discard: [],
    tradeCount: 0,
    options: opts,
    conqueredThisTurn: false,
    starter: start,
    log: [],
    battle: null,
    stats: players.map(() => ({ conquered: 0, lost: 0, cardsTraded: 0 })),
    seq: 0,
  };
  if (opts.setup === 'draft') {
    g.owner.fill(-1);
    g.armies.fill(0);
    g.phase = { kind: 'draft' };
    log(g, `${players[start].name} wählt das erste Land.`, null);
    return g;
  }
  log(g, `Die Gebiete sind verteilt. ${players[start].name} beginnt.`, null);

  if (opts.setup === 'random') {
    // Restliche Armeen zufällig auf die eigenen Gebiete
    players.forEach((_, p) => {
      const own = territoriesOf(g, p);
      for (let i = 0; i < remaining[p]; i++) g.armies[own[Math.floor(rng() * own.length)]]++;
    });
    startTurn(g, start);
    if (opts.goal === 'mission') checkWin(g);
  }
  return g;
}

// ---------- Zugablauf ----------

function startTurn(g: GameState, p: number) {
  g.current = p;
  g.conqueredThisTurn = false;
  const r = reinforcementsFor(g, p);
  g.phase = { kind: 'reinforce', armies: r.total, placed: {}, returnToAttack: false };
  log(g, `${g.players[p].name} erhält ${r.total} Armeen${r.continents ? ` (davon ${r.continents} für Kontinente)` : ''}.`);
}

function nextAlive(g: GameState, p: number): number {
  for (let i = 1; i <= g.players.length; i++) {
    const q = (p + i) % g.players.length;
    if (g.players[q].alive) return q;
  }
  return p;
}

function drawCard(g: GameState): Card | null {
  if (g.deck.length === 0) {
    if (g.discard.length === 0) return null;
    // Abgelegte Karten neu mischen
    const shuffled = g.discard.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const [x, next] = nextRandom(g.rng);
      g.rng = next;
      const j = Math.floor(x * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    g.deck = shuffled;
    g.discard = [];
  }
  return g.deck.pop() ?? null;
}

function endTurn(g: GameState) {
  const p = g.current;
  if (g.conqueredThisTurn) {
    const card = drawCard(g);
    if (card) {
      g.players[p].cards.push(card);
      log(g, `${g.players[p].name} zieht eine Karte.`);
    }
  }
  const next = nextAlive(g, p);
  // Eine Runde ist um, wenn die Reihe wieder beim Startspieler (oder dahinter) ankommt
  const n = g.players.length;
  if ((next - g.starter + n) % n <= (p - g.starter + n) % n) g.turn++;
  g.battle = null;
  startTurn(g, next);
}

function checkWin(g: GameState): boolean {
  if (g.options.goal === 'mission') {
    // Auch ein anderer Spieler kann den Zielgegner ausschalten.
    // Bei Gleichzeitigkeit hat der aktive Spieler Vorrang, danach gilt die Sitzfolge.
    for (let i = 0; i < g.players.length; i++) {
      const winner = (g.current + i) % g.players.length;
      if (!g.players[winner].alive || !missionProgress(g, winner)?.complete) continue;
      g.phase = { kind: 'ended', winner };
      log(g, `${g.players[winner].name} erfüllt die geheime Mission und gewinnt!`, winner);
      return true;
    }
    return false;
  }
  const p = g.current;
  const n = territoryCount(g, p);
  const goal = g.options.goal === 'quick' ? QUICK_GOAL : TERRITORY_COUNT;
  if (n >= goal) {
    g.phase = { kind: 'ended', winner: p };
    log(g, g.options.goal === 'quick' ? `${g.players[p].name} beherrscht ${n} Gebiete und gewinnt!` : `${g.players[p].name} beherrscht die ganze Welt!`);
    return true;
  }
  return false;
}

/** Ein Wurf: Angreifer bis 3 Würfel, Verteidiger bis 2. Gleichstand gewinnt der Verteidiger. */
function rollOnce(g: GameState, from: number, to: number, attDiceWanted: number, defenseDice: number) {
  const a = Math.min(3, attDiceWanted, g.armies[from] - 1);
  const d = Math.min(defenseDice, g.armies[to]);
  const att = Array.from({ length: a }, () => roll(g)).sort((x, y) => y - x);
  const def = Array.from({ length: d }, () => roll(g)).sort((x, y) => y - x);
  let attLoss = 0;
  let defLoss = 0;
  for (let i = 0; i < Math.min(a, d); i++) {
    if (att[i] > def[i]) defLoss++;
    else attLoss++;
  }
  g.armies[from] -= attLoss;
  g.armies[to] -= defLoss;
  return { att, def, attLoss, defLoss, used: a };
}

function resolveAttack(g: GameState, from: number, to: number, dice: number, untilDone: boolean, keep: number, defenseDice = 2) {
  const attacker = g.current;
  const defender = g.owner[to];
  let attLoss = 0;
  let defLoss = 0;
  let rounds = 0;
  let last: ReturnType<typeof rollOnce>;
  do {
    last = rollOnce(g, from, to, dice, defenseDice);
    attLoss += last.attLoss;
    defLoss += last.defLoss;
    rounds++;
  } while (untilDone && g.armies[to] > 0 && g.armies[from] > Math.max(1, keep));

  const conquered = g.armies[to] === 0;
  g.battle = {
    id: g.seq, attacker, defender, from, to, attDice: last.att, defDice: last.def, attLoss, defLoss, rounds, conquered,
  };
  g.stats[attacker].lost += attLoss;
  g.stats[defender].lost += defLoss;

  if (!conquered) {
    if (untilDone) log(g, `${g.players[attacker].name} greift ${tname(to)} an und muss abbrechen (−${attLoss} / −${defLoss}).`);
    return;
  }

  g.owner[to] = attacker;
  g.conqueredThisTurn = true;
  g.stats[attacker].conquered++;
  log(g, `${g.players[attacker].name} erobert ${tname(to)} von ${g.players[defender].name} (−${attLoss} / −${defLoss}).`);

  if (territoryCount(g, defender) === 0) {
    const dp = g.players[defender];
    dp.alive = false;
    dp.outInTurn = g.turn;
    g.players[attacker].cards.push(...dp.cards);
    log(g, `${dp.name} ist ausgeschieden${dp.cards.length ? ` – ${g.players[attacker].name} übernimmt ${dp.cards.length} Karten` : ''}.`);
    dp.cards = [];
  }

  if (checkWin(g)) {
    // Siegerzug: mindestens die Würfelzahl nachrücken
    g.armies[to] = last.used;
    g.armies[from] -= last.used;
    return;
  }

  const min = last.used;
  const max = g.armies[from] - 1;
  g.phase = { kind: 'occupy', from, to, min, max };
  if (min >= max) occupy(g, max);
}

function occupy(g: GameState, count: number) {
  if (g.phase.kind !== 'occupy') fail('Gerade wird nicht nachgerückt.');
  const { from, to, min, max } = g.phase as Extract<Phase, { kind: 'occupy' }>;
  const n = Math.max(min, Math.min(max, Math.floor(count)));
  g.armies[from] -= n;
  g.armies[to] += n;
  // Nach dem Ausschalten eines Gegners mit 5+ Karten: sofort tauschen und einsetzen
  if (g.players[g.current].cards.length >= 6) {
    g.phase = { kind: 'reinforce', armies: 0, placed: {}, returnToAttack: true };
    log(g, `${g.players[g.current].name} muss Karten tauschen.`);
  } else {
    g.phase = { kind: 'attack' };
  }
}

// ---------- Aktionen ----------

export function applyAction(state: GameState, action: Action, now = 0): GameState {
  const g = performAction(state, action, now);
  // Verstärken, Kartentausch, Nachrücken und Verlegen können die Garnison vervollständigen.
  if (g.options.goal === 'mission' && !['ended', 'draft', 'setup', 'occupy'].includes(g.phase.kind)) checkWin(g);
  return g;
}

function performAction(state: GameState, action: Action, now: number): GameState {
  const g = cloneState(state);
  const p = g.current;
  const phase = g.phase;
  const mine = (t: number) => {
    if (!(t >= 0 && t < TERRITORY_COUNT)) fail('Unbekanntes Gebiet.');
    if (g.owner[t] !== p) fail('Das Gebiet gehört dir nicht.');
  };

  switch (action.type) {
    case 'claim': {
      if (phase.kind !== 'draft' || !Number.isInteger(action.territory) || g.owner[action.territory] !== -1)
        return fail('Wähle ein freies Land.');
      g.owner[action.territory] = p;
      g.armies[action.territory] = 1;
      log(g, `${g.players[p].name} besetzt ${tname(action.territory)}.`);
      g.current = (p + 1) % g.players.length;
      if (!g.owner.includes(-1)) {
        const remaining = g.players.map((_, i) => STARTING_ARMIES[g.players.length] - territoryCount(g, i));
        g.phase = { kind: 'setup', remaining, batchLeft: Math.min(3, remaining[g.current]) };
      }
      return g;
    }
    case 'selectDefense':
    case 'defend': {
      if (phase.kind !== 'defend') return fail('Kein Angriff offen.');
      if (action.type === 'selectDefense' && now < phase.deadline) {
        if (action.dice !== 1 && action.dice !== 2) return fail('Wähle einen oder zwei Würfel.');
        g.phase = { ...phase, dice: action.dice };
        return g;
      }
      g.phase = { kind: 'attack' };
      resolveAttack(g, phase.from, phase.to, phase.attackDice, phase.blitz, phase.keep, phase.dice);
      return g;
    }
    case 'place': {
      mine(action.territory);
      const want = Math.max(1, Math.floor(action.count ?? 1));
      if (phase.kind === 'setup') {
        const n = Math.min(want, phase.batchLeft);
        g.armies[action.territory] += n;
        phase.remaining[p] -= n;
        phase.batchLeft -= n;
        if (phase.batchLeft === 0) {
          if (phase.remaining.every((r) => r === 0)) {
            log(g, 'Die Aufstellung ist fertig – der Kampf beginnt!', null);
            startTurn(g, g.starter);
          } else {
            let q = p;
            do q = (q + 1) % g.players.length; while (phase.remaining[q] === 0);
            g.current = q;
            phase.batchLeft = Math.min(3, phase.remaining[q]);
          }
        }
        return g;
      }
      if (phase.kind !== 'reinforce') fail('Jetzt kannst du keine Armeen setzen.');
      const r = phase as Extract<Phase, { kind: 'reinforce' }>;
      if (r.armies <= 0) fail('Keine Armeen mehr zum Setzen.');
      const n = Math.min(want, r.armies);
      g.armies[action.territory] += n;
      r.armies -= n;
      r.placed[action.territory] = (r.placed[action.territory] ?? 0) + n;
      return g;
    }

    case 'unplace': {
      if (phase.kind !== 'reinforce') fail('Nichts zurückzunehmen.');
      const r = phase as Extract<Phase, { kind: 'reinforce' }>;
      const n = r.placed[action.territory] ?? 0;
      if (n <= 0) fail('Hier wurde in diesem Zug nichts gesetzt.');
      g.armies[action.territory]--;
      r.armies++;
      if (n === 1) delete r.placed[action.territory];
      else r.placed[action.territory] = n - 1;
      return g;
    }

    case 'trade': {
      if (phase.kind !== 'reinforce') fail('Karten tauschst du zu Beginn deines Zuges.');
      const r = phase as Extract<Phase, { kind: 'reinforce' }>;
      const hand = g.players[p].cards;
      if (new Set(action.cards).size !== 3) fail('Wähle genau drei Karten.');
      const set = action.cards.map((id) => hand.find((c) => c.id === id) ?? fail('Karte nicht auf der Hand.'));
      if (!isValidSet(set)) fail('Kein gültiges Set: drei gleiche oder drei verschiedene Symbole.');
      const value = setValue(g, set);
      g.tradeCount++;
      g.stats[p].cardsTraded++;
      g.players[p].cards = hand.filter((c) => !action.cards.includes(c.id));
      g.discard.push(...set);
      r.armies += value;
      // Gebietsbonus: +2 auf ein eigenes Gebiet, das auf einer der Karten abgebildet ist
      const bonus = set.find((c) => c.territory !== null && g.owner[c.territory] === p);
      let extra = '';
      if (bonus && bonus.territory !== null) {
        g.armies[bonus.territory] += 2;
        extra = ` und +2 in ${tname(bonus.territory)}`;
      }
      log(g, `${g.players[p].name} tauscht Karten gegen ${value} Armeen${extra}.`);
      return g;
    }

    case 'endReinforce': {
      if (phase.kind !== 'reinforce') fail('Du verstärkst gerade nicht.');
      const r = phase as Extract<Phase, { kind: 'reinforce' }>;
      if (g.players[p].cards.length >= 5) fail('Mit 5 oder mehr Karten musst du erst tauschen.');
      if (r.armies > 0) fail(`Setze erst alle Armeen (noch ${r.armies}).`);
      g.phase = { kind: 'attack' };
      return g;
    }

    case 'attack':
    case 'blitz': {
      if (phase.kind !== 'attack') fail('Jetzt kannst du nicht angreifen.');
      const { from, to } = action;
      mine(from);
      if (!MAP.territories[from].neighbors.includes(to)) fail('Die Gebiete grenzen nicht aneinander.');
      if (g.owner[to] === p) fail('Das ist dein eigenes Gebiet.');
      if (g.armies[from] < 2) fail('Zum Angreifen brauchst du mindestens 2 Armeen.');
      if (g.players[g.owner[to]].kind === 'human' && g.armies[to] > 1) {
        g.battle = null;
        g.phase = { kind: 'defend', from, to, dice: 2, deadline: now + DEFENSE_MS,
          attackDice: action.type === 'attack' ? action.dice ?? 3 : 3,
          blitz: action.type === 'blitz', keep: action.type === 'blitz' ? action.keep ?? 1 : 1 };
        return g;
      }
      if (action.type === 'attack') resolveAttack(g, from, to, action.dice ?? 3, false, 1);
      else resolveAttack(g, from, to, 3, true, action.keep ?? 1);
      return g;
    }

    case 'occupy':
      occupy(g, action.count);
      return g;

    case 'endAttack':
      if (phase.kind !== 'attack') fail('Du greifst gerade nicht an.');
      g.phase = { kind: 'fortify' };
      g.battle = null;
      return g;

    case 'fortify': {
      if (phase.kind !== 'fortify' && phase.kind !== 'attack') fail('Jetzt kannst du keine Armeen verlegen.');
      const { from, to } = action;
      mine(from);
      mine(to);
      if (!fortifyTargets(g, from).includes(to)) fail('Die Gebiete sind nicht über eigene Gebiete verbunden.');
      const n = Math.floor(action.count);
      if (n < 1 || n > g.armies[from] - 1) fail('Eine Armee muss zurückbleiben.');
      g.armies[from] -= n;
      g.armies[to] += n;
      log(g, `${g.players[p].name} verlegt ${n} von ${tname(from)} nach ${tname(to)}.`);
      endTurn(g);
      return g;
    }

    case 'endTurn':
      if (phase.kind !== 'fortify' && phase.kind !== 'attack') fail('Du kannst deinen Zug jetzt nicht beenden.');
      endTurn(g);
      return g;
  }
  return fail('Unbekannte Aktion.');
}

/** Wer muss gerade handeln? (Während der Verteidigung bleibt der Angreifer am Zug.) */
export const actor = (g: GameState) => g.phase.kind === 'defend' ? g.owner[g.phase.to] : g.current;
