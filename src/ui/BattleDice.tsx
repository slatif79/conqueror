import { useEffect, type CSSProperties } from 'react';
import type { Battle, GameState } from '../engine/game';
import { MAP } from '../engine/map';
import { playDiceSound } from './sound';

const PIPS: Record<number, number[]> = {
  1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};
const FACES = [
  { value: 1, cls: 'front' }, { value: 6, cls: 'back' }, { value: 3, cls: 'right' },
  { value: 4, cls: 'left' }, { value: 2, cls: 'top' }, { value: 5, cls: 'bottom' },
];
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };

function Die({ value, seed, delay, kind, lost }: { value: number; seed: number; delay: number; kind: 'att' | 'def'; lost: boolean }) {
  const [x, y] = SHOW[value];
  const a = 2 + (seed % 3);
  const b = 2 + ((seed >> 2) % 2);
  const style = {
    '--final': `rotateX(${x + a * 360}deg) rotateY(${y + b * 360}deg)`,
    animationDelay: `${delay}ms`,
  } as CSSProperties;
  return (
    <div className={`die3d-wrap ${kind} ${lost ? 'lost' : ''}`} style={{ animationDelay: `${delay}ms` }}>
      <div className="die3d" style={style}>
        {FACES.map((f) => (
          <div key={f.cls} className={`die3d-face ${f.cls}`}>
            {Array.from({ length: 9 }, (_, i) => <span key={i} className={PIPS[f.value].includes(i) ? 'pip on' : 'pip'} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Würfel des letzten Angriffs: Angreifer links, Verteidiger rechts */
export function BattleDice({ game, battle }: { game: GameState; battle: Battle }) {
  useEffect(() => playDiceSound(), [battle.id]);
  const att = game.players[battle.attacker];
  const def = game.players[battle.defender];
  // Welcher Würfel hat verloren? (paarweise verglichen)
  const pairs = Math.min(battle.attDice.length, battle.defDice.length);
  const attLost = battle.attDice.map((v, i) => i < pairs && v <= battle.defDice[i]);
  const defLost = battle.defDice.map((v, i) => i < pairs && battle.attDice[i] > v);
  return (
    <div className="battle" key={battle.id}>
      <div className="battle-head">
        <span style={{ color: att.color }}>{MAP.territories[battle.from].name}</span>
        <span className="muted">⚔</span>
        <span style={{ color: def.color }}>{MAP.territories[battle.to].name}</span>
      </div>
      <div className="battle-dice">
        <div className="dice-col">
          {battle.attDice.map((v, i) => <Die key={i} value={v} seed={battle.id * 3 + i} delay={i * 80} kind="att" lost={attLost[i]} />)}
        </div>
        <div className="dice-col">
          {battle.defDice.map((v, i) => <Die key={i} value={v} seed={battle.id * 5 + i + 1} delay={60 + i * 80} kind="def" lost={defLost[i]} />)}
        </div>
      </div>
      <div className="battle-result">
        <span>−{battle.attLoss}</span>
        <span className="muted small">{battle.rounds > 1 ? `${battle.rounds} Würfe` : ''}</span>
        <span>−{battle.defLoss}</span>
      </div>
      {battle.conquered && <div className="battle-won" style={{ color: att.color }}>Erobert!</div>}
    </div>
  );
}
