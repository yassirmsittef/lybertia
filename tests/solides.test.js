// D66 : rien ne se traverse. On lance des marcheurs, des voitures et des avions contre chaque forme, dans tous les sens, à toutes les
// vitesses et à toutes les cadences : personne ne finit dans un mur, ni de l'autre côté.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARCHE, SALLE, contourner, creerSolides, mursDeSalle, piliersDeSalle } from '../src/monde/solides.js';

let g = 7; const al = () => { g = (Math.imul(g, 48271) >>> 0) % 2147483647; return g / 2147483647; };   // le même hasard à chaque fois
const formes = [[0, 0, 0, 0], [1, 0, 0, 0], [0, 0.25, 0, 0], [1, 0.6, 0, 0], [0, 0.18, 0.9, 0], [0, 0.35, 0.35, 0]];
// La forme dessinée, recalculée ici à part (la même que le nuancier) : le point est-il dans le mur ?
const dansLaForme = (b, x, y, z) => {
  const y0 = b.y ?? 0; if (y <= y0 || y >= y0 + b.h) return false;
  const n = (y - y0) / b.h, k = 1 - b.forme[1] * n * n, a = (b.rot ?? 0) + b.forme[2] * n, dx = x - b.x, dz = z - b.z, u = (Math.cos(a) * dx - Math.sin(a) * dz) / (b.w / 2 * k), v = (Math.sin(a) * dx + Math.cos(a) * dz) / (b.d / 2 * k);
  return b.forme[0] > 0.5 ? Math.hypot(u, v) < 1 : Math.max(Math.abs(u), Math.abs(v)) < 1;
};

test('un marcheur, une voiture, un avion : jamais dans un mur, quelle que soit la forme, l’angle, la vitesse ou la cadence', () => {
  let chocs = 0;
  for (let n = 0; n < 900; n += 1) {
    const b = { x: 0, z: 0, w: 4 + al() * 14, d: 4 + al() * 14, h: 20 + al() * 30, rot: al() * 6.3, forme: formes[n % formes.length] }; if (b.forme[0]) b.d = b.w;
    const S = creerSolides([b]), genre = n % 3, v = [2 + al() * 8, 10 + al() * 38, 60 + al() * 130][genre], dt = [1 / 120, 1 / 60, 1 / 20][Math.floor(al() * 3)], a = al() * 6.283, ecart = (al() - 0.5) * 12, y = genre === 2 ? al() * 15 : 0;
    const dir = [Math.cos(a), Math.sin(a)], disques = genre === 1 ? [[0, 0, 0.95], [dir[0] * 1.3, dir[1] * 1.3, 0.95], [-dir[0] * 1.3, -dir[1] * 1.3, 0.95]] : [[0, 0, genre ? 1.6 : 0.32]];
    let x = -dir[0] * 40 - dir[1] * ecart, z = -dir[1] * 40 + dir[0] * ecart;
    for (let t = 0; t < 80 / v; t += dt) {
      const p = S.avancer(x, z, dir[0] * v * dt, dir[1] * v * dt, { disques, y, h: 1.8 }); x = p.x; z = p.z; if (p.touche) chocs += 1;
      for (const [ox, oz, r] of disques) for (const q of [0, 1, 2, 3, 4, 5]) for (const e of [0.5, 1, 1.75]) assert.ok(!dansLaForme(b, x + ox + Math.cos(q) * (r - 0.06), y + e, z + oz + Math.sin(q) * (r - 0.06)), `cas ${n} : dans le mur`);
    }
  }
  assert.ok(chocs > 2000, 'les murs ont vraiment été touchés');
});

test('de biais on glisse le long du mur ; dans un coin on s’arrête ; on ne se fait jamais téléporter', () => {
  const S = creerSolides([{ x: 0, z: 0, w: 20, d: 1, h: 5, forme: [0, 0, 0, 1] }, { x: 10, z: -5, w: 1, d: 10, h: 5, forme: [0, 0, 0, 1] }]);
  let x = 0, z = -3; for (let k = 0; k < 120; k += 1) { const p = S.avancer(x, z, 0.04, 0.04); assert.ok(Math.hypot(p.x - x, p.z - z) < 0.12); x = p.x; z = p.z; }
  assert.ok(x > 4 && z < -0.8 && z > -0.9, `le long du mur : ${x}, ${z}`);
  for (let k = 0; k < 600; k += 1) { const p = S.avancer(x, z, 0.05, 0.05); x = p.x; z = p.z; }
  assert.ok(x < 9.2 && z < -0.8, 'dans le coin, ni l’un ni l’autre mur ne cède');
});

