"""Erzeugt die Beispielwelt: Kontinentbilder, Spielfiguren und welt/welt.json.

Aufruf: uv run --with pillow --with numpy --with opencv-python-headless python scripts/make-beispielwelt.py

Achtung: überschreibt welt/welt.json (auch Positionen aus dem Editor). Das Bild von Austrenia
(welt/bilder/austrenia.webp) stammt vom User und wird nur übernommen, nicht neu gezeichnet.
"""
import math
import random
import sys
from pathlib import Path

import json
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import figuren  # noqa: E402
import kontinent  # noqa: E402
from kontinent import Spec  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
WELT = ROOT / "welt"
BILDER = WELT / "bilder"
FIG = WELT / "figuren"

#: Weltkoordinaten pro Bildpixel bei den gemalten Kontinenten (Kreisradius im Spiel: 14)
SCALE = 0.39

SPECS = [
    Spec("Nebelland", 3, ["Nebelfels", "Rabenhorst", "Moorgrund", "Hochmoor", "Wolfsklamm", "Graufurt"],
         [(122, 126, 152), (104, 110, 138), (140, 142, 162), (112, 118, 142), (130, 132, 154), (98, 106, 132)],
         (1000, 640), seed=11),
    Spec("Frostmark", 3, ["Eisfjord", "Weißwacht", "Schneekamm", "Nordlicht", "Frosthafen"],
         [(196, 220, 234), (176, 204, 224), (212, 230, 238), (166, 196, 220), (188, 214, 230)],
         (960, 600), seed=12, border=(250, 252, 255)),
    Spec("Grünmark", 5, ["Eichenhain", "Westmark", "Hirschtal", "Waldeck", "Grünau", "Kiefernküste", "Brückenfurt"],
         [(96, 150, 80), (82, 136, 70), (112, 160, 86), (76, 124, 64), (104, 146, 76), (88, 140, 72), (120, 158, 92)],
         (900, 900), seed=13),
    Spec("Kronland", 7, ["Kronstadt", "Goldfeld", "Ostwacht", "Steinbrück", "Mittelmark", "Seetal", "Hügelland",
                         "Burgbach", "Ährenfeld"],
         [(214, 178, 92), (198, 160, 78), (222, 190, 108), (188, 148, 68), (208, 172, 88), (194, 158, 74),
          (226, 196, 116), (184, 144, 64), (216, 182, 98)],
         (1150, 860), seed=14),
    Spec("Asgaris", 7, ["Drakenfels", "Korvana", "Eldmoor", "Lunareth", "Myrtal", "Tharun", "Velmira", "Ostravia",
                        "Sarkhan", "Brindol", "Qaresh", "Zaramund"],
         [(182, 88, 60), (160, 68, 52), (190, 112, 68), (170, 96, 52), (150, 72, 56), (196, 128, 78), (176, 80, 62),
          (186, 120, 62), (164, 84, 58), (200, 140, 86), (154, 62, 48), (180, 104, 70)],
         (1344, 756), seed=7, lakes=4),
    Spec("Sonnenküste", 3, ["Weinberge", "Olivenhain", "Lumen", "Korallenkap", "Südwall", "Sonnenbucht"],
         [(222, 140, 150), (208, 124, 138), (230, 156, 160), (198, 116, 130), (218, 134, 146), (226, 148, 156)],
         (1000, 660), seed=16),
]

#: Lage in der Welt: linke obere Ecke (x, y)
PLACE = {
    "Nebelland": (40, 20), "Frostmark": (880, 0), "Grünmark": (30, 290), "Kronland": (450, 210),
    "Asgaris": (950, 240), "Sonnenküste": (430, 560), "Austrenia": (900, 560),
}

AUSTRENIA = {
    "size": (1152, 864), "breite": 576, "bonus": 2,
    "names": ["Indoris", "Zephyria", "Vaduria", "Solaria"],
    "markers": [(262, 200), (742, 153), (400, 465), (765, 502)],
    "land": [("Vaduria", "Solaria")],
    "see": [("Indoris", "Zephyria"), ("Indoris", "Vaduria"), ("Zephyria", "Solaria")],
}

#: Seewege zwischen Kontinenten: (A, B, Anzahl) – es werden die jeweils nächstgelegenen Gebiete verbunden
SEEWEGE = [
    ("Nebelland", "Grünmark", 1), ("Nebelland", "Kronland", 1), ("Nebelland", "Frostmark", 1),
    ("Frostmark", "Kronland", 1), ("Frostmark", "Asgaris", 2), ("Grünmark", "Kronland", 2),
    ("Grünmark", "Sonnenküste", 1), ("Kronland", "Sonnenküste", 2), ("Kronland", "Asgaris", 2),
    ("Sonnenküste", "Austrenia", 1), ("Asgaris", "Austrenia", 1),
]

SYMBOLE = ["Fußvolk", "Reiter", "Kanone"]


def slug(name: str) -> str:
    return name.lower().replace("ü", "ue").replace("ö", "oe").replace("ä", "ae").replace("ß", "ss")


