// Die Spielwelt, wie sie aus welt/welt.json gelesen und geprüft wurde.

export type Symbol = 'infantry' | 'cavalry' | 'artillery';

/** Ein Bild auf der Weltkarte; darauf liegen ein oder mehrere Bereiche */
export interface WeltGruppe {
  id: string;
  /** Pfad relativ zu welt/ (im Spiel: fertige Bild-Adresse) */
  bild: string;
  /** Linke obere Ecke und Breite in Weltkoordinaten */
  x: number;
  y: number;
  breite: number;
  /** aus dem Seitenverhältnis des Bildes */
  hoehe: number;
}

/** Ein Bereich (Kontinent): bringt seinen Bonus, wenn ein Spieler alle Elemente besitzt */
export interface WeltBereich {
  id: string;
  name: string;
  bonus: number;
  /** ID der Gruppe, auf deren Bild der Bereich liegt */
  gruppe: string;
}

export interface WeltElement {
  /** ID aus der Ebene territories der Relief-SVG */
  flaeche?: string;
  /** Nur im Browser benötigt, beim Build aus der SVG gelesen */
  kontur?: { d: string; transform: string; label: string };
  id: string;
  bereich: string;
  name: string;
  symbol: Symbol;
  /** Kreismitte in Prozent des Gruppenbildes */
  x: number;
  y: number;
  /** Lage der Figur in Prozent des Gruppenbildes (null = neben dem Kreis) */
  figurX: number | null;
  figurY: number | null;
}

export interface WeltVerbindung {
  von: string;
  nach: string;
  art: 'land' | 'see';
}

export interface WeltFigur {
  id: string;
  name: string;
  bild: string;
}

export interface Welt {
  gruppen: WeltGruppe[];
  bereiche: WeltBereich[];
  elemente: WeltElement[];
  verbindungen: WeltVerbindung[];
  figuren: WeltFigur[];
}

export type WeltModul = { ok: true; welt: Welt } | { ok: false; errors: string[] };

/** Was der Editor speichert */
export interface WeltPositionen {
  gruppen: { id: string; x: number; y: number; breite: number }[];
  elemente: { id: string; x: number; y: number; figurX: number | null; figurY: number | null }[];
  /** vollständige Liste der Verbindungen, wie sie der Editor zeigt */
  verbindungen: WeltVerbindung[];
}
