// Les solides du Monde (D66) : tout ce qui se voit et se touche arrête, au centimètre, celui qui marche, vole ou conduit. Un seul
// module, pur (aucun WebGL) : tests/solides.test.js le force contre chaque mur, à toutes les vitesses.
//   · Un solide est EXACTEMENT la forme que dessine le nuancier des bâtiments (carrée ou ronde, tournée, effilée, torsadée) : on
//     ne bute pas sur du vide, on ne passe pas dans un mur.
//   · Un corps est fait de disques (un marcheur : un ; une voiture : trois). On le POUSSE hors du mur par le plus court chemin :
//     de biais, on glisse ; de face, on s'arrête ; dans un coin, on ne tremble pas et on ne passe pas.
//   · Un mouvement se découpe en pas plus courts que le corps : même à 130 m/s, un mur ne se saute pas.
//   · Une marche basse se monte ; un toit se marche ; un plafond arrête.
const CASE = 24;   // le côté d'une case de la grille (m)
export const MARCHE = 0.45;   // la hauteur qu'on monte sans sauter (m)
const cle = (i, j) => i * 100_003 + j;

// b : { x, z, y, w, d, h, rot, forme: [arrondi, effilé, torsion, matière] }, comme la liste des bâtiments du Monde.
export function solideDe(b) {
  const [rond = 0, effile = 0, torsion = 0] = b.forme ?? [];
  return { x: b.x, z: b.z, y0: b.y ?? 0, y1: (b.y ?? 0) + b.h, hw: b.w / 2, hd: b.d / 2, rot: b.rot ?? 0, rond: rond > 0.5, effile, torsion, droit: b.forme?.[3] === 6, r: Math.hypot(b.w, b.d) / 2, passable: Boolean(b.passable), ...(b.creux ? { creux: b.creux } : {}), ...(b.trou ? { trou: b.trou } : {}) };
}
// Les demi-côtés et l'angle d'un solide à une hauteur donnée (le même calcul que pt() dans le nuancier).
function coupe(s, y) { const n = Math.max(0, Math.min(1, (y - s.y0) / Math.max(s.y1 - s.y0, 1e-6))), k = 1 - s.effile * (s.droit ? n : n * n); return [s.hw * k, s.hd * k, s.rot + s.torsion * n]; }
// Le trou d'un plancher (une cage d'escalier) : { x, z, rot, hw, hd }.
const dansTrou = (t, x, z) => { const c = Math.cos(t.rot), n = Math.sin(t.rot), dx = x - t.x, dz = z - t.z; return Math.abs(c * dx - n * dz) < t.hw && Math.abs(n * dx + c * dz) < t.hd; };
// Une façade creuse (une tour où l'on entre) : on reste dehors, ou dedans ; on ne change de côté que par sa porte. creux : { x, z, rot }, la porte.
const MUR = 0.3, PORTE = 1.40, LINTEAU = 2.62;
function coque(s, x, z, r, y) {
  const [hw, hd, a] = coupe(s, y), c = Math.cos(a), n = Math.sin(a), dx = x - s.x, dz = z - s.z, lx = c * dx - n * dz, lz = n * dx + c * dz; let m, ux, uz;
  if (s.rond) { const l = Math.hypot(lx, lz), q = Math.hypot(lx / hw, lz / hd) || 1e-6; m = l - l / q; ux = l > 1e-6 ? lx / l : 1; uz = l > 1e-6 ? lz / l : 0; } else { const ex = Math.abs(lx) - hw, ez = Math.abs(lz) - hd; if (ex > 0 && ez > 0) { m = Math.hypot(ex, ez); ux = (Math.sign(lx) * ex) / m; uz = (Math.sign(lz) * ez) / m; } else if (ex > ez) { m = ex; ux = lx < 0 ? -1 : 1; uz = 0; } else { m = ez; ux = 0; uz = lz < 0 ? -1 : 1; } }
  if (m >= r || m <= -(MUR + r)) return null; const X = c * ux + n * uz, Z = -n * ux + c * uz;
  if (y < s.y0 + LINTEAU) { const p = s.creux, pc = Math.cos(p.rot), pn = Math.sin(p.rot), px = x - p.x, pz = z - p.z, u = pc * px - pn * pz, w = pn * px + pc * pz; if (Math.abs(w) < 1.6 && Math.abs(u) < PORTE) { const d = Math.abs(u) - (PORTE - r); if (d <= 0) return null; const v = u < 0 ? 1 : -1; return [d, pc * v, -pn * v]; } }
  return m > -MUR / 2 ? [r - m, X, Z] : [m + MUR + r, -X, -Z];
}
// Combien un disque (x, z, r) entre dans un solide : [profondeur, nx, nz] (la normale pousse dehors), ou null.
function penetration(s, x, z, r, y) {
  if (s.creux) return coque(s, x, z, r, y); if (s.trou && dansTrou(s.trou, x, z)) return null;
  const [hw, hd, a] = coupe(s, y), c = Math.cos(a), n = Math.sin(a), dx = x - s.x, dz = z - s.z, lx = c * dx - n * dz, lz = n * dx + c * dz;
  let p, ux, uz;
  if (s.rond) {
    const l = Math.hypot(lx, lz);
    if (Math.abs(hw - hd) < 1e-3) { p = hw + r - l; if (p <= 0) return null; ux = l > 1e-6 ? lx / l : 1; uz = l > 1e-6 ? lz / l : 0; } else {
      const q = Math.hypot(lx / (hw + r), lz / (hd + r)); if (q >= 1) return null;
      ux = lx / (hw * hw); uz = lz / (hd * hd); const g = Math.hypot(ux, uz) || 1; if (g === 1 && !ux && !uz) ux = 1; ux /= g; uz /= g; p = (1 - q) * Math.min(hw + r, hd + r);
    }
  } else {
    const ex = Math.abs(lx) - hw, ez = Math.abs(lz) - hd;
    if (ex >= r || ez >= r) return null;
    const sx = lx < 0 ? -1 : 1, sz = lz < 0 ? -1 : 1;
    if (ex > 0 && ez > 0) { const l = Math.hypot(ex, ez); if (l >= r) return null; p = r - l; ux = (sx * ex) / l; uz = (sz * ez) / l; }   // un coin
    else if (ex > ez) { p = r - ex; ux = sx; uz = 0; } else { p = r - ez; ux = 0; uz = sz; }
  }
  return [p, c * ux + n * uz, -n * ux + c * uz];
}
const dedans = (s, x, z, y) => { if (s.trou && dansTrou(s.trou, x, z)) return false; const [hw, hd, a] = coupe(s, y), c = Math.cos(a), n = Math.sin(a), dx = x - s.x, dz = z - s.z, lx = c * dx - n * dz, lz = n * dx + c * dz; return s.rond ? Math.hypot(lx / hw, lz / hd) < 1 : Math.abs(lx) < hw && Math.abs(lz) < hd; };

