// Die Weltkarte von Conqueror kommt aus welt/welt.json (siehe welt-plugin.ts und src/welt/).
// Gruppen sind Bilder in Weltkoordinaten, darauf liegen ein oder mehrere Bereiche (Kontinente mit Bonus),
// deren Elemente (Gebiete) als Kreise gezeigt werden. Nachbarn ergeben sich nur aus „verbindungen“.

import weltModul from 'virtual:welt';
import type { Symbol, Welt } from '../welt/types';

/** Radius des Armee-Kreises, Klickradius (doppelt so groß) und Größe der Figuren in Weltkoordinaten */
const relief = weltModul.ok && !!weltModul.welt.elemente[0]?.flaeche;
export const RADIUS = relief ? 24 : 14;
export const HIT_RADIUS = 2 * RADIUS;
export const FIGURE_SIZE = relief ? 50 : 34;
/** Lage der Figur, wenn in der Tabelle keine angegeben ist: rechts oben neben dem Kreis */
export const FIGURE_OFFSET = { x: RADIUS + 12, y: -(RADIUS + 4) };

export interface Point {
  x: number;
  y: number;
}

export interface Continent {
  id: number;
  /** ID aus der Tabelle */
  key: string;
  name: string;
  bonus: number;
  territories: number[];
  /** Bild, auf dem der Kontinent liegt (Index in WorldMap.images) */
  image: number;
}

/** Ein Bild der Weltkarte (Gruppe aus der Konfiguration) */
export interface MapImage {
  id: number;
  key: string;
  href: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Kontinente auf diesem Bild */
  continents: number[];
}

export interface Territory {
  id: number;
  /** ID aus der Tabelle, z. B. „1-01“ */
  key: string;
  name: string;
  continent: number;
  symbol: Symbol;
  /** Kreismitte (Weltkoordinaten) */
  center: Point;
  /** Mitte der Spielfigur (Weltkoordinaten) */
  figure: Point;
  kontur?: Welt['elemente'][number]['kontur'];
  neighbors: number[];
}

export interface Figure {
  id: number;
  key: string;
  name: string;
  href: string;
}

export interface Link {
  a: number;
  b: number;
  sea: boolean;
}

export interface WorldMap {
  images: MapImage[];
  continents: Continent[];
  territories: Territory[];
  links: Link[];
  figures: Figure[];
  /** Ausschnitt, der alle Bilder enthält */
  bounds: { x: number; y: number; width: number; height: number };
}

/** Kreis- bzw. Figurenlage aus Prozent des Gruppenbildes */
export const fromPercent = (b: { x: number; y: number; breite: number; hoehe: number }, px: number, py: number): Point => ({
  x: b.x + (px / 100) * b.breite,
  y: b.y + (py / 100) * b.hoehe,
});

export function buildMap(welt: Welt): WorldMap {
  const imgIndex = new Map(welt.gruppen.map((g, i) => [g.id, i]));
  const images: MapImage[] = welt.gruppen.map((g, id) => ({
    id, key: g.id, href: g.bild, x: g.x, y: g.y, width: g.breite, height: g.hoehe, continents: [],
  }));
  const contIndex = new Map(welt.bereiche.map((b, i) => [b.id, i]));
  const continents: Continent[] = welt.bereiche.map((b, id) => {
    const image = imgIndex.get(b.gruppe)!;
    images[image].continents.push(id);
    return { id, key: b.id, name: b.name, bonus: b.bonus, territories: [], image };
  });
  const index = new Map(welt.elemente.map((e, i) => [e.id, i]));
  const neighbors = welt.elemente.map(() => new Set<number>());
  const links: Link[] = welt.verbindungen.map((v) => {
    const a = index.get(v.von)!;
    const b = index.get(v.nach)!;
    neighbors[a].add(b);
    neighbors[b].add(a);
    return { a, b, sea: v.art === 'see' };
  });
  const territories: Territory[] = welt.elemente.map((e, id) => {
    const continent = contIndex.get(e.bereich)!;
    const b = welt.gruppen[continents[continent].image];
    continents[continent].territories.push(id);
    const center = fromPercent(b, e.x, e.y);
    const figure = e.figurX !== null && e.figurY !== null
      ? fromPercent(b, e.figurX, e.figurY)
      : { x: center.x + FIGURE_OFFSET.x, y: center.y + FIGURE_OFFSET.y };
    return { id, key: e.id, name: e.name, continent, symbol: e.symbol, center, figure, kontur: e.kontur, neighbors: [...neighbors[id]].sort((x, y) => x - y) };
  });
  const figures = welt.figuren.map((f, id) => ({ id, key: f.id, name: f.name, href: f.bild }));
  return { images, continents, territories, links, figures, bounds: boundsOf(welt, welt.elemente[0]?.flaeche ? 0 : 40) };
}

/** Rechteck um alle Bilder mit etwas Rand */
export function boundsOf(welt: Pick<Welt, 'gruppen'>, pad = 40) {
  const minX = Math.min(...welt.gruppen.map((b) => b.x)) - pad;
  const minY = Math.min(...welt.gruppen.map((b) => b.y)) - pad;
  const maxX = Math.max(...welt.gruppen.map((b) => b.x + b.breite)) + pad;
  const maxY = Math.max(...welt.gruppen.map((b) => b.y + b.hoehe)) + pad;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Fehler in welt/welt.json (leer, wenn alles stimmt) */
export const WELT_FEHLER: string[] = weltModul.ok ? [] : weltModul.errors;
/** Die geprüfte Welt aus der Tabelle (für den Editor) */
export const WELT: Welt | null = weltModul.ok ? weltModul.welt : null;

const EMPTY: WorldMap = { images: [], continents: [], territories: [], links: [], figures: [], bounds: { x: 0, y: 0, width: 100, height: 100 } };
export const MAP: WorldMap = WELT ? buildMap(WELT) : EMPTY;
export const TERRITORY_COUNT = MAP.territories.length;
/** Kennung der Karte: ändert sich mit Gebieten (Zahl, IDs, Namen), Bereichen (Zuordnung, Bonus) und Figurenzahl.
    Alte lokale Spielstände werden dann verworfen, online meldet das Spiel eine andere Welt auf dem Server. */
export const MAP_ID =
  MAP.territories.map((t) => `${t.key}:${t.name}`).join('|') +
  '#' + MAP.continents.map((k) => `${k.key}:${k.bonus}:${k.territories.join(',')}`).join('|') +
  '#' + MAP.figures.length;
