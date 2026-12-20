import { useState } from 'react';
import { COLOR_NAMES, PLAYER_COLORS, type AiLevel, type Options, type PlayerConfig, type PlayerKind } from '../engine/game';
import { RulesDialog } from './Dialogs';

export const LEVEL_LABEL: Record<AiLevel, string> = { easy: 'Leicht', medium: 'Mittel', hard: 'Schwer' };
const LEVELS: AiLevel[] = ['easy', 'medium', 'hard'];

interface Seat {
  name: string;
  kind: PlayerKind;
  level: AiLevel;
}

const SEATS_KEY = 'conqueror.seats';
const INITIAL: Seat[] = PLAYER_COLORS.map((_, i) => ({ name: i === 0 ? 'Spieler 1' : COLOR_NAMES[i], kind: i === 0 ? 'human' : 'ai', level: 'medium' }));

function loadSeats(): { count: number; seats: Seat[]; options: Options } {
  try {
    const s = JSON.parse(localStorage.getItem(SEATS_KEY) ?? '');
    if (s && Array.isArray(s.seats) && s.seats.length === 6) return s;
  } catch {
    /* erster Start */
  }
  return { count: 4, seats: INITIAL, options: { cardValues: 'rising', goal: 'domination', setup: 'manual' } };
}

function Choice<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, label]) => (
        <button key={v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export function SetupScreen({ onStart, savedGame, onContinue }: {
  onStart: (players: PlayerConfig[], opts: Options) => void;
  /** Beschreibung eines gespeicherten Spiels, falls vorhanden */
  savedGame: string | null;
  onContinue: () => void;
}) {
  const initial = loadSeats();
  const [count, setCount] = useState(initial.count);
  const [seats, setSeats] = useState<Seat[]>(initial.seats);
  const [options, setOptions] = useState<Options>(initial.options);
  const [showRules, setShowRules] = useState(false);
  const active = seats.slice(0, count);
  const humans = active.filter((s) => s.kind === 'human').length;

  const update = (i: number, patch: Partial<Seat>) => setSeats((ss) => ss.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const opt = <K extends keyof Options>(k: K) => (v: Options[K]) => setOptions((o) => ({ ...o, [k]: v }));

  const start = () => {
    localStorage.setItem(SEATS_KEY, JSON.stringify({ count, seats, options }));
    onStart(
      active.map((s, i) => ({ name: s.name.trim() || (s.kind === 'ai' ? COLOR_NAMES[i] : `Spieler ${i + 1}`), kind: s.kind, level: s.level })),
      options,
    );
  };

  return (
    <div className="setup">
      <div className="setup-card">
        <h1>⚔ Conqueror</h1>
        <p className="muted">Erobere die Welt: Armeen setzen, würfeln, Kontinente halten.</p>

        {savedGame && (
          <button className="wide open-game" onClick={onContinue}>
            <span>▶ Spiel fortsetzen</span>
            <span className="muted small">{savedGame}</span>
          </button>
        )}

        <h2>Anzahl Spieler</h2>
        <div className="segmented">
          {[2, 3, 4, 5, 6].map((n) => (
            <button key={n} className={n === count ? 'active' : ''} onClick={() => setCount(n)}>{n}</button>
          ))}
        </div>

        <h2>Spieler</h2>
        {active.map((seat, i) => (
          <div key={i} className="seat">
            <div className="player-row">
              <span className="dot" style={{ background: PLAYER_COLORS[i] }} />
              <input
                value={seat.name}
                maxLength={16}
                aria-label={`Name Spieler ${i + 1}`}
                onChange={(e) => update(i, { name: e.target.value })}
                onFocus={(e) => e.target.select()}
              />
              <div className="segmented mini kind-toggle">
                <button className={seat.kind === 'human' ? 'active' : ''} onClick={() => update(i, { kind: 'human' })} title="Mensch" aria-label="Mensch">👤</button>
                <button className={seat.kind === 'ai' ? 'active' : ''} onClick={() => update(i, { kind: 'ai' })} title="Computergegner" aria-label="Computergegner">🤖</button>
              </div>
            </div>
            {seat.kind === 'ai' && (
              <div className="segmented mini level-row">
                {LEVELS.map((l) => (
                  <button key={l} className={seat.level === l ? 'active' : ''} onClick={() => update(i, { level: l })}>{LEVEL_LABEL[l]}</button>
                ))}
              </div>
            )}
          </div>
        ))}

        <h2>Startaufstellung</h2>
        <Choice value={options.setup} options={[['manual', 'Selbst setzen'], ['random', 'Zufällig']]} onChange={opt('setup')} />
        <h2>Kartenwerte</h2>
        <Choice value={options.cardValues} options={[['rising', 'Steigend'], ['fixed', 'Fest']]} onChange={opt('cardValues')} />
        <h2>Spielziel</h2>
        <Choice value={options.goal} options={[['domination', 'Weltherrschaft'], ['quick', 'Schnell (70 %)']]} onChange={opt('goal')} />

        {humans === 0 && <p className="error small">Mindestens ein Mensch muss mitspielen.</p>}
        {humans > 1 && <p className="muted small">Mehrere Menschen spielen abwechselnd an diesem Gerät.</p>}

        <button className="primary wide" disabled={humans === 0} onClick={start}>Spiel starten</button>
        <button className="wide link-btn" onClick={() => setShowRules(true)}>📖 Spielregeln</button>
      </div>
      {showRules && <RulesDialog onClose={() => setShowRules(false)} />}
    </div>
  );
}
