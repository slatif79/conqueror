// Sicht eines Spielers auf den Spielstand: alles Geheime der anderen wird verdeckt.
// Der Server schickt jedem Spieler nur diese Sicht, damit niemand fremde Karten,
// den Kartenstapel oder den Zufallsgenerator (→ künftige Würfe) auslesen kann.
import type { Card, GameState } from './game';

/** Platzhalter für verdeckte Karten – nur die Anzahl zählt */
export const HIDDEN_CARD: Card = { id: -1, territory: null, symbol: 'joker' };

export function viewFor(s: GameState, seat: number): GameState {
  // Nach Spielende ist alles offen
  if (s.phase.kind === 'ended') return s;
  return {
    ...s,
    rng: 0,
    deck: s.deck.map(() => HIDDEN_CARD),
    players: s.players.map((p, i) => (i === seat ? p : { ...p, mission: undefined, cards: p.cards.map(() => HIDDEN_CARD) })),
  };
}
