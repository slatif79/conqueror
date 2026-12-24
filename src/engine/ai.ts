// Computergegner: Leicht spielt zufällig und vorsichtig, Mittel nach einfachen Regeln,
// Schwer rechnet mit exakten Gewinnchancen und plant Kontinente.
import {
  attackTargets, findSets, fortifyTargets, setValue, territoriesOf, territoryCount,
  type Action, type AiLevel, type GameState,
} from './game';
import { objective } from './missions';
import { MAP } from './map';
import { winProbability } from './odds';

export interface AiMemo {
  turnKey: string;
  attacks: number;
}

export const newMemo = (): AiMemo => ({ turnKey: '', attacks: 0 });

const enemyNeighbors = (g: GameState, t: number) => MAP.territories[t].neighbors.filter((n) => g.owner[n] !== g.owner[t]);
const isFrontier = (g: GameState, t: number) => enemyNeighbors(g, t).length > 0;
/** Gegnerische Armeen, die dieses Gebiet angreifen könnten */
const threat = (g: GameState, t: number) => enemyNeighbors(g, t).reduce((s, n) => s + g.armies[n] - 1, 0);
const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

/** Kontinent, auf den sich der Spieler konzentriert (noch nicht komplett, aber vielversprechend) */
/** Wie viele Gebiete eines Kontinents grenzen an andere Kontinente? (für Schwer) */
const BORDER_COUNT = MAP.continents.map((k) =>
  k.territories.filter((t) => MAP.territories[t].neighbors.some((n) => MAP.territories[n].continent !== k.id)).length);

function targetContinent(g: GameState, p: number, level: AiLevel = 'medium'): number | null {
  let best: number | null = null;
  let bestScore = 0;
  for (const k of MAP.continents) {
    const own = k.territories.filter((t) => g.owner[t] === p).length;
    if (own === k.territories.length) continue;
    const enemy = k.territories.filter((t) => g.owner[t] !== p).reduce((s, t) => s + g.armies[t], 0);
    const mine = k.territories.filter((t) => g.owner[t] === p).reduce((s, t) => s + g.armies[t], 0);
    const missing = k.territories.length - own;
    // Schwer: Ertrag im Verhältnis zu Aufwand (fehlende Gebiete, Gegner darin) und zu haltenden Grenzen
    const score = level === 'hard'
      ? (k.bonus * (mine + 3)) / ((missing + enemy * 0.35 + BORDER_COUNT[k.id] * 0.8 + 1) * (enemy + mine + 6))
      : ((own + 0.5) / k.territories.length) ** 2 * (k.bonus + 2) * (mine + 2) / (enemy + mine + 4);
    if (score > bestScore) {
      bestScore = score;
      best = k.id;
    }
  }
  return best;
}

const continentHeldBy = (g: GameState, k: number) => {
  const o = g.owner[MAP.continents[k].territories[0]];
  return MAP.continents[k].territories.every((t) => g.owner[t] === o) ? o : null;
};

// Entfernungen zu den nächsten Missionszielen, auch über Kontinentgrenzen hinweg.
function missionValues(g: GameState, p: number): number[] {
  const m = objective(g, p);
  if (!m) return [];
  if (m.kind === 'territories' || m.kind === 'garrison') {
    // Möglichst viele günstige Eroberungen statt langer Kämpfe um Kontinentboni.
    return g.armies.map(n => 8 / Math.max(1, n));
  }
  const goals = new Set<number>();
  if (m.kind === 'continents') {
    const ids = [...m.required];
    if (m.extra) {
      const cost = (id: number) => MAP.continents[id].territories.reduce((s, t) =>
        s + (g.owner[t] === p ? 0 : 1 + g.armies[t]), 0);
      const others = MAP.continents.filter(k => !ids.includes(k.id));
      ids.push(others.sort((a, b) => cost(a.id) - cost(b.id))[0].id);
    }
    for (const id of ids) for (const t of MAP.continents[id].territories) {
      if (g.owner[t] !== p) goals.add(t);
    }
  } else {
    for (const t of territoriesOf(g, m.target)) goals.add(t);
  }
  const queue = [...goals];
  const distance = g.owner.map((_, t) => goals.has(t) ? 0 : Infinity);
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    for (const n of MAP.territories[t].neighbors) {
      if (distance[n] !== Infinity) continue;
      distance[n] = distance[t] + 1;
      queue.push(n);
    }
  }
  return distance.map(d => (m.kind === 'eliminate' ? 24 : 16) / (1 + d) ** 2);
}

