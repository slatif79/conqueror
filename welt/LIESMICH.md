# Die Spielwelt: welt.json

Die ganze Karte steht in `welt.json`. Die Bilder liegen in `bilder/` und `figuren/` und werden relativ zu diesem Ordner angegeben, z. B. `"bilder/kronland.webp"`.

Bearbeiten am besten mit einem Texteditor für Code, z. B. **VS Code** (kostenlos). TextEdit macht aus `"` gern typografische Anführungszeichen `“ ”`, dann ist die Datei ungültig.

Läuft der Dev-Server (`npm run dev`), lädt das Spiel nach jedem Speichern von selbst neu. Ist etwas falsch, erscheint statt des Spiels eine Fehlerliste mit Zeile, Gruppe bzw. Bereich, Element und Feld.

## Aufbau

Drei Ebenen: Eine **Gruppe** ist ein Bild auf der Weltkarte. Darauf liegen ein oder mehrere **Bereiche** (Kontinente mit eigenem Bonus), und jeder Bereich hat seine **Elemente** (Gebiete).

```json
{
  "gruppen": [
    {
      "id": "sueden",
      "bild": "bilder/sueden.png",
      "x": 40,
      "y": 20,
      "breite": 600,
      "bereiche": [
        {
          "id": "1",
          "name": "Gerichte",
          "bonus": 2,
          "elemente": [
            { "id": "1-01", "name": "Nudeln", "symbol": "Fußvolk", "x": 23, "y": 32.2 },
            { "id": "1-02", "name": "Pizza", "symbol": "Reiter", "x": 40, "y": 30, "figurX": 45, "figurY": 22 }
          ]
        },
        {
          "id": "2",
          "name": "Schuhe",
          "bonus": 3,
          "elemente": [
            { "id": "2-01", "name": "Sneaker", "symbol": "Kanone", "x": 70, "y": 40 }
          ]
        }
      ]
    }
  ],
  "verbindungen": [
    ["1-01", "1-02", "Land"],
    ["1-02", "2-01", "Land"]
  ],
  "figuren": [
    { "id": "1", "name": "Bauer", "bild": "figuren/bauer.png" }
  ]
}
```

Hat ein Bild nur einen Bereich, enthält die Gruppe eben nur einen Bereich.

### Gruppen

| Feld | Bedeutung |
|---|---|
| `id` | eindeutige Kennung (unter den Gruppen), z. B. der Bildname |
| `bild` | Hintergrundbild (PNG, JPG oder WebP); Bereichs- und Gebietsnamen sind im Bild |
| `x`, `y` | linke obere Ecke in Weltkoordinaten |
| `breite` | Breite des Bildes in Weltkoordinaten; die Höhe folgt aus dem Bild. Zum Vergleich: der Kreis eines Elements hat den Radius 14 |
| `bereiche` | die Bereiche auf diesem Bild (mindestens einer) |

### Bereiche

| Feld | Bedeutung |
|---|---|
| `id` | eindeutige Kennung (unter den Bereichen) |
| `name` | erscheint in der Legende; eindeutig |
| `bonus` | Armeen pro Zug, wenn ein Spieler alle Elemente dieses Bereichs besitzt |
| `elemente` | die Gebiete dieses Bereichs |

### Elemente

| Feld | Bedeutung |
|---|---|
| `id` | eindeutige Kennung, wird in `verbindungen` benutzt |
| `name` | erscheint in Meldungen, im Protokoll und auf den Karten |
| `symbol` | `Fußvolk`, `Reiter` oder `Kanone` (für das Eintauschen der Karten) |
| `x`, `y` | Mitte des Kreises in Prozent des Gruppenbildes (0–100, von links bzw. von oben) |
| `figurX`, `figurY` | optional: Lage der Spielfigur in Prozent des Gruppenbildes. Weglassen = rechts oben neben dem Kreis |

### Verbindungen

Jede Verbindung ist `["Von-ID", "Nach-ID", "Art"]` und gilt in beide Richtungen. Art ist `Land` (unsichtbar, die Grenze ist im Bild) oder `See` (gestrichelte Linie über das Meer).

### Figuren

`id`, `name`, `bild`. Mindestens 6 Figuren, damit jeder Spieler eine eigene wählen kann.

## Online-Server

Der Online-Server hat die Welt fest eingebaut. Nach Änderungen an Gebieten, Namen, Bereichen, Boni oder Verbindungen muss er neu veröffentlicht werden (`npm run server:deploy`), sonst meldet das Online-Spiel „Andere Welt auf dem Server“. Reine Lageänderungen (x, y, breite, figurX, figurY) betreffen ihn nicht.

## Regeln, die geprüft werden

- Alle IDs, Bereichs- und Element-Namen sind eindeutig, alle Bilder existieren.
- Zahlen ohne Anführungszeichen, Kommazahlen mit Punkt (`22.5`).
- Jedes Element hat mindestens eine Verbindung, und alle Elemente hängen zusammen.
- Insgesamt 6 bis 80 Elemente und mindestens 6 Figuren.

## Editor

Im Dev-Server gibt es auf dem Startbildschirm den **Welt-Editor**: Bilder (Gruppen) verschieben und skalieren, Kreise und Figuren verschieben, Werte direkt eintippen und Verbindungen anlegen oder löschen. „Speichern“ schreibt `x`, `y`, `breite`, `figurX`, `figurY` und die Liste `verbindungen` in diese Datei. Unveränderte Verbindungen bleiben dabei an ihrem Platz, neue kommen ans Ende. Solange ein Element keine Verbindung hat oder die Welt in Teile zerfällt, lässt sich nicht speichern. Hast du die Datei gleichzeitig im Texteditor offen, lade sie danach neu, bevor du dort weiterarbeitest.

## Reliefkarte

Die beschriftete Datei `bilder/Weltkarte_Relief_4K.png` enthält bereits die deutschen Namen und Seewege. Für die Spiellogik gilt ausschließlich die Liste `verbindungen`. Grafische Linien können davon abweichen.

Jedes Element verweist mit `flaeche` auf die gleichnamige Pfad-ID in der SVG-Ebene `territories` von `bilder/Weltkarte_Relief.svg`. Der Browser verwendet die Originalpfade mit der Ebenenverschiebung und skaliert sie passend zum PNG. Die Prozentpositionen für Armeekreise und Figuren beziehen sich auf das ganze Bild. Sie ändern die Klickflächen nicht. Die internen Namen Jakutien, Mittlerer Osten und Kongo bleiben für Spielstände erhalten.

Quelle laut SVG: [Gr0gmint, Risk board.svg](https://commons.wikimedia.org/wiki/File:Risk_board.svg), Relief und deutsche Beschriftung von ChatGPT für Soleiman Latif, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
