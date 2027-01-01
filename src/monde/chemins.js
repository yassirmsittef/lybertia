// Les chemins du Pays (§ D2 de SPECIFICATION-V2.md) : un A* sur la grille de 2 m de la carte, en entiers, déterministe.
//   · Module PUR (aucun import de node:) : le Monde et le kit calculent eux-mêmes leurs chemins avec ce fichier, servi en
//     /pays/chemins.js ; le Relais ne calcule que pour la porte. Mêmes entrées → même chemin, sur toutes les machines.
//   · 8 directions sans couper les coins, coûts 10 et 14, 60 000 cases au plus. Chaque pas, et chaque raccourci de la
//     ficelle tirée, est vérifié par segmentPraticable. Le départ et la cible sont accrochés à la case libre la plus proche.
//   · Départage fixe : la file de priorité range par f, puis h, puis numéro de case ; les voisins sont toujours visités
//     dans le même ordre (DIRECTIONS de carte.js). Aucun hasard, aucune virgule flottante.
//   · Au-delà de 16 points ou de 600 m, le chemin est coupé et la réponse porte suite: true.
//   · positionA(trajet, t) : où se trouve un marcheur à l'instant t (ms), en entiers.
import {
  DIRECTIONS, caseDe, casePraticable, centreCase, longueur, messageRefus, obstacleSegment, pasPermis,
  pointValide, praticable, raisonImpraticable, segmentPraticable,
} from './carte.js';

export const POINTS_MAX = 16;             // un mouvement compte de 1 à 16 points
export const LONGUEUR_MAX_DM = 6000;      // 600 m par mouvement
export const CASES_MAX = 60000;           // cases explorées par l'A*, au plus
export const RAYON_ACCROCHE = 6;          // on cherche la case libre la plus proche à 12 m au plus
export const VITESSES_DM_S = Object.freeze({ marche: 14, course: 40, vol: 300, velo: 110, voiture: 400, bateau: 220, avion: 1100 });   // 1,4 m/s, 4 m/s ; D60 : 30 m/s en vol
// D64 : les allures de véhicule. Vélo et voiture suivent le sol comme un marcheur ; le bateau reste sur l'eau ; l'avion passe
// par-dessus tout. Chacune a sa longueur d'étape. Elles n'existent que là où la carte est ouverte (règles 13).
export const ALLURES_VEHICULES = Object.freeze(['velo', 'voiture', 'bateau', 'avion']);
export const LONGUEURS_DM = Object.freeze({ velo: 10_000, voiture: 20_000, bateau: 20_000, avion: 60_000 });
export const LONGUEUR_VOL_DM = 30000;     // 3 km par vol ; seuls le départ et l'arrivée touchent le sol

const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });
const egaux = (a, b) => a[0] === b[0] && a[1] === b[1];
const cle = (i, j) => (i + 4096) * 8192 + (j + 4096);
const heuristique = (i, j, gi, gj) => { const dx = Math.abs(i - gi), dz = Math.abs(j - gj); return 10 * (dx + dz) - 6 * Math.min(dx, dz); };   // octile, en coûts 10/14

// ——— La file de priorité : un tas binaire, rangé par (f, h, numéro de case) ———
const avant = (a, b) => a.f < b.f || (a.f === b.f && (a.h < b.h || (a.h === b.h && a.k < b.k)));
function empiler(tas, e) {
  tas.push(e);
  let i = tas.length - 1;
  while (i > 0) { const p = (i - 1) >> 1; if (!avant(tas[i], tas[p])) break; [tas[i], tas[p]] = [tas[p], tas[i]]; i = p; }
}
function depiler(tas) {
  const haut = tas[0], dernier = tas.pop();
  if (tas.length) {
    tas[0] = dernier;
    let i = 0;
    for (;;) {
      const g = 2 * i + 1, d = g + 1;
      let m = i;
      if (g < tas.length && avant(tas[g], tas[m])) m = g;
      if (d < tas.length && avant(tas[d], tas[m])) m = d;
      if (m === i) break;
      [tas[i], tas[m]] = [tas[m], tas[i]];
      i = m;
    }
  }
  return haut;
}

