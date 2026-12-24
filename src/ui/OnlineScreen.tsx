import { useEffect, useState, type ReactNode } from 'react';
import { PLAYER_COLORS, type AiLevel, type Options } from '../engine/game';
import { MAP, MAP_ID } from '../engine/map';
import { CODE_LENGTH, isRoomCode, MAX_SEATS, type RoomInfo } from '../online/protocol';
import { createRoomOnServer, hasToken, saveName, savedName, useRoom, type ConnStatus } from '../online/useRoom';
import { GameScreen } from './GameScreen';
import { PauseOverlay } from './PauseOverlay';
import { Choice, goalChoices, FigureImg, LEVEL_LABEL, LEVELS } from './SetupScreen';

/** Raumcode aus der Adresse lesen (…#raum=ABCDE) */
export function codeFromHash(): string | null {
  const m = window.location.hash.match(/raum=([A-Za-z0-9]+)/);
  const code = m?.[1].toUpperCase() ?? null;
  return code && isRoomCode(code) ? code : null;
}

export const setHash = (code: string | null) =>
  history.replaceState(null, '', code ? `#raum=${code}` : window.location.pathname + window.location.search);

const shareLink = (code: string) => `${window.location.origin}${window.location.pathname}#raum=${code}`;

/** Online spielen: Raum erstellen oder beitreten, Lobby, dann das Spiel */
export function OnlineScreen({ onBack }: { onBack: () => void }) {
  const [code, setCode] = useState<string | null>(codeFromHash);
  const [name, setName] = useState(savedName);
  // Wer schon in diesem Raum war (Kennzeichen gespeichert), steigt über den Link direkt wieder ein
  const [joined, setJoined] = useState<{ code: string; name: string } | null>(() =>
    code && hasToken(code) && savedName() ? { code, name: savedName() } : null,
  );

  const leave = () => {
    setJoined(null);
    setCode(null);
    setHash(null);
    onBack();
  };

  if (joined) return <Room code={joined.code} name={joined.name} onLeave={leave} />;
  return (
    <JoinForm
      initialCode={code}
      name={name}
      setName={setName}
      onBack={leave}
      onJoin={(c, n) => {
        saveName(n);
        setHash(c);
        setCode(c);
        setJoined({ code: c, name: n });
      }}
    />
  );
}