/** Wie wertvoll ist es, Gebiet e zu erobern? */
function targetValue(g: GameState, p: number, e: number, focus: number | null): number {
  const k = MAP.territories[e].continent;
  let v = 1;
  if (k === focus) v += 2;
  const held = continentHeldBy(g, k);
  if (held !== null && held !== p) v += 1.5 + MAP.continents[k].bonus * 0.3; // Bonus des Gegners brechen
  const defender = g.owner[e];
  const left = territoryCount(g, defender);
  if (left <= 3) v += (4 - left) * (0.6 + g.players[defender].cards.length * 0.4); // Gegner ausschalten, Karten erben
  // Würde den eigenen Kontinent vervollständigen
  const missing = MAP.continents[k].territories.filter((t) => g.owner[t] !== p);
  if (missing.length === 1 && missing[0] === e) v += 2 + MAP.continents[k].bonus * 0.5;
  return v;
}

/** Grenzgebiete eigener Kontinente, die mehr Verteidiger brauchen */
function defenseNeeds(g: GameState, p: number): { t: number; need: number }[] {
  const out: { t: number; need: number }[] = [];
  for (const k of MAP.continents) {
    if (!k.territories.every((t) => g.owner[t] === p)) continue;
    for (const t of k.territories) {
      const th = threat(g, t);
      if (th <= 0) continue;
      const need = Math.ceil(th * 0.8) + 2 - g.armies[t];
      if (need > 0) out.push({ t, need });
    }
  }
  return out.sort((a, b) => b.need - a.need);
}

