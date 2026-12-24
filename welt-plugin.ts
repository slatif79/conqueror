// Vite-Plugin: liest welt/welt.json, prüft sie und stellt sie dem Spiel als Modul „virtual:welt“ bereit.
// - Beim Bauen bricht eine ungültige Welt den Build mit allen Fehlern ab.
// - Im Dev-Server zeigt das Spiel die Fehlerliste; Änderungen in welt/ laden die Seite neu.
// - Nur im Dev-Server: POST /__welt/save schreibt Positionen aus dem Editor zurück in welt.json.

import fs from 'node:fs';
import path from 'node:path';
import { imageSize } from 'image-size';
import type { Plugin } from 'vite';
import { formatJson, parseJson } from './src/welt/json.ts';
import type { Welt, WeltPositionen } from './src/welt/types.ts';
import { FILE, validateWelt } from './src/welt/validate.ts';

const ID = 'virtual:welt';
const RESOLVED = '\0virtual:welt';

export function readWelt(dir: string) {
  const file = path.join(dir, FILE);
  if (!fs.existsSync(file)) return { welt: null, errors: [`Datei welt/${FILE} fehlt`] };
  return validateWelt(fs.readFileSync(file, 'utf8'), (p) => {
    try {
      const s = imageSize(fs.readFileSync(path.join(dir, p)));
      return s.width && s.height ? { width: s.width, height: s.height } : null;
    } catch {
      return null;
    }
  });
}

const RELIEF = 'bilder/Weltkarte_Relief.svg';

// Nur die Originalpfade der flachen Ebene übernehmen, keine Texturen oder SVG-Markup.
export function attachRelief(welt: Welt, svg: string) {
  const box = svg.match(/<svg\b[^>]* viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const layer = svg.match(/<g id="territories" transform="(translate\([-,.\d ]+\))"[^>]*>([\s\S]*?)<\/g>/);
  if (!box || !layer || !+box[1] || !+box[2]) throw new Error('Reliefkarte: viewBox oder Ebene territories fehlt');
  const paths = new Map<string, { d: string; label: string }>();
  for (const [tag] of layer[2].matchAll(/<path\b[^>]+>/g)) {
    const id = tag.match(/ id="([^"]+)"/)?.[1];
    const d = tag.match(/ d="([^"]+)"/)?.[1];
    const label = tag.match(/ data-name="([^"]+)"/)?.[1];
    if (!id || !d || !label || paths.has(id) || tag.includes(' transform=')) throw new Error('Ungültiger Reliefpfad: ' + id);
    paths.set(id, { d, label });
  }
  const [g] = welt.gruppen;
  if (welt.gruppen.length !== 1 || paths.size !== 42) throw new Error('Reliefkarte benötigt eine Gruppe mit 42 Flächen');
  const transform = `translate(${g.x} ${g.y}) scale(${g.breite / +box[1]} ${g.hoehe / +box[2]}) ${layer[1]}`;
  for (const e of welt.elemente) {
    const path = paths.get(e.flaeche ?? '');
    if (!path) throw new Error('Fehlende oder doppelte Relief-Fläche für ' + e.name);
    e.kontur = { ...path, transform };
    paths.delete(e.flaeche!);
  }
  if (paths.size) throw new Error('Nicht zugeordnete Relief-Flächen: ' + [...paths.keys()].join(', '));
}

type Obj = Record<string, unknown>;