// batiments : la liste du Monde ; troncs(x, z) : les arbres proches, [{ x, z, y, r, h }] (ils changent avec l'endroit).
// fond : un autre jeu, qui ne change jamais (les cinq villes) : on ne le refait pas à chaque nouvelle du Pays.
export function creerSolides(batiments, { troncs = () => [], ajouts = () => [], fond = null } = {}) {
  const grille = new Map();
  for (const b of batiments) {
    const s = solideDe(b); if (s.passable) continue;
    const i0 = Math.floor((s.x - s.r) / CASE), i1 = Math.floor((s.x + s.r) / CASE), j0 = Math.floor((s.z - s.r) / CASE), j1 = Math.floor((s.z + s.r) / CASE);
    for (let i = i0; i <= i1; i += 1) for (let j = j0; j <= j1; j += 1) { const k = cle(i, j); if (!grille.has(k)) grille.set(k, []); grille.get(k).push(s); }
  }
  // ajouts(x, z, r) : des solides qui vont et viennent (l'intérieur de la tour où l'on est), déjà convertis (« bruts » d'un autre jeu).
  let retires = fond ? fond.retires() : 0; const retirer = (x, z, oui = true) => { for (const s of fixes(x, z, 0.1)) if (Math.abs(s.x - x) < 0.02 && Math.abs(s.z - z) < 0.02 && Boolean(s.absent) !== oui) { s.absent = oui; retires += oui ? 1 : -1; } };
  const pres = (x, z, r) => { const l = ajouts(x, z, r); return l.length || retires ? [...fixes(x, z, r), ...l].filter((s) => !s.absent) : fixes(x, z, r); };
  const fixes = (x, z, r) => { const l = miens(x, z, r); if (!fond) return l; const f = fond.tous(x, z, r); return !f.length ? l : l.length ? [...f, ...l] : f; };
  const miens = (x, z, r) => {
    const i0 = Math.floor((x - r) / CASE), i1 = Math.floor((x + r) / CASE), j0 = Math.floor((z - r) / CASE), j1 = Math.floor((z + r) / CASE);
    if (i0 === i1 && j0 === j1) return grille.get(cle(i0, j0)) ?? [];
    const v = new Set(); for (let i = i0; i <= i1; i += 1) for (let j = j0; j <= j1; j += 1) for (const s of grille.get(cle(i, j)) ?? []) v.add(s); return [...v];
  };
  const tronc = (t) => ({ x: t.x, z: t.z, y0: t.y, y1: t.y + t.h, hw: t.r, hd: t.r, rot: 0, rond: true, effile: 0, torsion: 0, r: t.r });
  // Les solides qui gênent un corps debout de y à y + h (une marche basse ne gêne pas).
  const genants = (x, z, r, y, h) => [...pres(x, z, r), ...troncs(x, z).map(tronc)].filter((s) => s.y1 > y + MARCHE && s.y0 < y + h && Math.hypot(x - s.x, z - s.z) < s.r + r);
  // La plus forte pénétration du corps, entre ses pieds et sa tête : un mur effilé ou torsadé se juge à chaque hauteur.
  const pire = (s, x, z, r, y, h) => { let m = null; const bas = Math.max(s.y0, y + MARCHE), haut = Math.min(s.y1, y + h), n = s.effile || s.torsion ? 3 : 0; for (let k = 0; k <= n; k += 1) { const p = penetration(s, x, z, r, n ? bas + ((haut - bas) * k) / n : bas); if (p && (!m || p[0] > m[0])) m = p; } return m; };

  // Pousse un disque hors de tout : { x, z, touche, nx, nz, coince }.
  function pousser(x, z, { r = 0.32, y = 0, h = 1.8 } = {}) {
    let touche = false, nx = 0, nz = 0;
    for (let tour = 0; tour < 12; tour += 1) {
      let m = null; for (const s of genants(x, z, r, y, h)) { const p = pire(s, x, z, r, y, h); if (p && p[0] > 1e-4 && (!m || p[0] > m[0])) m = p; }
      if (!m) return { x, z, touche, nx, nz, coince: false };
      touche = true; nx = m[1]; nz = m[2]; x += nx * (m[0] + 1e-3); z += nz * (m[0] + 1e-3);
    }
    return { x, z, touche, nx, nz, coince: genants(x, z, r - 0.01, y, h).some((s) => pire(s, x, z, r - 0.01, y, h)) };
  }
  const libre = (x, z, o = {}) => { const { r = 0.32, y = 0, h = 1.8 } = o; return !genants(x, z, r, y, h).some((s) => { const p = pire(s, x, z, r, y, h); return p && p[0] > 2e-3; }); };
  // Déplace un corps de (x, z) vers (x + dx, z + dz). disques : [[dx, dz, r], …] autour de son centre. sol(x, z, y) : la hauteur du sol,
  // pour le suivre pas à pas (facultatif). accepte(x, z, y) : refuse un endroit (l'eau, une falaise). Rend { x, z, y, touche, nx, nz }.
  function avancer(x, z, dx, dz, { disques = [[0, 0, 0.32]], y = 0, h = 1.8, accepte = () => true, sol = null } = {}) {
    const rayon = Math.min(...disques.map((d) => d[2])), n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / Math.max(0.05, rayon * 0.6)));
    let touche = false, nx = 0, nz = 0; const px = dx / n, pz = dz / n;
    for (let k = 0; k < n; k += 1) {
      let X = x + px, Z = z + pz;
      if (!accepte(X, Z, y)) { if (accepte(X, z, y)) Z = z; else if (accepte(x, Z, y)) X = x; else { touche = true; break; } }
      let ok = true;
      for (let tour = 0; tour < 4; tour += 1) {   // chaque disque pousse tout le corps ; on recommence tant qu'un autre touche
        let bouge = false;
        for (const [ox, oz, r] of disques) { const p = pousser(X + ox, Z + oz, { r, y, h }); if (p.touche) { bouge = true; touche = true; nx = p.nx; nz = p.nz; X = p.x - ox; Z = p.z - oz; if (p.coince) ok = false; } }
        if (!bouge) break; if (tour === 3) ok = false;
      }
      if (!ok || !accepte(X, Z, y) || disques.some(([ox, oz, r]) => !libre(X + ox, Z + oz, { r, y, h }))) { touche = true; break; }
      x = X; z = Z; if (sol) y = Math.max(y, sol(x, z, y));
    }
    return { x, z, y, touche, nx, nz };
  }
  // Le dessus du solide le plus haut où l'on peut poser le pied, venant de la hauteur y ; −Infinity s'il n'y en a pas.
  function dessus(x, z, y) { let m = -Infinity; for (const s of pres(x, z, 0.01)) if (s.y1 <= y + MARCHE && s.y1 > m && dedans(s, x, z, s.y1)) m = s.y1; return m; }
  // Le dessous du premier solide au-dessus d'une tête à la hauteur y ; +Infinity s'il n'y en a pas.
  function plafond(x, z, y) { let m = Infinity; for (const s of pres(x, z, 0.01)) if (s.y0 >= y - 0.02 && s.y0 < m && dedans(s, x, z, s.y0)) m = s.y0; return m; }
  // Jusqu'où un regard va sans rencontrer de mur (la caméra derrière soi) : une distance, de 0 à max.
  function portee([ox, oy, oz], [dx, dy, dz], max, r = 0.25) {
    for (let k = 0.2; k < max; k += 0.12) { const x = ox + dx * k, y = oy + dy * k, z = oz + dz * k; for (const s of pres(x, z, r)) if (y + r > s.y0 && y - r < s.y1 && penetration(s, x, z, r, Math.max(s.y0, Math.min(s.y1, y)))) return Math.max(0, k - 0.2); for (const t of troncs(x, z)) if (y < t.y + t.h && Math.hypot(x - t.x, z - t.z) < t.r + r) return Math.max(0, k - 0.2); }
    return max;
  }
  // Ce qui est petit et tout près (un tronc, un banc, une voiture garée) : { x, z, r }, pour le contourner.
  const petits = (x, z, r = 4) => [...pres(x, z, r), ...troncs(x, z).map(tronc)].filter((s) => s.r < 2.6 && s.y1 - s.y0 > 0.3 && Math.hypot(x - s.x, z - s.z) < s.r + r);
  return { pousser, libre, avancer, dessus, plafond, portee, petits, retirer, bruts: pres, tous: fixes, retires: () => retires, nombre: batiments.length + (fond?.nombre ?? 0) };
}

