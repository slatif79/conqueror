"""Zeichnet die Beispiel-Spielfiguren (goldene Spielsteine mit dunklem Rand)."""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 1024  # Zeichenfläche (wird auf 256 verkleinert)
OUT = 256


def _gold(mask: Image.Image) -> Image.Image:
    """Füllt eine Silhouette mit Goldverlauf, dunklem Rand und Schatten."""
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    light = np.clip(1.28 - 1.1 * np.abs(xx - 0.4) - 0.25 * yy, 0.45, 1.25)
    base = np.array([226, 178, 72], np.float32)
    rgb = np.clip(base[None, None] * light[..., None] + 40 * (light[..., None] > 1.1), 0, 255).astype(np.uint8)
    fill = Image.fromarray(rgb, "RGB").convert("RGBA")
    outline = mask.filter(ImageFilter.MaxFilter(25))
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 255))
    shadow.putalpha(outline.filter(ImageFilter.GaussianBlur(18)).point(lambda a: int(a * 0.55)))
    out.alpha_composite(shadow, (10, 22))
    rim = Image.new("RGBA", (S, S), (74, 44, 18, 255))
    rim.putalpha(outline)
    out.alpha_composite(rim)
    fill.putalpha(mask)
    out.alpha_composite(fill)
    return out


def _poly(points, draw: ImageDraw.ImageDraw):
    draw.polygon([(int(x), int(y)) for x, y in points], fill=255)


def bauer() -> tuple[Image.Image, list]:
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)
    d.ellipse((382, 150, 642, 410), fill=255)
    d.ellipse((330, 420, 694, 500), fill=255)
    body = [(440, 470)]
    for i in range(21):
        t = i / 20
        body.append((440 - 120 * t ** 1.8, 470 + 370 * t))
    for i in range(20, -1, -1):
        t = i / 20
        body.append((584 + 120 * t ** 1.8, 470 + 370 * t))
    _poly(body, d)
    d.rounded_rectangle((260, 820, 764, 930), 40, fill=255)
    return m, []


def turm():
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)
    d.rectangle((370, 320, 654, 840), fill=255)
    d.rectangle((320, 240, 704, 340), fill=255)
    for x in (320, 462, 604):
        d.rectangle((x, 140, x + 100, 250), fill=255)
    d.rounded_rectangle((270, 820, 754, 930), 40, fill=255)
    deco = [("rect", (482, 470, 542, 600), (74, 44, 18))]
    return m, deco


def krone():
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)
    _poly([(230, 640), (230, 330), (370, 480), (512, 230), (654, 480), (794, 330), (794, 640)], d)
    d.rounded_rectangle((210, 610, 814, 780), 30, fill=255)
    for cx, cy in ((230, 310), (512, 205), (794, 310)):
        d.ellipse((cx - 50, cy - 50, cx + 50, cy + 50), fill=255)
    deco = [("ellipse", (330, 660, 400, 730), (200, 40, 50)), ("ellipse", (477, 655, 547, 735), (40, 90, 200)),
            ("ellipse", (624, 660, 694, 730), (200, 40, 50))]
    return m, deco


def schild():
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)
    right = [(784, 160), (784, 470)]
    for i in range(1, 25):
        t = i / 24
        right.append((784 - 272 * (1 - math.cos(t * math.pi / 2)), 470 + 470 * math.sin(t * math.pi / 2)))
    pts = right + [(S - x, y) for x, y in reversed(right)]
    _poly(pts, d)
    deco = [("rect", (482, 230, 542, 760), (150, 34, 40)), ("rect", (320, 380, 704, 440), (150, 34, 40))]
    return m, deco


def fahne():
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)
    d.rectangle((292, 150, 352, 880), fill=255)
    d.ellipse((277, 90, 367, 180), fill=255)
    top = [(352 + 440 * i / 30, 190 + 40 * math.sin(i / 30 * 2 * math.pi)) for i in range(31)]
    bottom = [(352 + 440 * i / 30, 520 + 40 * math.sin(i / 30 * 2 * math.pi + 0.6)) for i in range(30, -1, -1)]
    _poly(top + bottom, d)
    d.ellipse((200, 830, 450, 950), fill=255)
    deco = [("poly", [(520, 300), (560, 390), (655, 395), (580, 450), (605, 540), (520, 490), (440, 540), (465, 450),
                      (390, 395), (485, 390)], (150, 34, 40))]
    return m, deco


def schwert():
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)
    _poly([(512, 70), (566, 170), (566, 640), (458, 640), (458, 170)], d)
    d.rounded_rectangle((320, 630, 704, 700), 30, fill=255)
    d.rectangle((480, 690, 544, 860), fill=255)
    d.ellipse((450, 840, 574, 964), fill=255)
    deco = [("rect", (505, 180, 519, 620), (255, 236, 180))]
    return m, deco


FIGUREN = [("Bauer", bauer), ("Turm", turm), ("Krone", krone), ("Schild", schild), ("Fahne", fahne), ("Schwert", schwert)]


def make(name: str) -> Image.Image:
    fn = dict(FIGUREN)[name]
    mask, deco = fn()
    img = _gold(mask)
    d = ImageDraw.Draw(img)
    for kind, geo, col in deco:
        if kind == "rect":
            d.rectangle(geo, fill=col + (255,))
        elif kind == "ellipse":
            d.ellipse(geo, fill=col + (255,), outline=(74, 44, 18, 255), width=8)
        else:
            d.polygon(geo, fill=col + (255,))
    return img.resize((OUT, OUT), Image.LANCZOS)
