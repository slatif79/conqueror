import { useEffect, useState } from 'react';
import { COLOR_NAMES, PLAYER_COLORS, type AiLevel, type Options, type PlayerConfig, type PlayerKind } from '../engine/game';
import { missionsAvailable } from '../engine/missions';
import { MAP } from '../engine/map';
import { findOpenGames, type OpenGame } from '../online/useRoom';
import { RulesDialog } from './Dialogs';

export const LEVEL_LABEL: Record<AiLevel, string> = { easy: 'Leicht', medium: 'Mittel', hard: 'Schwer' };
export const LEVELS: AiLevel[] = ['easy', 'medium', 'hard'];

interface Seat {
  name: string;
  kind: PlayerKind;
  level: AiLevel;
  /** gewünschte Figur (gilt nur für Menschen; Computergegner bekommen eine freie) */
  figure: number;
}

/** Figuren verteilen: Menschen behalten ihre Wahl, Computergegner bekommen der Reihe nach freie */
export function assignFigures(seats: Seat[]): number[] {
  const count = MAP.figures.length;
  const used = new Set<number>();
  const res: number[] = [];
  seats.forEach((s, i) => {
    if (s.kind === 'human' && s.figure >= 0 && s.figure < count && !used.has(s.figure)) {
      res[i] = s.figure;
      used.add(s.figure);
    }
  });
  seats.forEach((_, i) => {
    if (res[i] !== undefined) return;
    const f = Array.from({ length: count }, (_, k) => k).find((k) => !used.has(k)) ?? 0;
    res[i] = f;
    used.add(f);
  });
  return res;
}

function FigureImg({ figure, size = 26 }: { figure: number; size?: number }) {
  const f = MAP.figures[figure];
  return f ? <img src={f.href} alt={f.name} title={f.name} width={size} height={size} className="fig-img" /> : null;
}
export { FigureImg };

const SEATS_KEY = 'conqueror.seats';
const INITIAL: Seat[] = PLAYER_COLORS.map((_, i) => ({ name: i === 0 ? 'Spieler 1' : COLOR_NAMES[i], kind: i === 0 ? 'human' : 'ai', level: 'medium', figure: i }));

function loadSeats(): { count: number; seats: Seat[]; options: Options } {
  try {
    const s = JSON.parse(localStorage.getItem(SEATS_KEY) ?? '');
    if (s && Array.isArray(s.seats) && s.seats.length === 6) {
      // ältere Einstellungen kennen noch keine Figuren
      return { ...s, seats: s.seats.map((seat: Seat, i: number) => ({ ...seat, figure: typeof seat.figure === 'number' ? seat.figure : i })) };
    }
  } catch {
    /* erster Start */
  }
  return { count: 4, seats: INITIAL, options: { cardValues: 'rising', goal: 'domination', setup: 'manual' } };
}

