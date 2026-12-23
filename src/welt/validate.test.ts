import { describe, expect, test } from 'vitest';
import { formatJson, parseJson } from './json';
import { validateWelt } from './validate';

/** Kleine gültige Welt: Gruppe „west“ (Bild a) mit einem Bereich, Gruppe „ost“ (Bild b) mit zwei Bereichen, 6 Figuren */
type O = Record<string, unknown>;
function base() {
  return {
    gruppen: [
      {
        id: 'west', bild: 'bilder/a.png', x: 0, y: 0, breite: 400,
        bereiche: [
          {
            id: '1', name: 'Gerichte', bonus: 2,
            elemente: [
              { id: '1-01', name: 'Nudeln', symbol: 'Fußvolk', x: 20, y: 30 } as O,
              { id: '1-02', name: 'Pizza', symbol: 'Reiter', x: 50, y: 30 },
              { id: '1-03', name: 'Brot', symbol: 'Kanone', x: 80, y: 30 },
            ],
          } as O & { elemente: O[] },
        ],
      } as O & { bereiche: (O & { elemente: O[] })[] },
      {
        id: 'ost', bild: 'bilder/b.png', x: 500, y: 0, breite: 400,
        bereiche: [
          {
            id: 2, name: 'Schuhe', bonus: 1,
            elemente: [
              { id: '2-01', name: 'Sneaker', symbol: 'Fussvolk', x: 20, y: 30 },
              { id: '2-02', name: 'Stiefel', symbol: 'reiter', x: 50.5, y: 30, figurX: 60, figurY: 20 },
            ],
          },
          {
            id: '3', name: 'Hüte', bonus: 1,
            elemente: [{ id: '3-01', name: 'Zylinder', symbol: 'Kanone', x: 80, y: 30 }],
          },
        ],
      },
    ],
    verbindungen: [
      ['1-01', '1-02', 'Land'],
      ['1-02', '1-03', 'Land'],
      ['2-01', '2-02', 'Land'],
      ['2-02', '3-01', 'Land'],
      ['1-03', '2-01', 'See'],
    ] as unknown[],
    figuren: [1, 2, 3, 4, 5, 6].map((i) => ({ id: String(i), name: `Figur ${i}`, bild: `figuren/${i}.png` })),
  };
}

const run = (w: unknown, missing: string[] = []) =>
  validateWelt(typeof w === 'string' ? w : formatJson(w), (p) => (missing.includes(p) ? null : { width: 800, height: 600 }));

