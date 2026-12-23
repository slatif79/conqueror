# ⚔ Conqueror

Ein Eroberungsspiel für 2–6 Spieler im Browser – gegen Computergegner, mit mehreren Menschen an einem Gerät oder online, jeder an seinem eigenen Gerät.

## Spielprinzip

Die Welt (in der Beispielkonfiguration 49 Gebiete auf 7 Kontinenten) wird komplett über `welt/welt.json` festgelegt. Zu Beginn jedes Zuges gibt es Verstärkung (Gebiete ÷ 3, mindestens 3, plus Kontinentboni und Kartentausch). Dann wird gewürfelt und angegriffen, am Ende einmal Armeen verlegt. Wer alle Gebiete besitzt (oder im schnellen Spiel 70 %), gewinnt. Die vollständigen Regeln gibt es im Spiel unter „?“.

- 2–6 Spieler, beliebig gemischt aus Menschen und KI (Leicht / Mittel / Schwer)
- Startaufstellung selbst setzen oder zufällig, Kartenwerte steigend oder fest
- ⚡ Blitzangriff, Siegchance vor jedem Angriff, Spielstand wird im Browser gespeichert
- Jeder Spieler wählt eine Spielfigur, die neben seinen Gebieten steht

## Entwicklung

```bash
npm install
npm run dev      # Entwicklungsserver
npm test         # Regel- und KI-Tests (Vitest), mit eigener Testwelt statt welt.json
npm run build    # statischer Build nach dist/
```

## Online spielen

Ein Spieler erstellt unter „🌐 Online spielen“ einen Raum und teilt Code oder Link (`…#raum=ABCDE`). Der Gastgeber stellt Plätze (2–6), Computergegner und Regeln ein; jeder Mensch wählt in der Lobby seine Figur. Freie Plätze übernimmt beim Start die KI.

- Jeder sieht nur die eigenen Karten; Stapel und Würfel-Zufall bleiben auf dem Server.
- Wer die Verbindung verliert, steigt über den Link oder die Startseite wieder ein. Nach 60 Sekunden Abwesenheit spielt die KI für ihn, bis er zurück ist.
- ⏸ pausiert für alle (einstellbar); sind alle Menschen weg, pausiert das Spiel von selbst. Räume bleiben 7 Tage, pausierte 30 Tage gespeichert.

Der Server ist ein Cloudflare Worker mit einem Durable Object pro Raum (`server/`). Er benutzt dieselben Regeln wie der Browser (`src/engine`, `src/online/room.ts`). Die Welt wird beim Starten bzw. Veröffentlichen aus `welt/welt.json` eingebaut (`scripts/welt-server.ts` → `server/welt.gen.json`). **Nach jeder Änderung an Gebieten, Namen, Bereichen, Boni oder Verbindungen muss der Server neu veröffentlicht werden**, sonst meldet das Spiel „Andere Welt auf dem Server“.

```bash
npm run server:dev      # Server lokal auf Port 8788 (das Spiel im Dev-Server benutzt ihn automatisch)
npm run server:deploy   # Server veröffentlichen (wrangler, Cloudflare-Konto)
```

Die Adresse des veröffentlichten Servers steht in `.env.production` (`VITE_SERVER_URL`). Lokal mit zwei Spielern testen: ein normales und ein privates Fenster (getrennter Speicher), beide auf `http://localhost:5175`.

## Die Welt konfigurieren

Alles zur Karte steht in `welt/`:

- `welt/welt.json` – **gruppen** (je ein Bild mit Lage), darin **bereiche** (Kontinente mit Name und Bonus – mehrere dürfen sich ein Bild teilen), darin **elemente** (Gebiete mit Symbol, Kreis- und Figurenlage); dazu **verbindungen** (Land/See) und **figuren**. Jedes Feld ist in [`welt/LIESMICH.md`](welt/LIESMICH.md) erklärt.
- `welt/bilder/`, `welt/figuren/` – die Bilder, in der Tabelle relativ zu `welt/` angegeben.

Die Datei wird beim Start des Dev-Servers und beim Bauen gelesen und geprüft. Ist etwas ungültig, zeigt das Spiel eine Fehlerliste mit Zeile, Bereich, Element und Feld, und der Build bricht ab. Änderungen an `welt/` laden die Seite im Dev-Server neu.

**Editor:** Im Dev-Server gibt es auf dem Startbildschirm den „Welt-Editor“. Dort lassen sich Bilder (Gruppen) verschieben und skalieren, Kreise und Figuren verschieben. „Speichern“ schreibt x, y, breite, figurX und figurY zurück in `welt/welt.json`. Im veröffentlichten Spiel gibt es den Editor nicht.

Die Beispielwelt erzeugt `scripts/make-beispielwelt.py` (Kontinentbilder, Figuren und `welt.json`). Achtung: Das Skript überschreibt `welt/welt.json`.

```bash
uv run --with pillow --with numpy --with opencv-python-headless python scripts/make-beispielwelt.py
```

Aufbau:

- `welt-plugin.ts` – Vite-Plugin: liest `welt.json` (`virtual:welt`), Speichern aus dem Editor
- `src/welt/` – JSON-Leser mit Zeilenangaben (`json.ts`) und Prüfung (`validate.ts`), mit Tests
- `src/engine/` – Spiellogik ohne UI: Weltkarte (`map.ts`, aus der Konfiguration), Regeln (`game.ts`, rein funktional über `applyAction`), Gewinnchancen (`odds.ts`), Computergegner (`ai.ts`)
- `src/online/` – Online-Raum (`room.ts`: Lobby, Züge, KI-Übernahme, Pause – ohne Cloudflare, mit Tests), Nachrichten (`protocol.ts`), Verbindung im Browser (`useRoom.ts`); `src/engine/view.ts` verdeckt fremde Karten
- `server/` – Cloudflare Worker und Durable Object
- `src/test/testwelt.ts` – feste kleine Welt für die Tests (`vitest.config.ts`); `welt/welt.json` selbst prüft der Build
- `src/ui/` – React-Oberfläche (SVG-Karte mit Zoom/Pan, Würfel, Dialoge, Startbildschirm, Editor)
