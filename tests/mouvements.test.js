// Ce qui bouge glisse (D112) : les portes, l'ascenseur, le pied sur une marche ; et les paroles à l'écran ne se couvrent pas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { glisser, monterCabine, placerBulles, rattraperMarche } from '../src/monde/usages.js';

const course = (pas, ips, duree) => { const l = []; let s = [0, 0]; for (let k = 0; k < duree * ips; k += 1) { s = pas(...s, 1 / ips); l.push(s); } return l; };
test('une porte : la même course à toute cadence, jamais au-delà, sans départ sec', () => {
  const ouvrir = (x, v, dt) => glisser(x, v, 1, dt), a = course(ouvrir, 30, 1.5), b = course(ouvrir, 120, 1.5);
  a.slice(0, 20).forEach(([x], k) => assert.ok(Math.abs(x - b[(k + 1) * 4 - 1][0]) < 1e-9, String(k)));
  for (const l of [a, b]) { assert.deepEqual(l.at(-1), [1, 0]); l.reduce((p, [x]) => { assert.ok(x >= p && x <= 1); return x; }, 0); }
  assert.ok(b[0][0] < 0.01, 'elle part doucement'); assert.ok(b[71][0] > 0.93, 'ouverte aux neuf dixièmes en 0,6 s');
});
test('une cabine : elle accélère, ne dépasse jamais 4,2 m/s ni l’étage, et se pose doucement', () => {
  for (const [ips, but] of [[30, 36], [60, 3.6], [120, -54], [20, -3.6]]) {
    const l = course((y, v, dt) => monterCabine(y, v, but, dt), ips, 20), y = l.map((q) => q[0] * Math.sign(but)); assert.deepEqual(l.at(-1), [but, 0]);
    y.forEach((h, k) => { const p = y[k - 1] ?? 0, pp = y[k - 2] ?? 0; assert.ok(h >= p && h <= Math.abs(but), `${but} : ${h}`); assert.ok(h - p <= 4.2 / ips + 1e-9); assert.ok(Math.abs(h - 2 * p + pp) * ips < 0.35 + 9 / ips, `${but} à ${ips} : à-coup de ${Math.abs(h - 2 * p + pp) * ips} m/s`); });
  }
});
test('le pied : une pente se suit exactement ; une marche se rattrape sans sauter', () => {
  assert.equal(Math.abs(rattraperMarche(0, 0.05, 0.12, 1 / 60)), 0); assert.equal(Math.abs(rattraperMarche(0, -0.05, 0.12, 1 / 60)), 0);
  for (const marche of [0.25, -0.25]) { let reste = rattraperMarche(0, marche, 0.04, 1 / 60), vu = marche + reste; assert.ok(Math.abs(vu) < 0.06, 'la première image ne saute pas'); for (let k = 0; k < 40; k += 1) { reste = rattraperMarche(reste, 0, 0.04, 1 / 60); assert.ok(Math.abs(marche + reste) >= Math.abs(vu) - 1e-12); vu = marche + reste; } assert.ok(Math.abs(vu - marche) < 0.001); }
});
test('les paroles : aucune n’en couvre une autre, ni un panneau, ni ne sort de l’écran', () => {
  const pris = [{ x0: 300, x1: 700, y0: 100, y1: 170 }], ecran = { largeur: 1000, hauteur: 700, pris }, l = Array.from({ length: 14 }, (_, k) => ({ x: 20 + ((k * 137) % 980), y: 300 + ((k * 53) % 200), w: 240, h: 66 })), r = placerBulles(l, ecran), poses = [...pris, ...r.filter(Boolean)];
  assert.ok(poses.length > 8); poses.forEach((a, i) => { assert.ok(a.x0 >= 0 && a.x1 <= 1000 && a.y0 >= 0 && a.y1 <= 700); for (const b of poses.slice(i + 1)) assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0); });
  assert.deepEqual(placerBulles([{ x: 500, y: 400, w: 100, h: 50 }], ecran), [{ x0: 450, x1: 550, y0: 350, y1: 400 }]);
});
test('le Monde s’en sert : rien de ce qui glisse n’est arrondi à des crans', () => {
  const lire = (n) => readFileSync(new URL(`../src/monde/${n}.js`, import.meta.url), 'utf8'), m = lire('monde'), o = lire('objets');
  assert.doesNotMatch(m, /Math\.round\(A\.(yc|ouvre)/); assert.doesNotMatch(o, /Math\.round\(\(p\.ouvert/); assert.match(m, /objets\.glisser/);
});