def main() -> None:
    BILDER.mkdir(parents=True, exist_ok=True)
    FIG.mkdir(parents=True, exist_ok=True)
    bereiche = []  # (id, name, bild, n, bonus, x, y, breite, size)
    elemente = []  # (id, bereich, name, x%, y%)
    land = []  # (name, name)
    for bid, spec in enumerate(SPECS[:5] + [SPECS[5]], start=1):
        res = kontinent.make(spec)
        path = f"bilder/{slug(spec.name)}.webp"
        res.image.save(WELT / path, "WEBP", quality=88, method=6)
        W, H = spec.size
        x, y = PLACE[spec.name]
        bereiche.append((bid, spec.name, path, len(spec.names), spec.bonus, x, y, round(W * SCALE), (W, H)))
        for i, (name, (mx, my)) in enumerate(zip(spec.names, res.markers), start=1):
            elemente.append((f"{bid}-{i:02d}", bid, name, round(mx / W * 100, 1), round(my / H * 100, 1)))
        land += res.borders
        print(f"{spec.name}: {len(spec.names)} Gebiete, {len(res.borders)} Landgrenzen")

    bid = len(bereiche) + 1
    W, H = AUSTRENIA["size"]
    assert (WELT / "bilder/austrenia.webp").exists(), "welt/bilder/austrenia.webp fehlt"
    x, y = PLACE["Austrenia"]
    bereiche.append((bid, "Austrenia", "bilder/austrenia.webp", 4, AUSTRENIA["bonus"], x, y, AUSTRENIA["breite"], (W, H)))
    for i, (name, (mx, my)) in enumerate(zip(AUSTRENIA["names"], AUSTRENIA["markers"]), start=1):
        elemente.append((f"{bid}-{i:02d}", bid, name, round(mx / W * 100, 1), round(my / H * 100, 1)))
    land += AUSTRENIA["land"]

    # Weltposition jedes Elements (für die Wahl der Seewege)
    by_id = {b[0]: b for b in bereiche}
    pos = {}
    for eid, b, name, px, py in elemente:
        _, _, _, _, _, bx, by, bw, (iw, ih) = by_id[b]
        pos[name] = (bx + px / 100 * bw, by + py / 100 * bw * ih / iw)
    cont_of = {e[2]: by_id[e[1]][1] for e in elemente}
    eid_of = {e[2]: e[0] for e in elemente}

    verbindungen = [(a, b, "Land") for a, b in land]
    verbindungen += [(a, b, "See") for a, b in AUSTRENIA["see"]]
    for ka, kb, count in SEEWEGE:
        pairs = sorted(((math.dist(pos[a], pos[b]), a, b) for a in pos if cont_of[a] == ka for b in pos if cont_of[b] == kb))
        used: set[str] = set()
        for _, a, b in pairs:
            if a in used or b in used:
                continue
            verbindungen.append((a, b, "See"))
            used |= {a, b}
            if len(used) == 2 * count:
                break

    # Symbole gleichmäßig, aber zufällig verteilt
    rnd = random.Random(5)
    order = list(range(len(elemente)))
    rnd.shuffle(order)
    symbol = {elemente[i][0]: SYMBOLE[j % 3] for j, i in enumerate(order)}

    for i, (name, _) in enumerate(figuren.FIGUREN):
        figuren.make(name).save(FIG / f"{slug(name)}.png")

    data = {
        # Jede Gruppe ist ein Bild; in der Beispielwelt liegt auf jedem Bild genau ein Bereich
        "gruppen": [
            {"id": slug(b[1]), "bild": b[2], "x": b[5], "y": b[6], "breite": b[7],
             "bereiche": [{"id": str(b[0]), "name": b[1], "bonus": b[4],
                           "elemente": [{"id": e[0], "name": e[2], "symbol": symbol[e[0]], "x": e[3], "y": e[4]}
                                        for e in elemente if e[1] == b[0]]}]}
            for b in bereiche
        ],
        "verbindungen": [[eid_of[a], eid_of[b], art] for a, b, art in verbindungen],
        "figuren": [{"id": str(i), "name": n, "bild": f"figuren/{slug(n)}.png"} for i, (n, _) in enumerate(figuren.FIGUREN, start=1)],
    }
    write_json(data)
    print(f"{len(bereiche)} Bereiche, {len(elemente)} Elemente, {len(verbindungen)} Verbindungen → welt/welt.json")


def format_json(v, indent: str = "") -> str:
    """Wie formatJson in src/welt/json.ts: kurze Objekte/Listen in einer Zeile, sonst eingerückt."""
    def inline(x):
        if isinstance(x, list):
            return "[" + ", ".join(inline(y) for y in x) + "]"
        if isinstance(x, dict):
            return "{ " + ", ".join(f"{json.dumps(k, ensure_ascii=False)}: {inline(y)}" for k, y in x.items()) + " }"
        return json.dumps(x, ensure_ascii=False)
    if not isinstance(v, (list, dict)):
        return json.dumps(v, ensure_ascii=False)
    one = inline(v)
    nested = any(isinstance(x, (list, dict)) for x in v) if isinstance(v, list) else any(isinstance(x, list) and x for x in v.values())
    if len(one) + len(indent) <= 160 and not nested:
        return one
    nxt = indent + "  "
    if isinstance(v, list):
        return "[\n" + ",\n".join(nxt + format_json(x, nxt) for x in v) + "\n" + indent + "]"
    return "{\n" + ",\n".join(f"{nxt}{json.dumps(k, ensure_ascii=False)}: {format_json(x, nxt)}" for k, x in v.items()) + "\n" + indent + "}"


def write_json(data) -> None:
    (WELT / "welt.json").write_text(format_json(data) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
