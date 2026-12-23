"""Zeichnet einen erfundenen Kontinent als Kartenbild im Stil von Austrenia.

Wird von make-beispielwelt.py benutzt. Ablauf: Landmasse aus Rauschen, Aufteilung in Gebiete
(k-Means + verzerrtes Voronoi), Relief per Schummerung, Leuchtküste, helle Grenzlinien,
Namen und Banner. Die Kreise mit den Armeen zeichnet das Spiel selbst darüber.
"""
from dataclasses import dataclass, field

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT_LABEL = "/System/Library/Fonts/Supplemental/Trebuchet MS Bold.ttf"
FONT_BANNER = "/System/Library/Fonts/Supplemental/Georgia Bold.ttf"
HALO = np.array([255, 226, 165], np.float32)


@dataclass
class Spec:
    name: str
    bonus: int
    names: list[str]
    palette: list[tuple[int, int, int]]
    size: tuple[int, int]
    seed: int
    #: Radius des Spielkreises in Bildpixeln – die Namen stehen darunter
    circle_px: int = 36
    lakes: int = 3
    #: Linien zwischen Gebieten
    border: tuple[int, int, int] = (255, 228, 165)
    extra: dict = field(default_factory=dict)


@dataclass
class Result:
    image: Image.Image
    markers: list[tuple[int, int]]
    borders: list[tuple[str, str]]


