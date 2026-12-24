import { useEffect, useState, type ReactNode } from 'react';
import {
  findSets, isValidSet, QUICK_GOAL, risingValue, setValue, STARTING_ARMIES, SYMBOL_INFO, territoryCount,
  type Card, type GameState,
} from '../engine/game';
import { missionProgress } from '../engine/missions';
import { MAP, TERRITORY_COUNT } from '../engine/map';

function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className={`overlay-card ${wide ? 'wide-card' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Schließen">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CardView({ card, game, viewer, selected, onClick }: { card: Card; game: GameState; viewer: number; selected: boolean; onClick?: () => void }) {
  const info = SYMBOL_INFO[card.symbol];
  const owned = card.territory !== null && game.owner[card.territory] === viewer;
  return (
    <button className={`tcard ${card.symbol} ${selected ? 'selected' : ''}`} onClick={onClick}>
      <span className="tcard-icon">{info.icon}</span>
      <span className="tcard-sym">{info.name}</span>
      <span className="tcard-terr">{card.territory !== null ? MAP.territories[card.territory].name : 'passt zu allem'}</span>
      {owned && <span className="tcard-bonus" title="Dieses Gebiet gehört dir: +2 Armeen dort beim Tausch">+2</span>}
    </button>
  );
}

export function CardsDialog({ game, viewer, canTrade, onTrade, onClose }: {
  game: GameState;
  viewer: number;
  canTrade: boolean;
  onTrade: (cards: number[]) => boolean;
  onClose: () => void;
}) {
  const hand = game.players[viewer].cards;
  const [chosen, setChosen] = useState<number[]>([]);
  const set = hand.filter((c) => chosen.includes(c.id));
  const valid = isValidSet(set);
  const sets = findSets(hand);
  const nextValue = game.options.cardValues === 'rising' ? `Der nächste Tausch bringt ${risingValue(game.tradeCount)} Armeen.` : 'Feste Werte: 3× Fußvolk 4 · 3× Reiter 6 · 3× Kanone 8 · je eins 10.';

  const toggle = (id: number) =>
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < 3 ? [...c, id] : c));

  return (
    <Modal title="Deine Karten" onClose={onClose} wide>
      <p className="muted small">Drei gleiche Symbole oder drei verschiedene ergeben ein Set. Der Joker passt zu allem. {nextValue}</p>
      {hand.length === 0 ? (
        <p className="muted">Noch keine Karten. Wer in seinem Zug mindestens ein Gebiet erobert, zieht am Ende eine Karte.</p>
      ) : (
        <div className="hand">
          {hand.map((c) => <CardView key={c.id} card={c} game={game} viewer={viewer} selected={chosen.includes(c.id)} onClick={() => toggle(c.id)} />)}
        </div>
      )}
      {hand.length >= 5 && <p className="warn small">Mit 5 oder mehr Karten musst du tauschen.</p>}
      <div className="buttons">
        {sets.length > 0 && (
          <button onClick={() => setChosen(sets.sort((a, b) => setValue(game, b) - setValue(game, a))[0].map((c) => c.id))}>Set vorschlagen</button>
        )}
        <button
          className="primary"
          disabled={!canTrade || !valid}
          onClick={() => {
            if (onTrade(chosen)) {
              setChosen([]);
              if (hand.length - 3 < 3) onClose();
            }
          }}
        >
          {valid ? `Tauschen (+${setValue(game, set)})` : 'Tauschen'}
        </button>
      </div>
      {!canTrade && hand.length > 0 && <p className="muted small">Tauschen kannst du zu Beginn deines Zuges beim Verstärken.</p>}
    </Modal>
  );
}

export function LogDialog({ game, onClose }: { game: GameState; onClose: () => void }) {
  return (
    <Modal title="Verlauf" onClose={onClose} wide>
      <div className="log-list">
        {game.log.slice().reverse().map((l, i) => (
          <div key={i} className="log-entry">
            <span className="dot" style={{ background: l.player !== null ? game.players[l.player].color : '#888' }} />
            {l.text}
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function MissionCard({ game, viewer }: { game: GameState; viewer: number }) {
  const [open, setOpen] = useState(false);
  const player = game.players[viewer];
  const progress = missionProgress(game, viewer);
  if (!progress) return null;
  return (
    <>
      <button className="wide" onClick={() => setOpen(true)}>🎯 Meine Mission</button>
      {open && (
        <Modal title="Geheime Mission" onClose={() => setOpen(false)}>
          <div className="mission-card" style={{ borderColor: player.color }}>
            <strong style={{ color: player.color }}>{player.name}</strong>
            <h3>{progress.title}</h3>
            <p>{progress.detail}</p>
            {player.mission?.kind === 'eliminate' && (
              <small>{player.mission.target === viewer ? 'Eigene Farbe gezogen. Es gilt das Ersatzziel.' :
                'Auch wenn ein anderer Spieler diese Armee besiegt, ist dein Auftrag erfüllt.'}</small>
            )}
          </div>
          <button className="primary wide" onClick={() => setOpen(false)}>Mission verdecken</button>
        </Modal>
      )}
    </>
  );
}

export function GameOver({ game, onNew, onClose }: { game: GameState; onNew: () => void; onClose: () => void }) {
  if (game.phase.kind !== 'ended') return null;
  const winner = game.phase.winner;
  const w = game.players[winner];
  const order = game.players
    .map((pl, i) => ({ pl, i }))
    .sort((a, b) => territoryCount(game, b.i) - territoryCount(game, a.i) || (b.pl.outInTurn ?? 999) - (a.pl.outInTurn ?? 999));
  return (
    <div className="overlay">
      <div className="overlay-card wide-card">
        <div className="trophy">🏆</div>
        <h2><span style={{ color: w.color }}>{w.name}</span> gewinnt!</h2>
        <p className="muted">nach {game.turn} {game.turn === 1 ? 'Runde' : 'Runden'}</p>
        <table className="results-table">
          <thead>
            <tr><th>Spieler</th><th>Gebiete</th><th>Erobert</th><th>Verluste</th><th>Status</th></tr>
          </thead>
          <tbody>
            {order.map(({ pl, i }) => (
              <tr key={i}>
                <td><span className="dot" style={{ background: pl.color }} /> {pl.name}</td>
                <td>{territoryCount(game, i)}</td>
                <td>{game.stats[i].conquered}</td>
                <td>{game.stats[i].lost}</td>
                <td className="muted small">{pl.alive ? (i === winner ? 'Sieger' : 'dabei') : `raus in Runde ${pl.outInTurn}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {game.options.goal === 'mission' && (
          <>
            <h3>Aufgedeckte Missionen</h3>
            {order.map(({ pl, i }) => (
              <p key={i}><strong style={{ color: pl.color }}>{i === winner && '🏆 '}{pl.name}</strong> · {missionProgress(game, i)?.title}
                {pl.mission?.kind === 'eliminate' && pl.mission.target === i && ' (eigene Farbe)'}</p>
            ))}
          </>
        )}
        <div className="buttons">
          <button onClick={onClose}>Karte ansehen</button>
          <button className="primary" onClick={onNew}>Neues Spiel</button>
        </div>
      </div>
    </div>
  );
}

