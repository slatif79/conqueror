import type { GameState } from './game';
import { MAP } from './map';

export type Mission =
  | { kind: 'continents'; required: number[]; extra: boolean }
  | { kind: 'territories' }
  | { kind: 'garrison' }
  | { kind: 'eliminate'; target: number };

// Die sechs Bereichs-IDs der Reliefwelt bleiben auch beim Verschieben der Bilder stabil.
const keys = ['1', '2', '3', '4', '5', '6'];
const byKey = keys.map(key => MAP.continents.findIndex(k => k.key === key));
const [north, south, africa, australia, europe, asia] =
  byKey.includes(-1) ? MAP.continents.map(k => k.id) : byKey;
export const missionsAvailable = MAP.continents.length === 6 && MAP.territories.length >= 24;

export function missionDeck(count: number): Mission[] {
  return [
    { kind: 'continents', required: [north, australia], extra: false },
    { kind: 'continents', required: [north, africa], extra: false },
    { kind: 'continents', required: [asia, south], extra: false },
    { kind: 'continents', required: [asia, africa], extra: false },
    { kind: 'continents', required: [europe, australia], extra: true },
    { kind: 'continents', required: [europe, south], extra: true },
    { kind: 'territories' },
    { kind: 'garrison' },
    ...Array.from({ length: count }, (_, target): Mission => ({ kind: 'eliminate', target })),
  ];
}

export function objective(g: GameState, p: number): Mission | undefined {
  const card = g.players[p].mission;
  return card?.kind === 'eliminate' && card.target === p ? { kind: 'territories' } : card;
}

export function missionProgress(g: GameState, p: number) {
  const m = objective(g, p);
  if (!m) return null;
  if (m.kind === 'eliminate') {
    const target = g.players[m.target];
    const left = g.owner.filter(o => o === m.target).length;
    return {
      title: `Schalte die Armee von ${target.name} aus.`,
      detail: g.phase.kind === 'draft' ? 'Die Länder werden noch gewählt.' : `Noch ${left} gegnerische Gebiete`,
      complete: !target.alive,
    };
  }
  if (m.kind === 'continents') {
    const held = (id: number) => MAP.continents[id].territories.every(t => g.owner[t] === p);
    const required = m.required.map(id => {
      const k = MAP.continents[id];
      return `${k.name} ${k.territories.filter(t => g.owner[t] === p).length}/${k.territories.length}`;
    });
    const third = MAP.continents.find(k => !m.required.includes(k.id) && held(k.id));
    if (m.extra) required.push(third?.name ?? 'Dritter Kontinent offen');
    return {
      title: 'Kontrolliere ' + m.required.map(id => MAP.continents[id].name).join(' und ') +
        (m.extra ? ' sowie einen weiteren Kontinent.' : '.'),
      detail: required.join(' · '),
      complete: m.required.every(held) && (!m.extra || !!third),
    };
  }
  const fortified = m.kind === 'garrison';
  const need = fortified ? 18 : 24;
  const have = g.owner.filter((o, t) => o === p && (!fortified || g.armies[t] >= 2)).length;
  return {
    title: fortified ? 'Halte 18 Gebiete mit je mindestens zwei Armeen.' : 'Kontrolliere 24 beliebige Gebiete.',
    detail: `${have} von ${need} Gebieten`,
    complete: have >= need,
  };
}
