import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { weltPlugin } from './welt-plugin.ts';

export default defineConfig({
  plugins: [react(), weltPlugin()],
  base: './',
});
