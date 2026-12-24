// Prüft welt/welt.json und baut daraus die Welt.
// Ohne Dateizugriff: Text und Bildgrößen kommen von außen (Vite-Plugin oder Test).
// Jeder Fehler nennt Zeile, Gruppe bzw. Bereich, Element und Feld.
// Aufbau: gruppen (ein Bild mit Lage) → bereiche (Name, Bonus) → elemente (Gebiete in Prozent des Gruppenbildes).

import { JsonError, parseJson } from './json.ts';
import type { Symbol, Welt, WeltBereich, WeltElement, WeltFigur, WeltGruppe, WeltVerbindung } from './types.ts';

export type ImageInfo = (path: string) => { width: number; height: number } | null;

export const FILE = 'welt.json';
export const MIN_ELEMENTE = 6;
export const MAX_ELEMENTE = 80;
export const MIN_FIGUREN = 6;

const SYMBOLS: Record<string, Symbol> = { fußvolk: 'infantry', fussvolk: 'infantry', reiter: 'cavalry', kanone: 'artillery' };
const ARTEN: Record<string, 'land' | 'see'> = { land: 'land', see: 'see' };
const FIELDS = {
  root: ['gruppen', 'verbindungen', 'figuren'],
  gruppe: ['id', 'bild', 'x', 'y', 'breite', 'bereiche'],
  bereich: ['id', 'name', 'bonus', 'elemente'],
  element: ['id', 'name', 'symbol', 'x', 'y', 'figurX', 'figurY', 'flaeche'],
  figur: ['id', 'name', 'bild'],
};
const norm = (s: string) => s.trim().toLowerCase();
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export function validateWelt(text: string, image: ImageInfo): { welt: Welt | null; errors: string[] } {
  const errors: string[] = [];
  let parsed: ReturnType<typeof parseJson>;
  try {
    parsed = parseJson(text);
  } catch (e) {
    if (e instanceof JsonError) return { welt: null, errors: [`${FILE}, Zeile ${e.line}, Spalte ${e.column}: ${e.message}`] };
    throw e;
  }
  const { value: root, lineOf } = parsed;

  /** Fehler mit Ort: Zeile des Objekts, dann der Pfad (Bereich, Element, Feld) */
  const err = (at: unknown, where: string[], msg: string, key?: string) => {
    const line = lineOf(at, key);
    errors.push([`${FILE}${line ? `, Zeile ${line}` : ''}`, ...where].join(', ') + `: ${msg}`);
  };
  const unknownFields = (o: Obj, allowed: string[], where: string[]) => {
    for (const k of Object.keys(o)) {
      if (allowed.includes(k)) continue;
      const hint = allowed.find((a) => a.toLowerCase() === k.toLowerCase());
      err(o, [...where, `„${k}“`], hint ? `heißt „${hint}“ (Groß-/Kleinschreibung beachten)` : `unbekanntes Feld – erlaubt sind ${allowed.join(', ')}`, k);
    }
  };
  const str = (o: Obj, k: string, where: string[]): string | null => {
    const v = o[k];
    const at = [...where, `„${k}“`];
    if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return err(o, at, 'fehlt oder ist leer', k), null;
    if (typeof v !== 'string') return err(o, at, 'muss Text in "Anführungszeichen" sein', k), null;
    return v.trim();
  };
  const idOf = (o: Obj, where: string[]): string | null => (typeof o.id === 'number' ? String(o.id) : str(o, 'id', where));
  const num = (o: Obj, k: string, where: string[], opt: { min?: number; max?: number; int?: boolean; positive?: boolean; optional?: boolean } = {}): number | null => {
    const v = o[k];
    const at = [...where, `„${k}“`];
    if (v === undefined || v === null) return opt.optional ? null : (err(o, at, 'fehlt'), null);
    if (typeof v !== 'number') return err(o, at, 'muss eine Zahl sein (ohne Anführungszeichen, Kommazahlen mit Punkt: 22.5)', k), null;
    if (opt.int && !Number.isInteger(v)) return err(o, at, `${v} ist keine ganze Zahl`, k), null;
    if (opt.positive && v <= 0) return err(o, at, `muss größer als 0 sein (ist ${v})`, k), null;
    if (opt.min !== undefined && opt.max !== undefined && (v < opt.min || v > opt.max)) return err(o, at, `muss zwischen ${opt.min} und ${opt.max} liegen (ist ${v})`, k), null;
    if (opt.min !== undefined && v < opt.min) return err(o, at, `muss mindestens ${opt.min} sein (ist ${v})`, k), null;
    return v;
  };
  const list = (o: Obj, k: string, where: string[]): unknown[] | null => {
    const v = o[k];
    if (!Array.isArray(v)) return err(o, [...where, `„${k}“`], v === undefined ? 'fehlt – erwartet wird eine Liste [ … ]' : 'muss eine Liste [ … ] sein', k), null;
    return v;
  };
  const imagePath = (o: Obj, where: string[]) => {
    const p = str(o, 'bild', where);
    if (!p) return null;
    const path = p.replace(/\\/g, '/').replace(/^\.\//, '');
    if (path.startsWith('/') || path.split('/').includes('..') || /^[a-z]+:/i.test(path)) {
      err(o, [...where, '„bild“'], `„${p}“ muss ein Pfad innerhalb von welt/ sein, z. B. bilder/karte.png`, 'bild');
      return null;
    }
    const info = image(path);
    if (!info) {
      err(o, [...where, '„bild“'], `Datei welt/${path} fehlt oder ist kein lesbares Bild (PNG, JPG, WebP)`, 'bild');
      return null;
    }
    return { path, ...info };
  };

  if (!isObj(root)) return { welt: null, errors: [`${FILE}: die Datei muss mit { beginnen und die Listen "gruppen", "verbindungen", "figuren" enthalten`] };
  if (Array.isArray(root.bereiche) && root.gruppen === undefined) {
    return {
      welt: null,
      errors: [`${FILE}, Zeile ${lineOf(root, 'bereiche')}: „bereiche“ stehen jetzt innerhalb von „gruppen“ – jede Gruppe hat ein Bild mit x, y, breite und darin ihre Bereiche (siehe welt/LIESMICH.md)`],
    };
  }
  unknownFields(root, FIELDS.root, []);

  // ---------- Gruppen (Bilder), ihre Bereiche und deren Elemente ----------
  const gruppen: WeltGruppe[] = [];
  const bereiche: WeltBereich[] = [];
  const elemente: WeltElement[] = [];
  const gruppenIds = new Map<string, Obj>();
  const bereichIds = new Map<string, Obj>();
  const elementIds = new Map<string, { o: Obj; where: string[] }>();
  const names = new Map<string, Obj>();
  const bereichNames = new Map<string, Obj>();
  for (const [gi, g] of (list(root, 'gruppen', []) ?? []).entries()) {
    if (!isObj(g)) {
      errors.push(`${FILE}: „gruppen“ Nr. ${gi + 1} muss ein Objekt { … } sein`);
      continue;
    }
    const gLabel = typeof g.id === 'string' || typeof g.id === 'number' ? `Gruppe „${g.id}“` : `Gruppe Nr. ${gi + 1}`;
    const gw = [gLabel];
    unknownFields(g, FIELDS.gruppe, gw);
    const gid = idOf(g, gw);
    const img = imagePath(g, gw);
    const x = num(g, 'x', gw);
    const y = num(g, 'y', gw);
    const breite = num(g, 'breite', gw, { positive: true });
    if (gid !== null && gruppenIds.has(gid)) err(g, [...gw, '„id“'], `„${gid}“ gibt es schon (Zeile ${lineOf(gruppenIds.get(gid))})`, 'id');
    else if (gid !== null) gruppenIds.set(gid, g);
    const bList = list(g, 'bereiche', gw) ?? [];
    if (Array.isArray(g.bereiche) && bList.length === 0) err(g, [...gw, '„bereiche“'], 'enthält keine Bereiche', 'bereiche');
    if (gid !== null && img !== null && x !== null && y !== null && breite !== null) {
      gruppen.push({ id: gid, bild: img.path, x, y, breite, hoehe: (breite * img.height) / img.width });
    }

    for (const [bi, b] of bList.entries()) {
      if (!isObj(b)) {
        err(g, gw, `Bereich Nr. ${bi + 1} muss ein Objekt { … } sein`);
        continue;
      }
      const label = typeof b.name === 'string' && b.name.trim() ? `Bereich „${b.name.trim()}“` : `${gLabel}, Bereich Nr. ${bi + 1}`;
      const where = [label];
      unknownFields(b, FIELDS.bereich, where);
      const id = idOf(b, where);
      const name = str(b, 'name', where);
      const bonus = num(b, 'bonus', where, { int: true, min: 0 });
      if (id !== null && bereichIds.has(id)) err(b, [...where, '„id“'], `„${id}“ gibt es schon (Zeile ${lineOf(bereichIds.get(id))})`, 'id');
      else if (id !== null) bereichIds.set(id, b);
      if (name !== null) {
        const prev = bereichNames.get(norm(name));
        if (prev) err(b, [...where, '„name“'], `„${name}“ gibt es schon (Zeile ${lineOf(prev)})`, 'name');
        else bereichNames.set(norm(name), b);
      }
      const items = list(b, 'elemente', where) ?? [];
      if (Array.isArray(b.elemente) && items.length === 0) err(b, [...where, '„elemente“'], 'enthält keine Elemente', 'elemente');

      for (const [ei, e] of items.entries()) {
        if (!isObj(e)) {
          err(b, where, `Element Nr. ${ei + 1} muss ein Objekt { … } sein`);
          continue;
        }
        const ename = typeof e.name === 'string' && e.name.trim() ? ` (${e.name.trim()})` : '';
        const shownId = typeof e.id === 'string' || typeof e.id === 'number' ? String(e.id) : `Nr. ${ei + 1}`;
        const ew = [label, `Element ${shownId}${ename}`];
        unknownFields(e, FIELDS.element, ew);
        const eid = idOf(e, ew);
        const en = str(e, 'name', ew);
        const symRaw = str(e, 'symbol', ew);
        const ex = num(e, 'x', ew, { min: 0, max: 100 });
        const ey = num(e, 'y', ew, { min: 0, max: 100 });
        const fx = num(e, 'figurX', ew, { min: 0, max: 100, optional: true });
        const fy = num(e, 'figurY', ew, { min: 0, max: 100, optional: true });
        let ok = true;
        if (eid !== null && elementIds.has(eid)) {
          err(e, [...ew, '„id“'], `„${eid}“ gibt es schon (Zeile ${lineOf(elementIds.get(eid)!.o)})`);
          ok = false;
        } else if (eid !== null) elementIds.set(eid, { o: e, where: ew });
        if (en !== null) {
          const prev = names.get(norm(en));
          if (prev) {
            err(e, [...ew, '„name“'], `„${en}“ gibt es schon (Zeile ${lineOf(prev)})`);
            ok = false;
          } else names.set(norm(en), e);
        }
        const symbol = symRaw === null ? null : SYMBOLS[norm(symRaw)];
        if (symRaw !== null && !symbol) {
          err(e, [...ew, '„symbol“'], `„${symRaw}“ ist kein Symbol – erlaubt sind Fußvolk, Reiter, Kanone`);
          ok = false;
        }
        const hasFx = e.figurX !== undefined && e.figurX !== null;
        const hasFy = e.figurY !== undefined && e.figurY !== null;
        if (hasFx !== hasFy) {
          err(e, [...ew, hasFx ? '„figurY“' : '„figurX“'], 'figurX und figurY nur zusammen angeben oder beide weglassen');
          ok = false;
        }
        if (ok && id !== null && eid !== null && en !== null && symbol && ex !== null && ey !== null) {
          const flaeche = e.flaeche === undefined ? null : str(e, 'flaeche', ew);
          elemente.push({ ...(flaeche ? { flaeche } : {}), id: eid, bereich: id, name: en, symbol, x: ex, y: ey, figurX: fx, figurY: fy });
        }
      }
      if (id === null || name === null || bonus === null || gid === null) continue;
      bereiche.push({ id, name, bonus, gruppe: gid });
    }
  }
  if (Array.isArray(root.gruppen) && root.gruppen.length === 0) err(root, ['„gruppen“'], 'keine Gruppen eingetragen', 'gruppen');

  // ---------- Verbindungen: ["Von-ID", "Nach-ID", "Land" | "See"] ----------
  const verbindungen: WeltVerbindung[] = [];
  const pairs = new Map<string, unknown>();
  for (const [vi, v] of (list(root, 'verbindungen', []) ?? []).entries()) {
    const where = [`Verbindung Nr. ${vi + 1}`];
    if (!Array.isArray(v) || v.length !== 3) {
      err(Array.isArray(v) ? v : root.verbindungen, where, 'erwartet wird ["Von-ID", "Nach-ID", "Land" oder "See"]');
      continue;
    }
    const [a, b, artRaw] = v.map((x) => (typeof x === 'number' ? String(x) : x));
    let ok = true;
    for (const id of [a, b]) {
      if (typeof id !== 'string' || !elementIds.has(id)) {
        err(v, where, `Element „${String(id)}“ gibt es nicht`);
        ok = false;
      }
    }
    if (ok && a === b) {
      err(v, where, `„${a}“ ist mit sich selbst verbunden`);
      ok = false;
    }
    const art = typeof artRaw === 'string' ? ARTEN[norm(artRaw)] : undefined;
    if (!art) {
      err(v, where, `„${String(artRaw)}“ ist keine Art – erlaubt sind Land, See`);
      ok = false;
    }
    if (!ok) continue;
    const key = [a, b].sort().join('\u0000');
    if (pairs.has(key)) {
      err(v, where, `${a} – ${b} steht schon in Zeile ${lineOf(pairs.get(key))}`);
      continue;
    }
    pairs.set(key, v);
    verbindungen.push({ von: a as string, nach: b as string, art: art! });
  }

  // ---------- Figuren ----------
  const figuren: WeltFigur[] = [];
  const figurIds = new Map<string, Obj>();
  const figList = list(root, 'figuren', []) ?? [];
  for (const [fi, f] of figList.entries()) {
    if (!isObj(f)) {
      errors.push(`${FILE}: „figuren“ Nr. ${fi + 1} muss ein Objekt { … } sein`);
      continue;
    }
    const where = [typeof f.name === 'string' && f.name.trim() ? `Figur „${f.name.trim()}“` : `Figur Nr. ${fi + 1}`];
    unknownFields(f, FIELDS.figur, where);
    const id = idOf(f, where);
    const name = str(f, 'name', where);
    const img = imagePath(f, where);
    if (id !== null && figurIds.has(id)) {
      err(f, [...where, '„id“'], `„${id}“ gibt es schon (Zeile ${lineOf(figurIds.get(id))})`);
      continue;
    }
    if (id !== null) figurIds.set(id, f);
    if (id === null || name === null || img === null) continue;
    figuren.push({ id, name, bild: img.path });
  }
  if (Array.isArray(root.figuren) && figList.length < MIN_FIGUREN) {
    err(root.figuren, ['„figuren“'], `mindestens ${MIN_FIGUREN} Figuren nötig (eine je Spieler), eingetragen sind ${figList.length}`);
  }

  // ---------- Ganze Welt (nur sinnvoll, wenn die Einzelteile stimmen) ----------
  if (errors.length === 0) {
    if (elemente.length < MIN_ELEMENTE || elemente.length > MAX_ELEMENTE) {
      errors.push(`${FILE}: zwischen ${MIN_ELEMENTE} und ${MAX_ELEMENTE} Elemente nötig (für 2 bis 6 Spieler), eingetragen sind ${elemente.length}`);
    }
    const nb = new Map(elemente.map((e) => [e.id, [] as string[]]));
    for (const v of verbindungen) {
      nb.get(v.von)!.push(v.nach);
      nb.get(v.nach)!.push(v.von);
    }
    const lonely = elemente.filter((e) => nb.get(e.id)!.length === 0);
    for (const e of lonely) {
      const { o, where } = elementIds.get(e.id)!;
      err(o, where, 'hat keine Verbindung in „verbindungen“');
    }
    if (lonely.length === 0 && elemente.length) {
      const seen = new Set([elemente[0].id]);
      const queue = [elemente[0].id];
      while (queue.length) for (const n of nb.get(queue.shift()!)!) if (!seen.has(n)) (seen.add(n), queue.push(n));
      const cut = elemente.filter((e) => !seen.has(e.id));
      if (cut.length) {
        const shown = cut.slice(0, 12).map((e) => `${e.id} (${e.name})`).join(', ');
        errors.push(`${FILE}, „verbindungen“: nicht alle Elemente sind erreichbar – von ${elemente[0].id} (${elemente[0].name}) aus fehlen ${cut.length}: ${shown}${cut.length > 12 ? ' …' : ''}`);
      }
    }
  }

  return errors.length ? { welt: null, errors } : { welt: { gruppen, bereiche, elemente, verbindungen, figuren }, errors };
}
