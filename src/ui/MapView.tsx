import { memo, useMemo, useRef } from 'react';
import type { GameState } from '../engine/game';
import { cellCenter, cellCorner, MAP, neighborCell, SQRT3 } from '../engine/map';
import { usePanZoom } from './usePanZoom';

const f = (n: number) => n.toFixed(3);
const key = (c: number, r: number) => `${c},${r}`;

/** Unveränderliche Geometrie der Karte, einmal berechnet */
const GEO = (() => {
  const hexPath = (c: number, r: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const p = cellCorner(c, r, i);
      return `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`;
    }).join('') + 'Z';

  const fills = MAP.territories.map((t) => t.cells.map(([c, r]) => hexPath(c, r)).join(''));
  const outlines: string[] = MAP.territories.map(() => '');
  let coast = '';
  let continent = '';
  let inner = '';
  for (const t of MAP.territories) {
    for (const [c, r] of t.cells) {
      for (let d = 0; d < 6; d++) {
        const [nc, nr] = neighborCell(c, r, d);
        const o = MAP.cellOwner.get(key(nc, nr));
        if (o === t.id) continue;
        const a = cellCorner(c, r, d);
        const b = cellCorner(c, r, (d + 1) % 6);
        const seg = `M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}`;
        outlines[t.id] += seg;
        // Jede innere Grenze nur einmal zeichnen
        if (o === undefined) coast += seg;
        else if (o > t.id) {
          if (MAP.territories[o].continent !== t.continent) continent += seg;
          else inner += seg;
        }
      }
    }
  }

  let sea = '';
  for (let r = -14; r <= MAP.rows + 14; r++)
    for (let c = -10; c <= MAP.cols + 10; c++) if (!MAP.cellOwner.has(key(c, r))) sea += hexPath(c, r);

  const pad = 0.6;
  const all = [...MAP.cellOwner.keys()].map((k) => {
    const [c, r] = k.split(',').map(Number);
    return cellCenter(c, r);
  });
  const minX = Math.min(...all.map((p) => p.x)) - SQRT3 / 2 - pad;
  const maxX = Math.max(...all.map((p) => p.x)) + SQRT3 / 2 + pad;
  const minY = Math.min(...all.map((p) => p.y)) - 1 - pad;
  const maxY = Math.max(...all.map((p) => p.y)) + 1 + pad;
  return { fills, outlines, coast, continent, inner, sea, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, viewBox: `${f(minX)} ${f(minY)} ${f(maxX - minX)} ${f(maxY - minY)}` };
})();

/** Meer, Seewege und Grenzen ändern sich nie */
const StaticBack = memo(function StaticBack() {
  return (
    <g>
      <path d={GEO.sea} className="sea-hex" />
      {MAP.seaLinks.map((l, i) => (
        <line key={i} x1={l.from.x} y1={l.from.y} x2={l.to.x} y2={l.to.y} className="sea-link" />
      ))}
    </g>
  );
});

const StaticBorders = memo(function StaticBorders() {
  return (
    <g pointerEvents="none">
      <path d={GEO.inner} className="border-inner" />
      <path d={GEO.continent} className="border-continent" />
      <path d={GEO.coast} className="border-coast" />
    </g>
  );
});

export interface Highlight {
  selected?: number | null;
  /** zweites gewähltes Gebiet (Angriffs- bzw. Verlegeziel) */
  second?: number | null;
  targets?: number[];
  /** Gebiete, die man jetzt antippen kann */
  clickable?: number[];
  /** Hervorgehobener Kontinent (Legende) */
  continent?: number | null;
}

export function MapView({ game, highlight, onTerritory, flash }: {
  game: GameState;
  highlight: Highlight;
  onTerritory: (t: number) => void;
  /** Gebiet, das kurz aufleuchtet (z. B. eben angegriffen) */
  flash?: { t: number; key: number } | null;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const { view, reset, zoomBy, wasDragged } = usePanZoom(svgRef);
  const targets = useMemo(() => new Set(highlight.targets ?? []), [highlight.targets]);
  const clickable = useMemo(() => new Set(highlight.clickable ?? []), [highlight.clickable]);
  const dimOthers = highlight.selected != null && targets.size > 0;

  return (
    <div className="map-wrap">
      <svg ref={svgRef} className="map" viewBox={GEO.viewBox} preserveAspectRatio="xMidYMid meet">
        <defs>
          <radialGradient id="seaGrad" cx="50%" cy="45%" r="75%">
            <stop offset="0%" stopColor="#1d4a6e" />
            <stop offset="100%" stopColor="#0b2038" />
          </radialGradient>
        </defs>
        <rect x="-100" y="-100" width="300" height="300" fill="url(#seaGrad)" />
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
          <StaticBack />
          {MAP.territories.map((t) => {
            const o = game.owner[t.id];
            const color = game.players[o].color;
            const dim = (dimOthers && t.id !== highlight.selected && !targets.has(t.id))
              || (highlight.continent != null && t.continent !== highlight.continent);
            return (
              <path
                key={t.id}
                d={GEO.fills[t.id]}
                className={`terr ${clickable.has(t.id) || targets.has(t.id) ? 'can' : ''} ${dim ? 'dim' : ''}`}
                fill={color}
                stroke={color}
                onClick={() => !wasDragged() && onTerritory(t.id)}
              />
            );
          })}
          <StaticBorders />
          {[...targets].map((t) => <path key={`t${t}`} d={GEO.outlines[t]} className="outline-target" />)}
          {highlight.second != null && <path d={GEO.outlines[highlight.second]} className="outline-second" />}
          {highlight.selected != null && <path d={GEO.outlines[highlight.selected]} className="outline-selected" />}
          {flash && <path key={flash.key} d={GEO.fills[flash.t]} className="flash" />}
          {MAP.territories.map((t) => {
            const o = game.owner[t.id];
            const n = game.armies[t.id];
            return (
              <g key={t.id} className="badge" transform={`translate(${f(t.center.x)} ${f(t.center.y)})`}>
                <text y={-1.05} className="terr-name">{t.name}</text>
                <circle r={n >= 100 ? 0.95 : 0.8} fill={game.players[o].color} />
                <text key={n} className="army-num">{n}</text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="zoom-controls">
        <button onClick={() => zoomBy(1.25, GEO.cx, GEO.cy)} aria-label="Hineinzoomen">+</button>
        <button onClick={() => zoomBy(0.8, GEO.cx, GEO.cy)} aria-label="Herauszoomen">−</button>
        <button onClick={reset} aria-label="Ansicht zurücksetzen">⟲</button>
      </div>
    </div>
  );
}
