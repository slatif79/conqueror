// Die Weltkarte von Conqueror: eine erfundene Welt aus Sechseck-Feldern.
// Jeder Buchstabe ist ein Landfeld eines Kontinents, „.“ ist Meer. Die Gebiete
// entstehen, indem jedes Gebiet von seinem Startfeld aus gleichmäßig wächst
// (nur innerhalb seines Kontinents). Nachbarn ergeben sich aus gemeinsamen
// Grenzen, dazu kommen Seewege.

export type Cell = [col: number, row: number];

export interface Continent {
  id: number;
  key: string;
  name: string;
  bonus: number;
  color: string;
  territories: number[];
}

export interface Territory {
  id: number;
  name: string;
  continent: number;
  cells: Cell[];
  /** Mittelpunkt für Armee-Anzeige (Bildkoordinaten) */
  center: { x: number; y: number };
  neighbors: number[];
}

export interface WorldMap {
  cols: number;
  rows: number;
  continents: Continent[];
  territories: Territory[];
  /** Gebiet je Feld: `${col},${row}` → Gebiet */
  cellOwner: Map<string, number>;
  /** Seewege als Paare von Gebieten mit den Punkten der gestrichelten Linie */
  seaLinks: { a: number; b: number; from: { x: number; y: number }; to: { x: number; y: number } }[];
}

const GRID = [
  '............................................',
  '...NNNNNN.....................EEEEEEE.......',
  '..NNNNNNNNN..................EEEEEEEEEE.....',
  '..NNNNNNNNNNN...............EEEEEEEEEEEE....',
  '...NNNNNNNNNNN..............EEEEEEEEEEEEE...',
  '....NNNNNNNNNN...............EEEEEEEEEEE....',
  '.....NNNNNNNN.................EEEEEEEE......',
  '......NNNNNN...........KK.......EEEE........',
  '.......NNN.........KKKKKKKK.................',
  '.................KKKKKKKKKKKK.....GGGGG.....',
  '....WWWW........KKKKKKKKKKKKKK...GGGGGGGG...',
  '...WWWWWWW.....KKKKKKKKKKKKKKK..GGGGGGGGGG..',
  '..WWWWWWWWW....KKKKKKKKKKKKKKKKGGGGGGGGGGG..',
  '..WWWWWWWWWW...KKKKKKKKKKKKKKK.GGGGGGGGGGGG.',
  '.WWWWWWWWWWW....KKKKKKKKKKKKK..GGGGGGGGGGGG.',
  '.WWWWWWWWWWWW...KKKKKKKKKKKK...GGGGGGGGGGG..',
  '..WWWWWWWWWWWW...KKKKKKKKKK.....GGGGGGGGG...',
  '..WWWWWWWWWWW.....KKKKKKKK.......GGGGGGG....',
  '...WWWWWWWWW.......KKKKK..........GGGG......',
  '....WWWWWWW........SSS......................',
  '.....WWWWW.......SSSSSSSS..............III..',
  '......WW........SSSSSSSSSSS...........IIIII.',
  '...............SSSSSSSSSSSSS.....III...III..',
  '..............SSSSSSSSSSSSSS....IIIII.......',
  '..............SSSSSSSSSSSSS......III...III..',
  '...............SSSSSSSSSSS............IIIII.',
  '.................SSSSSSS...............III..',
  '............................................',
];

const CONTINENTS: { key: string; name: string; bonus: number; color: string }[] = [
  { key: 'N', name: 'Nebelland', bonus: 3, color: '#9aa7c7' },
  { key: 'E', name: 'Frostmark', bonus: 3, color: '#bfe3f2' },
  { key: 'W', name: 'Grünmark', bonus: 5, color: '#7fc47a' },
  { key: 'K', name: 'Kronland', bonus: 7, color: '#e2c25a' },
  { key: 'G', name: 'Glutwüste', bonus: 5, color: '#e0915a' },
  { key: 'S', name: 'Sonnenküste', bonus: 3, color: '#e59ab5' },
  { key: 'I', name: 'Perleninseln', bonus: 2, color: '#6fd3c6' },
];