/** Positionen aus dem Editor in welt.json übernehmen – alles andere bleibt, wie es ist */
function savePositions(dir: string, pos: WeltPositionen) {
  const file = path.join(dir, FILE);
  type Bereich = Obj & { elemente: Obj[] };
  const root = parseJson(fs.readFileSync(file, 'utf8')).value as { gruppen: (Obj & { bereiche: Bereich[] })[]; verbindungen: unknown[] };
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const gruppen = new Map(pos.gruppen.map((g) => [g.id, g]));
  const elemente = new Map(pos.elemente.map((e) => [e.id, e]));
  for (const g of root.gruppen) {
    const p = gruppen.get(String(g.id));
    if (p) Object.assign(g, { x: round(p.x), y: round(p.y), breite: round(p.breite) });
  }
  for (const b of root.gruppen.flatMap((g) => g.bereiche)) {
    for (const e of b.elemente) {
      const q = elemente.get(String(e.id));
      if (!q) continue;
      Object.assign(e, { x: round(q.x), y: round(q.y) });
      if (q.figurX === null || q.figurY === null) {
        delete e.figurX;
        delete e.figurY;
      } else Object.assign(e, { figurX: round(q.figurX), figurY: round(q.figurY) });
    }
  }
  // Verbindungen: unveränderte Einträge bleiben genau so geschrieben wie vorher, neue kommen hinten dazu
  const pairKey = (a: unknown, b: unknown) => [String(a), String(b)].sort().join('\u0000');
  const old = new Map<string, unknown[]>();
  for (const v of root.verbindungen ?? []) if (Array.isArray(v) && v.length === 3) old.set(pairKey(v[0], v[1]), v);
  root.verbindungen = pos.verbindungen.map((v) => {
    const art = v.art === 'see' ? 'See' : 'Land';
    const prev = old.get(pairKey(v.von, v.nach));
    return prev && String(prev[2]).toLowerCase() === v.art ? prev : [v.von, v.nach, art];
  });
  // Erst in eine Hilfsdatei schreiben, dann ersetzen – so bleibt bei einem Fehler das Original heil
  const tmp = path.join(dir, `.${FILE}.tmp`);
  fs.writeFileSync(tmp, formatJson(root) + '\n');
  fs.renameSync(tmp, file);
}

export function weltPlugin(): Plugin {
  let dir = '';
  let build = false;
  return {
    name: 'conqueror-welt',
    configResolved(c) {
      dir = path.join(c.root, 'welt');
      build = c.command === 'build';
    },
    resolveId(id) {
      return id === ID ? RESOLVED : undefined;
    },
    load(id) {
      if (id !== RESOLVED) return;
      this.addWatchFile(path.join(dir, FILE));
      const { welt, errors } = readWelt(dir);
      if (!welt) {
        if (build) this.error(`Die Welt in welt/${FILE} ist ungültig:\n- ${errors.join('\n- ')}`);
        return `export default ${JSON.stringify({ ok: false, errors })};`;
      }
      if (welt.elemente.some((e) => e.flaeche)) {
        const file = path.join(dir, RELIEF);
        this.addWatchFile(file);
        attachRelief(welt, fs.readFileSync(file, 'utf8'));
      }
      // Bilder als Assets einbinden: im Build mit Hash-Namen, im Dev direkt aus welt/
      const files = [...new Set([...welt.gruppen.map((g) => g.bild), ...welt.figuren.map((f) => f.bild)])];
      const imports = files.map((f, i) => `import img${i} from ${JSON.stringify(`/welt/${f}`)};`).join('\n');
      const map = `const IMG = {${files.map((f, i) => `${JSON.stringify(f)}: img${i}`).join(', ')}};`;
      return `${imports}
${map}
const welt = ${JSON.stringify(welt)};
for (const g of welt.gruppen) g.bild = IMG[g.bild];
for (const f of welt.figuren) f.bild = IMG[f.bild];
export default { ok: true, welt };`;
    },
    configureServer(server) {
      server.watcher.add(dir);
      const onChange = (file: string) => {
        if (!file.startsWith(dir) || path.basename(file).startsWith('.')) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('change', onChange);
      server.watcher.on('add', onChange);
      server.watcher.on('unlink', onChange);

      server.middlewares.use('/__welt/save', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          res.setHeader('Content-Type', 'application/json');
          try {
            savePositions(dir, JSON.parse(body) as WeltPositionen);
            res.end(JSON.stringify({ ok: true }));
          } catch (e) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: (e as Error).message }));
          }
        });
      });
    },
  };
}
