import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { weltPlugin } from './welt-plugin.ts';

// Die Tests benutzen die feste Testwelt und lesen welt/welt.json nicht.
// welt.json prüft der Build. Nur die KI-Messung (SIM=…) läuft auf der echten Karte.
const echteWelt = !!process.env.SIM;

export default defineConfig({
  plugins: echteWelt ? [weltPlugin()] : [],
  resolve: {
    alias: echteWelt ? {} : { 'virtual:welt': fileURLToPath(new URL('./src/test/testwelt.ts', import.meta.url)) },
  },
});