export function Choice<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, label]) => (
        <button key={v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export function goalChoices(count: number): [Options['goal'], string][] {
  const choices: [Options['goal'], string][] = [['domination', 'Weltherrschaft'], ['quick', 'Schnell (70 %)']];
  if (count >= 3 && missionsAvailable) choices.push(['mission', 'Geheime Mission']);
  return choices;
}

export function SetupScreen({ onStart, savedGame, onContinue, onEditor, onOnline, onOpenGame }: {
  onStart: (players: PlayerConfig[], opts: Options) => void;
  onOnline: () => void;
  /** Laufendes Online-Spiel wieder öffnen */
  onOpenGame: (code: string) => void;
  /** Beschreibung eines gespeicherten Spiels, falls vorhanden */
  savedGame: string | null;
  onContinue: () => void;
  /** nur im lokalen Dev-Server */
  onEditor?: () => void;
}) {
  const initial = loadSeats();
  const [count, setCount] = useState(initial.count);
  const [seats, setSeats] = useState<Seat[]>(initial.seats);
  const [options, setOptions] = useState<Options>(initial.options);
  const [showRules, setShowRules] = useState(false);
  const [openGames, setOpenGames] = useState<OpenGame[]>([]);
  useEffect(() => {
    let current = true;
    findOpenGames().then((g) => current && setOpenGames(g));
    return () => {
      current = false;
    };
  }, []);
  const active = seats.slice(0, count);
  const humans = active.filter((s) => s.kind === 'human').length;
  const figures = assignFigures(active);

  const update = (i: number, patch: Partial<Seat>) => setSeats((ss) => ss.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const opt = <K extends keyof Options>(k: K) => (v: Options[K]) => setOptions((o) => ({ ...o, [k]: v }));

  const start = () => {
    localStorage.setItem(SEATS_KEY, JSON.stringify({ count, seats, options }));
    onStart(
      active.map((s, i) => ({ name: s.name.trim() || (s.kind === 'ai' ? COLOR_NAMES[i] : `Spieler ${i + 1}`), kind: s.kind, level: s.level, figure: figures[i] })),
      options,
    );
  };

  return (
    <div className="setup">
      <div className="setup-card">
        <h1>⚔ Conqueror</h1>
        <p className="muted">Erobere die Welt: Armeen setzen, würfeln, Kontinente halten.</p>

        {openGames.map((g) => (
          <button key={g.code} className="wide open-game" onClick={() => onOpenGame(g.code)}>
            <span>🌐 Online-Spiel fortsetzen{g.paused ? ' (pausiert)' : ''}</span>
            <span className="muted small">Raum {g.code}{g.partners.length ? ` · mit ${g.partners.join(', ')}` : ''}</span>
          </button>
        ))}
        <button className="wide online-btn" onClick={onOnline}>🌐 Online spielen – jeder an seinem Gerät</button>

        {savedGame && (
          <button className="wide open-game" onClick={onContinue}>
            <span>▶ Spiel fortsetzen</span>
            <span className="muted small">{savedGame}</span>
          </button>
        )}

        <h2>Anzahl Spieler</h2>
        <div className="segmented">
          {[2, 3, 4, 5, 6].map((n) => (
            <button key={n} className={n === count ? 'active' : ''} onClick={() => {
              if (n === 2 && options.goal === 'mission') opt('goal')('domination');
              setCount(n);
            }}>{n}</button>
          ))}
        </div>

        <h2>Spieler</h2>
        {active.map((seat, i) => (
          <div key={i} className="seat">
            <div className="player-row">
              <span className="dot" style={{ background: PLAYER_COLORS[i] }} />
              <FigureImg figure={figures[i]} />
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
            {seat.kind === 'human' && (
              <div className="fig-pick" role="radiogroup" aria-label={`Figur für ${seat.name}`}>
                {MAP.figures.map((f) => {
                  // Figuren anderer Menschen sind vergeben; Computergegner weichen aus
                  const takenBy = active.findIndex((o, j) => j !== i && o.kind === 'human' && figures[j] === f.id);
                  return (
                    <button
                      key={f.id}
                      role="radio"
                      aria-checked={figures[i] === f.id}
                      className={figures[i] === f.id ? 'active' : ''}
                      disabled={takenBy >= 0}
                      title={takenBy >= 0 ? `${f.name} – schon vergeben` : f.name}
                      onClick={() => update(i, { figure: f.id })}
                    >
                      <img src={f.href} alt={f.name} />
                    </button>
                  );
                })}
              </div>
            )}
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
        <Choice value={options.setup} options={[['draft', 'Länder wählen'], ['manual', 'Armeen setzen'], ['random', 'Alles zufällig']]} onChange={opt('setup')} />
        <h2>Kartenwerte</h2>
        <Choice value={options.cardValues} options={[['rising', 'Steigend'], ['fixed', 'Fest']]} onChange={opt('cardValues')} />
        <h2>Spielziel</h2>
        <Choice value={options.goal} options={goalChoices(count)} onChange={opt('goal')} />

        {humans === 0 && <p className="error small">Mindestens ein Mensch muss mitspielen.</p>}
        {humans > 1 && <p className="muted small">Mehrere Menschen spielen abwechselnd an diesem Gerät.</p>}

        <button className="primary wide" disabled={humans === 0} onClick={start}>Spiel starten</button>
        <button className="wide link-btn" onClick={() => setShowRules(true)}>📖 Spielregeln</button>
        {MAP.territories[0]?.kontur && (
          <p className="muted small">
            <a href="https://commons.wikimedia.org/wiki/File:Risk_board.svg" target="_blank" rel="noreferrer">Kartengeometrie von Gr0gmint</a>
            {' · '}Relief und deutsche Beschriftung von ChatGPT für Soleiman Latif{' · '}
            <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>
          </p>
        )}
        {onEditor && <button className="wide link-btn" onClick={onEditor}>🛠 Welt-Editor (nur lokal)</button>}
      </div>
      {showRules && <RulesDialog onClose={() => setShowRules(false)} />}
    </div>
  );
}
