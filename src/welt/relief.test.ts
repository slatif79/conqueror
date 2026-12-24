import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { attachRelief, readWelt } from '../../welt-plugin.ts';
import { buildMap } from '../engine/map';

it('ordnet die 42 Reliefpfade eindeutig zu und lässt die Spielverbindungen unverändert', () => {
  const { welt, errors } = readWelt('welt');
  expect(errors).toEqual([]);
  if (!welt) throw new Error('Welt fehlt');
  if (!welt.elemente.some(e => e.flaeche)) return; // Auch andere Welten sind erlaubt.
  const svg = readFileSync('welt/bilder/Weltkarte_Relief.svg', 'utf8');
  const before = buildMap(welt);
  attachRelief(welt, svg);
  const after = buildMap(welt);
  expect(after.links).toEqual(before.links);
  expect(after.territories).toHaveLength(42);
  const labels: Record<string, string> = {
    Jakutien: 'Jakutsk', 'Mittlerer Osten': 'Naher Osten', Kongo: 'Zentralafrika (Kongo)',
  };
  for (const t of after.territories) {
    expect(t.kontur?.label).toBe(labels[t.name] ?? t.name);
    expect(t.kontur?.d).toMatch(/^M/);
  }
  welt.elemente[1].flaeche = welt.elemente[0].flaeche;
  expect(() => attachRelief(welt, svg)).toThrow(/doppelte Relief-Fläche/);
});
