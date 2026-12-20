// Tempo der Computergegner: erst die Aktion bestimmen, dann je nach Art kurz warten.
import { aiAction, type AiMemo } from './ai';
import { applyAction, type Action, type GameState } from './game';

const DELAY: Record<Action['type'], number> = {
  place: 450,
  unplace: 200,
  trade: 1100,
  endReinforce: 500,
  attack: 800,
  blitz: 1000,
  occupy: 600,
  endAttack: 500,
  fortify: 900,
  endTurn: 500,
};

/** Wartezeit vor dem ersten Schritt eines Zuges – Zeit für den Schriftzug */
export const TURN_START = 1300;

export interface AiPlan {
  action: Action;
  delay: number;
}

/** Nächste KI-Aktion mit Wartezeit davor */
export function planAi(g: GameState, memo: AiMemo, newTurn: boolean): AiPlan {
  let action: Action;
  try {
    action = aiAction(g, memo);
  } catch (e) {
    console.error('KI-Fehler', e);
    action = g.phase.kind === 'attack' ? { type: 'endAttack' } : { type: 'endTurn' };
  }
  const setupPlace = g.phase.kind === 'setup';
  const delay = setupPlace ? 220 : DELAY[action.type] + (newTurn ? TURN_START : 0);
  return { action, delay };
}

/** Aktion ausführen; bei einem Fehler das Spiel mit einer sicheren Aktion weiterführen */
export function applyAi(g: GameState, action: Action): GameState {
  try {
    return applyAction(g, action);
  } catch (e) {
    console.error('KI-Fehler', e, action);
    for (const fallback of [{ type: 'endAttack' }, { type: 'endTurn' }, { type: 'occupy', count: 999 }] as Action[]) {
      try {
        return applyAction(g, fallback);
      } catch {
        /* nächster Versuch */
      }
    }
    return g;
  }
}