export function RulesDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Spielregeln" onClose={onClose} wide>
      <div className="rules">
        <h3>Ziel</h3>
        <p>
          Erobere die ganze Welt – alle {TERRITORY_COUNT} Gebiete. Im schnellen Spiel reichen {QUICK_GOAL} Gebiete.
          Wer kein Gebiet mehr hat, scheidet aus.
        </p>
        <h3>Geheime Mission · 3 bis 6 Spieler</h3>
        <p>Jeder erhält einen geheimen Auftrag. Öffne „Meine Mission“, um dein Ziel und deinen Fortschritt zu sehen.
          Wer nach der Aufstellung zuerst sein Ziel erfüllt, gewinnt sofort. Bei Gleichstand zählt die Reihenfolge ab dem Spieler am Zug.</p>
        <p>Besetze die geforderten Kontinente, kontrolliere 24 Gebiete, sichere 18 Gebiete mit je mindestens zwei Armeen
          oder schalte eine bestimmte Armee aus. Auch andere Spieler können sie für dich ausschalten.
          Bei deiner eigenen Farbe gilt stattdessen das Ziel von 24 Gebieten.</p>
        <h3>Aufstellung</h3>
        <p>
          Bei „Länder wählen“ besetzt ihr reihum ein freies Land mit einer Armee. Bei „Armeen setzen“ werden die Länder zugelost.
          Danach setzt ihr reihum je 3 Armeen, am Ende den Rest, bis alle Startarmeen stehen. „Alles zufällig“ übernimmt beide Schritte.
          Startarmeen ({Object.entries(STARTING_ARMIES).map(([n, a]) => `${n} Spieler: ${a}`).join(' · ')}).
        </p>
        <h3>Ein Zug</h3>
        <ol>
          <li>
            <b>Verstärken:</b> Du erhältst Gebiete ÷ 3 Armeen (mindestens 3) plus den Bonus jedes Kontinents, den du komplett
            besitzt. Dazu kannst du Karten tauschen. Setze alle Armeen in eigene Gebiete.
          </li>
          <li>
            <b>Angreifen</b> (beliebig oft): von einem eigenen Gebiet mit mindestens 2 Armeen auf ein angrenzendes gegnerisches.
            Gestrichelte Linien sind Seewege und zählen auch als Grenze.
          </li>
          <li><b>Verlegen</b> (einmal): Armeen von einem eigenen Gebiet in ein anderes, das über eigene Gebiete verbunden ist. Danach endet der Zug.</li>
        </ol>
        <h3>Kampf</h3>
        <p>
          Der Angreifer würfelt mit bis zu 3 Würfeln (höchstens eine weniger als Armeen im Gebiet), der Verteidiger mit bis zu 2.
          Ab zwei Armeen kannst du zur Verteidigung 1 oder 2 Würfel wählen. Nach 10 Sekunden gilt die aktuelle Wahl, voreingestellt sind 2.
          Bei Blitz gilt sie bis zum Ende des Angriffs, mit einer verbleibenden Armee würfelst du automatisch einmal.
          Die höchsten Würfel werden verglichen, dann die zweithöchsten. Wer niedriger würfelt, verliert eine Armee –
          bei Gleichstand gewinnt der Verteidiger. ⚡ <b>Blitz</b> würfelt automatisch weiter, bis das Gebiet erobert ist oder nur
          noch eine Armee übrig ist.
        </p>
        <p>Nach einer Eroberung rücken mindestens so viele Armeen nach, wie Würfel geworfen wurden. Eine Armee bleibt immer zurück.</p>
        <h3>Karten</h3>
        <p>
          Wer in seinem Zug mindestens ein Gebiet erobert, zieht am Ende eine Karte (🛡️ Fußvolk, 🐎 Reiter, 💣 Kanone oder ⭐ Joker).
          Drei gleiche oder drei verschiedene Symbole bilden ein Set. Bei steigenden Werten bringt jeder Tausch mehr:
          4, 6, 8, 10, 12, 15, dann jeweils 5 mehr. Zeigt eine getauschte Karte ein eigenes Gebiet, kommen dort 2 Armeen dazu.
          Mit 5 Karten musst du tauschen. Wer einen Gegner ausschaltet, erhält dessen Karten.
        </p>
        <h3>Kontinente</h3>
        <ul className="cont-list">
          {MAP.continents.map((k) => (
            <li key={k.id}>{k.name}: {k.territories.length} Gebiete, +{k.bonus} pro Zug</li>
          ))}
        </ul>
        <h3>Bedienung</h3>
        <p>Karte ziehen zum Verschieben, Mausrad oder zwei Finger zum Zoomen. Ein Gebiet wählst du über seinen Kreis mit der Armeezahl (auch knapp daneben). Tippe auf ein gegnerisches Gebiet, um direkt aus dem stärksten Nachbargebiet anzugreifen.</p>
      </div>
    </Modal>
  );
}