// Une salle de verre : quatre murs et une porte, tournée vers sa place. Rend des pièces { x, z, y, w, d, h, rot } (aussi dessinées).
export const SALLE = Object.freeze({ cote: 24, bas: 0.8, haut: 9.45, porte: 3.4, linteau: 3.6, epais: 0.16 });
export function mursDeSalle({ x, z, a, porte }) {
  const rot = -a, c = Math.cos(rot), n = Math.sin(rot), H = SALLE.cote / 2, vers = (u, w) => [x + c * u + n * w, z - n * u + c * w];
  const dx = porte[0] - x, dz = porte[1] - z, lx = c * dx - n * dz, lz = n * dx + c * dz, axe = Math.abs(lx) > Math.abs(lz) ? 'x' : 'z', sens = (axe === 'x' ? lx : lz) < 0 ? -1 : 1;
  const murs = [], mur = (ax, s, u0, u1, y0, y1) => { const m = (u0 + u1) / 2, l = u1 - u0, [X, Z] = ax === 'x' ? vers(s * H, m) : vers(m, s * H); murs.push({ x: X, z: Z, y: y0, w: ax === 'x' ? SALLE.epais : l, d: ax === 'x' ? l : SALLE.epais, h: y1 - y0, rot }); };
  for (const ax of ['x', 'z']) for (const s of [-1, 1]) {
    if (ax === axe && s === sens) { mur(ax, s, -H, -SALLE.porte / 2, SALLE.bas, SALLE.haut); mur(ax, s, SALLE.porte / 2, H, SALLE.bas, SALLE.haut); mur(ax, s, -SALLE.porte / 2, SALLE.porte / 2, SALLE.linteau, SALLE.haut); } else mur(ax, s, -H, H, SALLE.bas, SALLE.haut);
  }
  // Une marche devant la porte : le plancher est à 80 cm.
  const [mx, mz] = axe === 'x' ? vers(sens * (H + 1.6), 0) : vers(0, sens * (H + 1.6));
  return { murs, marche: { x: mx, z: mz, y: 0, w: axe === 'x' ? 1.4 : SALLE.porte + 1, d: axe === 'x' ? SALLE.porte + 1 : 1.4, h: 0.4, rot }, seuil: axe === 'x' ? vers(sens * H, 0) : vers(0, sens * H) };
}