/** Gebiete mit Kontinent und Startfeld [Spalte, Zeile] */
const TERRITORIES: { name: string; c: string; seed: Cell }[] = [
  // Nebelland
  { name: 'Nebelfels', c: 'N', seed: [4, 1] },
  { name: 'Rabenhorst', c: 'N', seed: [9, 2] },
  { name: 'Moorgrund', c: 'N', seed: [3, 4] },
  { name: 'Hochmoor', c: 'N', seed: [11, 4] },
  { name: 'Wolfsklamm', c: 'N', seed: [7, 5] },
  { name: 'Graufurt', c: 'N', seed: [8, 7] },
  // Frostmark
  { name: 'Eisfjord', c: 'E', seed: [31, 2] },
  { name: 'Weißwacht', c: 'E', seed: [37, 2] },
  { name: 'Schneekamm', c: 'E', seed: [29, 4] },
  { name: 'Nordlicht', c: 'E', seed: [39, 4] },
  { name: 'Frosthafen', c: 'E', seed: [33, 6] },
  // Grünmark
  { name: 'Eichenhain', c: 'W', seed: [5, 10] },
  { name: 'Westmark', c: 'W', seed: [2, 13] },
  { name: 'Hirschtal', c: 'W', seed: [8, 12] },
  { name: 'Waldeck', c: 'W', seed: [11, 15] },
  { name: 'Grünau', c: 'W', seed: [5, 15] },
  { name: 'Kiefernküste', c: 'W', seed: [3, 18] },
  { name: 'Brückenfurt', c: 'W', seed: [8, 19] },
  // Kronland
  { name: 'Kronstadt', c: 'K', seed: [23, 8] },
  { name: 'Goldfeld', c: 'K', seed: [17, 10] },
  { name: 'Ostwacht', c: 'K', seed: [27, 10] },
  { name: 'Steinbrück', c: 'K', seed: [16, 13] },
  { name: 'Mittelmark', c: 'K', seed: [21, 13] },
  { name: 'Seetal', c: 'K', seed: [27, 13] },
  { name: 'Hügelland', c: 'K', seed: [18, 15] },
  { name: 'Burgbach', c: 'K', seed: [25, 15] },
  { name: 'Ährenfeld', c: 'K', seed: [21, 17] },
  // Glutwüste
  { name: 'Sonnentor', c: 'G', seed: [36, 9] },
  { name: 'Skorpionpass', c: 'G', seed: [32, 12] },
  { name: 'Dünenmeer', c: 'G', seed: [37, 12] },
  { name: 'Kupferberg', c: 'G', seed: [41, 13] },
  { name: 'Oase Zahra', c: 'G', seed: [33, 15] },
  { name: 'Salzpfanne', c: 'G', seed: [39, 16] },
  { name: 'Glutsand', c: 'G', seed: [36, 18] },
  // Sonnenküste
  { name: 'Weinberge', c: 'S', seed: [20, 20] },
  { name: 'Olivenhain', c: 'S', seed: [16, 22] },
  { name: 'Lumen', c: 'S', seed: [23, 22] },
  { name: 'Korallenkap', c: 'S', seed: [26, 22] },
  { name: 'Südwall', c: 'S', seed: [16, 25] },
  { name: 'Sonnenbucht', c: 'S', seed: [21, 25] },
  // Perleninseln
  { name: 'Perlinsel', c: 'I', seed: [40, 21] },
  { name: 'Muschelriff', c: 'I', seed: [34, 23] },
  { name: 'Sturmfels', c: 'I', seed: [40, 24] },
  { name: 'Palmeninsel', c: 'I', seed: [40, 25] },
];

/** Seewege zwischen zwei Feldern (die Gebiete dieser Felder werden Nachbarn) */
const SEA_LINKS: [Cell, Cell][] = [
  [[8, 8], [6, 10]], // Nebelland – Grünmark
  [[11, 6], [19, 8]], // Nebelland – Kronland
  [[12, 3], [28, 3]], // Nebelland – Frostmark
  [[32, 7], [24, 7]], // Frostmark – Kronland
  [[34, 7], [35, 9]], // Frostmark – Glutwüste
  [[10, 12], [15, 12]], // Grünmark – Kronland
  [[13, 16], [17, 16]], // Grünmark – Kronland
  [[7, 21], [16, 21]], // Grünmark – Sonnenküste
  [[27, 22], [33, 22]], // Sonnenküste – Perleninseln
  [[37, 18], [39, 20]], // Glutwüste – Perleninseln
  [[26, 16], [32, 16]], // Kronland – Glutwüste
  [[40, 22], [40, 24]], // Perlinsel – Sturmfels
  [[35, 22], [39, 21]], // Muschelriff – Perlinsel
  [[36, 23], [39, 24]], // Muschelriff – Sturmfels
];

export const SQRT3 = Math.sqrt(3);
const key = (c: number, r: number) => `${c},${r}`;

/** Bildposition der Feldmitte (Spitze oben, ungerade Zeilen nach rechts versetzt) */
export function cellCenter(c: number, r: number): { x: number; y: number } {
  return { x: SQRT3 * (c + 0.5 * (r & 1)), y: 1.5 * r };
}

