import { memo, useMemo, useRef, type CSSProperties, type MouseEvent } from 'react';
import type { GameState } from '../engine/game';
import { FIGURE_SIZE, HIT_RADIUS, MAP, RADIUS, type Point } from '../engine/map';
import { usePanZoom } from './usePanZoom';

const relief = !!MAP.territories[0]?.kontur;
const B = MAP.bounds;
const VIEWBOX = `${B.x} ${B.y} ${B.width} ${B.height}`;
const CX = B.x + B.width / 2;
const CY = B.y + B.height / 2;

/** Weltkoordinaten eines Mausklicks innerhalb einer (verschobenen/gezoomten) Gruppe */
export function toWorld(g: SVGGraphicsElement, clientX: number, clientY: number): Point {
  const ctm = g.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

/** Nächstes Element im doppelten Kreisradius – bei dicht liegenden Kreisen gewinnt der nähere */
export function nearestTerritory(p: Point): number | null {
  let best: number | null = null;
  let bestD = HIT_RADIUS;
  for (const t of MAP.territories) {
    const d = Math.hypot(t.center.x - p.x, t.center.y - p.y);
    if (d <= bestD) {
      best = t.id;
      bestD = d;
    }
  }
  return best;
}

/** Meeresgrund mit Sechseckmuster (Spitze oben), Seitenlänge s */
export function SeaPattern({ id, s = 22 }: { id: string; s?: number }) {
  const w = Math.sqrt(3) * s;
  const hex = (cx: number, cy: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = ((60 * i - 30) * Math.PI) / 180;
      return `${i ? 'L' : 'M'}${(cx + s * Math.cos(a)).toFixed(2)} ${(cy + s * Math.sin(a)).toFixed(2)}`;
    }).join('') + 'Z';
  const d = [hex(w / 2, s), hex(0, 2.5 * s), hex(w, 2.5 * s), hex(0, -0.5 * s), hex(w, -0.5 * s)].join('');
  return (
    <pattern id={id} width={w} height={3 * s} patternUnits="userSpaceOnUse">
      <path d={d} className="sea-hex" />
    </pattern>
  );
}

// Zusätzliche Mittelmeerrouten in Originalkoordinaten der SVG.
const mediterranean = [
  { to: '5-WES', x: 500, y1: 371, y2: 383 },
  { to: '5-SUE', x: 539, y1: 365, y2: 379 },
];
const africa = MAP.territories.find(t => t.key === '3-NOR');
const extraRoutes = mediterranean.filter(route => MAP.links.some(l =>
  l.sea && [l.a, l.b].includes(africa?.id ?? -1) &&
  [l.a, l.b].some(id => MAP.territories[id].key === route.to)
));

