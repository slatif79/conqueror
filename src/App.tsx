import { useState } from 'react';
import { createGame, type GameState } from './engine/game';
import { randomSeed } from './engine/rng';
import { LocalGame, SAVE_KEY } from './ui/LocalGame';
import { SetupScreen } from './ui/SetupScreen';

type Screen = { kind: 'setup' } | { kind: 'game'; game: GameState; id: number };

function loadSave(): GameState | null {
  try {
    const g = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as GameState | null;
    return g && Array.isArray(g.owner) && g.phase ? g : null;
  } catch {
    return null;
  }
}

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'setup' });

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
      onStart={(players, opts) => setScreen({ kind: 'game', game: createGame(players, randomSeed(), opts), id: Date.now() })}
    />
  );
}
