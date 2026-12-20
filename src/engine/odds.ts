// Exakte Gewinnwahrscheinlichkeiten für einen Angriff bis zum Ende (immer mit möglichst vielen Würfeln).

type Outcome = { attLoss: number; defLoss: number; p: number };

/** Verteilung der Verluste für einen Wurf mit a Angriffs- und d Verteidigungswürfeln */
function outcomes(a: number, d: number): Outcome[] {
  const counts = new Map<string, number>();
  const total = 6 ** (a + d);
  for (let i = 0; i < total; i++) {
    let x = i;
    const dice: number[] = [];
    for (let k = 0; k < a + d; k++) {
      dice.push((x % 6) + 1);
      x = Math.floor(x / 6);
    }
    const att = dice.slice(0, a).sort((u, v) => v - u);
    const def = dice.slice(a).sort((u, v) => v - u);
    let al = 0;
    let dl = 0;
    for (let k = 0; k < Math.min(a, d); k++) {
      if (att[k] > def[k]) dl++;
      else al++;
    }
    const key = `${al},${dl}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => {
    const [attLoss, defLoss] = k.split(',').map(Number);
    return { attLoss, defLoss, p: n / total };
  });
}

const TABLE: Outcome[][][] = [1, 2, 3].map((a) => [1, 2].map((d) => outcomes(a, d)));
export const rollOutcomes = (a: number, d: number) => TABLE[a - 1][d - 1];

const MAX = 120;
let cache: Float64Array | null = null;

function build(): Float64Array {
  const P = new Float64Array((MAX + 1) * (MAX + 1));
  const idx = (a: number, d: number) => a * (MAX + 1) + d;
  for (let a = 0; a <= MAX; a++) {
    for (let d = 0; d <= MAX; d++) {
      if (d === 0) P[idx(a, d)] = 1;
      else if (a === 0) P[idx(a, d)] = 0;
      else {
        let s = 0;
        for (const o of rollOutcomes(Math.min(3, a), Math.min(2, d))) s += o.p * P[idx(a - o.attLoss, d - o.defLoss)];
        P[idx(a, d)] = s;
      }
    }
  }
  return P;
}

/**
 * Wahrscheinlichkeit, dass `attackers` angreifende Armeen (ohne die eine, die zurückbleibt)
 * `defenders` Verteidiger besiegen.
 */
export function winProbability(attackers: number, defenders: number): number {
  if (defenders <= 0) return 1;
  if (attackers <= 0) return 0;
  if (attackers > MAX || defenders > MAX) {
    const f = MAX / Math.max(attackers, defenders);
    return winProbability(Math.max(1, Math.round(attackers * f)), Math.max(1, Math.round(defenders * f)));
  }
  cache ??= build();
  return cache[attackers * (MAX + 1) + defenders];
}