def make(spec: Spec) -> Result:
    W, H = spec.size
    rng = np.random.default_rng(spec.seed)
    k = len(spec.names)

    def noise(scale: float, octaves: int = 5, persistence: float = 0.5) -> np.ndarray:
        out = np.zeros((H, W), np.float32)
        amp, total = 1.0, 0.0
        for o in range(octaves):
            cells = max(2, int(scale * 2 ** o))
            grid = rng.random((cells, int(cells * W / H) + 1)).astype(np.float32)
            out += amp * cv2.resize(grid, (W, H), interpolation=cv2.INTER_CUBIC)
            total += amp
            amp *= persistence
        out /= total
        return (out - out.mean()) / (np.abs(out - out.mean()).max() + 1e-6)

    def largest(mask: np.ndarray) -> np.ndarray:
        n, comp, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
        if n <= 1:
            return mask
        return comp == 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))

    # ---------- Banner vorbereiten (Platz unten links freihalten) ----------
    bfont = ImageFont.truetype(FONT_BANNER, 34)
    label = f"{spec.name.upper()} (+{spec.bonus})"
    tw = ImageDraw.Draw(Image.new("RGBA", (1, 1))).textlength(label, font=bfont)
    bw, bh = int(tw + 150), 90
    banner_box = (30, H - bh - 16, 30 + bw, H - 16)

    # ---------- Landmasse ----------
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    cx, cy, rx, ry = W * 0.53, H * 0.45, W * 0.43, H * 0.41
    field_ = 1.0 - np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    # Buchten (negativ) und Halbinseln (positiv) am Rand
    for _ in range(7):
        a = rng.uniform(0, 2 * np.pi)
        bx, by = cx + np.cos(a) * rx * 1.02, cy + np.sin(a) * ry * 1.02
        r = rng.uniform(0.07, 0.15) * W
        s = rng.choice([-0.5, -0.4, 0.35, 0.45])
        field_ += s * np.exp(-(((xx - bx) / r) ** 2 + ((yy - by) / r) ** 2))
    field_ += 0.30 * noise(3, 6, 0.55) + 0.07 * noise(22, 4, 0.5)
    land = field_ > 0.08
    isl = noise(16, 3, 0.5)
    land |= (field_ > -0.16) & (field_ <= 0.03) & (isl > 0.55)
    x0, y0, x1, y1 = banner_box
    land[y0 - 24:, : x1 + 24] = False
    land[:12], land[-12:], land[:, :12], land[:, -12:] = False, False, False, False
    main = largest(land)
    n, comp, stats, _ = cv2.connectedComponentsWithStats(land.astype(np.uint8), 8)
    keep = main.copy()
    for i in range(1, n):
        if 120 < stats[i, cv2.CC_STAT_AREA] < 4000 and not main[comp == i].any():
            keep |= comp == i
    land = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) > 0
    main = largest(land)

    # ---------- Gebiete ----------
    ys, xs = np.nonzero(main)
    pts = np.stack([xs, ys], 1).astype(np.float32)[::7]
    cv2.setRNGSeed(spec.seed)
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 100, 0.5)
    _, _, centers = cv2.kmeans(pts, k, None, crit, 8, cv2.KMEANS_PP_CENTERS)
    # Lesereihenfolge: grob zeilenweise von oben links
    rows = max(1, round(np.sqrt(k * H / W)))
    band = np.clip((centers[:, 1] / H * rows).astype(int), 0, rows - 1)
    centers = centers[np.lexsort((centers[:, 0], band))]
    wx = xx + 0.05 * W * noise(5, 4)
    wy = yy + 0.05 * W * noise(5, 4)
    dist = np.stack([(wx - c[0]) ** 2 + (wy - c[1]) ** 2 for c in centers])
    lab = np.argmin(dist, 0).astype(np.int32) + 1
    lab[~land] = 0
    for _ in range(4):
        for t in range(1, k + 1):
            m = (lab == t).astype(np.uint8)
            n, comp, stats, _ = cv2.connectedComponentsWithStats(m, 8)
            if n <= 2:
                continue
            best = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
            for i in range(1, n):
                if i == best:
                    continue
                piece = (comp == i).astype(np.uint8)
                ring = cv2.dilate(piece, np.ones((3, 3), np.uint8)) & (1 - piece)
                nb = lab[(ring > 0) & (lab > 0) & (lab != t)]
                if len(nb):
                    lab[piece > 0] = np.bincount(nb).argmax()

    # ---------- Marker: Kreis und Name sollen ins Gebiet passen ----------
    markers = []
    for i in range(k):
        dt = cv2.distanceTransform((lab == i + 1).astype(np.uint8), cv2.DIST_L2, 5)
        y, x = np.unravel_index(np.argmax(dt), dt.shape)
        markers.append((int(x), int(y) - 18))

    # ---------- Relief ----------
    ridges = (1 - np.abs(noise(3, 5, 0.5))) ** 5
    height = 0.22 * noise(7, 5, 0.5) + 0.9 * ridges + 0.05 * noise(45, 3, 0.5)
    coast = cv2.distanceTransform(land.astype(np.uint8), cv2.DIST_L2, 5)
    height = cv2.GaussianBlur((height * np.clip(coast / 60, 0, 1)).astype(np.float32), (0, 0), 1.2)
    gx = cv2.Sobel(height, cv2.CV_32F, 1, 0, ksize=3) * 16
    gy = cv2.Sobel(height, cv2.CV_32F, 0, 1, ksize=3) * 16
    nz = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1)
    light = np.array([-0.6, -0.7, 0.9])
    light /= np.linalg.norm(light)
    shade = np.clip(0.86 + 0.6 * ((-gx * light[0] - gy * light[1] + light[2]) * nz - 0.62), 0.55, 1.2)

    palette = np.array(spec.palette, np.float32)
    order = rng.permutation(k)
    base = np.zeros((H, W, 3), np.float32)
    for i in range(k):
        base[lab == i + 1] = palette[order[i] % len(palette)]
    base[land & (lab == 0)] = palette[0]
    paper = 1 + 0.06 * noise(60, 3, 0.6)[..., None] + 0.04 * noise(14, 3)[..., None]
    rgb = base * 1.06 * shade[..., None] * paper
    rgb *= (0.82 + 0.18 * np.clip(coast / 25, 0, 1))[..., None]

    # Seen – mit Abstand zu Kreisen und Namen
    lakes = np.zeros((H, W), np.uint8)
    free = coast > 45
    for mx, my in markers:
        free &= ((xx - mx) ** 2 / 120 ** 2 + (yy - my - 30) ** 2 / 70 ** 2) > 1
    ys, xs = np.nonzero(free)
    for _ in range(spec.lakes if len(xs) else 0):
        i = rng.integers(len(xs))
        cv2.ellipse(lakes, (int(xs[i]), int(ys[i])), (int(rng.integers(8, 20)), int(rng.integers(5, 10))),
                    float(rng.integers(0, 180)), 0, 360, 1, -1)
    lakes = (cv2.GaussianBlur(lakes.astype(np.float32), (0, 0), 1.5) > 0.4) & land
    edge_l = cv2.dilate(lakes.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    rgb[edge_l & ~lakes] *= 0.6
    rgb[lakes] = [70, 108, 142]

    # Grenzlinien
    border = np.zeros((H, W), np.uint8)
    for dy, dx in [(0, 1), (1, 0)]:
        a, b = lab[: H - dy, : W - dx], lab[dy:, dx:]
        border[: H - dy, : W - dx] |= ((a != b) & (a > 0) & (b > 0)).astype(np.uint8)
    border = cv2.dilate(border, np.ones((3, 3), np.uint8))
    bcol = np.array(spec.border, np.float32)
    glow = cv2.GaussianBlur(border.astype(np.float32), (0, 0), 3) * 0.55
    rgb = rgb * (1 - glow[..., None]) + bcol * glow[..., None]
    rgb[border > 0] = bcol

    # Küste und Leuchtrand
    landu = land.astype(np.uint8)
    edge = cv2.dilate(landu, np.ones((3, 3), np.uint8)) - cv2.erode(landu, np.ones((3, 3), np.uint8))
    dark = palette.min(0) * 0.45
    rgb[edge > 0] = rgb[edge > 0] * 0.45 + dark * 0.55
    halo = cv2.GaussianBlur(cv2.dilate(landu, np.ones((9, 9), np.uint8)).astype(np.float32), (0, 0), 7)
    alpha = np.clip(np.maximum(halo * 0.95, landu), 0, 1)
    rgb[~land] = HALO
    img = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8), "RGBA")
    draw = ImageDraw.Draw(img)

    # Namen unter dem Kreis
    font = ImageFont.truetype(FONT_LABEL, 27)
    for (mx, my), name in zip(markers, spec.names):
        text = name.upper()
        tw = draw.textlength(text, font=font)
        draw.text((mx - tw / 2, my + spec.circle_px + 4), text, font=font, fill=(255, 250, 240, 255),
                  stroke_width=3, stroke_fill=(55, 30, 20, 255))

    # Banner
    ban = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    bd = ImageDraw.Draw(ban)
    tail = 46
    mid = (22 + bh - 6) // 2
    ribbon, rib_line = (150, 112, 70, 255), (80, 55, 30, 255)
    bd.polygon([(0, 22), (tail + 10, 22), (tail + 10, bh - 6), (0, bh - 6), (18, mid)], fill=ribbon, outline=rib_line)
    bd.polygon([(bw, 22), (bw - tail - 10, 22), (bw - tail - 10, bh - 6), (bw, bh - 6), (bw - 18, mid)], fill=ribbon, outline=rib_line)
    for y in range(6, bh - 18):
        t = (y - 6) / (bh - 24)
        bd.line([(tail, y), (bw - tail, y)], fill=(int(242 - 30 * t), int(226 - 34 * t), int(188 - 40 * t), 255))
    bd.rectangle((tail, 6, bw - tail, bh - 18), outline=(90, 62, 34, 255), width=3)
    bd.rectangle((tail + 6, 12, bw - tail - 6, bh - 24), outline=(170, 130, 80, 255), width=1)
    bd.text(((bw - tw_banner(bd, label, bfont)) / 2, 14), label, font=bfont, fill=(70, 42, 22, 255))
    shadow = Image.new("RGBA", ban.size, (0, 0, 0, 0))
    shadow.putalpha(ban.getchannel("A").point(lambda a: int(a * 0.5)))
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(5)), (x0 + 3, y0 + 5))
    img.alpha_composite(ban, (x0, y0))

    # Landgrenzen zwischen den Gebieten (echte Grenzen, nicht bloß Eckpunkte)
    borders = []
    for p in range(1, k + 1):
        mp = cv2.dilate((lab == p).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        for q in range(p + 1, k + 1):
            if (mp & (lab == q)).sum() > 15:
                borders.append((spec.names[p - 1], spec.names[q - 1]))
    return Result(img, markers, borders)


def tw_banner(d: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont) -> float:
    return d.textlength(text, font=font)