/** Nachbarfeld in Richtung d (0 = Ost, dann im Uhrzeigersinn: SO, SW, W, NW, NO) */
export function neighborCell(c: number, r: number, d: number): Cell {
  const odd = r & 1;
  switch (d) {
    case 0: return [c + 1, r];
    case 1: return odd ? [c + 1, r + 1] : [c, r + 1];
    case 2: return odd ? [c, r + 1] : [c - 1, r + 1];
    case 3: return [c - 1, r];
    case 4: return odd ? [c, r - 1] : [c - 1, r - 1];
    default: return odd ? [c + 1, r - 1] : [c, r - 1];
  }
}

/** Ecke i eines Feldes (Ecke i und i+1 begrenzen die Kante in Richtung i) */
export function cellCorner(c: number, r: number, i: number): { x: number; y: number } {
  const { x, y } = cellCenter(c, r);
  const a = ((60 * i - 30) * Math.PI) / 180;
  return { x: x + Math.cos(a), y: y + Math.sin(a) };
}

function buildMap(): WorldMap {
  const rows = GRID.length;
  const cols = Math.max(...GRID.map((l) => l.length));
  const land = new Map<string, string>();
  GRID.forEach((line, r) => [...line].forEach((ch, c) => ch !== '.' && land.set(key(c, r), ch)));

  const continents: Continent[] = CONTINENTS.map((k, id) => ({ ...k, id, territories: [] }));
  const contIndex = new Map(continents.map((k) => [k.key, k.id]));

  // Gebiete wachsen gleichzeitig von ihren Startfeldern aus
  const cellOwner = new Map<string, number>();
  const cells: Cell[][] = TERRITORIES.map(() => []);
  let frontier: { t: number; cell: Cell }[] = [];
  TERRITORIES.forEach((t, id) => {
    const k = key(t.seed[0], t.seed[1]);
    if (land.get(k) !== t.c) throw new Error(`Startfeld von ${t.name} liegt nicht in ${t.c}`);
    if (cellOwner.has(k)) throw new Error(`Startfeld von ${t.name} doppelt`);
    cellOwner.set(k, id);
    cells[id].push(t.seed);
    frontier.push({ t: id, cell: t.seed });
  });
  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { t, cell } of frontier) {
      for (let d = 0; d < 6; d++) {
        const [nc, nr] = neighborCell(cell[0], cell[1], d);
        const k = key(nc, nr);
        if (land.get(k) !== TERRITORIES[t].c || cellOwner.has(k)) continue;
        cellOwner.set(k, t);
        cells[t].push([nc, nr]);
        next.push({ t, cell: [nc, nr] });
      }
    }
    frontier = next;
  }
  for (const k of land.keys()) if (!cellOwner.has(k)) throw new Error(`Feld ${k} gehört zu keinem Gebiet`);

  const neighbors = TERRITORIES.map(() => new Set<number>());
  const link = (a: number, b: number) => {
    if (a === b) return;
    neighbors[a].add(b);
    neighbors[b].add(a);
  };
  for (const [k, t] of cellOwner) {
    const [c, r] = k.split(',').map(Number);
    for (let d = 0; d < 6; d++) {
      const [nc, nr] = neighborCell(c, r, d);
      const o = cellOwner.get(key(nc, nr));
      if (o !== undefined) link(t, o);
    }
  }
  const seaLinks = SEA_LINKS.map(([p, q]) => {
    const a = cellOwner.get(key(p[0], p[1]));
    const b = cellOwner.get(key(q[0], q[1]));
    if (a === undefined || b === undefined) throw new Error(`Seeweg ${p} – ${q} endet im Meer`);
    link(a, b);
    return { a, b, from: cellCenter(p[0], p[1]), to: cellCenter(q[0], q[1]) };
  });

  const territories: Territory[] = TERRITORIES.map((t, id) => {
    // Armee-Anzeige auf das Feld, das dem Schwerpunkt am nächsten liegt
    const pts = cells[id].map(([c, r]) => cellCenter(c, r));
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const center = pts.reduce((best, p) => (Math.hypot(p.x - mx, p.y - my) < Math.hypot(best.x - mx, best.y - my) ? p : best));
    const continent = contIndex.get(t.c)!;
    continents[continent].territories.push(id);
    return { id, name: t.name, continent, cells: cells[id], center, neighbors: [...neighbors[id]].sort((a, b) => a - b) };
  });

  return { cols, rows, continents, territories, cellOwner, seaLinks };
}

export const MAP: WorldMap = buildMap();
export const TERRITORY_COUNT = MAP.territories.length;