// Les piliers d'une salle : à chaque coin et au milieu de chaque côté, sauf devant sa porte (un pilier la bouchait).
export function piliersDeSalle({ x, z, a, seuil }) {
  const c = Math.cos(-a), n = Math.sin(-a);
  return [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([u, w]) => [x + (u * c + w * n) * 12.4, z + (-u * n + w * c) * 12.4]).filter(([X, Z]) => Math.hypot(X - seuil[0], Z - seuil[1]) > SALLE.porte / 2 + 0.6);
}

// Le pas de côté d'un marcheur dont le Relais a déjà choisi la route : ce qui est petit se contourne par une courbe douce, à l'écran
// seulement. (x, z) : où il est sur sa route ; (dx, dz) : son sens ; petits : { x, z, r }. Rend l'endroit où le dessiner.
export function contourner(x, z, dx, dz, petits, corps = 0.4) {
  const l = Math.hypot(dx, dz); if (l < 1e-6) return [x, z]; const ux = dx / l, uz = dz / l; let gauche = 0, droite = 0;
  for (const p of petits) {
    const ex = p.x - x, ez = p.z - z, long = ex * ux + ez * uz, cote = ex * -uz + ez * ux, R = p.r + corps, portee = R + 1.6; if (Math.abs(long) >= portee || Math.abs(cote) >= R) continue;
    const k = Math.max(0, (Math.abs(long) - R) / 1.6), ecart = k * k * (3 - 2 * k); if (cote > -1e-6) gauche = Math.max(gauche, (R - cote) * (1 - ecart)); else droite = Math.max(droite, (R + cote) * (1 - ecart));
  }
  const d = gauche > droite ? -gauche : droite; return [x - uz * d, z + ux * d];
}
