import { useEffect, useRef, useState } from 'react';
import { newMemo } from '../engine/ai';
import { applyAction, GameError, type Action, type GameState } from '../engine/game';
import { applyAi, planAi } from '../engine/pacing';
import { GameScreen } from './GameScreen';
import { MAP_ID } from '../engine/map';

export const SAVE_KEY = 'conqueror.save';

/** Spiel an einem Gerät: Spielstand und Computergegner laufen im Browser, der Stand wird gespeichert. */
export function LocalGame({ initial, onQuit }: { initial: GameState; onQuit: (force?: boolean) => void }) {
  const [game, setGame] = useState(initial);
  const [fast, setFast] = useState(() => localStorage.getItem('conqueror.fast') === '1');
  const memo = useRef(newMemo());
  const lastTurn = useRef('');

  useEffect(() => {
    if (game.phase.kind === 'ended') localStorage.removeItem(SAVE_KEY);
    else localStorage.setItem(SAVE_KEY, JSON.stringify({ ...game, mapId: MAP_ID }));
  }, [game]);

  const send = (action: Action): string | null => {
    try {
      setGame(applyAction(game, action, Date.now()));
      return null;
    } catch (e) {
      if (e instanceof GameError) return e.message;
      throw e;
    }
  };

  const aiTurn = game.phase.kind !== 'ended' && game.players[game.current].kind === 'ai';
  useEffect(() => {
    if (game.phase.kind === 'defend') {
      const timer = setTimeout(() => setGame(applyAction(game, { type: 'defend' }, Date.now())),
        Math.max(0, game.phase.deadline - Date.now()));
      return () => clearTimeout(timer);
    }
    if (!aiTurn) return;
    const turnKey = `${game.turn}-${game.current}-${game.phase.kind === 'setup' ? 's' : 'm'}`;
    const plan = planAi(game, memo.current, lastTurn.current !== turnKey && game.phase.kind !== 'setup' && game.phase.kind !== 'draft');
    lastTurn.current = turnKey;
    const t = setTimeout(() => setGame(applyAi(game, plan.action, Date.now())), fast ? Math.round(plan.delay * 0.25) : plan.delay);
    return () => clearTimeout(t);
  }, [game, aiTurn, fast]);

  const toggleFast = () =>
    setFast((f) => {
      localStorage.setItem('conqueror.fast', f ? '0' : '1');
      return !f;
    });

  return <GameScreen game={game} send={send} fast={{ on: fast, toggle: toggleFast }} onQuit={onQuit} />;
}
