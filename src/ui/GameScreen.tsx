import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  actor, armyCount, attackTargets, canAttackFrom, fortifyTargets, mustTrade, ownedContinents, QUICK_GOAL,
  reinforcementsFor, territoriesOf, territoryCount, type Action, type GameState,
} from '../engine/game';
import { MAP, TERRITORY_COUNT } from '../engine/map';
import { winProbability } from '../engine/odds';
import { BattleDice } from './BattleDice';
import { CardsDialog, GameOver, MissionCard, LogDialog, RulesDialog } from './Dialogs';
import { MapView, type Highlight } from './MapView';
import { FigureImg, LEVEL_LABEL } from './SetupScreen';
import { isSoundOn, setSoundEnabled } from './sound';

type PlaceMode = 1 | 5 | 'all';

function PlayerList({ game, seat, aiSeats, offlineSeats }: { game: GameState; seat?: number; aiSeats: number[]; offlineSeats: number[] }) {
  return (
    <div className="players">
      {game.players.map((pl, i) => {
        const income = pl.alive ? reinforcementsFor(game, i).total : 0;
        return (
          <div key={i} className={`player ${i === game.current ? 'current' : ''} ${pl.alive ? '' : 'out'}`} style={{ borderColor: i === game.current ? pl.color : 'transparent' }}>
            <span className="dot" style={{ background: pl.color }} />
            <FigureImg figure={pl.figure} size={22} />
            <span className="pname">{pl.name}{i === seat && <span className="muted"> (du)</span>}</span>
            {pl.kind === 'ai' && <span className="level-tag">{LEVEL_LABEL[pl.level]}</span>}
            {pl.kind === 'human' && aiSeats.includes(i) && <span className="level-tag" title="Abwesend – die KI spielt für diesen Platz">🤖 KI</span>}
            {pl.kind === 'human' && !aiSeats.includes(i) && offlineSeats.includes(i) && <span className="level-tag offline" title="Nicht verbunden">getrennt</span>}
            {pl.alive ? (
              <span className="pstats">
                <span title="Gebiete">🏴 {territoryCount(game, i)}</span>
                <span title="Armeen">⚔ {armyCount(game, i)}</span>
                <span title="Karten">🂠 {pl.cards.length}</span>
                <span title="Verstärkung pro Zug" className="muted">+{income}</span>
              </span>
            ) : (
              <span className="muted small">ausgeschieden</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ContinentLegend({ game, onHover }: { game: GameState; onHover: (k: number | null) => void }) {
  return (
    <div className="continents">
      {MAP.continents.map((k) => {
        const owners = k.territories.map((t) => game.owner[t]);
        const holder = owners[0] >= 0 && owners.every((o) => o === owners[0]) ? owners[0] : null;
        return (
          <button
            key={k.id}
            className="continent"
            onPointerEnter={() => onHover(k.id)}
            onPointerLeave={() => onHover(null)}
            onFocus={() => onHover(k.id)}
            onBlur={() => onHover(null)}
            title={`${k.name}: ${k.territories.length} Gebiete, +${k.bonus} Armeen pro Zug`}
          >
            <span className="cname">{k.name}</span>
            <span className="cbonus">+{k.bonus}</span>
            <span className="cbar">
              {owners.map((o, i) => <span key={i} style={{ background: game.players[o]?.color ?? 'var(--line)' }} />)}
            </span>
            {holder !== null && <span className="dot" style={{ background: game.players[holder].color }} />}
          </button>
        );
      })}
    </div>
  );
}

function DefenseDialog({ game, act }: { game: GameState; act: (action: Action) => boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 150);
    return () => clearInterval(timer);
  }, []);
  const phase = game.phase;
  if (phase.kind !== 'defend') return null;
  const seconds = Math.max(0, Math.ceil((phase.deadline - now) / 1000));
  const defender = game.players[actor(game)];
  return (
    <div className="overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="defense-title" className="overlay-card">
        <h2 id="defense-title"><span style={{color: defender.color}}>{defender.name}</span> verteidigt {MAP.territories[phase.to].name}</h2>
        <p>{game.players[game.current].name} greift aus {MAP.territories[phase.from].name} an.</p>
        {phase.blitz && <p className="muted small">Die Wahl gilt für diesen gesamten Blitzangriff.</p>}
        <div className="segmented">
          {[1, 2].map(n => (
            <button key={n} aria-pressed={phase.dice === n} className={phase.dice === n ? 'active' : ''}
              onClick={() => act({ type: 'selectDefense', dice: n })}>{n} Würfel</button>
          ))}
        </div>
        <p>Automatische Bestätigung in {seconds} s</p>
        <button className="primary wide" onClick={() => act({ type: 'defend' })}>Jetzt verteidigen</button>
      </section>
    </div>
  );
}

export function GameScreen({ game, send, fast, onQuit, seat, aiSeats = [], offlineSeats = [], serverError, status }: {
  game: GameState;
  send: (a: Action) => string | null;
  /** Nur am eigenen Gerät: Computergegner schneller */
  fast?: { on: boolean; toggle: () => void };
  onQuit: (force?: boolean) => void;
  /** Online: eigener Platz (sonst spielen alle Menschen an diesem Gerät) */
  seat?: number;
  /** Online: Plätze, die gerade die KI spielt, und Menschen ohne Verbindung */
  aiSeats?: number[];
  offlineSeats?: number[];
  /** Online: Fehlermeldung des Servers (key wechselt bei jeder neuen Meldung) */
  serverError?: { key: number; message: string } | null;
  /** Online: Verbindungsanzeige und Pause-Knopf in der Kopfzeile */
  status?: ReactNode;
}) {
  const online = seat !== undefined;
  const p = game.current;
  const me = game.players[p];
  const phase = game.phase;
  const humanTurn = phase.kind !== 'ended' && (online ? p === seat && !aiSeats.includes(seat) : me.kind === 'human');
  /** Wessen Karten gezeigt werden: online immer die eigenen, sonst die des Menschen am Zug */
  const viewer = online ? seat : p;
  // Ein einzelner Mensch kann seine Karte auch während der KI-Züge nachsehen.
  const humans = game.players.flatMap((pl, i) => pl.kind === 'human' ? [i] : []);
  const missionViewer = online ? seat : humans.length === 1 ? humans[0] : humanTurn ? p : null;
  const [sel, setSel] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [count, setCount] = useState(1);
  const [dice, setDice] = useState(3);
  const [placeMode, setPlaceMode] = useState<PlaceMode>(1);
  const [undo, setUndo] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'cards' | 'rules' | 'log' | null>(null);
  const [hoverCont, setHoverCont] = useState<number | null>(null);
  const [showEnd, setShowEnd] = useState(true);
  const [sound, setSound] = useState(isSoundOn());

  // Auswahl zurücksetzen, wenn Phase oder Spieler wechseln
  useEffect(() => {
    setTarget(null);
    if (phase.kind !== 'attack') setSel(null);
    if (phase.kind !== 'reinforce') setUndo([]);
  }, [phase.kind, p]);
  // Meldungen des Servers wie eigene Fehler anzeigen
  useEffect(() => {
    if (serverError) setError(serverError.message);
  }, [serverError?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3500);
    return () => clearTimeout(t);
  }, [error]);
  // Mit 5 Karten muss getauscht werden – Dialog gleich öffnen
  useEffect(() => {
    if (humanTurn && phase.kind === 'reinforce' && me.cards.length >= 5) setDialog('cards');
  }, [humanTurn, phase.kind, p]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (a: Action) => {
    const err = send(a);
    setError(err);
    return err === null;
  };

  // Angriffsquelle verliert die Armeen → Auswahl aufheben
  useEffect(() => {
    if (phase.kind === 'attack' && sel !== null && (game.owner[sel] !== p || game.armies[sel] < 2)) {
      setSel(null);
      setTarget(null);
    }
    if (phase.kind === 'attack' && target !== null && game.owner[target] === p) setTarget(null);
  }, [game, phase.kind, sel, target, p]);

  const onTerritory = (t: number) => {
    if (!humanTurn) return;
    const own = game.owner[t] === p;
    switch (phase.kind) {
      case 'draft':
        if (game.owner[t] === -1) act({ type: 'claim', territory: t });
        else setError('Dieses Land ist schon besetzt.');
        return;
      case 'setup':
        if (own) act({ type: 'place', territory: t });
        else setError('Setze Armeen nur in eigene Gebiete.');
        return;
      case 'reinforce': {
        if (!own) return setError('Setze Armeen nur in eigene Gebiete.');
        if (phase.armies <= 0) return setError(mustTrade(game) ? 'Tausche erst Karten.' : 'Alle Armeen sind gesetzt.');
        const n = placeMode === 'all' ? phase.armies : Math.min(placeMode, phase.armies);
        if (act({ type: 'place', territory: t, count: n })) setUndo((u) => [...u, ...Array(n).fill(t)]);
        return;
      }
      case 'attack': {
        if (own) {
          if (t === sel) {
            setSel(null);
            setTarget(null);
          } else if (canAttackFrom(game, t)) {
            setSel(t);
            setTarget(null);
          } else setError(game.armies[t] < 2 ? 'Zum Angreifen brauchst du mindestens 2 Armeen.' : 'Kein Gegner in der Nähe.');
          return;
        }
        if (sel !== null && attackTargets(game, sel).includes(t)) {
          setTarget(t);
          return;
        }
        // Gegner direkt angetippt: stärkstes eigenes Nachbargebiet greift an
        const from = MAP.territories[t].neighbors
          .filter((n) => game.owner[n] === p && game.armies[n] >= 2)
          .sort((a, b) => game.armies[b] - game.armies[a])[0];
        if (from === undefined) return setError('Du hast kein angrenzendes Gebiet mit mindestens 2 Armeen.');
        setSel(from);
        setTarget(t);
        return;
      }
      case 'fortify': {
        if (!own) return;
        if (t === sel) {
          setSel(null);
          setTarget(null);
        } else if (sel !== null && fortifyTargets(game, sel).includes(t)) {
          setTarget(t);
          setCount(game.armies[sel] - 1);
        } else if (game.armies[t] >= 2 && fortifyTargets(game, t).length) {
          setSel(t);
          setTarget(null);
        } else setError('Wähle ein Gebiet mit mindestens 2 Armeen, das an eigene Gebiete grenzt.');
        return;
      }
    }
  };

  const highlight: Highlight = useMemo(() => {
    const own = territoriesOf(game, p);
    if (phase.kind === 'defend') return { selected: phase.from, second: phase.to };
    if (!humanTurn) return { continent: hoverCont };
    if (phase.kind === 'draft') return { clickable: territoriesOf(game, -1), continent: hoverCont };
    switch (phase.kind) {
      case 'setup':
      case 'reinforce':
        return { clickable: own, continent: hoverCont };
      case 'attack':
        return sel !== null
          ? { selected: sel, second: target, targets: attackTargets(game, sel), continent: hoverCont }
          : { clickable: own.filter((t) => canAttackFrom(game, t)), continent: hoverCont };
      case 'occupy':
        return { selected: phase.from, second: phase.to, continent: hoverCont };
      case 'fortify':
        return sel !== null
          ? { selected: sel, second: target, targets: fortifyTargets(game, sel), continent: hoverCont }
          : { clickable: own.filter((t) => game.armies[t] >= 2), continent: hoverCont };
      default:
        return { continent: hoverCont };
    }
  }, [game, p, humanTurn, phase, sel, target, hoverCont]);

  const battle = game.battle;
  const attack = battle
    ? { key: battle.id, from: battle.from, to: battle.to, color: game.players[battle.attacker].color, conquered: battle.conquered }
    : null;
  const turnKey = `${game.turn}-${p}`;
  const lastLog = game.log[game.log.length - 1];

  // Gewählte Menge im erlaubten Bereich halten
  const occupyRange = phase.kind === 'occupy' ? [phase.min, phase.max] : null;
  useEffect(() => {
    if (occupyRange) setCount(occupyRange[1]);
  }, [occupyRange?.[0], occupyRange?.[1], phase.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const maxDice = sel !== null ? Math.min(3, game.armies[sel] - 1) : 3;
  const useDice = Math.max(1, Math.min(dice, maxDice));

  function phasePanel() {
    if (phase.kind === 'ended') {
      return (
        <div className="phase">
          <div className="status"><span className="dot" style={{ background: game.players[phase.winner].color }} /> <strong>{game.players[phase.winner].name}</strong> hat gewonnen!</div>
          <button className="primary wide" onClick={() => setShowEnd(true)}>Ergebnis ansehen</button>
        </div>
      );
    }
    if (phase.kind === 'defend') {
      return <div className="phase">{game.players[actor(game)].name} verteidigt {MAP.territories[phase.to].name} …</div>;
    }
    if (phase.kind === 'draft') {
      return (
        <div className="phase">
          <strong style={{ color: me.color }}>{me.name}</strong>
          <div className="big-number">{humanTurn ? 'Wähle ein freies Land' : 'Wählt ein Land …'}</div>
          <div className="muted small">Noch {territoriesOf(game, -1).length} frei. Danach setzt ihr reihum je 3 Armeen.</div>
        </div>
      );
    }
    if (!humanTurn) {
      const own = online ? game.players[seat] : null;
      return (
        <div className="phase">
          <div className="status">
            <span className="dot" style={{ background: me.color }} /> <strong>{me.name}</strong> ist am Zug
            {online && aiSeats.includes(p) && me.kind === 'human' && <span className="muted small"> ({p === seat ? "die KI spielt für dich" : "vertreten durch die KI"})</span>}
            <span className="thinking">…</span>
          </div>
          {lastLog && <div className="muted small log-last">{lastLog.text}</div>}
          {own && own.alive && (
            <div className="buttons">
              <button onClick={() => setDialog('cards')}>🂠 Deine Karten ({own.cards.length})</button>
            </div>
          )}
          {own && !own.alive && <div className="muted small">Du bist ausgeschieden und schaust zu.</div>}
        </div>
      );
    }
    switch (phase.kind) {
      case 'setup':
        return (
          <div className="phase">
            <div className="status"><span className="dot" style={{ background: me.color }} /> <strong>{me.name}</strong>: Aufstellung</div>
            <div className="big-number">Setze noch <b>{phase.batchLeft}</b> {phase.batchLeft === 1 ? 'Armee' : 'Armeen'}</div>
            <div className="muted small">Tippe auf eigene Gebiete. Insgesamt noch {phase.remaining[p]} Armeen, reihum je 3.</div>
          </div>
        );
      case 'reinforce': {
        const r = reinforcementsFor(game, p);
        const conts = ownedContinents(game, p);
        return (
          <div className="phase">
            <div className="status"><span className="dot" style={{ background: me.color }} /> <strong>{me.name}</strong>: {phase.returnToAttack ? 'Karten einlösen' : 'Verstärken'}</div>
            <div className="big-number"><b>{phase.armies}</b> {phase.armies === 1 ? 'Armee' : 'Armeen'} zu setzen</div>
            {!phase.returnToAttack && (
              <div className="muted small">
                {r.base} für {territoryCount(game, p)} Gebiete
                {conts.map((k) => ` + ${MAP.continents[k].bonus} ${MAP.continents[k].name}`).join('')}
              </div>
            )}
            {mustTrade(game) && <div className="warn small">Du hast {me.cards.length} Karten – du musst ein Set tauschen.</div>}
            <div className="row">
              <span className="muted small">Pro Tipp:</span>
              <div className="segmented mini">
                {([1, 5, 'all'] as PlaceMode[]).map((m) => (
                  <button key={m} className={placeMode === m ? 'active' : ''} onClick={() => setPlaceMode(m)}>{m === 'all' ? 'Alle' : m}</button>
                ))}
              </div>
            </div>
            <div className="buttons">
              <button onClick={() => setDialog('cards')} className={mustTrade(game) ? 'pulse' : ''}>🂠 Karten ({me.cards.length})</button>
              <button
                disabled={!undo.length}
                onClick={() => {
                  const t = undo[undo.length - 1];
                  if (act({ type: 'unplace', territory: t })) setUndo((u) => u.slice(0, -1));
                }}
              >↶ Zurück</button>
              <button className="primary" disabled={phase.armies > 0 || mustTrade(game)} onClick={() => act({ type: 'endReinforce' })}>
                {phase.returnToAttack ? 'Weiter angreifen' : 'Angreifen ▶'}
              </button>
            </div>
          </div>
        );
      }
      case 'attack': {
        const canFight = sel !== null && target !== null;
        const chance = canFight ? winProbability(game.armies[sel!] - 1, game.armies[target!]) : 0;
        return (
          <div className="phase">
            <div className="status"><span className="dot" style={{ background: me.color }} /> <strong>{me.name}</strong>: Angreifen</div>
            {canFight ? (
              <>
                <div className="fight">
                  <span style={{ color: me.color }}>{MAP.territories[sel!].name} <b>{game.armies[sel!]}</b></span>
                  <span className="muted">⚔</span>
                  <span style={{ color: game.players[game.owner[target!]].color }}>{MAP.territories[target!].name} <b>{game.armies[target!]}</b></span>
                </div>
                <div className="row">
                  <span className="muted small">Würfel:</span>
                  <div className="segmented mini">
                    {[1, 2, 3].map((d) => (
                      <button key={d} disabled={d > maxDice} className={useDice === d ? 'active' : ''} onClick={() => setDice(d)}>{d}</button>
                    ))}
                  </div>
                  <span className="chance" title="Chance, das Gebiet mit einem Blitzangriff zu erobern">Sieg-Chance {Math.round(chance * 100)} %</span>
                </div>
                <div className="buttons">
                  <button className="primary" onClick={() => act({ type: 'attack', from: sel!, to: target!, dice: useDice })}>🎲 Würfeln</button>
                  <button onClick={() => act({ type: 'blitz', from: sel!, to: target! })} title="Würfelt so lange, bis das Gebiet erobert ist oder nur noch 1 Armee übrig ist">⚡ Blitz</button>
                </div>
              </>
            ) : (
              <div className="muted small hint">
                {sel === null ? 'Wähle ein eigenes Gebiet mit mindestens 2 Armeen – oder tippe direkt auf ein gegnerisches Nachbargebiet.' : 'Wähle jetzt ein angrenzendes gegnerisches Gebiet.'}
              </div>
            )}
            <div className="buttons">
              <button onClick={() => act({ type: 'endAttack' })}>Angriff beenden → Verlegen</button>
            </div>
          </div>
        );
      }
      case 'occupy':
        return (
          <div className="phase">
            <div className="status"><span className="dot" style={{ background: me.color }} /> <strong>{MAP.territories[phase.to].name}</strong> erobert! Wie viele rücken nach?</div>
            <div className="row slider-row">
              <button className="mini-btn" onClick={() => setCount(phase.min)}>Min</button>
              <input type="range" min={phase.min} max={phase.max} value={count} onChange={(e) => setCount(Number(e.target.value))} />
              <button className="mini-btn" onClick={() => setCount(phase.max)}>Max</button>
              <b className="count">{count}</b>
            </div>
            <div className="buttons">
              <button
                className="primary"
                onClick={() => {
                  const to = phase.to;
                  if (act({ type: 'occupy', count })) {
                    setSel(game.armies[phase.from] - count >= 2 ? phase.from : to);
                    setTarget(null);
                  }
                }}
              >Nachrücken</button>
            </div>
          </div>
        );
      case 'fortify':
        return (
          <div className="phase">
            <div className="status"><span className="dot" style={{ background: me.color }} /> <strong>{me.name}</strong>: Verlegen</div>
            {sel !== null && target !== null ? (
              <>
                <div className="fight">
                  <span>{MAP.territories[sel].name}</span><span className="muted">→</span><span>{MAP.territories[target].name}</span>
                </div>
                <div className="row slider-row">
                  <input type="range" min={1} max={game.armies[sel] - 1} value={Math.min(count, game.armies[sel] - 1)} onChange={(e) => setCount(Number(e.target.value))} />
                  <b className="count">{Math.min(count, game.armies[sel] - 1)}</b>
                </div>
                <button className="primary wide" onClick={() => act({ type: 'fortify', from: sel, to: target, count: Math.min(count, game.armies[sel] - 1) })}>Verlegen & Zug beenden</button>
              </>
            ) : (
              <div className="muted small hint">Einmal pro Zug darfst du Armeen zwischen verbundenen eigenen Gebieten verlegen. Wähle Start und Ziel.</div>
            )}
            <div className="buttons">
              <button onClick={() => act({ type: 'endTurn' })}>Zug beenden{game.conqueredThisTurn ? ' (+1 Karte)' : ''}</button>
            </div>
          </div>
        );
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>⚔ Conqueror</h1>
        <span className="muted small round">Runde {game.turn}{game.options.goal === 'quick' ? ` · Ziel ${QUICK_GOAL}/${TERRITORY_COUNT} Gebiete` : game.options.goal === 'mission' ? ' · Geheime Mission' : ''}</span>
        <div className="top-actions">
          {status}
          {fast && <button className={`icon-btn ${fast.on ? 'active' : ''}`} onClick={fast.toggle} title="Computergegner schneller">⏩</button>}
          <button className="icon-btn" onClick={() => { setSoundEnabled(!sound); setSound(!sound); }} title="Ton">{sound ? '🔊' : '🔇'}</button>
          <button className="icon-btn" onClick={() => setDialog('log')} title="Verlauf">📜</button>
          <button className="icon-btn" onClick={() => setDialog('rules')} title="Spielregeln">?</button>
          <button className="icon-btn" onClick={() => onQuit()} title="Spiel verlassen">✕</button>
        </div>
      </header>
      <div className="layout">
        <main className="main">
          <MapView game={game} highlight={highlight} onTerritory={onTerritory} attack={attack} />
          {phase.kind !== 'draft' && phase.kind !== 'setup' && phase.kind !== 'ended' && (
            <div key={turnKey} className="turn-banner">
              {online && p === seat ? <span style={{ color: me.color }}>Du bist am Zug</span> : <><span style={{ color: me.color }}>{me.name}</span> ist am Zug</>}
            </div>
          )}
          {error && <div className="toast error">{error}</div>}
        </main>
        <aside className="side game-side">
          {battle && (
            <div className="battle-corner">
              <BattleDice key={battle.id} game={game} battle={battle} />
            </div>
          )}
          <div className="side-scroll">
            <PlayerList game={game} seat={seat} aiSeats={aiSeats} offlineSeats={offlineSeats} />
            {phasePanel()}
            {phase.kind !== 'ended' && game.options.goal === 'mission' && missionViewer !== null && (
              <MissionCard key={missionViewer} game={game} viewer={missionViewer} />
            )}
            <ContinentLegend game={game} onHover={setHoverCont} />
          </div>
        </aside>
      </div>
      {dialog === 'cards' && (
        <CardsDialog
          game={game}
          viewer={viewer}
          canTrade={humanTurn && phase.kind === 'reinforce'}
          onTrade={(cards) => act({ type: 'trade', cards })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'rules' && <RulesDialog onClose={() => setDialog(null)} />}
      {dialog === 'log' && <LogDialog game={game} onClose={() => setDialog(null)} />}
      {phase.kind === 'defend' && (!online || (seat === actor(game) && !aiSeats.includes(seat))) && (
        <DefenseDialog game={game} act={act} />
      )}
      {phase.kind === 'ended' && showEnd && <GameOver game={game} onNew={() => onQuit(true)} onClose={() => setShowEnd(false)} />}
    </div>
  );
}