describe('welt.json lesen', () => {
  test('gültige Welt wird gelesen', () => {
    const { welt, errors } = run(base());
    expect(errors).toEqual([]);
    expect(welt!.gruppen[1]).toMatchObject({ id: 'ost', hoehe: 300 });
    // Zwei Bereiche auf einem Bild, jeder mit eigenem Bonus
    expect(welt!.bereiche).toEqual([
      { id: '1', name: 'Gerichte', bonus: 2, gruppe: 'west' },
      { id: '2', name: 'Schuhe', bonus: 1, gruppe: 'ost' },
      { id: '3', name: 'Hüte', bonus: 1, gruppe: 'ost' },
    ]);
    expect(welt!.elemente[4]).toMatchObject({ x: 50.5, symbol: 'cavalry', bereich: '2', figurX: 60 });
    expect(welt!.elemente[5]).toMatchObject({ id: '3-01', bereich: '3' });
    expect(welt!.verbindungen[4].art).toBe('see');
  });

  test('Schreibweise: Elemente und Verbindungen je eine Zeile, Lesen ergibt dasselbe', () => {
    const text = formatJson(base());
    expect(text).toContain('\n            { "id": "1-01", "name": "Nudeln", "symbol": "Fußvolk", "x": 20, "y": 30 },\n');
    expect(text).toContain('\n    ["1-01", "1-02", "Land"],\n');
    expect(parseJson(text).value).toEqual(JSON.parse(text));
  });

  test('Tippfehler im JSON mit Zeile und Spalte', () => {
    const ok = formatJson(base());
    const at = (t: string) => run(t).errors[0];
    expect(at(ok.replace('"Pizza", ', '"Pizza" '))).toBe('welt.json, Zeile 16, Spalte 45: Komma fehlt');
    expect(at(ok.replace('"See"]\n  ]', '"See"],\n  ]'))).toBe('welt.json, Zeile 55, Spalte 3: Komma vor „]“ zu viel');
    expect(at(ok.replace('"Nudeln"', '“Nudeln”'))).toBe('welt.json, Zeile 15, Spalte 37: typografisches Anführungszeichen „““ – bitte gerade Anführungszeichen " verwenden');
    expect(at(ok.replace('"x": 20, "y": 30 },', '"x": 22,5, "y": 30 },'))).toBe('welt.json, Zeile 15, Spalte 75: Kommazahlen mit Punkt schreiben, z. B. 22.5');
    expect(at(ok.replace('"Fußvolk"', 'Fußvolk'))).toMatch(/Wert erwartet, gefunden „F“ – Text muss in "Anführungszeichen" stehen/);
  });

  test('Fehler nennen Zeile, Gruppe bzw. Bereich, Element und Feld', () => {
    const w = base();
    const [e1, e2, e3] = w.gruppen[0].bereiche[0].elemente;
    e1.symbol = 'Bogen';
    e2.x = 120;
    e3.name = 'nudeln';
    e3.Symbol = 'Reiter';
    w.verbindungen[1] = ['1-02', '1-77', 'Land'];
    w.verbindungen[2] = ['2-02', '2-02', 'Land'];
    w.gruppen[1].bereiche[1].name = 'gerichte';
    w.verbindungen.push(['1-02', '1-01', 'See'], ['1-01', '3-01', 'Brücke']);
    const { welt, errors } = run(w, ['bilder/b.png']);
    expect(welt).toBeNull();
    expect(errors).toEqual([
      'welt.json, Zeile 15, Bereich „Gerichte“, Element 1-01 (Nudeln), „symbol“: „Bogen“ ist kein Symbol – erlaubt sind Fußvolk, Reiter, Kanone',
      'welt.json, Zeile 16, Bereich „Gerichte“, Element 1-02 (Pizza), „x“: muss zwischen 0 und 100 liegen (ist 120)',
      'welt.json, Zeile 17, Bereich „Gerichte“, Element 1-03 (nudeln), „Symbol“: heißt „symbol“ (Groß-/Kleinschreibung beachten)',
      'welt.json, Zeile 17, Bereich „Gerichte“, Element 1-03 (nudeln), „name“: „nudeln“ gibt es schon (Zeile 15)',
      'welt.json, Zeile 24, Gruppe „ost“, „bild“: Datei welt/bilder/b.png fehlt oder ist kein lesbares Bild (PNG, JPG, WebP)',
      'welt.json, Zeile 40, Bereich „gerichte“, „name“: „gerichte“ gibt es schon (Zeile 10)',
      'welt.json, Zeile 51, Verbindung Nr. 2: Element „1-77“ gibt es nicht',
      'welt.json, Zeile 52, Verbindung Nr. 3: „2-02“ ist mit sich selbst verbunden',
      'welt.json, Zeile 55, Verbindung Nr. 6: 1-02 – 1-01 steht schon in Zeile 50',
      'welt.json, Zeile 56, Verbindung Nr. 7: „Brücke“ ist keine Art – erlaubt sind Land, See',
    ]);
  });

  test('Figuren: zu wenige, figurX/figurY nur zusammen, fehlende Listen', () => {
    const w = base();
    w.figuren = w.figuren.slice(0, 5);
    w.gruppen[0].bereiche[0].elemente[0].figurX = 10;
    expect(run(w).errors).toEqual([
      'welt.json, Zeile 15, Bereich „Gerichte“, Element 1-01 (Nudeln), „figurY“: figurX und figurY nur zusammen angeben oder beide weglassen',
      'welt.json, Zeile 56, „figuren“: mindestens 6 Figuren nötig (eine je Spieler), eingetragen sind 5',
    ]);
    expect(run({ gruppen: [] }).errors).toEqual([
      'welt.json, Zeile 1, „gruppen“: keine Gruppen eingetragen',
      'welt.json, Zeile 1, „verbindungen“: fehlt – erwartet wird eine Liste [ … ]',
      'welt.json, Zeile 1, „figuren“: fehlt – erwartet wird eine Liste [ … ]',
    ]);
  });

  test('Elemente ohne Verbindung und getrennte Teile', () => {
    const w = base();
    // Brot hängt nur an Pizza (Land) und Sneaker (See) – beide weg
    w.verbindungen = w.verbindungen.filter((_, i) => i !== 1 && i !== 4);
    expect(run(w).errors).toEqual(['welt.json, Zeile 17, Bereich „Gerichte“, Element 1-03 (Brot): hat keine Verbindung in „verbindungen“']);
    const u = base();
    u.verbindungen = u.verbindungen.filter((_, i) => i !== 4);
    expect(run(u).errors).toEqual([
      'welt.json, „verbindungen“: nicht alle Elemente sind erreichbar – von 1-01 (Nudeln) aus fehlen 3: 2-01 (Sneaker), 2-02 (Stiefel), 3-01 (Zylinder)',
    ]);
  });

  test('Alte Schreibweise ohne Gruppen wird erklärt', () => {
    expect(run({ bereiche: [], verbindungen: [], figuren: [] }).errors).toEqual([
      'welt.json, Zeile 1: „bereiche“ stehen jetzt innerhalb von „gruppen“ – jede Gruppe hat ein Bild mit x, y, breite und darin ihre Bereiche (siehe welt/LIESMICH.md)',
    ]);
  });

  test('Bildpfade müssen in welt/ bleiben, Zahlen dürfen keine Texte sein', () => {
    const w = base();
    w.gruppen[0].bild = '../geheim.png';
    w.gruppen[0].bereiche[0].bonus = '2';
    expect(run(w).errors).toEqual([
      'welt.json, Zeile 5, Gruppe „west“, „bild“: „../geheim.png“ muss ein Pfad innerhalb von welt/ sein, z. B. bilder/karte.png',
      'welt.json, Zeile 13, Bereich „Gerichte“, „bonus“: muss eine Zahl sein (ohne Anführungszeichen, Kommazahlen mit Punkt: 22.5)',
    ]);
  });
});