// La case libre la plus proche d'un point (en dm), dans un carré de RAYON_ACCROCHE cases. Si le point est praticable, la
// case doit aussi se rejoindre en ligne droite. Égalité de distance : la plus petite rangée j, puis la plus petite colonne i.
export function accrocher(carte, p) {
  const [ci, cj] = caseDe(p[0], p[1]), libre = raisonImpraticable(carte, p[0], p[1]) === null;
  let meilleure = null, dMin = Infinity;
  for (let j = cj - RAYON_ACCROCHE; j <= cj + RAYON_ACCROCHE; j += 1) {
    for (let i = ci - RAYON_ACCROCHE; i <= ci + RAYON_ACCROCHE; i += 1) {
      const c = centreCase(i, j), d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2;
      if (d >= dMin || !casePraticable(carte, i, j)) continue;
      if (libre && !egaux(c, p) && !segmentPraticable(carte, p, c)) continue;
      dMin = d; meilleure = [i, j];
    }
  }
  return meilleure;
}

// L'A* proprement dit, de case à case. Rend la liste des cases, ou { trop: true } si la limite est atteinte, ou null.
export function aEtoile(carte, depart, but, casesMax = CASES_MAX) {
  const [gi, gj] = but, kBut = cle(gi, gj), tas = [], g = new Map(), parent = new Map(), fermees = new Set();
  const k0 = cle(depart[0], depart[1]);
  g.set(k0, 0);
  empiler(tas, { f: heuristique(depart[0], depart[1], gi, gj), h: heuristique(depart[0], depart[1], gi, gj), k: k0, i: depart[0], j: depart[1], g: 0 });
  while (tas.length) {
    const e = depiler(tas);
    if (fermees.has(e.k) || e.g !== g.get(e.k)) continue;
    if (e.k === kBut) {
      const cases = [[e.i, e.j]];
      for (let k = e.k; parent.has(k);) { const p = parent.get(k); cases.push([p.i, p.j]); k = p.k; }
      return cases.reverse();
    }
    fermees.add(e.k);
    if (fermees.size > casesMax) return { trop: true };
    for (const [di, dj, cout] of DIRECTIONS) {
      const i = e.i + di, j = e.j + dj, k = cle(i, j);
      if (fermees.has(k) || !pasPermis(carte, e.i, e.j, di, dj)) continue;
      const ng = e.g + cout;
      if (g.has(k) && g.get(k) <= ng) continue;
      g.set(k, ng);
      parent.set(k, { k: e.k, i: e.i, j: e.j });
      const h = heuristique(i, j, gi, gj);
      empiler(tas, { f: ng + h, h, k, i, j, g: ng });
    }
  }
  return null;
}

// La ficelle tirée : depuis chaque point d'ancrage, on va le plus loin possible en ligne droite sur le tracé brut (on
// s'arrête au premier raccourci refusé), sans dépasser 16 points ni 600 m en tout. Le premier pas d'un ancrage au point
// suivant du tracé est toujours permis (il vient de l'A* ou de l'accroche). Rend { chemin, suite, longueur }.
export function tirerFicelle(carte, brut, { pointsMax = POINTS_MAX, longueurMax = LONGUEUR_MAX_DM } = {}) {
  const chemin = [];
  let ancre = 0, total = 0;
  while (ancre < brut.length - 1 && chemin.length < pointsMax) {
    let loin = -1;
    for (let j = ancre + 1; j < brut.length; j += 1) {
      if (total + longueur(brut[ancre], brut[j]) > longueurMax) break;
      if (j > ancre + 1 && !segmentPraticable(carte, brut[ancre], brut[j])) break;
      loin = j;
    }
    if (loin < 0) break;
    total += longueur(brut[ancre], brut[loin]);
    chemin.push([brut[loin][0], brut[loin][1]]);
    ancre = loin;
  }
  return { chemin, suite: ancre < brut.length - 1, longueur: total };
}

const refus = (raison, extra = {}) => ({ ok: false, raison, ...extra });

