/** Soundeffekte (Würfeln). Ein/Aus wird im Browser gespeichert. */
const KEY = 'conqueror.sound';
let enabled = localStorage.getItem(KEY) !== '0';
const dice = new Audio('sounds/wuerfel.mp3');
dice.preload = 'auto';

export const isSoundOn = () => enabled;

export function setSoundEnabled(on: boolean) {
  enabled = on;
  localStorage.setItem(KEY, on ? '1' : '0');
}

export function playDiceSound() {
  if (!enabled) return;
  dice.currentTime = 0;
  dice.volume = 0.6;
  // Browser blockieren Ton ohne vorherige Nutzeraktion – dann eben still
  dice.play().catch(() => {});
}
