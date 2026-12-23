// Editor für die Lage der Bilder (Gruppen), Kreise und Figuren – nur im lokalen Dev-Server.
// Speichern schreibt X, Y, Breite, figurX und figurY zurück in welt/welt.json (über welt-plugin.ts).

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { FIGURE_OFFSET, FIGURE_SIZE, fromPercent, MAP, RADIUS, WELT, boundsOf, type Point } from '../engine/map';
import type { WeltElement, WeltGruppe, WeltPositionen, WeltVerbindung } from '../welt/types';
import { SeaPattern, toWorld } from './MapView';
import { usePanZoom } from './usePanZoom';

export const EDITOR_KEY = 'conqueror.editor';

type Sel = { kind: 'gruppe' | 'element' | 'figur'; id: string } | null;
type Drag = { kind: 'gruppe' | 'groesse' | 'element' | 'figur'; id: string; start: Point; gruppe: WeltGruppe; element?: WeltElement };

const clamp = (n: number) => Math.min(100, Math.max(0, n));
const r1 = (n: number) => Math.round(n * 10) / 10;
const HANDLE = 18;

export default function EditorScreen({ onQuit }: { onQuit: () => void }) {
  const welt = WELT!;
  const [gruppen, setGruppen] = useState(() => welt.gruppen.map((g) => ({ ...g })));
  const [elemente, setElemente] = useState(() => welt.elemente.map((e) => ({ ...e })));
  const [links, setLinks] = useState<WeltVerbindung[]>(() => welt.verbindungen.map((v) => ({ ...v })));
  const [linkVon, setLinkVon] = useState('');
  const [linkNach, setLinkNach] = useState('');
  const [linkArt, setLinkArt] = useState<WeltVerbindung['art']>('land');
  const [linkMsg, setLinkMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const drag = useRef<Drag | null>(null);
  const { view, reset, zoomBy } = usePanZoom(svgRef, (t) => !!t.closest('[data-drag]'));

  const dirty = useMemo(
    () => JSON.stringify(positions(gruppen, elemente, links)) !== JSON.stringify(positions(welt.gruppen, welt.elemente, welt.verbindungen)),
    [gruppen, elemente, links, welt],
  );
  // Der Ausschnitt richtet sich nach der Lage beim Öffnen – sonst springt die Ansicht beim Ziehen
  const bounds = useMemo(() => boundsOf(welt, 120), [welt]);
  const byId = useMemo(() => new Map(gruppen.map((g) => [g.id, g])), [gruppen]);
  /** Bereich → Gruppe (fest, der Editor ändert die Zuordnung nicht) */
  const gruppeVon = useMemo(() => new Map(welt.bereiche.map((b) => [b.id, b.gruppe])), [welt]);
  const bereichName = useMemo(() => new Map(welt.bereiche.map((b) => [b.id, b.name])), [welt]);
  const gruppeOf = (e: WeltElement) => byId.get(gruppeVon.get(e.bereich)!)!;
  const index = useMemo(() => new Map(elemente.map((e, i) => [e.id, i])), [elemente]);
  // Ohne Verbindung oder abgetrennt wäre die Welt ungültig – dann wird nicht gespeichert
  const linkProblem = useMemo(() => connectivityProblem(elemente, links), [elemente, links]);
  /** Eingabe → Element: ID (Groß-/Kleinschreibung egal) oder Name */
  const findElement = (text: string) => {
    const t = text.trim().toLowerCase();
    if (!t) return undefined;
    return elemente.find((e) => e.id.toLowerCase() === t) ?? elemente.find((e) => e.name.toLowerCase() === t);
  };
  const linkA = findElement(linkVon);
  const linkB = findElement(linkNach);
  const linkIndex = linkA && linkB ? links.findIndex((v) => samePair(v, linkA.id, linkB.id)) : -1;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const center = (e: WeltElement) => fromPercent(gruppeOf(e), e.x, e.y);
  const figure = (e: WeltElement) => figureOf(e, gruppeOf(e));
  const toPercent = (b: WeltGruppe, p: Point) => ({ x: r1(clamp(((p.x - b.x) / b.breite) * 100)), y: r1(clamp(((p.y - b.y) / b.hoehe) * 100)) });

  // ---------- Ziehen ----------
  const begin = (kind: Drag['kind'], id: string) => (e: PointerEvent) => {
    if (!groupRef.current || e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const element = kind === 'element' || kind === 'figur' ? elemente[index.get(id)!] : undefined;
    const gruppe = element ? gruppeOf(element) : byId.get(id)!;
    drag.current = { kind, id, start: toWorld(groupRef.current, e.clientX, e.clientY), gruppe: { ...gruppe }, element: element && { ...element } };
    if (kind === 'element' && element) {
      if (!linkVon.trim()) setLinkVon(element.id);
      else if (!linkNach.trim() && findElement(linkVon) !== element) setLinkNach(element.id);
    }
    setSel({ kind: kind === 'groesse' ? 'gruppe' : kind, id });
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || !groupRef.current) return;
    const p = toWorld(groupRef.current, e.clientX, e.clientY);
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (d.kind === 'gruppe' || d.kind === 'groesse') {
      setGruppen((bs) => bs.map((b) => {
        if (b.id !== d.id) return b;
        if (d.kind === 'gruppe') return { ...b, x: r1(d.gruppe.x + dx), y: r1(d.gruppe.y + dy) };
        const breite = r1(Math.max(60, d.gruppe.breite + dx));
        return { ...b, breite, hoehe: (breite * d.gruppe.hoehe) / d.gruppe.breite };
      }));
    } else if (d.element) {
      const el = d.element;
      const b = d.gruppe;
      setElemente((es) => es.map((x) => {
        if (x.id !== d.id) return x;
        if (d.kind === 'figur') {
          const f = figureOf(el, b);
          const q = toPercent(b, { x: f.x + dx, y: f.y + dy });
          return { ...x, figurX: q.x, figurY: q.y };
        }
        const c = fromPercent(b, el.x, el.y);
        const q = toPercent(b, { x: c.x + dx, y: c.y + dy });
        // Eine verschobene Figur wandert mit dem Kreis mit
        if (el.figurX === null || el.figurY === null) return { ...x, x: q.x, y: q.y };
        const f = fromPercent(b, el.figurX, el.figurY);
        const fq = toPercent(b, { x: f.x + dx, y: f.y + dy });
        return { ...x, x: q.x, y: q.y, figurX: fq.x, figurY: fq.y };
      }));
    }
  };
  const end = () => (drag.current = null);

  // Pfeiltasten verschieben die Auswahl (mit Umschalt 10-mal so weit)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!sel || !(e.key in ARROWS) || (e.target as Element).closest('input, textarea')) return;
      e.preventDefault();
      const [ax, ay] = ARROWS[e.key];
      const step = e.shiftKey ? 10 : 1;
      if (sel.kind === 'gruppe') {
        setGruppen((bs) => bs.map((b) => (b.id === sel.id ? { ...b, x: r1(b.x + ax * step), y: r1(b.y + ay * step) } : b)));
        return;
      }
      setElemente((es) => es.map((x) => {
        if (x.id !== sel.id) return x;
        const b = gruppeOf(x);
        const sx = (ax * step * 100) / b.breite;
        const sy = (ay * step * 100) / b.hoehe;
        if (sel.kind === 'element') return { ...x, x: r1(clamp(x.x + sx)), y: r1(clamp(x.y + sy)) };
        const f = figureOf(x, b);
        const q = toPercent(b, { x: f.x + ax * step, y: f.y + ay * step });
        return { ...x, figurX: q.x, figurY: q.y };
      }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, byId, gruppeVon]);

  // ---------- Werte direkt eingeben ----------
  const setGruppe = (id: string, v: Partial<Pick<WeltGruppe, 'x' | 'y' | 'breite'>>) =>
    setGruppen((bs) => bs.map((b) => {
      if (b.id !== id) return b;
      const n = { ...b, ...v };
      n.x = r1(n.x);
      n.y = r1(n.y);
      n.breite = r1(n.breite);
      return { ...n, hoehe: (n.breite * b.hoehe) / b.breite };
    }));
  const setElement = (id: string, v: Partial<Pick<WeltElement, 'x' | 'y'>>) =>
    setElemente((es) => es.map((x) => (x.id === id ? { ...x, ...v } : x)));
  /** Eine Figur in Standardlage bekommt beim ersten Eintrag beide Werte (der andere bleibt, wo sie gerade steht) */
  const setFigur = (e: WeltElement, axis: 'x' | 'y', v: number) => {
    const b = gruppeOf(e);
    const cur = e.figurX === null || e.figurY === null ? toPercent(b, figureOf(e, b)) : { x: e.figurX, y: e.figurY };
    const q = { ...cur, [axis]: v };
    setElemente((es) => es.map((x) => (x.id === e.id ? { ...x, figurX: q.x, figurY: q.y } : x)));
  };

  // ---------- Verbindungen ----------
  const checkPair = () => {
    if (!linkVon.trim() || !linkNach.trim()) return 'Bitte beide Felder ausfüllen.';
    if (!linkA) return `„${linkVon.trim()}“ gibt es nicht.`;
    if (!linkB) return `„${linkNach.trim()}“ gibt es nicht.`;
    if (linkA === linkB) return 'Ein Element kann nicht mit sich selbst verbunden werden.';
    return null;
  };
  const addLink = () => {
    const problem = checkPair();
    if (problem) return setLinkMsg({ text: problem, error: true });
    const a = linkA!;
    const b = linkB!;
    const art = linkArt === 'see' ? 'See' : 'Land';
    if (linkIndex >= 0) {
      const v = links[linkIndex];
      if (v.art === linkArt) return setLinkMsg({ text: `${a.id} – ${b.id} gibt es schon (${art}).`, error: true });
      setLinks((ls) => ls.map((x, i) => (i === linkIndex ? { ...x, art: linkArt } : x)));
      return setLinkMsg({ text: `${a.id} – ${b.id} ist jetzt eine ${art}-Verbindung.` });
    }
    setLinks((ls) => [...ls, { von: a.id, nach: b.id, art: linkArt }]);
    setLinkMsg({ text: `Verbunden: ${a.id} ${a.name} – ${b.id} ${b.name} (${art}).` });
    setLinkVon('');
    setLinkNach('');
  };
  const removeLink = () => {
    const problem = checkPair();
    if (problem) return setLinkMsg({ text: problem, error: true });
    if (linkIndex < 0) return setLinkMsg({ text: `Zwischen ${linkA!.id} und ${linkB!.id} gibt es keine Verbindung.`, error: true });
    setLinks((ls) => ls.filter((_, i) => i !== linkIndex));
    setLinkMsg({ text: `Gelöscht: ${linkA!.id} ${linkA!.name} – ${linkB!.id} ${linkB!.name}.` });
    setLinkVon('');
    setLinkNach('');
  };

  const save = async () => {
    setSaving(true);
    setStatus({ text: 'Speichere …' });
    try {
      const res = await fetch('/__welt/save', { method: 'POST', body: JSON.stringify(positions(gruppen, elemente, links)) });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!data.ok) throw new Error(data.error ?? 'Unbekannter Fehler');
      // Die geänderte Datei lädt die Seite gleich neu; danach geht es hier im Editor weiter
      sessionStorage.setItem(EDITOR_KEY, '1');
      setStatus({ text: 'Gespeichert in welt/welt.json – lädt neu …' });
    } catch (e) {
      setStatus({ text: `Speichern fehlgeschlagen: ${(e as Error).message}`, error: true });
      setSaving(false);
    }
  };

  const quit = () => {
    if (dirty && !window.confirm('Ungespeicherte Änderungen verwerfen?')) return;
    sessionStorage.removeItem(EDITOR_KEY);
    onQuit();
  };

  const selGruppe = sel?.kind === 'gruppe' ? byId.get(sel.id) : undefined;
  const selElement = sel && sel.kind !== 'gruppe' ? elemente[index.get(sel.id)!] : undefined;
  const figHref = MAP.figures[0]?.href;
  const vb = `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`;

  return (
    <div className="app editor">
      <header className="topbar">
        <h1>🛠 Editor</h1>
        <span className="muted small round">welt/welt.json</span>
        <div className="top-actions">
          <button className="icon-btn" onClick={quit} aria-label="Editor verlassen">✕</button>
        </div>
      </header>
      <div className="layout">
        <main className="main">
          <div className="map-wrap">
            <svg ref={svgRef} className="map" viewBox={vb} preserveAspectRatio="xMidYMid meet" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
              <defs>
                <SeaPattern id="edSea" />
              </defs>
              <rect x={bounds.x - bounds.width} y={bounds.y - bounds.height} width={bounds.width * 3} height={bounds.height * 3} fill="#123150" onClick={() => setSel(null)} />
              <g ref={groupRef} transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
                <rect x={bounds.x - bounds.width} y={bounds.y - bounds.height} width={bounds.width * 3} height={bounds.height * 3} fill="url(#edSea)" onClick={() => setSel(null)} />
                {gruppen.map((b) => (
                  <g key={b.id}>
                    <image
                      data-drag
                      href={MAP.images.find((k) => k.key === b.id)?.href}
                      x={b.x}
                      y={b.y}
                      width={b.breite}
                      height={b.hoehe}
                      preserveAspectRatio="none"
                      className="ed-img"
                      onPointerDown={begin('gruppe', b.id)}
                    />
                    <rect x={b.x} y={b.y} width={b.breite} height={b.hoehe} className={`ed-frame ${selGruppe?.id === b.id ? 'sel' : ''}`} />
                  </g>
                ))}
                {links.map((v, i) => {
                  const a = elemente[index.get(v.von)!];
                  const c = elemente[index.get(v.nach)!];
                  const p = center(a);
                  const q = center(c);
                  return <line key={`${v.von}-${v.nach}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={`ed-link ${v.art} ${i === linkIndex ? 'hl' : ''}`} />;
                })}
                {/* Vorschau: die eingegebene Verbindung, solange es sie noch nicht gibt */}
                {linkA && linkB && linkA !== linkB && linkIndex < 0 && (() => {
                  const p = center(linkA);
                  const q = center(linkB);
                  return <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={`ed-link ${linkArt} preview`} />;
                })()}
                {elemente.map((e) => {
                  const c = center(e);
                  const f = figure(e);
                  return (
                    <g key={e.id}>
                      <line x1={c.x} y1={c.y} x2={f.x} y2={f.y} className="ed-fig-line" />
                      {figHref && (
                        <image
                          data-drag
                          href={figHref}
                          x={f.x - FIGURE_SIZE / 2}
                          y={f.y - FIGURE_SIZE / 2}
                          width={FIGURE_SIZE}
                          height={FIGURE_SIZE}
                          className={`ed-fig ${e.figurX === null ? 'auto' : ''} ${sel?.kind === 'figur' && sel.id === e.id ? 'sel' : ''}`}
                          onPointerDown={begin('figur', e.id)}
                        />
                      )}
                      <g data-drag className={`ed-el ${selElement?.id === e.id ? 'sel' : ''} ${e === linkA || e === linkB ? 'pick' : ''}`} transform={`translate(${c.x} ${c.y})`} onPointerDown={begin('element', e.id)}>
                        <circle r={RADIUS} />
                        <text className="ed-id">{e.id}</text>
                      </g>
                    </g>
                  );
                })}
                {gruppen.map((b) => (
                  <rect
                    key={b.id}
                    data-drag
                    x={b.x + b.breite - HANDLE / 2}
                    y={b.y + b.hoehe - HANDLE / 2}
                    width={HANDLE}
                    height={HANDLE}
                    className="ed-handle"
                    onPointerDown={begin('groesse', b.id)}
                  >
                    <title>Größe von Gruppe {b.id} ändern</title>
                  </rect>
                ))}
              </g>
            </svg>
            <div className="zoom-controls">
              <button onClick={() => zoomBy(1.25, bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)} aria-label="Hineinzoomen">+</button>
              <button onClick={() => zoomBy(0.8, bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)} aria-label="Herauszoomen">−</button>
              <button onClick={reset} aria-label="Ansicht zurücksetzen">⟲</button>
            </div>
          </div>
        </main>
        <aside className="side">
          <div className="phase">
            <div className="ed-actions">
              <button className="primary" disabled={!dirty || saving || !!linkProblem} onClick={save}>💾 Speichern</button>
              <button
                disabled={!dirty || saving}
                onClick={() => {
                  setGruppen(welt.gruppen.map((g) => ({ ...g })));
                  setElemente(welt.elemente.map((e) => ({ ...e })));
                  setLinks(welt.verbindungen.map((v) => ({ ...v })));
                  setLinkMsg(null);
                }}
              >
                Verwerfen
              </button>
            </div>
            {status ? <p className={`small ${status.error ? 'error' : 'muted'}`}>{status.text}</p>
              : <p className="small muted">{dirty ? 'Ungespeicherte Änderungen' : 'Alles gespeichert'}</p>}
            {linkProblem && <p className="small error">Speichern gesperrt: {linkProblem}</p>}
          </div>

          <div className="phase">
            <strong>Verbindungen</strong>
            <span className="muted small">ID oder Name eingeben – ein angeklickter Kreis füllt das nächste leere Feld.</span>
            <form
              className="ed-link-form"
              onSubmit={(e) => {
                e.preventDefault();
                addLink();
              }}
            >
              <datalist id="ed-ids">
                {elemente.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </datalist>
              <label className={`ed-field ${linkVon.trim() && !linkA ? 'bad' : ''}`}>
                <span>Von {linkA && <em className="ed-name">{linkA.name}</em>}</span>
                <input aria-label="Von" list="ed-ids" value={linkVon} onChange={(e) => { setLinkVon(e.target.value); setLinkMsg(null); }} />
              </label>
              <label className={`ed-field ${linkNach.trim() && !linkB ? 'bad' : ''}`}>
                <span>Nach {linkB && <em className="ed-name">{linkB.name}</em>}</span>
                <input aria-label="Nach" list="ed-ids" value={linkNach} onChange={(e) => { setLinkNach(e.target.value); setLinkMsg(null); }} />
              </label>
              <div className="segmented mini ed-art" role="radiogroup" aria-label="Art">
                {(['land', 'see'] as const).map((a) => (
                  <button key={a} type="button" role="radio" aria-checked={linkArt === a} className={linkArt === a ? 'active' : ''} onClick={() => setLinkArt(a)}>
                    {a === 'land' ? 'Land' : 'See'}
                  </button>
                ))}
              </div>
              <div className="ed-actions">
                <button type="submit" className="primary">➕ Verbinden</button>
                <button type="button" onClick={removeLink}>🗑 Löschen</button>
              </div>
            </form>
            {linkMsg && <p className={`small ${linkMsg.error ? 'error' : 'muted'}`}>{linkMsg.text}</p>}
            {selElement && (
              <div className="ed-link-list">
                <span className="muted small">Verbindungen von {selElement.name}:</span>
                {links.filter((v) => v.von === selElement.id || v.nach === selElement.id).map((v) => {
                  const other = elemente[index.get(v.von === selElement.id ? v.nach : v.von)!];
                  return (
                    <button
                      key={other.id}
                      type="button"
                      className="ed-chip"
                      title="In die Felder übernehmen"
                      onClick={() => { setLinkVon(selElement.id); setLinkNach(other.id); setLinkArt(v.art); setLinkMsg(null); }}
                    >
                      {other.id} {other.name} <span className="muted">{v.art === 'see' ? '· See' : ''}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {selGruppe && (
            <div className="phase">
              <strong>Gruppe {selGruppe.id}</strong>
              <span className="muted small">Bild mit {welt.bereiche.filter((b) => b.gruppe === selGruppe.id).map((b) => b.name).join(', ')}</span>
              <div className="ed-fields">
                <NumField label="X" value={selGruppe.x} onChange={(x) => setGruppe(selGruppe.id, { x })} />
                <NumField label="Y" value={selGruppe.y} onChange={(y) => setGruppe(selGruppe.id, { y })} />
                <NumField label="Breite" value={selGruppe.breite} min={20} onChange={(breite) => setGruppe(selGruppe.id, { breite })} />
                <NumField label="Höhe" value={r1(selGruppe.hoehe)} min={20} onChange={(h) => setGruppe(selGruppe.id, { breite: (h * selGruppe.breite) / selGruppe.hoehe })} />
              </div>
              <span className="muted small">Breite und Höhe ändern sich zusammen, damit das Bild nicht verzerrt.</span>
            </div>
          )}
          {selElement && (
            <div className="phase">
              <strong>{selElement.name}</strong>
              <span className="muted small">Element {selElement.id} · {bereichName.get(selElement.bereich)} · Werte in % des Bildes</span>
              <div className="ed-fields">
                <NumField label="X" unit="%" value={selElement.x} min={0} max={100} onChange={(x) => setElement(selElement.id, { x })} />
                <NumField label="Y" unit="%" value={selElement.y} min={0} max={100} onChange={(y) => setElement(selElement.id, { y })} />
                <NumField label="figurX" unit="%" value={selElement.figurX} min={0} max={100} onChange={(v) => setFigur(selElement, 'x', v)} />
                <NumField label="figurY" unit="%" value={selElement.figurY} min={0} max={100} onChange={(v) => setFigur(selElement, 'y', v)} />
              </div>
              {selElement.figurX !== null && (
                <button onClick={() => setElemente((es) => es.map((x) => (x.id === selElement.id ? { ...x, figurX: null, figurY: null } : x)))}>
                  Figur zurück neben den Kreis
                </button>
              )}
            </div>
          )}

          <div className="phase small muted ed-help">
            <p><b>Bild (Gruppe) verschieben:</b> Bild ziehen. <b>Größe:</b> gelbes Quadrat unten rechts ziehen.</p>
            <p><b>Kreis verschieben:</b> Kreis ziehen – eine verschobene Figur wandert mit.</p>
            <p><b>Figur verschieben:</b> Figur ziehen. Halbdurchsichtig = Standardlage neben dem Kreis.</p>
            <p><b>Feinschliff:</b> Werte rechts direkt eintippen oder die Auswahl mit den Pfeiltasten bewegen, mit Umschalt in größeren Schritten.</p>
            <p><b>Karte:</b> Meer ziehen zum Verschieben, Mausrad zum Zoomen.</p>
            <p><b>Verbindung:</b> zwei Kreise nacheinander anklicken (oder IDs eintippen), Art wählen, „Verbinden“ bzw. „Löschen“.</p>
            <p>Linien: durchgezogen = Land, gestrichelt = See. Speichern schreibt in welt/welt.json – ungespeicherte Änderungen an der Datei im Texteditor gehen dabei verloren.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function figureOf(e: WeltElement, b: WeltGruppe): Point {
  if (e.figurX === null || e.figurY === null) {
    const c = fromPercent(b, e.x, e.y);
    return { x: c.x + FIGURE_OFFSET.x, y: c.y + FIGURE_OFFSET.y };
  }
  return fromPercent(b, e.figurX, e.figurY);
}

function positions(gruppen: WeltGruppe[], elemente: WeltElement[], verbindungen: WeltVerbindung[]): WeltPositionen {
  return {
    gruppen: gruppen.map((b) => ({ id: b.id, x: b.x, y: b.y, breite: b.breite })),
    elemente: elemente.map((e) => ({ id: e.id, x: e.x, y: e.y, figurX: e.figurX, figurY: e.figurY })),
    verbindungen: verbindungen.map((v) => ({ von: v.von, nach: v.nach, art: v.art })),
  };
}

const samePair = (v: WeltVerbindung, a: string, b: string) => (v.von === a && v.nach === b) || (v.von === b && v.nach === a);

/** Dieselbe Regel wie in validate.ts: jedes Element verbunden, alles hängt zusammen */
function connectivityProblem(elemente: WeltElement[], links: WeltVerbindung[]): string | null {
  const adj = new Map(elemente.map((e) => [e.id, [] as string[]]));
  for (const v of links) {
    adj.get(v.von)?.push(v.nach);
    adj.get(v.nach)?.push(v.von);
  }
  const lonely = elemente.filter((e) => adj.get(e.id)!.length === 0);
  if (lonely.length) return `${lonely.map((e) => `${e.id} ${e.name}`).join(', ')} ${lonely.length === 1 ? 'hat' : 'haben'} keine Verbindung.`;
  const seen = new Set([elemente[0]?.id]);
  const todo = [elemente[0]?.id];
  while (todo.length) for (const n of adj.get(todo.pop()!) ?? []) if (!seen.has(n)) seen.add(n), todo.push(n);
  const cut = elemente.filter((e) => !seen.has(e.id));
  if (!cut.length) return null;
  const shown = cut.slice(0, 6).map((e) => `${e.id} ${e.name}`).join(', ');
  return `Die Welt zerfällt in Teile – von ${elemente[0].id} aus nicht erreichbar: ${shown}${cut.length > 6 ? ' …' : ''}.`;
}

/** Zahlenfeld: übernimmt jede gültige Eingabe sofort, Komma oder Punkt; leer = Standard (nur bei figurX/figurY) */
function NumField({ label, value, unit, min, max, onChange }: {
  label: string;
  value: number | null;
  unit?: string;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [focus, setFocus] = useState(false);
  // Ändert sich der Wert von außen (Ziehen, Pfeiltasten), zeigt das Feld ihn an – außer während man tippt
  useEffect(() => {
    if (!focus) setText(value === null ? '' : String(value));
  }, [value, focus]);
  const parse = (t: string) => {
    const n = Number(t.trim().replace(',', '.'));
    if (!t.trim() || !Number.isFinite(n)) return null;
    if ((min !== undefined && n < min) || (max !== undefined && n > max)) return null;
    return r1(n);
  };
  const bad = text.trim() !== '' && parse(text) === null;
  const id = `ed-${label}`;
  return (
    <label className={`ed-field ${bad ? 'bad' : ''}`} htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        aria-label={unit ? `${label} in ${unit}` : label}
        inputMode="decimal"
        value={text}
        placeholder={value === null ? 'Standard' : undefined}
        title={min !== undefined && max !== undefined ? `${min} bis ${max}` : min !== undefined ? `mindestens ${min}` : undefined}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onChange={(e) => {
          setText(e.target.value);
          const n = parse(e.target.value);
          if (n !== null) onChange(n);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
          let n = r1((parse(text) ?? value ?? 0) + step);
          if (min !== undefined) n = Math.max(min, n);
          if (max !== undefined) n = Math.min(max, n);
          setText(String(n));
          onChange(n);
        }}
      />
      {unit && <em>{unit}</em>}
    </label>
  );
}