// chercherChemin(carte, depart, cible, options) → { ok: true, depuis, chemin, suite, longueur, cases }
//                                              ou { ok: false, raison, genre? }
//   · depart et cible : [x, z] en dm. La cible doit être praticable (on ne marche ni sur l'eau ni dans un mur).
//   · Un départ qui n'est pas praticable (un marcheur repris à une porte effacée…) est dégagé vers la case libre la plus
//     proche : depuis vaut alors ce point, et degage: true.
//   · Options (seulement pour réduire) : casesMax, pointsMax, longueurMax.
export function chercherChemin(carte, depart, cible, options = {}) {
  if (options.allure === 'bateau' && carte.nature && pointValide(depart) && pointValide(cible)) {   // tout droit, sur l'eau
    const v = validerChemin(carte, depart, [[cible[0], cible[1]]], 'bateau');
    return v.ok ? { ok: true, depuis: [depart[0], depart[1]], chemin: [[cible[0], cible[1]]], suite: false, longueur: v.longueur, cases: 0, degage: false } : v;
  }
  if (!pointValide(depart) || !pointValide(cible)) return refus('Un point est une paire d\'entiers en décimètres, dans les bornes du Pays.');
  const casesMax = Math.min(options.casesMax ?? CASES_MAX, CASES_MAX);
  const limites = { pointsMax: Math.min(options.pointsMax ?? POINTS_MAX, POINTS_MAX), longueurMax: Math.min(options.longueurMax ?? (LONGUEURS_DM[options.allure] ?? LONGUEUR_MAX_DM), LONGUEURS_DM[options.allure] ?? LONGUEUR_MAX_DM) };
  const rc = raisonImpraticable(carte, cible[0], cible[1]);
  if (rc) return refus(messageRefus(rc, 'destination'), { genre: rc.genre });
  let depuis = [depart[0], depart[1]], degage = false;
  if (raisonImpraticable(carte, depuis[0], depuis[1])) {
    const s = accrocher(carte, depuis);
    if (!s) return refus('Votre position n\'est pas praticable et aucune case libre n\'est proche : revenez à votre point de naissance.');
    depuis = centreCase(s[0], s[1]);
    degage = true;
  }
  if (egaux(depuis, cible)) return refus('Vous y êtes déjà.');
  // D60 : le vol, tout droit, par-dessus l'eau et les toits ; on se pose là où l'on peut marcher.
  const max = options.allure === 'avion' ? LONGUEURS_DM.avion : LONGUEUR_VOL_DM;
  if ((options.allure === 'vol' || options.allure === 'avion') && carte.nature) {
    const L = longueur(depuis, cible);
    if (L <= max) return { ok: true, depuis, chemin: [[cible[0], cible[1]]], suite: false, longueur: L, cases: 0, degage };
    for (let k = 1000; k > 0; k -= 10) {   // trop loin pour un vol : l'étape la plus lointaine où se poser, sur la même ligne
      const u = (max * k) / 1000, p = [depuis[0] + Math.trunc(((cible[0] - depuis[0]) * u) / L), depuis[1] + Math.trunc(((cible[1] - depuis[1]) * u) / L)];
      if (raisonImpraticable(carte, p[0], p[1]) === null && !egaux(p, depuis)) return { ok: true, depuis, chemin: [p], suite: true, longueur: longueur(depuis, p), cases: 0, degage };
    }
    return refus('Aucun endroit où se poser en route : choisissez une étape plus proche.', { genre: 'trop-loin' });
  }
  // Le segment droit d'abord.
  const direct = longueur(depuis, cible);
  if (direct <= limites.longueurMax && segmentPraticable(carte, depuis, cible)) return { ok: true, depuis, chemin: [[cible[0], cible[1]]], suite: false, longueur: direct, cases: 0, degage };
  // D60 : sur une autre rive, on passe par le pont le plus court : d'abord son entrée, puis l'autre bout ; on continue ensuite.
  const pont = carte.nature?.pontPour(depuis, cible);
  if (pont) {
    const vers = longueur(depuis, pont.entree) <= 30 ? pont.sortie : pont.entree;
    const r = chercherChemin({ ...carte, nature: { ...carte.nature, pontPour: () => null } }, depuis, vers, options);
    return r.ok ? { ...r, suite: true } : r;
  }
  // Loin, en pleine nature : on avance tout droit, par étapes, tant que rien ne barre la route.
  if (carte.nature && direct > limites.longueurMax) {
    for (let k = 10; k >= 2; k -= 1) {
      const u = (limites.longueurMax * k) / 10, p = [depuis[0] + Math.trunc(((cible[0] - depuis[0]) * u) / direct), depuis[1] + Math.trunc(((cible[1] - depuis[1]) * u) / direct)];
      if (segmentPraticable(carte, depuis, p)) return { ok: true, depuis, chemin: [p], suite: true, longueur: longueur(depuis, p), cases: 0, degage };
      if (raisonImpraticable(carte, p[0], p[1]) === null) { const r = chercherChemin(carte, depuis, p, options); if (r.ok) return { ...r, suite: true }; }
    }
  }
  const s = accrocher(carte, depuis), g = accrocher(carte, cible);
  if (!s || !g) return refus('Aucune case libre près du départ ou de la cible : choisissez un point plus dégagé.');
  if (carte._zones) {
    const z = carte._zones;
    if (z.zoneDe(s[0], s[1]) !== z.zoneDe(g[0], g[1])) return refus('Aucun chemin ne mène là : cette destination n\'est pas reliée à votre position.', { genre: 'injoignable' });
  }
  const cases = aEtoile(carte, s, g, casesMax);
  if (!cases) return refus('Aucun chemin ne mène là : cette destination n\'est pas reliée à votre position.', { genre: 'injoignable' });
  if (cases.trop) return refus('Le chemin est trop long à calculer : choisissez une étape plus proche.', { genre: 'trop-loin' });
  const brut = [depuis];
  for (const [i, j] of cases) {
    const c = centreCase(i, j);
    if (!egaux(c, brut[brut.length - 1])) brut.push(c);
  }
  if (!egaux(cible, brut[brut.length - 1])) brut.push([cible[0], cible[1]]);
  const r = tirerFicelle(carte, brut, limites);
  if (!r.chemin.length) return refus('Le premier pas dépasse la longueur permise.');
  return { ok: true, depuis, chemin: r.chemin, suite: r.suite, longueur: r.longueur, cases: cases.length, degage };
}

