// Ersatz für das Vite-Modul „virtual:welt“ auf dem Server (wrangler: alias in wrangler.jsonc).
// welt.gen.json schreibt scripts/welt-server.ts aus welt/welt.json.
import type { WeltModul } from '../src/welt/types';
import data from './welt.gen.json';

export default data as WeltModul;
