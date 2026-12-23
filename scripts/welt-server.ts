// Baut die Welt aus welt/welt.json für den Online-Server ein: schreibt server/welt.gen.json.
// Läuft automatisch vor `npm run server:dev` und `npm run server:deploy` (Node führt TypeScript direkt aus).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWelt } from '../welt-plugin.ts';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { welt, errors } = readWelt(path.join(root, 'welt'));
if (!welt) {
  console.error(`Die Welt in welt/welt.json ist ungültig:\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
// Bilder braucht der Server nicht – nur Gebiete, Nachbarn, Kontinente, Symbole und Figuren
fs.writeFileSync(path.join(root, 'server', 'welt.gen.json'), JSON.stringify({ ok: true, welt }));
console.log(`Welt für den Server: ${welt.gruppen.length} Bilder, ${welt.bereiche.length} Bereiche, ${welt.elemente.length} Elemente, ${welt.verbindungen.length} Verbindungen`);