// La clé de cache d'un calcul (côté serveur) : (case de départ, case cible, version de la carte).
export function cleChemin(carte, depart, cible) {
  const [a, b] = caseDe(depart[0], depart[1]), [c, d] = caseDe(cible[0], cible[1]);
  return `${carte.cle}:${a},${b}>${c},${d}`;
}

// Le contrôle d'un chemin reçu (par le Relais, et par le Monde avant de signer) : forme, longueur, praticable.
// Rend { ok: true, longueur } ou { ok: false, raison, genre? }.
export function validerChemin(carte, depuis, chemin, allure = 'marche') {
  const vol = allure === 'vol' || allure === 'avion', vehicule = ALLURES_VEHICULES.includes(allure), max = LONGUEURS_DM[allure] ?? (vol ? LONGUEUR_VOL_DM : LONGUEUR_MAX_DM);
  if ((vol || vehicule) && !carte.nature) return refus(allure === 'vol' ? 'On ne vole pas dans ce Pays.' : 'Il n’y a pas de véhicule dans ce Pays.');
  if (!pointValide(depuis)) return refus('Le point de départ est une paire d\'entiers en décimètres.');
  if (!Array.isArray(chemin) || chemin.length < 1 || chemin.length > POINTS_MAX) return refus(`Un chemin compte de 1 à ${POINTS_MAX} points.`);
  let a = depuis, total = 0;
  for (const p of chemin) {
    if (!pointValide(p)) return refus('Chaque point est une paire d\'entiers en décimètres, dans les bornes du Pays.');
    const L = longueur(a, p);
    if (egaux(a, p)) return refus('Un segment de longueur nulle est refusé : chaque point doit différer du précédent.', { genre: 'nul' });
    total += L;
    if (allure === 'vol' && total > LONGUEUR_VOL_DM) return refus('Un vol fait 3 km au plus : posez-vous en route.', { genre: 'long' });
    if (vehicule && total > max) return refus(`Une étape fait ${max / 10_000} km au plus avec ce véhicule.`, { genre: 'long' });
    if (!vol && !vehicule && total > LONGUEUR_MAX_DM) return refus('Un mouvement fait 600 m au plus : coupez-le en plusieurs étapes.', { genre: 'long' });
    a = p;
  }
  if (allure === 'bateau') {   // sur l'eau d'un bout à l'autre, sauf les 30 m où l'on embarque et où l'on accoste
    const surLEau = (x, z) => raisonImpraticable(carte, x, z)?.genre === 'eau' || carte.nature.pont(x, z) !== null;
    let fait = 0; a = depuis;
    for (const p of chemin) {
      const L = longueur(a, p), n = Math.max(1, Math.ceil(L / 60));
      for (let k = 0; k <= n; k += 1) { const x = a[0] + Math.trunc(((p[0] - a[0]) * k) / n), z = a[1] + Math.trunc(((p[1] - a[1]) * k) / n), d = fait + Math.trunc((L * k) / n); if (d > 300 && total - d > 300 && !surLEau(x, z)) return refus('Un bateau reste sur l’eau : la terre barre la route.', { genre: 'terre', point: [x, z] }); }
      fait += L; a = p;
    }
    return { ok: true, longueur: total };
  }
  if (vol) {
    const fin = chemin[chemin.length - 1], r = raisonImpraticable(carte, fin[0], fin[1]);
    return r ? refus(messageRefus(r, 'destination'), { genre: r.genre, point: fin }) : { ok: true, longueur: total };
  }
  a = depuis;
  for (const p of chemin) {
    const o = obstacleSegment(carte, a, p);
    if (o) return refus(messageRefus(o, 'chemin'), { genre: o.genre, point: o.point });
    a = p;
  }
  return { ok: true, longueur: total };
}

