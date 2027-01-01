// Les mains sur le guidon et sur le volant (D70) : le calcul des bras, refait à l'endroit comme le nuancier le fait.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRISES, bras, coderBras, lireHabitants } from '../src/monde/habitants.js';

const o = readFileSync(new URL('../src/monde/matieres/habitants.bin', import.meta.url)), corps = lireHabitants(o.buffer.slice(o.byteOffset, o.byteOffset + o.length)).corps.map((c) => c.pivots.flat());
const rx = (a, [x, y, z]) => [x, Math.cos(a) * y - Math.sin(a) * z, Math.sin(a) * y + Math.cos(a) * z], rz = (a, [x, y, z]) => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y, z], autour = (f, a, p, c) => f(a, p.map((v, k) => v - c[k])).map((v, k) => v + c[k]);
test('la main arrive sur sa prise, pour chaque véhicule, chaque corps et chaque taille', () => {
  for (const [i, p] of corps.entries()) for (const [nom, prise0] of Object.entries(PRISES)) for (const k of [0.8, 1, 1.25]) {
    const prise = prise0.map((v) => v / k), penche = ['volant', 'bateau', 'avion'].includes(nom) ? -0.12 : 0.62, code = coderBras(bras(p, penche, prise)); assert.ok(Number.isInteger(code) && code < 2 ** 23);
    const s = (code & 255) / 64 - 1, e = ((code >> 8) & 255) / 64, a = (code >> 16) / 64 - 1, P = (n) => [p[n * 3], p[n * 3 + 1], p[n * 3 + 2]], E = P(13), W = P(14), l = Math.hypot(W[1] - E[1], W[2] - E[2]);
    let m = [W[0], W[1] + ((W[1] - E[1]) / l) * 0.085, W[2] + ((W[2] - E[2]) / l) * 0.085]; m = autour(rx, -e, m, E); m = autour(rx, -s, m, P(12)); m = autour(rz, a, m, P(12)); m = autour(rx, penche, m, P(1));
    const but = [prise[0], prise[1] + p[10], prise[2]], d = Math.hypot(...m.map((v, n) => v - but[n])); assert.ok(d < (k < 1 ? 0.2 : 0.05), `${nom}, corps ${i}, taille ${k} : à ${(d * 100).toFixed(1)} cm (${s.toFixed(2)}, ${e.toFixed(2)}, ${a.toFixed(2)})`);
  }
});

// Bras levés, rien ne doit s'étirer de la hanche à la main (D73) : aucun vêtement n'est accroché à un avant-bras qui n'est pas le sien.
test('les vêtements tiennent au bon os, de près comme de loin', async () => {
  const { etires, lire, reparer } = await import('../outils/matieres/reparer-poids.mjs');
  for (const l of lire(o).lots) { assert.ok(etires(l) <= 2, `${l.taille} ${l.niveau}`); assert.equal(reparer(l), 0); }
});