/** Meer, Seewege und Bilder ändern sich während des Spiels nie */
const StaticBack = memo(function StaticBack() {
  return (
    <g>
      <rect x={B.x - B.width} y={B.y - B.height} width={B.width * 3} height={B.height * 3} fill="url(#seaHex)" />
      {/* Seewege unter den Bildern: über Land verschwinden sie, sichtbar bleibt der Weg übers Meer */}
      {MAP.links.filter((l) => l.sea).map((l, i) => {
        const a = MAP.territories[l.a].center;
        const b = MAP.territories[l.b].center;
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="sea-link" />;
      })}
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

/** Ein eben ausgeführter Angriff, der auf der Karte als Truppenmarsch gezeigt wird */
export interface AttackAnim {
  key: number;
  from: number;
  to: number;
  color: string;
  conquered: boolean;
}

export function MapView({ game, highlight, onTerritory, attack }: {
  game: GameState;
  highlight: Highlight;
  onTerritory: (t: number) => void;
  attack?: AttackAnim | null;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const { view, reset, zoomBy, wasDragged } = usePanZoom(svgRef);
  const targets = useMemo(() => new Set(highlight.targets ?? []), [highlight.targets]);
  const clickable = useMemo(() => new Set(highlight.clickable ?? []), [highlight.clickable]);
  const dimOthers = highlight.selected != null && targets.size > 0;

  const click = (e: MouseEvent) => {
    if (wasDragged() || !groupRef.current) return;
    if (relief) {
      const id = (e.target as Element).getAttribute('data-territory');
      if (id !== null) onTerritory(Number(id));
      return;
    }
    const t = nearestTerritory(toWorld(groupRef.current, e.clientX, e.clientY));
    if (t !== null) onTerritory(t);
  };

  const isDim = (t: number) =>
    (dimOthers && t !== highlight.selected && !targets.has(t))
    || (highlight.continent != null && MAP.territories[t].continent !== highlight.continent);

  return (
    <div className={relief ? 'map-wrap relief' : 'map-wrap'}>
      <svg ref={svgRef} className="map" viewBox={VIEWBOX} preserveAspectRatio="xMidYMid meet">
        <defs>
          <radialGradient id="seaGrad" cx="50%" cy="45%" r="75%">
            <stop offset="0%" stopColor="#1d4a6e" />
            <stop offset="100%" stopColor="#0b2038" />
          </radialGradient>
          <SeaPattern id="seaHex" />
        </defs>
        {!relief && <rect x={B.x - B.width} y={B.y - B.height} width={B.width * 3} height={B.height * 3} fill="url(#seaGrad)" />}
        <g ref={groupRef} transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`} onClick={click}>
          {!relief && <StaticBack />}
          {/* Bilder (Gruppen): beim Hervorheben eines Kontinents bleibt nur sein Bild hell –
              teilen sich mehrere Kontinente ein Bild, dunkeln Kreise und Figuren der anderen ab */}
          {MAP.images.map((img) => (
            <image
              key={img.id}
              href={img.href}
              x={img.x}
              y={img.y}
              width={img.width}
              height={img.height}
              preserveAspectRatio="none"
              className={highlight.continent != null && !img.continents.includes(highlight.continent) ? 'cont-img dim' : 'cont-img'}
            />
          ))}
          {africa?.kontur && (
            <g transform={africa.kontur.transform} pointerEvents="none">
              {extraRoutes.map(({ to, x, y1, y2 }) => (
                <g key={to} stroke="#10232c" fill="#dce7d1">
                  <path d={`M${x} ${y1}V${y2}`} strokeWidth={2.2} />
                  <path d={`M${x} ${y1}V${y2}`} stroke="#c6d6c6" strokeWidth={1.25} strokeDasharray="3 1.5" />
                  <circle cx={x} cy={y1} r={1.5} />
                  <circle cx={x} cy={y2} r={1.5} />
                </g>
              ))}
            </g>
          )}
          {attack && MAP.territories[attack.to].kontur && (
            <path key={`pulse-${attack.key}`} className="attack-pulse" pointerEvents="none"
              d={MAP.territories[attack.to].kontur?.d} transform={MAP.territories[attack.to].kontur?.transform}
              fillRule="evenodd" />
          )}
          {/* SVG-Flächen teilen den Bildtransform. Nur ältere Karten nutzen Kreise. */}
          {MAP.territories.map((t) => t.kontur ? (
            <path
              key={t.id}
              data-territory={t.id}
              d={t.kontur.d}
              transform={t.kontur.transform}
              fillRule="evenodd"
              pointerEvents="fill"
              className={`hit ${clickable.has(t.id) || targets.has(t.id) ? 'can' : ''} ${isDim(t.id) ? 'muted-land' : ''}`}
            >
              <title>{t.kontur.label}</title>
            </path>
          ) : (
            <circle key={t.id} cx={t.center.x} cy={t.center.y} r={HIT_RADIUS} className={`hit ${clickable.has(t.id) || targets.has(t.id) ? 'can' : ''}`} />
          ))}
          {MAP.territories.map((t) => {
            const fig = MAP.figures[game.players[game.owner[t.id]]?.figure];
            return fig ? (
              <image
                key={t.id}
                href={fig.href}
                x={t.figure.x - FIGURE_SIZE / 2}
                y={t.figure.y - FIGURE_SIZE / 2}
                width={FIGURE_SIZE}
                height={FIGURE_SIZE}
                className={`figure ${isDim(t.id) ? 'dim' : ''}`}
              />
            ) : null;
          })}
          {MAP.territories.map((t) => {
            const n = game.armies[t.id];
            if (game.owner[t.id] === -1) return null;
            return (
              <g key={t.id} className={`badge ${isDim(t.id) ? 'dim' : ''}`} transform={`translate(${t.center.x} ${t.center.y})`}>
                <circle r={!relief && n >= 100 ? RADIUS * 1.2 : RADIUS} fill={game.players[game.owner[t.id]].color} />
                <text key={n} className="army-num" style={relief ? { fontSize: Math.min(30, 63 / String(n).length) } : undefined}>{n}</text>
              </g>
            );
          })}
          {[...targets].map((t) => <Ring key={`t${t}`} t={t} className="ring-target" />)}
          {highlight.second != null && <Ring t={highlight.second} className="ring-second" />}
          {highlight.selected != null && <Ring t={highlight.selected} className="ring-selected" />}
          {attack && <March key={attack.key} from={attack.from} to={attack.to} color={attack.color} conquered={attack.conquered} />}
        </g>
      </svg>
      <div className="zoom-controls">
        <button onClick={() => zoomBy(1.25, CX, CY)} aria-label="Hineinzoomen">+</button>
        <button onClick={() => zoomBy(0.8, CX, CY)} aria-label="Herauszoomen">−</button>
        <button onClick={reset} aria-label="Ansicht zurücksetzen">⟲</button>
      </div>
    </div>
  );
}

function Ring({ t, className }: { t: number; className: string }) {
  const c = MAP.territories[t].center;
  return <circle cx={c.x} cy={c.y} r={RADIUS + 5} className={className} />;
}

/** Ein Soldat mit Helm und Speer, Füße bei (0|0), Blick nach rechts */
function Soldier({ color }: { color: string }) {
  return (
    <g className="soldier">
      <line className="leg a" x1={0} y1={-8} x2={-1} y2={0} />
      <line className="leg b" x1={0} y1={-8} x2={1} y2={0} />
      <rect x={-3.5} y={-17} width={7} height={10} rx={2} fill={color} className="body" />
      <circle cy={-20.5} r={3.4} className="face" />
      <path d="M-4 -20.5 A4 4 0 0 1 4 -20.5 Z" fill={color} className="helmet" />
      <line className="spear" x1={5} y1={-4} x2={5} y2={-27} />
      <path d="M3.4 -26 L5 -31 L6.6 -26 Z" className="spear-tip" />
    </g>
  );
}

/** Truppenmarsch vom angreifenden zum angegriffenen Gebiet, am Ziel ein Zusammenstoß */
function March({ from, to, color, conquered }: Omit<AttackAnim, 'key'>) {
  const a = MAP.territories[from].center;
  const b = MAP.territories[to].center;
  const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / dist;
  const uy = (b.y - a.y) / dist;
  // Startet am Rand des eigenen Kreises, hält kurz vor dem Ziel
  const start = { x: a.x + ux * RADIUS, y: a.y + uy * RADIUS + 18 };
  const end = { x: b.x - ux * RADIUS * 1.7, y: b.y - uy * RADIUS * 1.7 + 18 };
  const dur = Math.min(1.5, Math.max(0.8, dist / 220));
  const flip = ux < 0 ? -1 : 1;
  // Drei Soldaten leicht versetzt nebeneinander (quer zur Marschrichtung)
  const ranks = [-13, 0, 13];
  return (
    <g className="march" pointerEvents="none">
      {ranks.map((off, i) => {
        const ox = -uy * off - ux * Math.abs(off) * 0.6;
        const oy = ux * off * 0.5 - uy * Math.abs(off) * 0.6;
        const style = {
          '--x1': `${start.x + ox}px`,
          '--y1': `${start.y + oy}px`,
          '--x2': `${end.x + ox}px`,
          '--y2': `${end.y + oy}px`,
          animationDuration: `${dur}s`,
          animationDelay: `${i * 0.08}s`,
        } as CSSProperties;
        return (
          <g key={i} className="marcher" style={style}>
            <g transform={`scale(${flip * 1.7} 1.7)`}>
              <Soldier color={color} />
            </g>
          </g>
        );
      })}
      <g className="clash" transform={`translate(${b.x} ${b.y})`} style={{ '--d': `${dur * 0.9}s` } as CSSProperties}>
        <circle r={RADIUS * 1.6} className="clash-ring" stroke={conquered ? color : '#fff'} />
        {Array.from({ length: 8 }, (_, i) => {
          const w = (i * Math.PI) / 4 + Math.PI / 8;
          return <line key={i} x1={Math.cos(w) * RADIUS * 1.2} y1={Math.sin(w) * RADIUS * 1.2} x2={Math.cos(w) * RADIUS * 2.3} y2={Math.sin(w) * RADIUS * 2.3} className="spark" />;
        })}
        <text className="clash-icon" y={-RADIUS * 1.9}>⚔</text>
      </g>
    </g>
  );
}