test('une marche se monte, un muret non ; un toit se marche, un plafond arrête', () => {
  const S = creerSolides([{ x: 0, z: 0, w: 4, d: 4, h: 0.4, forme: [0, 0, 0, 1] }, { x: 10, z: 0, w: 4, d: 4, h: 1, forme: [0, 0, 0, 1] }, { x: 20, z: 0, y: 3, w: 4, d: 4, h: 0.5, forme: [0, 0, 0, 1] }]);
  assert.ok(S.libre(0, 0, { y: 0 })); assert.equal(S.dessus(0, 0, 0), 0.4); assert.ok(!S.libre(10, 0, { y: 0 })); assert.ok(S.libre(10, 0, { y: 1 })); assert.equal(S.dessus(10, 0, 5), 1); assert.equal(S.dessus(10, 0, 0.2), -Infinity);
  assert.equal(S.plafond(20, 0, 1.8), 3); assert.equal(S.plafond(0, 0, 1.8), Infinity); assert.ok(S.libre(20, 0, { y: 0 }), 'on passe dessous'); assert.ok(MARCHE < 0.5);
});

test('une salle de verre : on entre par sa porte, et par là seulement, quel que soit le sens où elle est tournée', () => {
  for (let k = 0; k < 24; k += 1) {
    const a = k * 0.2618 + 0.1, x = Math.cos(a) * 110, z = Math.sin(a) * 110, porte = [x - Math.cos(a) * 15.5, z - Math.sin(a) * 15.5], { murs, marche, seuil } = mursDeSalle({ x, z, a, porte });
    const S = creerSolides([{ x, z, w: 26, d: 26, h: 0.8, rot: -a, forme: [0, 0, 0, 1] }, ...murs, marche, ...piliersDeSalle({ x, z, a, seuil }).map(([X, Z]) => ({ x: X, z: Z, y: 0.8, w: 0.4, d: 0.4, h: 8.8, rot: -a, forme: [0, 0, 0, 4] }))]), sol = (X, Z, y) => Math.max(0, S.dessus(X, Z, y));
    const aller = (X, Z, vx, vz) => { let y = 0; const l = Math.hypot(vx - X, vz - Z); for (let n = 0; n < l / 0.05; n += 1) { const p = S.avancer(X, Z, ((vx - X) / (Math.hypot(vx - X, vz - Z) || 1)) * 0.05, ((vz - Z) / (Math.hypot(vx - X, vz - Z) || 1)) * 0.05, { y, sol }); X = p.x; Z = p.z; y = sol(X, Z, p.y); } return [X, Z]; };
    const dedans = ([X, Z]) => Math.max(Math.abs(Math.cos(a) * (X - x) + Math.sin(a) * (Z - z)), Math.abs(-Math.sin(a) * (X - x) + Math.cos(a) * (Z - z))) < SALLE.cote / 2 - 1;
    const u = [(seuil[0] - x) / 12, (seuil[1] - z) / 12], loin = [seuil[0] + u[0] * 8, seuil[1] + u[1] * 8];
    assert.ok(dedans(aller(...loin, x + u[0] * 4, z + u[1] * 4)), `porte ${k}`);
    for (const q of [1, 2, 3]) { const b = Math.atan2(u[1], u[0]) + q * Math.PI / 2, d = [x + Math.cos(b) * 24, z + Math.sin(b) * 24]; assert.ok(!dedans(aller(...d, x, z)), `mur ${k}.${q}`); }
    assert.ok(!dedans(aller(loin[0] - u[1] * 6, loin[1] + u[0] * 6, x - u[1] * 6, z + u[0] * 6)), `à côté de la porte ${k}`);
  }
});

test('la caméra ne passe pas derrière un mur ; un arbre arrête aussi', () => {
  const S = creerSolides([{ x: 0, z: 5, w: 20, d: 1, h: 10, forme: [0, 0, 0, 1] }], { troncs: () => [{ x: 30, z: 0, y: 0, r: 0.3, h: 5 }] });
  const d = S.portee([0, 1.6, 0], [0, 0, 1], 9); assert.ok(d > 3.5 && d < 4.4, String(d)); assert.equal(S.portee([0, 1.6, 0], [0, 0, -1], 9), 9);
  const p = S.avancer(28, 0, 4, 0); assert.ok(p.x < 30 && p.touche, 'le tronc arrête');
});

test('un marcheur contourne un arbre, un banc ou une voiture, sans jamais sauter', () => {
  for (const [r, corps] of [[0.25, 0.4], [1.1, 0.4], [2.3, 0.4], [0.3, 1.1]]) for (let o = -1.5; o <= 1.5; o += 0.05) for (const angle of [0, 1.1, 2.9, -2]) {
    const u = [Math.cos(angle), Math.sin(angle)], p = [{ x: 12 + u[0] * 8 - u[1] * o, z: -7 + u[1] * 8 + u[0] * o, r }]; let avant = null;
    for (let s = 0; s < 16; s += 0.02) {
      const [x, z] = contourner(12 + u[0] * s, -7 + u[1] * s, ...u, p, corps);
      assert.ok(Math.hypot(x - p[0].x, z - p[0].z) > r + corps - 0.02, `dans l’obstacle : r ${r}, écart ${o.toFixed(2)}`);
      if (avant) assert.ok(Math.hypot(x - avant[0], z - avant[1]) < 0.09 + 0.05 * (r + corps), `un saut de ${Math.hypot(x - avant[0], z - avant[1]).toFixed(3)} m`); avant = [x, z];
    }
  }
  assert.deepEqual(contourner(1, 2, 1, 0, []), [1, 2]);
});