/** Bestes Gebiet, um `count` Armeen für Angriffe zu sammeln */
function bestStagingArea(g: GameState, p: number, count: number, level: AiLevel): number {
  const own = territoriesOf(g, p);
  const frontier = own.filter((t) => isFrontier(g, t));
  if (frontier.length === 0) return own[0];
  const priorities = missionValues(g, p);
  if (level === 'easy' && !priorities.length) return pick(frontier);
  const focus = targetContinent(g, p, level);
  let best = frontier[0];
  let bestScore = -Infinity;
  for (const t of frontier) {
    let score = 0;
    for (const e of enemyNeighbors(g, t)) {
      const prob = winProbability(g.armies[t] + count - 1, g.armies[e]);
      score = Math.max(score, prob * (targetValue(g, p, e, focus) + (priorities[e] ?? 0)));
    }
    // Mittel denkt auch an die Verteidigung des Gebiets selbst
    if (level === 'medium') score += Math.min(threat(g, t), 10) * 0.03;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function placeAction(g: GameState, p: number, armies: number, level: AiLevel): Action {
  if (objective(g, p)?.kind === 'garrison' && territoryCount(g, p) >= 18) {
    const single = territoriesOf(g, p).filter(t => g.armies[t] === 1);
    single.sort((a, b) => threat(g, b) - threat(g, a));
    if (single.length) return { type: 'place', territory: single[0], count: 1 };
  }
  if (level !== 'easy') {
    const needs = defenseNeeds(g, p);
    // Erst die Grenzen eigener Kontinente sichern – aber nie alles
    if (needs.length && (level === 'hard' || armies > 3)) {
      const n = Math.min(needs[0].need, Math.max(1, Math.ceil(armies * 0.5)));
      if (n < armies || level === 'medium') return { type: 'place', territory: needs[0].t, count: n };
    }
  }
  const t = bestStagingArea(g, p, armies, level);
  const count = level === 'hard' ? armies : level === 'medium' ? Math.max(1, Math.ceil(armies / 2)) : Math.min(armies, 1 + Math.floor(Math.random() * 3));
  return { type: 'place', territory: t, count };
}

/** Bestes Set zum Tauschen (mit Gebietsbonus bevorzugt) */
function bestSet(g: GameState, p: number): number[] | null {
  const sets = findSets(g.players[p].cards);
  if (!sets.length) return null;
  const score = (s: typeof sets[number]) =>
    setValue(g, s) + (s.some((c) => c.territory !== null && g.owner[c.territory] === p) ? 2 : 0) - s.filter((c) => c.symbol === 'joker').length * 0.5;
  sets.sort((a, b) => score(b) - score(a));
  return sets[0].map((c) => c.id);
}

interface AttackPlan {
  from: number;
  to: number;
  keep: number;
  score: number;
}

function chooseAttack(g: GameState, p: number, level: AiLevel, memo: AiMemo): AttackPlan | null {
  const focus = level === 'easy' ? null : targetContinent(g, p, level);
  const maxAttacks = level === 'easy' ? 3 : 40;
  if (memo.attacks >= maxAttacks) return null;
  const priorities = missionValues(g, p);
  const protect = objective(g, p)?.kind === 'garrison' && territoryCount(g, p) >= 18;
  let best: AttackPlan | null = null;
  for (const from of territoriesOf(g, p)) {
    if (g.armies[from] < 2) continue;
    // Schwer: Grenzen eigener Kontinente nicht entblößen
    let keep = 1;
    if (level === 'hard') {
      const k = MAP.territories[from].continent;
      if (continentHeldBy(g, k) === p) keep = Math.max(1, Math.ceil(threat(g, from) * 0.5));
    }
    if (protect) keep = Math.max(keep, 2);
    const available = g.armies[from] - keep;
    if (available < 1) continue;
    for (const to of attackTargets(g, from)) {
      const prob = winProbability(available, g.armies[to]);
      const value = targetValue(g, p, to, focus) + (priorities[to] ?? 0);
      let ok: boolean;
      if (level === 'easy') ok = g.armies[from] > g.armies[to] + 1 && Math.random() < 0.6;
      else if (level === 'medium') ok = prob >= 0.65 || (!g.conqueredThisTurn && prob >= 0.55);
      else ok = prob >= 0.6 || (prob >= 0.45 && value >= 3.5) || (!g.conqueredThisTurn && prob >= 0.5);
      if (!ok) continue;
      const score = level === 'easy' ? Math.random() + (priorities[to] ?? 0) : prob * value - (1 - prob) * 0.8;
      if (!best || score > best.score) best = { from, to, keep, score };
    }
  }
  return best;
}

function occupyCount(g: GameState, level: AiLevel): number {
  if (g.phase.kind !== 'occupy') return 0;
  const { from, to, min, max } = g.phase;
  if (objective(g, g.current)?.kind === 'garrison' && territoryCount(g, g.current) >= 18) {
    return Math.max(min, Math.min(max, 2));
  }
  if (level === 'easy') return max;
  const fromThreat = threat(g, from);
  const toThreat = threat(g, to);
  if (fromThreat <= 0) return max;
  if (toThreat <= 0) return min;
  // Vorwärts gehen, aber den Rücken nicht ganz entblößen
  const back = Math.ceil(fromThreat * (level === 'hard' ? 0.6 : 0.4));
  return Math.max(min, Math.min(max, g.armies[from] - 1 - back));
}

function fortifyAction(g: GameState, p: number, level: AiLevel): Action {
  if (objective(g, p)?.kind === 'garrison' && territoryCount(g, p) >= 18) {
    for (const from of territoriesOf(g, p)) {
      if (g.armies[from] < 3) continue;
      const to = fortifyTargets(g, from).find(t => g.armies[t] === 1);
      if (to !== undefined) return { type: 'fortify', from, to, count: 1 };
    }
    return { type: 'endTurn' };
  }
  if (level === 'easy' && Math.random() < 0.5) return { type: 'endTurn' };
  const own = territoriesOf(g, p);
  const priorities = missionValues(g, p);
  const frontValue = (t: number) => threat(g, t) - g.armies[t] +
    Math.max(0, ...enemyNeighbors(g, t).map(n => priorities[n] ?? 0));
  // Größter Stapel im Hinterland nach vorn
  const interior = own.filter((t) => g.armies[t] > 1 && !isFrontier(g, t)).sort((a, b) => g.armies[b] - g.armies[a]);
  for (const from of interior) {
    const targets = fortifyTargets(g, from).filter((t) => isFrontier(g, t));
    if (!targets.length) continue;
    const to = targets.reduce((a, b) => (frontValue(b) > frontValue(a) ? b : a));
    return { type: 'fortify', from, to, count: g.armies[from] - 1 };
  }
  // Schwer: von ruhigen an bedrohte Grenzen umschichten
  if (level === 'hard') {
    const front = own.filter((t) => isFrontier(g, t));
    const calm = front.filter((t) => g.armies[t] - threat(g, t) > 4).sort((a, b) => (g.armies[b] - threat(g, b)) - (g.armies[a] - threat(g, a)));
    for (const from of calm) {
      const targets = fortifyTargets(g, from).filter((t) => isFrontier(g, t) && threat(g, t) - g.armies[t] > 2);
      if (!targets.length) continue;
      const to = targets.reduce((a, b) => (frontValue(b) > frontValue(a) ? b : a));
      const spare = Math.floor((g.armies[from] - threat(g, from)) / 2);
      if (spare >= 1) return { type: 'fortify', from, to, count: Math.min(spare, g.armies[from] - 1) };
    }
  }
  return { type: 'endTurn' };
}

/** Nächste Aktion des Computergegners, der am Zug ist */
export function aiAction(g: GameState, memo: AiMemo): Action {
  const p = g.current;
  const level = g.players[p].level;
  const turnKey = `${g.turn}-${p}`;
  if (memo.turnKey !== turnKey) {
    memo.turnKey = turnKey;
    memo.attacks = 0;
  }
  const phase = g.phase;
  switch (phase.kind) {
    case 'draft': {
      const free = MAP.territories.filter(t => g.owner[t.id] === -1);
      const priorities = missionValues(g, p);
      const score = (t: typeof free[number]) =>
        (priorities[t.id] ?? 0) + t.neighbors.filter(n => g.owner[n] === p).length;
      free.sort((a, b) => score(b) - score(a));
      return { type: 'claim', territory: free[0].id };
    }
    case 'defend':
      return { type: 'defend' };
    case 'setup':
      return placeAction(g, p, phase.batchLeft, level);
    case 'reinforce': {
      const cards = g.players[p].cards.length;
      const set = bestSet(g, p);
      if (set && (cards >= 5 || level !== 'easy')) return { type: 'trade', cards: set };
      if (phase.armies > 0) return placeAction(g, p, phase.armies, level);
      return { type: 'endReinforce' };
    }
    case 'attack': {
      const plan = chooseAttack(g, p, level, memo);
      if (!plan) return { type: 'endAttack' };
      memo.attacks++;
      return { type: 'blitz', from: plan.from, to: plan.to, keep: plan.keep };
    }
    case 'occupy':
      return { type: 'occupy', count: occupyCount(g, level) };
    case 'fortify':
      return fortifyAction(g, p, level);
    case 'ended':
      throw new Error('Spiel ist vorbei');
  }
}
