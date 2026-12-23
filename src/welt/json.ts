// Kleiner JSON-Leser für welt/welt.json: merkt sich die Zeile jedes Objekts und jeder Liste
// (für Fehlermeldungen) und erklärt typische Tippfehler verständlich.
// Dazu das passende Schreiben: Elemente und Verbindungen je eine Zeile.

export class JsonError extends Error {
  readonly line: number;
  readonly column: number;
  // Ohne Kurzschreibweise im Konstruktor, damit Node die Datei auch direkt ausführen kann (scripts/welt-server.ts)
  constructor(message: string, line: number, column: number) {
    super(message);
    this.line = line;
    this.column = column;
  }
}

export interface Parsed {
  value: unknown;
  /** Zeile, in der ein Objekt bzw. eine Liste beginnt – mit key: Zeile dieses Feldes */
  lineOf: (v: unknown, key?: string) => number | undefined;
}

const CURLY = /[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u00ab\u00bb]/;

export function parseJson(text: string): Parsed {
  const lines = new WeakMap<object, number>();
  const keyLines = new WeakMap<object, Map<string, number>>();
  let i = 0;
  let line = 1;

  const fail = (msg: string, at = i): never => {
    // Zeile und Spalte der Fehlerstelle
    let l = 1;
    let s = 0;
    for (let k = 0; k < at && k < text.length; k++) if (text[k] === '\n') (l++, (s = k + 1));
    throw new JsonError(msg, l, at - s + 1);
  };
  const describe = (c: string | undefined) => (c === undefined ? 'Dateiende' : c === '\n' ? 'Zeilenende' : `„${c}“`);

  const skip = () => {
    for (;;) {
      const c = text[i];
      if (c === '\n') {
        line++;
        i++;
      } else if (c === ' ' || c === '\t' || c === '\r' || c === '\ufeff') i++;
      else if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) fail('Kommentare sind in JSON nicht erlaubt');
      else break;
    }
  };

  const value = (): unknown => {
    skip();
    const c = text[i];
    if (c === '{') return object();
    if (c === '[') return array();
    if (c === '"') return string();
    if (c === '-' || (c >= '0' && c <= '9')) return number();
    if (text.startsWith('true', i)) return (i += 4), true;
    if (text.startsWith('false', i)) return (i += 5), false;
    if (text.startsWith('null', i)) return (i += 4), null;
    if (c !== undefined && CURLY.test(c)) fail(`typografisches Anführungszeichen ${describe(c)} – bitte gerade Anführungszeichen " verwenden`);
    if (c === "'") fail('einfache Anführungszeichen \' sind nicht erlaubt – bitte " verwenden');
    return fail(`Wert erwartet, gefunden ${describe(c)}${c && /[A-Za-zÄÖÜäöü]/.test(c) ? ' – Text muss in "Anführungszeichen" stehen' : ''}`);
  };

  const object = () => {
    const o: Record<string, unknown> = {};
    lines.set(o, line);
    const kl = new Map<string, number>();
    keyLines.set(o, kl);
    i++;
    skip();
    if (text[i] === '}') return i++, o;
    for (;;) {
      skip();
      if (text[i] === '}') fail('Komma vor „}“ zu viel');
      if (text[i] !== '"') {
        if (text[i] !== undefined && CURLY.test(text[i])) fail(`typografisches Anführungszeichen ${describe(text[i])} – bitte gerade Anführungszeichen " verwenden`);
        fail(`Feldname in "Anführungszeichen" erwartet, gefunden ${describe(text[i])}`);
      }
      const keyLine = line;
      const key = string();
      kl.set(key, keyLine);
      skip();
      if (text[i] !== ':') fail(`Doppelpunkt nach "${key}" fehlt`);
      i++;
      if (Object.hasOwn(o, key)) fail(`Feld "${key}" steht doppelt`);
      o[key] = value();
      skip();
      if (text[i] === ',') {
        i++;
        continue;
      }
      if (text[i] === '}') return i++, o;
      fail(text[i] === '"' || text[i] === '{' ? 'Komma fehlt' : `„,“ oder „}“ erwartet, gefunden ${describe(text[i])}`);
    }
  };

  const array = () => {
    const a: unknown[] = [];
    lines.set(a, line);
    i++;
    skip();
    if (text[i] === ']') return i++, a;
    for (;;) {
      skip();
      if (text[i] === ']') fail('Komma vor „]“ zu viel');
      a.push(value());
      skip();
      if (text[i] === ',') {
        i++;
        continue;
      }
      if (text[i] === ']') return i++, a;
      fail(text[i] === '"' || text[i] === '{' || text[i] === '[' ? 'Komma fehlt' : `„,“ oder „]“ erwartet, gefunden ${describe(text[i])}`);
    }
  };

  const string = () => {
    const start = i;
    i++;
    let s = '';
    for (;;) {
      const c = text[i];
      if (c === undefined || c === '\n') fail('Anführungszeichen " am Textende fehlt', start);
      if (c === '"') return i++, s;
      if (c === '\\') {
        const e = text[i + 1];
        const map: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
        if (e === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
          s += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
          i += 6;
        } else if (e !== undefined && map[e]) {
          s += map[e];
          i += 2;
        } else fail('ungültiges Zeichen nach \\');
      } else {
        s += c;
        i++;
      }
    }
  };

  const number = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (!m) return fail('ungültige Zahl');
    i += m[0].length;
    if (text[i] === ',' && /\d/.test(text[i + 1] ?? '')) fail('Kommazahlen mit Punkt schreiben, z. B. 22.5');
    return Number(m[0]);
  };

  const v = value();
  skip();
  if (i < text.length) fail(`nach dem Ende der Daten steht noch ${describe(text[i])}`);
  return {
    value: v,
    lineOf: (x, key) => (x && typeof x === 'object' ? ((key !== undefined ? keyLines.get(x)?.get(key) : undefined) ?? lines.get(x)) : undefined),
  };
}

/** JSON schreiben: kurze Objekte und Listen in einer Zeile, sonst eingerückt */
export function formatJson(v: unknown, indent = ''): string {
  const inline = (x: unknown): string => {
    if (Array.isArray(x)) return `[${x.map(inline).join(', ')}]`;
    if (x && typeof x === 'object') return `{ ${Object.entries(x).map(([k, y]) => `${JSON.stringify(k)}: ${inline(y)}`).join(', ')} }`;
    return JSON.stringify(x);
  };
  if (!v || typeof v !== 'object') return JSON.stringify(v);
  const one = inline(v);
  const nested = Array.isArray(v) ? v.some((x) => x && typeof x === 'object') : Object.values(v).some((x) => Array.isArray(x) && x.length);
  if (one.length + indent.length <= 160 && !nested) return one;
  const next = indent + '  ';
  if (Array.isArray(v)) return `[\n${v.map((x) => next + formatJson(x, next)).join(',\n')}\n${indent}]`;
  return `{\n${Object.entries(v).map(([k, x]) => `${next}${JSON.stringify(k)}: ${formatJson(x, next)}`).join(',\n')}\n${indent}}`;
}