function JoinForm({ initialCode, name, setName, onJoin, onBack }: {
  initialCode: string | null;
  name: string;
  setName: (n: string) => void;
  onJoin: (code: string, name: string) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState(initialCode ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cleanName = name.trim();
  const cleanCode = code.trim().toUpperCase();

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      onJoin(await createRoomOnServer(), cleanName);
    } catch (e) {
      setError(e instanceof Error && e.message !== 'Failed to fetch' ? e.message : 'Der Server ist gerade nicht erreichbar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="setup">
      <div className="setup-card">
        <h1>🌐 Online spielen</h1>
        <p className="muted">Jeder spielt an seinem eigenen Gerät. Teile den Raumcode oder Link mit deinen Mitspielern.</p>

        <h2>Dein Name</h2>
        <input className="text-input" value={name} maxLength={16} placeholder="Name" aria-label="Dein Name" onChange={(e) => setName(e.target.value)} />

        {initialCode ? (
          <>
            <h2>Raum {initialCode}</h2>
            <button className="primary wide" disabled={!cleanName} onClick={() => onJoin(initialCode, cleanName)}>
              Beitreten
            </button>
          </>
        ) : (
          <>
            <button className="primary wide" disabled={!cleanName || busy} onClick={create}>
              {busy ? 'Raum wird erstellt …' : 'Neuen Raum erstellen'}
            </button>
            <h2>Oder einem Raum beitreten</h2>
            <div className="join-row">
              <input
                className="text-input code-input"
                value={code}
                maxLength={CODE_LENGTH}
                placeholder="Code"
                aria-label="Raumcode"
                autoCapitalize="characters"
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
              <button disabled={!cleanName || !isRoomCode(cleanCode)} onClick={() => onJoin(cleanCode, cleanName)}>
                Beitreten
              </button>
            </div>
          </>
        )}
        {!cleanName && <p className="muted small">Gib zuerst deinen Namen ein.</p>}
        {error && <p className="error small">{error}</p>}
        <button className="wide link-btn" onClick={onBack}>← Zurück</button>
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<ConnStatus, string> = {
  connecting: 'Verbinde …',
  open: 'Verbunden',
  reconnecting: 'Verbindung unterbrochen – verbinde neu …',
  gone: 'Raum nicht gefunden',
};

function Room({ code, name, onLeave }: { code: string; name: string; onLeave: () => void }) {
  const conn = useRoom(code, name);
  const { room, game, seat, status, error } = conn;

  if (status === 'gone') {
    return (
      <Notice title="Raum nicht gefunden" onLeave={onLeave}>
        Den Raum {code} gibt es nicht (mehr). Räume werden nach 7 Tagen ohne Aktivität gelöscht, pausierte Spiele nach 30 Tagen.
      </Notice>
    );
  }
  if (!room || seat === null) {
    return (
      <Notice title={`Raum ${code}`} onLeave={onLeave}>
        {error ? <span className="error">{error.message}</span> : STATUS_LABEL[status]}
      </Notice>
    );
  }
  // Server und Seite müssen dieselbe Welt kennen, sonst passen Gebiete und Nachbarn nicht zusammen
  if (room.mapId !== MAP_ID) {
    return (
      <Notice title="Andere Welt auf dem Server" onLeave={onLeave}>
        Der Online-Server kennt eine andere Version der Welt als diese Seite. Lade die Seite neu – hilft das nicht,
        muss der Server mit der aktuellen welt.json neu gestartet bzw. veröffentlicht werden.
      </Notice>
    );
  }

  if (game) {
    const ended = game.phase.kind === 'ended';
    const othersHere = room.seats.some((s, i) => i !== seat && s.kind === 'human' && s.connected);
    return (
      <>
        <GameScreen
          game={game}
          seat={seat}
          aiSeats={room.seats.flatMap((s, i) => (s.aiPlaying ? [i] : []))}
          offlineSeats={room.seats.flatMap((s, i) => (s.kind === 'human' && !s.connected ? [i] : []))}
          send={(a) => (conn.act(a), null)}
          serverError={error}
          status={
            <>
              <span className={`conn-dot ${status}`} title={STATUS_LABEL[status]} aria-label={STATUS_LABEL[status]} />
              {room.pausesAllowed && !ended && (
                <button className="icon-btn" onClick={() => conn.send({ t: 'pause' })} title="Spiel für alle pausieren" aria-label="Spiel pausieren">⏸</button>
              )}
            </>
          }
          onQuit={(force) => {
            const away = othersHere
              ? 'Solange du weg bist, spielt nach einer Minute die KI für dich.'
              : 'Das Spiel pausiert, bis jemand zurückkommt.';
            if (force || window.confirm(`Raum verlassen? Über die Startseite oder den Link kannst du wieder einsteigen. ${away}`)) onLeave();
          }}
        />
        {!ended && (
          <PauseOverlay
            room={room}
            seat={seat}
            connected={status === 'open'}
            onPause={() => conn.send({ t: 'pause' })}
            onResume={(without) => conn.send({ t: 'resume', without })}
            onLeave={onLeave}
          />
        )}
      </>
    );
  }
  return <Lobby room={room} seat={seat} conn={conn} onLeave={onLeave} />;
}

function Notice({ title, children, onLeave }: { title: string; children: ReactNode; onLeave: () => void }) {
  return (
    <div className="setup">
      <div className="setup-card">
        <h1>{title}</h1>
        <p className="muted">{children}</p>
        <button className="wide link-btn" onClick={onLeave}>← Zurück</button>
      </div>
    </div>
  );
}

const OPTION_TEXT = {
  setup: { draft: 'Länder abwechselnd wählen', manual: 'Startaufstellung selbst setzen', random: 'Startaufstellung zufällig' },
  cardValues: { rising: 'Kartenwerte steigend', fixed: 'Kartenwerte fest' },
  goal: { mission: 'Geheime Mission', domination: 'Ziel Weltherrschaft', quick: 'schnelles Spiel (70 %)' },
};

function Lobby({ room, seat, conn, onLeave }: { room: RoomInfo; seat: number; conn: ReturnType<typeof useRoom>; onLeave: () => void }) {
  const isHost = room.host === seat;
  const [copied, setCopied] = useState(false);
  const link = shareLink(room.code);
  const seats = room.seats.slice(0, room.count);
  const humans = seats.filter((s) => s.kind === 'human').length;
  const open = seats.filter((s) => s.kind === 'open').length;
  const mine = room.seats[seat];

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const config = (
    count: number,
    i?: number,
    patch?: { kind: 'open' | 'ai'; level: AiLevel },
    extra: { options?: Partial<Options>; pausesAllowed?: boolean } = {},
  ) =>
    conn.send({
      t: 'config',
      count,
      options: extra.options,
      pausesAllowed: extra.pausesAllowed,
      seats: room.seats.map((s, j) => (j === i && patch ? patch : { kind: s.kind === 'ai' ? 'ai' : 'open', level: s.level })),
    });
  const opt = <K extends keyof Options>(k: K) => (v: Options[K]) => config(room.count, undefined, undefined, { options: { [k]: v } });

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Conqueror', text: `Spiel mit! Raum ${room.code}`, url: link });
        return;
      } catch { /* abgebrochen → kopieren */ }
    }
    await navigator.clipboard?.writeText(link);
    setCopied(true);
  };

  return (
    <div className="setup">
      <div className="setup-card">
        <h1>Raum <span className="room-code">{room.code}</span></h1>
        <p className="muted">Teile den Code oder den Link. Wer ihn öffnet, kann beitreten, solange Plätze frei sind.</p>
        <div className="join-row">
          <input className="text-input" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link zum Raum" />
          <button onClick={share}>{copied ? '✓ Kopiert' : '🔗 Teilen'}</button>
        </div>

        {isHost && (
          <>
            <h2>Anzahl Plätze</h2>
            <div className="segmented">
              {Array.from({ length: MAX_SEATS - 1 }, (_, k) => k + 2).map((n) => (
                <button
                  key={n}
                  className={n === room.count ? 'active' : ''}
                  disabled={room.seats.some((s, i) => i >= n && s.kind === 'human')}
                  onClick={() => config(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </>
        )}

        <h2>Spieler</h2>
        {seats.map((s, i) => (
          <div key={i} className="seat">
            <div className="player-row lobby-row">
              <span className="dot" style={{ background: PLAYER_COLORS[i] }} />
              {s.kind === 'human' && s.figure !== null && <FigureImg figure={s.figure} />}
              <span className="lobby-name">
                {s.kind === 'human' ? (
                  <>
                    {s.name}
                    {i === seat && <span className="muted"> (du)</span>}
                    {i === room.host && <span className="muted"> · Gastgeber</span>}
                    {!s.connected && <span className="muted"> · getrennt</span>}
                  </>
                ) : s.kind === 'ai' ? (
                  <>🤖 {s.name}</>
                ) : (
                  <span className="muted">Frei – wartet auf Mitspieler</span>
                )}
              </span>
              {isHost && s.kind !== 'human' && (
                <div className="segmented mini kind-toggle">
                  <button className={s.kind === 'open' ? 'active' : ''} onClick={() => config(room.count, i, { kind: 'open', level: s.level })} title="Für Mitspieler frei halten" aria-label="Für Mitspieler frei halten">👤</button>
                  <button className={s.kind === 'ai' ? 'active' : ''} onClick={() => config(room.count, i, { kind: 'ai', level: s.level })} title="Computergegner" aria-label="Computergegner">🤖</button>
                </div>
              )}
            </div>
            {i === seat && (
              <div className="fig-pick" role="radiogroup" aria-label="Deine Figur">
                {MAP.figures.map((f) => {
                  const takenBy = room.seats.findIndex((o, j) => j !== seat && o.kind === 'human' && o.figure === f.id);
                  return (
                    <button
                      key={f.id}
                      role="radio"
                      aria-checked={mine.figure === f.id}
                      className={mine.figure === f.id ? 'active' : ''}
                      disabled={takenBy >= 0}
                      title={takenBy >= 0 ? `${f.name} – hat schon ${room.seats[takenBy].name}` : f.name}
                      onClick={() => conn.send({ t: 'figure', figure: f.id })}
                    >
                      <img src={f.href} alt={f.name} />
                    </button>
                  );
                })}
              </div>
            )}
            {s.kind === 'ai' && isHost && (
              <div className="segmented mini level-row">
                {LEVELS.map((l) => (
                  <button key={l} className={s.level === l ? 'active' : ''} onClick={() => config(room.count, i, { kind: 'ai', level: l })}>
                    {LEVEL_LABEL[l]}
                  </button>
                ))}
              </div>
            )}
            {s.kind === 'ai' && !isHost && <div className="muted small level-row">{LEVEL_LABEL[s.level]}</div>}
          </div>
        ))}

        {isHost ? (
          <>
            <h2>Startaufstellung</h2>
            <Choice value={room.options.setup} options={[['draft', 'Länder wählen'], ['manual', 'Armeen setzen'], ['random', 'Alles zufällig']]} onChange={opt('setup')} />
            <h2>Kartenwerte</h2>
            <Choice value={room.options.cardValues} options={[['rising', 'Steigend'], ['fixed', 'Fest']]} onChange={opt('cardValues')} />
            <h2>Spielziel</h2>
            <Choice value={room.options.goal} options={goalChoices(room.count)} onChange={opt('goal')} />
            <h2>Pausen</h2>
            <div className="segmented">
              <button className={room.pausesAllowed ? 'active' : ''} onClick={() => config(room.count, undefined, undefined, { pausesAllowed: true })}>Erlaubt</button>
              <button className={!room.pausesAllowed ? 'active' : ''} onClick={() => config(room.count, undefined, undefined, { pausesAllowed: false })}>Nicht erlaubt</button>
            </div>
            <p className="muted small">
              {room.pausesAllowed ? 'Jeder kann das Spiel mit ⏸ für alle anhalten.' : 'Wer länger als eine Minute weg ist, wird von der KI vertreten.'}
            </p>
          </>
        ) : (
          <p className="muted small">
            {OPTION_TEXT.setup[room.options.setup]} · {OPTION_TEXT.cardValues[room.options.cardValues]} · {OPTION_TEXT.goal[room.options.goal]} ·
            Pausen {room.pausesAllowed ? 'erlaubt' : 'nicht erlaubt'}
          </p>
        )}

        {conn.error && <p className="error small">{conn.error.message}</p>}
        {isHost ? (
          <>
            {open > 0 && <p className="muted small">Freie Plätze übernimmt beim Start die KI.</p>}
            <button className="primary wide" disabled={humans < 1} onClick={() => conn.send({ t: 'start' })}>
              Spiel starten
            </button>
          </>
        ) : (
          <p className="muted waiting">⏳ Warte, bis der Gastgeber das Spiel startet …</p>
        )}
        <button className="wide link-btn" onClick={onLeave}>← Raum verlassen</button>
      </div>
    </div>
  );
}
