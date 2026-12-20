# ⚔ Conqueror

Ein Eroberungsspiel für 2–6 Spieler im Browser – gegen Computergegner oder mit mehreren Menschen an einem Gerät.

## Spielprinzip

Die Welt besteht aus 44 Gebieten auf 7 Kontinenten. Zu Beginn jedes Zuges gibt es Verstärkung (Gebiete ÷ 3, mindestens 3, plus Kontinentboni und Kartentausch). Dann wird gewürfelt und angegriffen, am Ende einmal Armeen verlegt. Wer alle Gebiete besitzt (oder im schnellen Spiel 70 %), gewinnt. Die vollständigen Regeln gibt es im Spiel unter „?“.

- 2–6 Spieler, beliebig gemischt aus Menschen und KI (Leicht / Mittel / Schwer)
- Startaufstellung selbst setzen oder zufällig, Kartenwerte steigend oder fest
- ⚡ Blitzangriff, Siegchance vor jedem Angriff, Spielstand wird im Browser gespeichert

## Entwicklung

```bash
npm install
npm run dev      # Entwicklungsserver
npm test         # Regel- und KI-Tests (Vitest)
npm run build    # statischer Build nach dist/
```

Aufbau:

- `src/engine/` – Spiellogik ohne UI: Weltkarte (`map.ts`, aus Sechseck-Feldern erzeugt), Regeln (`game.ts`, rein funktional über `applyAction`), Gewinnchancen (`odds.ts`), Computergegner (`ai.ts`)
- `src/ui/` – React-Oberfläche (SVG-Karte mit Zoom/Pan, Würfel, Dialoge, Startbildschirm)
