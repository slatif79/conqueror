/// <reference types="vite/client" />

declare module 'virtual:welt' {
  const welt: import('./welt/types').WeltModul;
  export default welt;
}