// ——— Le temps : où en est un trajet ———
// trajet = { depart (ms), depuis: [x, z], chemin: [[x, z], …], allure: 'marche' | 'course' }. Chaque segment dure
// ⌈L × 1000 / vitesse⌉ ms ; la position est a + trunc((b − a) × écoulé / durée). Avant le départ : le point de départ.
function durees(trajet) {
  const v = VITESSES_DM_S[trajet.allure ?? 'marche'];
  if (!v) throw erreur('Allure inconnue : « marche », « course », « vol », ou un véhicule.');
  if (!Number.isSafeInteger(trajet.depart) || !pointValide(trajet.depuis) || !Array.isArray(trajet.chemin) || !trajet.chemin.length) throw erreur('Trajet illisible : depart (ms), depuis et chemin.');
  let a = trajet.depuis;
  return trajet.chemin.map((b, n) => {
    if (!pointValide(b)) throw erreur('Trajet illisible : chaque point est une paire d\'entiers.');
    const L = longueur(a, b);
    if (L === 0) throw erreur(n === 0 ? 'Un premier segment de longueur nulle est refusé.' : 'Un segment de longueur nulle est refusé.');
    const s = { a, b, duree: Math.ceil((L * 1000) / v) };
    a = b;
    return s;
  });
}
export const dureeTrajet = (trajet) => durees(trajet).reduce((s, x) => s + x.duree, 0);
export function positionA(trajet, t) {
  const segments = durees(trajet);
  let e = Math.max(t, trajet.depart) - trajet.depart;
  for (const { a, b, duree } of segments) {
    if (e < duree) return [a[0] + Math.trunc(((b[0] - a[0]) * e) / duree), a[1] + Math.trunc(((b[1] - a[1]) * e) / duree)];
    e -= duree;
  }
  const fin = segments[segments.length - 1].b;
  return [fin[0], fin[1]];
}


// ——— Le point de naissance (§ D1) : où se tient un citoyen dont on ne sait rien (au démarrage du Relais, ou s'il n'a
// jamais marché) ; le Relais et le Monde le calculent de la même façon. Une case libre de la place, entre 12 et 40 m de la
// flèche, tirée de l'identifiant du citoyen (FNV-1a puis un brassage entier) : toujours la même, et jamais dans un mur.
const brasser = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16; return h >>> 0; };
export function pointDeNaissance(carte, citoyen) {
  let h = 2166136261;
  for (const c of String(citoyen)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  for (let essai = 0; essai < 200; essai += 1) {
    h = brasser(h + essai);
    const x = ((h % 41) - 20) * 20, z = ((Math.floor(h / 41) % 41) - 20) * 20, d = x * x + z * z;
    if (d < 120 * 120 || d > 400 * 400 || !praticable(carte, x, z)) continue;
    return [x, z];
  }
  return [0, -200];
}
