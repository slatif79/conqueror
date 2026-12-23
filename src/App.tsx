import { lazy, Suspense, useState } from 'react';
import { createGame, type GameState } from './engine/game';
import { MAP_ID, TERRITORY_COUNT, WELT_FEHLER } from './engine/map';
import { randomSeed } from './engine/rng';
import { LocalGame, SAVE_KEY } from './ui/LocalGame';
import { codeFromHash, OnlineScreen, setHash } from './ui/OnlineScreen';
import { SetupScreen } from './ui/SetupScreen';

type Screen = { kind: 'setup' } | { kind: 'editor' } | { kind: 'online' } | { kind: 'game'; game: GameState; id: number };

/** Editor nur im lokalen Dev-Server – im veröffentlichten Spiel fällt der Code ganz weg */
const EditorScreen = import.meta.env.DEV ? lazy(() => import('./ui/EditorScreen')) : null;
const EDITOR_KEY = 'conqueror.editor';

function loadSave(): GameState | null {
  try {
    const g = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as GameState | null;
    // Spielstände einer älteren Karte passen nicht mehr (andere Gebiete) – verwerfen
    if (!g || !Array.isArray(g.owner) || !g.phase || g.owner.length !== TERRITORY_COUNT || g.mapId !== MAP_ID) return null;
    return g;
  } catch {
    return null;
  }
}

/** Ungültige welt/welt.json: statt des Spiels die Fehlerliste zeigen */
function WeltFehler() {
  return (
    <div className="setup">
      <div className="setup-card welt-fehler">
        <h1>⚠ Welt ungültig</h1>
        <p className="muted">
          In <code>welt/welt.json</code> {WELT_FEHLER.length === 1 ? 'ist 1 Fehler' : `sind ${WELT_FEHLER.length} Fehler`}.
          Das Spiel startet erst, wenn alles stimmt. Nach dem Speichern der Datei lädt die Seite von selbst neu.
        </p>
        <ol>
          {WELT_FEHLER.map((e, i) => <li key={i}>{e}</li>)}
        </ol>
      </div>
    </div>
  );
}

export function App() {
  // Nach dem Speichern lädt die Seite neu – dann direkt zurück in den Editor
  // Ein Link mit #raum=CODE öffnet direkt den Online-Raum
  const [screen, setScreen] = useState<Screen>(() =>
    codeFromHash() ? { kind: 'online' } : EditorScreen && sessionStorage.getItem(EDITOR_KEY) ? { kind: 'editor' } : { kind: 'setup' });
  if (WELT_FEHLER.length) return <WeltFehler />;

  if (screen.kind === 'online') return <OnlineScreen onBack={() => setScreen({ kind: 'setup' })} />;

  if (screen.kind === 'editor' && EditorScreen) {
    return (
      <Suspense fallback={null}>
        <EditorScreen onQuit={() => setScreen({ kind: 'setup' })} />
      </Suspense>
    );
  }

  if (screen.kind === 'game') {
    return (
      <LocalGame
        key={screen.id}
        initial={screen.game}
        onQuit={(force?: boolean) => {
          if (force || window.confirm('Zurück zum Startbildschirm? Das Spiel bleibt gespeichert und kann fortgesetzt werden.')) setScreen({ kind: 'setup' });
        }}
      />
    );
  }

  const saved = loadSave();
  const summary = saved ? `Runde ${saved.turn} · ${saved.players.map((p) => p.name).join(', ')}` : null;
  return (
    <SetupScreen
      savedGame={summary}
      onContinue={() => saved && setScreen({ kind: 'game', game: saved, id: Date.now() })}
      onEditor={EditorScreen ? () => {
        sessionStorage.setItem(EDITOR_KEY, '1');
        setScreen({ kind: 'editor' });
      } : undefined}
      onOnline={() => setScreen({ kind: 'online' })}
      onOpenGame={(code) => {
        setHash(code);
        setScreen({ kind: 'online' });
      }}
      onStart={(players, opts) => setScreen({ kind: 'game', game: createGame(players, randomSeed(), opts), id: Date.now() })}
    />
  );
}
