// Feste, erfundene Welt nur für die Tests (siehe vitest.config.ts) – so hängen die Tests nicht an welt/welt.json.
// Ein Raster aus 6 × 6 Gebieten, 6 Bereiche zu je 2 × 3 Gebieten; je zwei Bereiche teilen sich ein Bild.

import type { Symbol, Welt, WeltModul } from '../welt/types';

const SIZE = 6;
const SYMBOLE: Symbol[] = ['infantry', 'cavalry', 'artillery'];
const id = (row: number, col: number) => `${row}-${col}`;
const cells = Array.from({ length: SIZE * SIZE }, (_, i) => ({ row: Math.floor(i / SIZE), col: i % SIZE }));

const welt: Welt = {
  // Drei Bilder übereinander, jedes zwei Reihen hoch
  gruppen: [0, 1, 2].map((g) => ({ id: `bild-${g}`, bild: `bild-${g}.png`, x: 0, y: g * 220, breite: 600, hoehe: 200 })),
  // Links und rechts je ein Bereich, mit unterschiedlichen Boni
  bereiche: [0, 1, 2, 3, 4, 5].map((b) => ({ id: `b${b}`, name: `Bereich ${b}`, bonus: b + 2, gruppe: `bild-${Math.floor(b / 2)}` })),
  elemente: cells.map(({ row, col }, i) => ({
    id: id(row, col),
    bereich: `b${Math.floor(row / 2) * 2 + Math.floor(col / 3)}`,
    name: `Gebiet ${row}-${col}`,
    symbol: SYMBOLE[i % 3],
    x: ((col + 0.5) * 100) / SIZE,
    y: row % 2 ? 75 : 25,
    figurX: null,
    figurY: null,
  })),
  // Nachbarn waagerecht und senkrecht, zwischen den Bildern über See
  verbindungen: cells.flatMap(({ row, col }) => [
    ...(col + 1 < SIZE ? [{ von: id(row, col), nach: id(row, col + 1), art: 'land' as const }] : []),
    ...(row + 1 < SIZE ? [{ von: id(row, col), nach: id(row + 1, col), art: row % 2 ? ('see' as const) : ('land' as const) }] : []),
  ]),
  figuren: [0, 1, 2, 3, 4, 5].map((f) => ({ id: String(f), name: `Figur ${f}`, bild: `figur-${f}.png` })),
};

export default { ok: true, welt } satisfies WeltModul;
