// Les formes libres du Pays (SPECIFICATION-V2.md, chantier F, § 5, et plans de bâtiment, § T3) : une seule grammaire pour
// les corps des citoyens et pour les bâtiments. Un plan est une liste de pièces (des primitives : sphère, boîte, cylindre…),
// chacune posée, dimensionnée, tournée, teintée, avec une matière, un éclat, et au plus une animation.
//   · CORPS : en centimètres, 1 à 24 pièces, dans une boîte de ±150 × 0..350 × ±150 cm, animations et os compris ;
//   · BATIMENT : en décimètres, 1 à 120 pièces, dans la parcelle (±120 dm) et sous 100 m, avec une palette et une salle.
// Ce module est PUR : aucun import, aucun module de Node, aucun flottant dans les règles. Il tourne tel quel dans le Relais, le
// Monde et l'atelier. Il ne calcule pas d'empreinte : l'appelant la calcule (Node ou WebCrypto).
// Il REFUSE, il ne corrige jamais : un plan est signé, on ne change pas un seul de ses octets. Chaque refus dit quoi faire.
// Déterminisme : que des entiers ; sinus et cosinus viennent de tables entières arrondies vers le haut ; racine carrée
// entière (isqrtPlafond) ; ni trigonométrie ni puissance de Math, ni opérateur de puissance, ni date, ni comparaison
// selon la langue (§ S6 : le garde-fou de tests/determinisme.test.js).
//
// Repère : x vers la GAUCHE du corps (il regarde vers +z), y vers le haut (0 = le sol), z vers l'avant. Une pièce est
// définie par son centre (position) et sa boîte (taille). Rotation en degrés, appliquée d'abord autour de x, puis de y,
// puis de z (R = Rz · Ry · Rx), dans le repère du corps. Toutes les formes remplissent leur boîte ; un cylindre, un cône et
// une capsule ont leur axe sur la hauteur (y) de leur boîte.

const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });
const gele = (o) => { if (o && typeof o === 'object') { for (const v of Object.values(o)) gele(v); Object.freeze(o); } return o; };

// ——— L'arithmétique entière ———
export const ECHELLE = 10_000;
// sin(0°), sin(5°), …, sin(180°) : 37 valeurs × 10 000, arrondies vers le haut.
export const SINUS = Object.freeze([0, 872, 1737, 2589, 3421, 4227, 5000, 5736, 6428, 7072, 7661, 8192, 8661, 9064, 9397, 9660, 9849, 9962, 10000,
  9962, 9849, 9660, 9397, 9064, 8661, 8192, 7661, 7072, 6428, 5736, 5000, 4227, 3421, 2589, 1737, 872, 0]);
// cos(0°), cos(15°), …, cos(90°) × 10 000, arrondis vers le haut (rotation des bâtiments).
export const COS15 = Object.freeze([10000, 9660, 8661, 7072, 5000, 2589, 0]);

// La plus petite racine entière r telle que r × r ≥ n (n entier ≥ 0). Math.sqrt est exact à l'arrondi près (IEEE 754) ;
// les deux boucles rendent le résultat exact.
export function isqrtPlafond(n) {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r -= 1;
  while (r * r < n) r += 1;
  return r;
}
const divPlancher = (a, b) => { let q = Math.floor(a / b); while (q * b > a) q -= 1; while ((q + 1) * b <= a) q += 1; return q; };
const divPlafond = (a, b) => { const q = divPlancher(a, b); return q * b < a ? q + 1 : q; };
// v × k / ECHELLE, arrondi vers le haut ou vers le bas (v de signe quelconque, k ≥ 0).
const produitHaut = (v, k) => (v >= 0 ? divPlafond(v * k, ECHELLE) : -divPlancher(-v * k, ECHELLE));
const produitBas = (v, k) => (v >= 0 ? divPlancher(v * k, ECHELLE) : -divPlafond(-v * k, ECHELLE));
const m2 = (a, b) => divPlafond(a * b, ECHELLE);   // produit de deux facteurs à l'échelle, arrondi vers le haut
// |sin| et |cos| d'un multiple de 5° (0 à 355), et d'un multiple de 15°.
const sin5 = (deg) => SINUS[(deg / 5) % 36];
const cos5 = (deg) => SINUS[(deg / 5 + 18) % 36];
const cos15 = (k) => { const m = ((k % 12) + 12) % 12; return COS15[m <= 6 ? m : 12 - m]; };
const sin15 = (k) => cos15(k + 6);

// ——— Le vocabulaire ———
export const MATIERES = Object.freeze(['hologramme', 'lumiere', 'verre', 'solide']);
export const TEINTES_CORPS = Object.freeze(['principale', 'secondaire', 'claire', 'sombre']);   // les couleurs du citoyen
// La démarche d'un corps, et de combien elle le soulève (cm).
export const DEMARCHES = gele({ marche: { levee: 0 }, glisse: { levee: 0 }, flotte: { levee: 20 } });
// Le squelette commun, fixe pour tous les corps (cm) : une pièce attachée à un os suit son balancement autour de l'axe x
// passant par le pivot, jusqu'à ± angle degrés (marche, gestes). « corps » ne bouge pas avec les membres.
export const OS = gele({
  corps: null,
  tete: { pivot: [0, 165, 0], angle: 20 },
  bras_gauche: { pivot: [38, 158, 0], angle: 90 }, bras_droit: { pivot: [-38, 158, 0], angle: 90 },
  jambe_gauche: { pivot: [13, 90, 0], angle: 35 }, jambe_droite: { pivot: [-13, 90, 0], angle: 35 },
});

// ——— Les deux profils ———
export const CORPS = gele({
  genre: 'corps', unite: 'cm', version: 1,
  champs: ['version', 'demarche', 'pieces'], reserves: ['articulations'],
  formes: ['sphere', 'boite', 'cylindre', 'cone', 'capsule', 'tore', 'cristal', 'plan'],
  rondes: ['sphere', 'cylindre', 'cone', 'capsule', 'tore'],   // celles qui peuvent tourner plus vite
  points: { sphere: 3, capsule: 3, tore: 4, boite: 1, cylindre: 1, cone: 1, cristal: 1, plan: 1 },
  pieces: [1, 24], pointsMax: 32, octets: 8000,
  taille: [1, 350], position: 1000, pasRotation: 5, axesRotation: [0, 1, 2],
  eclat: [30, 150], lumieresMax: 8, grandeLumiere: { taille: 100, eclat: 100 }, lumieresSuperposees: 4,
  surfaceMax: 60_000,                                  // cm² : 6 m²
  boite: { x: 150, yMin: 0, yMax: 350, z: 150 },
  animations: {
    tourner: { frequence: 60, frequenceAnguleuse: 30, amplitude: [0, 0] },   // tours par minute
    battre: { frequence: 60, amplitude: [5, 60], pas: 5 },                    // degrés
    flotter: { frequence: 120, amplitude: [1, 30] },                          // cm, vers le haut et vers le bas
    orbiter: { frequence: 30, amplitude: [0, 0] },                            // autour de l'axe du corps
    pulser: { frequence: 60, amplitude: [1, 30] },                            // cm gagnés par la taille ; jamais l'éclat
  },
});
// D62 (règles 13) : le corps libre, version 2. « Chacun fait ce qu'il veut, tant que ça n'est pas lourd. » Sa propre palette
// (1 à 8 couleurs), 64 pièces, et ses propres ARTICULATIONS : jusqu'à 16 charnières, chacune avec son pivot, son axe, son
// angle, son rythme : des pattes, des ailes, une queue, des roues. Une pièce tient à une articulation par son numéro (à
// partir de 0), ou à « corps ». Le seul frein est le poids : pièces, coût du dessin, surface, octets (« poids », en %).
export const DEMARCHES_LIBRES = gele({ ...DEMARCHES, saute: { levee: 40 }, vole: { levee: 60 }, roule: { levee: 0 } });
export const AXES = Object.freeze(['x', 'y', 'z']);
// marche : se balance quand on avance ; repos : lentement, toujours ; aile : bat, plus vite quand on avance ; geste : quand on
// parle ; roue : tourne quand on avance (l'angle vaut 0).
export const RYTHMES = Object.freeze(['marche', 'repos', 'aile', 'geste', 'roue']);
export const REGLES_CORPS_LIBRE = 13;
export const CORPS_LIBRE = gele({
  ...CORPS, version: 2,
  champs: ['version', 'demarche', 'palette', 'articulations', 'pieces'], reserves: [],
  pieces: [1, 64], pointsMax: 110, octets: 12_000, lumieresMax: 12, surfaceMax: 200_000,   // 20 m²
  palette: [1, 8], articulations: [0, 16], angle: { pas: 5, max: 90 },
  taille: [1, 400], boite: { x: 200, yMin: -40, yMax: 450, z: 200 },   // −40 : un pied ou une roue peut mordre un peu le sol en bougeant
});
export const BATIMENT = gele({
  genre: 'batiment', unite: 'dm', version: 1,
  champs: ['version', 'palette', 'pieces', 'salle'], reserves: [],
  formes: ['boite', 'cylindre', 'cone', 'sphere', 'dome', 'prisme', 'tore'],   // tore = anneau
  sommets: { boite: 24, prisme: 18, cylindre: 100, cone: 75, dome: 175, sphere: 325, tore: 325 },
  pieces: [1, 120], sommetsMax: 12_000, octets: 12_000,
  taille: [1, 2000], position: 5000, pasRotation: 15, axesRotation: [1],
  eclat: [0, 150], lumieresMax: 24, lumiereTailleMax: 300,   // 30 m
  palette: [1, 6],
  boite: { x: 120, yMin: 0, yMax: 1000, z: 120 },           // la parcelle de 24 m, et 100 m de haut
  salle: { taille: 100, plancherMax: 20 },
  animations: {
    tourner: { frequence: 6, amplitude: [0, 0] },            // une pièce qui tourne compte une demi-emprise de ⌈(l + p) / 2⌉
    flotter: { frequence: 30, amplitude: [1, 5] },           // vers le haut seulement
    pulser: { frequence: 30, amplitude: [1, 100] },          // la luminosité, à 0,5 Hz au plus ; le Monde peut la figer
  },
});
export const PROFILS = Object.freeze({ corps: CORPS, batiment: BATIMENT });

// ——— Lire un plan, strictement ———
const estObjet = (o) => o !== null && typeof o === 'object' && !Array.isArray(o) && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null);
const entier = (v) => Number.isSafeInteger(v) && !Object.is(v, -0);
const liste = (l) => l.map((x) => `« ${x} »`).join(', ');
function champs(o, permis, requis, ou, reserves = []) {
  for (const k of Object.keys(o).sort()) {
    if (reserves.includes(k)) throw erreur(`Le champ « ${k} » ${ou} est réservé : il n'est pas encore permis (version 1). Retirez-le.`);
    if (!permis.includes(k)) throw erreur(`Champ inconnu « ${k} » ${ou}. Champs permis : ${liste(permis)}.`);
  }
  for (const k of requis) if (!(k in o)) throw erreur(`Il manque le champ « ${k} » ${ou}.`);
}
function nombre(v, nom, [min, max], unite = '') {
  if (!entier(v)) throw erreur(`${nom} : un nombre entier, sans virgule (reçu : ${JSON.stringify(v) ?? 'rien'}).`);
  if (v < min || v > max) throw erreur(`${nom} : de ${min} à ${max}${unite} (reçu : ${v}).`);
  return v;
}
function vecteur(v, nom, bornes, unite) {
  if (!Array.isArray(v) || v.length !== 3) throw erreur(`${nom} : trois nombres entiers [x, y, z]${unite ? ` en ${unite.trim()}` : ''}.`);
  v.forEach((x, i) => nombre(x, `${nom} (${'xyz'[i]})`, bornes, unite));
  return v;
}
function choix(v, permis, nom) {
  if (typeof v !== 'string' || !permis.includes(v)) throw erreur(`${nom} : ${typeof v === 'string' ? `« ${v} » n'existe pas` : 'un mot de la liste'}. Choisissez parmi ${liste(permis)}.`);
  return v;
}

// Une écriture canonique du plan (clés triées, entiers, textes de la liste) : la même que src/canonique.js sur ce
// sous-ensemble (RFC 8785). On ne l'appelle qu'après avoir vérifié la structure : il n'y reste que des entiers et des mots.
function ecrire(v) {
  if (Array.isArray(v)) return `[${v.map(ecrire).join(',')}]`;
  if (v !== null && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${ecrire(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
// Le nombre d'octets de l'écriture canonique (UTF-8).
export const octetsCanoniques = (plan) => new TextEncoder().encode(ecrire(plan)).length;

function profilDe(profil) {
  const p = typeof profil === 'string' ? PROFILS[profil] : profil;
  if (p !== CORPS && p !== CORPS_LIBRE && p !== BATIMENT) throw erreur('Profil inconnu : « corps » ou « batiment ».', 500);
  return p;
}

// Le profil d'un plan : un corps de version 2 a le sien, à partir des règles 13.
const profilDuPlan = (plan, profil, regles) => { const P = profilDe(profil); return P === CORPS && regles >= REGLES_CORPS_LIBRE && estObjet(plan) && plan.version === 2 ? CORPS_LIBRE : P; };
const estCorps = (P) => P.genre === 'corps';
function lireArticulation(a, n, P) {
  const nom = (c) => `Articulation ${n}, ${c}`, permis = ['pivot', 'axe', 'angle', 'rythme', 'phase'];
  if (!estObjet(a)) throw erreur(`L'articulation ${n} doit être un objet { pivot, axe, angle, rythme, phase }.`);
  champs(a, permis, permis, `dans l'articulation ${n}`);
  vecteur(a.pivot, nom('pivot'), [-P.position, P.position], ` ${P.unite}`);
  choix(a.axe, AXES, nom('axe')); choix(a.rythme, RYTHMES, nom('rythme'));
  nombre(a.angle, nom('angle'), [0, P.angle.max], '°'); nombre(a.phase, nom('phase'), [0, 359], '°');
  if (a.angle % P.angle.pas) throw erreur(`${nom('angle')} : un multiple de ${P.angle.pas}° (reçu : ${a.angle}°).`);
  if (a.rythme === 'roue' ? a.angle !== 0 : a.angle === 0) throw erreur(a.rythme === 'roue' ? `${nom('angle')} : une roue tourne sur elle-même, son angle vaut 0.` : `${nom('angle')} : de ${P.angle.pas} à ${P.angle.max}° (reçu : 0).`);
}
// Lit une pièce (sa structure et ses valeurs), dans un ordre fixe de champs.
function lirePiece(piece, n, P, palette, articulations = []) {
  const ou = `dans la pièce ${n}`, nom = (c) => `Pièce ${n}, ${c}`;
  if (!estObjet(piece)) throw erreur(`La pièce ${n} doit être un objet { forme, position, taille, … }.`);
  const permis = ['forme', 'position', 'taille', 'rotation', 'teinte', 'matiere', 'eclat', ...(estCorps(P) ? ['os'] : []), 'anim'];
  champs(piece, permis, permis.filter((k) => k !== 'anim'), ou);
  choix(piece.forme, P.formes, nom('forme'));
  vecteur(piece.position, nom('position'), [-P.position, P.position], ` ${P.unite}`);
  vecteur(piece.taille, nom('taille'), P.taille, ` ${P.unite}`);
  const r = piece.rotation;
  if (!Array.isArray(r) || r.length !== 3) throw erreur(`${nom('rotation')} : trois angles [x, y, z] en degrés.`);
  r.forEach((a, i) => {
    nombre(a, `${nom('rotation')} (${'xyz'[i]})`, [0, 359], '°');
    if (!P.axesRotation.includes(i) && a !== 0) throw erreur(`${nom('rotation')} : un bâtiment ne tourne qu'autour de l'axe vertical (y) ; x et z valent 0.`);
    if (a % P.pasRotation) throw erreur(`${nom('rotation')} (${'xyz'[i]}) : un multiple de ${P.pasRotation}° (reçu : ${a}°).`);
  });
  if (P === CORPS) choix(piece.teinte, TEINTES_CORPS, `${nom('teinte')} (les couleurs viennent du citoyen)`);
  else nombre(piece.teinte, `${nom('teinte')} (le numéro d'une couleur de la palette, à partir de 0)`, [0, palette.length - 1]);
  choix(piece.matiere, MATIERES, nom('matiere'));
  nombre(piece.eclat, nom('eclat'), P.eclat);
  if (P === CORPS) choix(piece.os, Object.keys(OS), nom('os'));
  else if (P === CORPS_LIBRE && piece.os !== 'corps' && !(entier(piece.os) && piece.os >= 0 && piece.os < articulations.length)) throw erreur(`${nom('os')} : « corps », ou le numéro d'une articulation, de 0 à ${articulations.length - 1} (reçu : ${JSON.stringify(piece.os)}).`);
  if ('anim' in piece) lireAnimation(piece, n, P);
}

function lireAnimation(piece, n, P) {
  const a = piece.anim, ou = `dans l'animation de la pièce ${n}`;
  if (!estObjet(a)) throw erreur(`L'animation de la pièce ${n} doit être un objet { genre, frequence, amplitude, phase }.`);
  champs(a, ['genre', 'frequence', 'amplitude', 'phase'], ['genre', 'frequence', 'amplitude', 'phase'], ou);
  const genres = Object.keys(P.animations);
  if (typeof a.genre !== 'string' || !genres.includes(a.genre)) throw erreur(`Pièce ${n}, animation : « ${a.genre} » n'est pas permise pour un ${estCorps(P) ? 'corps' : 'bâtiment'}. Choisissez parmi ${liste(genres)}.`);
  const regle = P.animations[a.genre];
  if (!entier(a.frequence) || a.frequence < 1) throw erreur(`Pièce ${n}, fréquence : un nombre entier de fois par minute, 1 ou plus (reçu : ${JSON.stringify(a.frequence)}).`);
  if (!entier(a.amplitude)) throw erreur(`Pièce ${n}, amplitude : un nombre entier, sans virgule (reçu : ${JSON.stringify(a.amplitude)}).`);
  nombre(a.phase, `Pièce ${n}, phase`, [0, 359], '°');
  let max = regle.frequence;
  if (a.genre === 'tourner' && regle.frequenceAnguleuse && !P.rondes.includes(piece.forme)) max = regle.frequenceAnguleuse;
  if (a.frequence > max) {
    if (piece.matiere === 'lumiere') throw erreur(`Animation trop rapide pour la pièce ${n} : une lumière qui clignote peut provoquer des crises. « ${a.genre} » : ${max} par minute au plus (reçu : ${a.frequence}).`);
    throw erreur(`Animation trop rapide pour la pièce ${n} : « ${a.genre} »${max !== regle.frequence ? ` (forme « ${piece.forme} »)` : ''} va à ${max} par minute au plus (reçu : ${a.frequence}).`);
  }
  const [amin, amax] = regle.amplitude;
  if (amin === 0 && amax === 0) { if (a.amplitude !== 0) throw erreur(`Pièce ${n} : pour « ${a.genre} », l'amplitude vaut 0.`); }
  else {
    const unite = a.genre === 'battre' ? '°' : a.genre === 'pulser' && P === BATIMENT ? ' points d’éclat' : ` ${P.unite}`;
    if (a.amplitude < amin || a.amplitude > amax) throw erreur(`Pièce ${n}, amplitude de « ${a.genre} » : de ${amin} à ${amax}${unite} (reçu : ${a.amplitude}).`);
    if (regle.pas && a.amplitude % regle.pas) throw erreur(`Pièce ${n}, amplitude de « ${a.genre} » : un multiple de ${regle.pas}° (reçu : ${a.amplitude}°).`);
  }
}

// ——— La géométrie, en demi-unités (pour que centres et demi-tailles soient entiers) ———
// Rend la boîte alignée d'une pièce : [[x0, x1], [y0, y1], [z0, z1]] en demi-unités.
function demiEtenduesTournees(P, [ex, ey, ez], [rx, ry, rz]) {
  if (P === BATIMENT) {
    const k = ry / 15, c = cos15(k), s = sin15(k);
    return [divPlafond(c * ex + s * ez, ECHELLE), ey, divPlafond(s * ex + c * ez, ECHELLE)];
  }
  if (!rx && !ry && !rz) return [ex, ey, ez];
  const sx = sin5(rx), cx = cos5(rx), sy = sin5(ry), cy = cos5(ry), sz = sin5(rz), cz = cos5(rz);
  const borne = (v) => Math.min(v, ECHELLE);
  // |R| majorée terme à terme, pour R = Rz · Ry · Rx.
  const R = [
    [m2(cy, cz), borne(m2(m2(sx, sy), cz) + m2(cx, sz)), borne(m2(m2(cx, sy), cz) + m2(sx, sz))],
    [m2(cy, sz), borne(m2(m2(sx, sy), sz) + m2(cx, cz)), borne(m2(m2(cx, sy), sz) + m2(sx, cz))],
    [sy, m2(sx, cy), m2(cx, cy)],
  ];
  const rayon = isqrtPlafond(ex * ex + ey * ey + ez * ez);
  return R.map(([a, b, c]) => Math.min(rayon, divPlafond(a * ex + b * ey + c * ez, ECHELLE)));
}
const boiteAutour = (c, e) => c.map((ci, i) => [ci - e[i], ci + e[i]]);

// La boîte au repos (rotation comprise, sans animation ni os) et l'enveloppe (tout ce que la pièce peut balayer).
function geometrie(piece, P, demarche, articulations = []) {
  const c = piece.position.map((v) => 2 * v);
  const repos = boiteAutour(c, demiEtenduesTournees(P, piece.taille, piece.rotation));
  const a = piece.anim;
  const pulse = estCorps(P) && a?.genre === 'pulser' ? a.amplitude : 0;
  let E = demiEtenduesTournees(P, piece.taille.map((t) => t + pulse), piece.rotation);
  let env;
  if (a?.genre === 'battre') {         // battement autour de l'axe x passant par le centre, de ± amplitude
    const s = sin5(a.amplitude), rho = isqrtPlafond(E[1] * E[1] + E[2] * E[2]);
    E = [E[0], Math.min(rho, E[1] + produitHaut(E[2], s)), Math.min(rho, E[2] + produitHaut(E[1], s))];
  }
  if (a?.genre === 'tourner') {
    const r = P === BATIMENT ? 2 * divPlafond(piece.taille[0] + piece.taille[2], 2) : isqrtPlafond(E[0] * E[0] + E[2] * E[2]);
    E = [r, E[1], r];
  }
  if (a?.genre === 'orbiter') {        // autour de l'axe vertical du corps (x = z = 0)
    const R = isqrtPlafond(c[0] * c[0] + c[2] * c[2]) + isqrtPlafond(E[0] * E[0] + E[2] * E[2]);
    env = [[-R, R], [c[1] - E[1], c[1] + E[1]], [-R, R]];
  } else env = boiteAutour(c, E);
  if (a?.genre === 'flotter') {
    if (estCorps(P)) { env[1][0] -= 2 * a.amplitude; env[1][1] += 2 * a.amplitude; } else env[1][1] += 2 * a.amplitude;
  }
  const os = P === CORPS ? OS[piece.os] : null;
  if (os) {                            // le balancement de l'os, autour de l'axe x passant par son pivot
    const py = 2 * os.pivot[1], pz = 2 * os.pivot[2];
    const [y0, y1] = [env[1][0] - py, env[1][1] - py], [z0, z1] = [env[2][0] - pz, env[2][1] - pz];
    const my = Math.max(-y0, y1), mz = Math.max(-z0, z1), rho = isqrtPlafond(my * my + mz * mz);
    const co = cos5(os.angle), si = sin5(os.angle);
    env[1] = [py + Math.max(-rho, Math.min(y0, produitBas(y0, co)) - produitHaut(mz, si)), py + Math.min(rho, Math.max(y1, produitHaut(y1, co)) + produitHaut(mz, si))];
    env[2] = [pz + Math.max(-rho, Math.min(z0, produitBas(z0, co)) - produitHaut(my, si)), pz + Math.min(rho, Math.max(z1, produitHaut(z1, co)) + produitHaut(my, si))];
  }
  // Version 2 : la charnière de la pièce, autour de l'axe choisi passant par son pivot (une roue balaie tout son cercle).
  const art = P === CORPS_LIBRE && piece.os !== 'corps' ? articulations[piece.os] : null;
  if (art) {
    const [i, j] = art.axe === 'x' ? [1, 2] : art.axe === 'y' ? [0, 2] : [0, 1], pi = 2 * art.pivot[i], pj = 2 * art.pivot[j];
    const [u0, u1] = [env[i][0] - pi, env[i][1] - pi], [v0, v1] = [env[j][0] - pj, env[j][1] - pj];
    const mu = Math.max(-u0, u1), mv = Math.max(-v0, v1), rho = isqrtPlafond(mu * mu + mv * mv), co = cos5(art.angle), si = sin5(art.angle), roue = art.rythme === 'roue';
    env[i] = roue ? [pi - rho, pi + rho] : [pi + Math.max(-rho, Math.min(u0, produitBas(u0, co)) - produitHaut(mv, si)), pi + Math.min(rho, Math.max(u1, produitHaut(u1, co)) + produitHaut(mv, si))];
    env[j] = roue ? [pj - rho, pj + rho] : [pj + Math.max(-rho, Math.min(v0, produitBas(v0, co)) - produitHaut(mu, si)), pj + Math.min(rho, Math.max(v1, produitHaut(v1, co)) + produitHaut(mu, si))];
  }
  if (estCorps(P) && DEMARCHES_LIBRES[demarche].levee) env[1][1] += 2 * DEMARCHES_LIBRES[demarche].levee;
  return { repos, env };
}
// Des intervalles ouverts se recouvrent s'ils ont plus qu'un bord en commun.
const recouvrent = (boites) => [0, 1, 2].every((i) => Math.max(...boites.map((b) => b[i][0])) < Math.min(...boites.map((b) => b[i][1])));
// Les sous-ensembles de k éléments d'une liste (au plus C(24, 5) : la liste est petite).
function* combinaisons(l, k, debut = 0, pris = []) {
  if (pris.length === k) { yield pris; return; }
  for (let i = debut; i <= l.length - (k - pris.length); i += 1) yield* combinaisons(l, k, i + 1, [...pris, l[i]]);
}
// Une demi-unité vers l'unité, arrondie vers l'extérieur.
const versUnite = ([lo, hi]) => [Math.floor(lo / 2), Math.ceil(hi / 2)];
const COTES = [['x', 1, 'la gauche'], ['x', 0, 'la droite'], ['y', 1, 'le haut'], ['y', 0, 'le bas'], ['z', 1, 'l’avant'], ['z', 0, 'l’arrière']];

function verifierDansLaBoite(n, g, P) {
  const qui = typeof n === 'number' ? `La pièce ${n}` : n;
  const B = P.boite, lim = { x: [-B.x, B.x], y: [B.yMin, B.yMax], z: [-B.z, B.z] };
  const contenant = estCorps(P) ? 'sa boîte' : 'sa parcelle';
  for (const [axe, haut, cote] of COTES) {
    const i = 'xyz'.indexOf(axe), limite = lim[axe][haut];
    const [lo, hi] = versUnite(g.env[i]), v = haut ? hi : lo, depasse = haut ? v - limite : limite - v;
    if (depasse > 0) {
      const auRepos = versUnite(g.repos[i])[haut], enBougeant = haut ? auRepos <= limite : auRepos >= limite;
      throw erreur(`${qui} sort de ${contenant} de ${depasse} ${P.unite} par ${cote}${enBougeant ? ' en bougeant (animation, os ou démarche)' : ''} (${axe} = ${v} ; ${limite} au ${haut ? 'plus' : 'moins'}).`);
    }
  }
}
const metresCarres = (cm2) => { const c = divPlafond(cm2, 100); return `${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')} m²`; };

// ——— Valider un plan ———
// validerFormes(plan, profil, regles) : profil = CORPS, BATIMENT, 'corps' ou 'batiment' ; regles = la version des règles
// du Pays en vigueur (entier ≥ 1 ; les limites d'aujourd'hui valent pour toutes, une version future gardera les anciennes).
// Lève erreur(message, 400) au premier refus, dans un ordre fixe. Sinon, rend un résumé :
//   { genre, pieces, points, sommets, lumieres, surface, octets, boite, repos }
// où boite (l'enveloppe, mouvements compris) et repos sont [xmin, ymin, zmin, xmax, ymax, zmax] dans l'unité du profil.
export function validerFormes(plan, profil, regles = 1) {
  const P = profilDuPlan(plan, profil, regles);
  if (!Number.isSafeInteger(regles) || regles < 1) throw erreur('Version des règles non valide.', 500);
  const quoi = estCorps(P) ? 'du corps' : 'du bâtiment';
  if (!estObjet(plan)) throw erreur(`Le plan ${quoi} doit être un objet { version, ${estCorps(P) ? 'demarche' : 'palette'}, pieces }.`);
  champs(plan, P.champs, P.champs.filter((k) => k !== 'salle'), `dans le plan ${quoi}`, P.reserves);
  if (plan.version !== P.version) throw erreur(`Version du plan : ${P.version} (reçu : ${JSON.stringify(plan.version)}).`);
  let palette = [];
  if (estCorps(P)) choix(plan.demarche, Object.keys(P === CORPS ? DEMARCHES : DEMARCHES_LIBRES), 'Démarche');
  if (P !== CORPS) {
    palette = plan.palette;
    if (!Array.isArray(palette) || palette.length < P.palette[0] || palette.length > P.palette[1]) throw erreur(`Palette : de ${P.palette[0]} à ${P.palette[1]} couleurs, écrites comme « #6fd3ff ».`);
    palette.forEach((c, i) => { if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/.test(c)) throw erreur(`Palette, couleur ${i} : écrivez-la comme « #6fd3ff » (six chiffres hexadécimaux en minuscules).`); });
    if (new Set(palette).size !== palette.length) throw erreur('Palette : une même couleur est écrite deux fois. Retirez le doublon.');
  }
  const articulations = P === CORPS_LIBRE ? plan.articulations : [];
  if (P === CORPS_LIBRE) {
    if (!Array.isArray(articulations) || articulations.length > P.articulations[1]) throw erreur(`Articulations : une liste de ${P.articulations[1]} au plus (vide si rien ne bouge).`);
    articulations.forEach((a, i) => lireArticulation(a, i, P));
  }
  const pieces = plan.pieces;
  if (!Array.isArray(pieces)) throw erreur('« pieces » : une liste de pièces.');
  if (pieces.length < P.pieces[0] || pieces.length > P.pieces[1]) throw erreur(`${pieces.length > P.pieces[1] ? 'Trop de pièces' : 'Pas assez de pièces'} : de ${P.pieces[0]} à ${P.pieces[1]} (reçu : ${pieces.length}).`);
  pieces.forEach((p, i) => lirePiece(p, i + 1, P, palette, articulations));
  let salle = null;
  if (P === BATIMENT && 'salle' in plan) {
    salle = plan.salle;
    if (!estObjet(salle)) throw erreur('La salle doit être un objet { position, taille }.');
    champs(salle, ['position', 'taille'], ['position', 'taille'], 'dans la salle');
    vecteur(salle.position, 'Salle, position', [-P.position, P.position], ' dm');
    vecteur(salle.taille, `Salle, taille (au moins ${P.salle.taille} dm de côté)`, [P.salle.taille, P.taille[1]], ' dm');
  }

  // La taille du plan, en octets canoniques.
  const octets = octetsCanoniques(plan);
  if (octets > P.octets) throw erreur(`Plan trop lourd : ${octets} octets (${P.octets} au plus). Retirez des pièces ou des animations.`);
  // Pas deux pièces identiques.
  const vues = new Map();
  pieces.forEach((p, i) => {
    const e = ecrire(p);
    if (vues.has(e)) throw erreur(`Les pièces ${vues.get(e)} et ${i + 1} sont identiques : retirez l'une des deux.`);
    vues.set(e, i + 1);
  });

  // Les comptes.
  const lumieres = pieces.filter((p) => p.matiere === 'lumiere');
  let points = 0, sommets = 0;
  if (estCorps(P)) {
    points = pieces.reduce((s, p) => s + P.points[p.forme], 0);
    if (points > P.pointsMax) throw erreur(`Corps trop coûteux à dessiner : ${points} points (${P.pointsMax} au plus ; sphère et capsule = 3, tore = 4, les autres = 1). Remplacez des sphères par des boîtes, ou retirez des pièces.`);
  } else {
    sommets = pieces.reduce((s, p) => s + P.sommets[p.forme], 0);
    if (sommets > P.sommetsMax) throw erreur(`Bâtiment trop lourd à dessiner : ${sommets} sommets (${P.sommetsMax} au plus ; boîte = 24, prisme = 18, cylindre = 100, cône = 75, dôme = 175, sphère et anneau = 325).`);
  }
  if (lumieres.length > P.lumieresMax) throw erreur(`Trop de pièces en lumière : ${lumieres.length} (${P.lumieresMax} au plus). Passez-en en verre ou en hologramme.`);
  pieces.forEach((p, i) => {
    if (p.matiere !== 'lumiere') return;
    const plusGrande = Math.max(...p.taille);
    if (estCorps(P) && plusGrande > P.grandeLumiere.taille && p.eclat > P.grandeLumiere.eclat) throw erreur(`La pièce ${i + 1} est une lumière de plus de ${P.grandeLumiere.taille} cm : son éclat est de ${P.grandeLumiere.eclat} au plus (reçu : ${p.eclat}).`);
    if (P === BATIMENT && plusGrande > P.lumiereTailleMax) throw erreur(`La pièce ${i + 1} est une lumière de ${plusGrande} dm : ${P.lumiereTailleMax} dm (30 m) au plus.`);
  });

  // La géométrie : chaque pièce reste dans sa boîte, mouvements compris.
  const geos = pieces.map((p, i) => { const g = geometrie(p, P, plan.demarche, articulations); verifierDansLaBoite(i + 1, g, P); return g; });

  // La surface d'un corps : les deux plus grandes faces de la boîte de chaque pièce (taille gagnée par « pulser » comprise).
  let surface = 0;
  if (estCorps(P)) {
    for (const p of pieces) {
      const pulse = p.anim?.genre === 'pulser' ? p.anim.amplitude : 0;
      const [a, b, c] = p.taille.map((t) => t + pulse).sort((u, v) => v - u);
      surface += a * b + a * c;
    }
    if (surface > P.surfaceMax) throw erreur(`Corps trop grand : ${metresCarres(surface)} de surface (${P.surfaceMax / 10_000} m² au plus, en comptant les deux plus grandes faces de chaque pièce). Réduisez ou retirez des pièces.`);
    // Pas plus de 4 lumières l'une sur l'autre (boîtes au repos, intervalles ouverts).
    const indices = pieces.map((p, i) => i).filter((i) => pieces[i].matiere === 'lumiere');
    for (const groupe of combinaisons(indices, P.lumieresSuperposees + 1)) {
      if (recouvrent(groupe.map((i) => geos[i].repos))) throw erreur(`Trop de lumières superposées : les pièces ${groupe.map((i) => i + 1).join(', ')} se recouvrent (${P.lumieresSuperposees} au plus au même endroit). Écartez-les ou passez-en en verre.`);
    }
  }

  // La salle d'un bâtiment : assez grande, plancher bas, dans la parcelle, et aucune pièce opaque ne la traverse.
  if (salle) {
    const c = salle.position.map((v) => 2 * v), boite = boiteAutour(c, salle.taille);
    const plancher = boite[1][0];
    if (plancher < 0 || plancher > 2 * P.salle.plancherMax) throw erreur(`Le plancher de la salle est à ${plancher / 2} dm : de 0 à ${P.salle.plancherMax} dm du sol.`);
    verifierDansLaBoite('La salle', { repos: boite, env: boite }, P);
    pieces.forEach((p, i) => {
      if (p.matiere === 'solide' && recouvrent([geos[i].env, boite])) throw erreur(`La pièce ${i + 1} est opaque et traverse la salle : déplacez-la, ou faites-la en verre.`);
    });
  }

  const reunir = (cle) => {
    const b = [0, 1, 2].map((i) => [Math.min(...geos.map((g) => g[cle][i][0])), Math.max(...geos.map((g) => g[cle][i][1]))]).map(versUnite);
    return [b[0][0], b[1][0], b[2][0], b[0][1], b[1][1], b[2][1]];
  };
  return { genre: P.genre, pieces: pieces.length, points, sommets, lumieres: lumieres.length, surface, octets,
    ...(P === CORPS_LIBRE ? { poids: Math.max(...[[pieces.length, P.pieces[1]], [points, P.pointsMax], [surface, P.surfaceMax], [octets, P.octets]].map(([v, m]) => divPlafond(v * 100, m))) } : {}), boite: reunir('env'), repos: reunir('repos') };
}
// La boîte au repos de chaque pièce d'un plan valide (rotation comprise) : [[x0, x1], [y0, y1], [z0, z1]] dans l'unité du
// profil. Sert aux aperçus (src/apercu-png.js) ; ne décide rien.
export function boitesDesPieces(plan, profil, regles = 1) {
  const P = profilDuPlan(plan, profil, regles);
  validerFormes(plan, profil, regles);
  return plan.pieces.map((p) => { const g = geometrie(p, P, plan.demarche, plan.articulations); return [0, 1, 2].map((i) => versUnite(g.repos[i])); });
}
// La même chose, sans lever : true ou false (le Monde s'en sert pour retomber sur le corps par défaut).
export function formesValides(plan, profil, regles = 1) {
  try { validerFormes(plan, profil, regles); return true; } catch { return false; }
}

// ——— Les plans intégrés : silhouette, orbe, cristal ———
// Tout le monde passe par le même dessin. Les couleurs viennent du citoyen (teinte « principale »), et le Monde peut
// remplacer la matière par celle qu'il a choisie (src/pays.js : modifierCorps).
const P_ = (forme, position, taille, os, autre = {}) => ({ forme, position, taille, rotation: [0, 0, 0], teinte: 'principale', matiere: 'hologramme', eclat: 100, os, ...autre });
export const PLANS_INTEGRES = gele({
  // Un corps de 2 m : bassin, torse, cou, tête ; jambes pendues à la hanche (90 cm), bras pendus à l'épaule (158 cm).
  silhouette: {
    version: 1, demarche: 'marche', pieces: [
      P_('boite', [0, 95, 0], [50, 16, 28], 'corps'),
      P_('boite', [0, 132, 0], [56, 58, 30], 'corps'),
      P_('boite', [0, 168, 0], [14, 12, 14], 'tete'),
      P_('sphere', [0, 188, 0], [38, 38, 38], 'tete'),
      P_('boite', [13, 48, 0], [20, 84, 22], 'jambe_gauche'),
      P_('boite', [13, 8, 4], [22, 8, 30], 'jambe_gauche'),
      P_('boite', [-13, 48, 0], [20, 84, 22], 'jambe_droite'),
      P_('boite', [-13, 8, 4], [22, 8, 30], 'jambe_droite'),
      P_('boite', [38, 124, 0], [15, 68, 16], 'bras_gauche'),
      P_('sphere', [38, 86, 0], [18, 18, 18], 'bras_gauche'),
      P_('boite', [-38, 124, 0], [15, 68, 16], 'bras_droit'),
      P_('sphere', [-38, 86, 0], [18, 18, 18], 'bras_droit'),
    ],
  },
  // Une sphère de lumière qui flotte à hauteur de visage.
  orbe: {
    version: 1, demarche: 'flotte', pieces: [
      P_('sphere', [0, 155, 0], [110, 110, 110], 'corps', { matiere: 'lumiere', anim: { genre: 'flotter', frequence: 13, amplitude: 18, phase: 0 } }),
    ],
  },
  // Un cristal à huit faces, debout, qui tourne lentement sur lui-même.
  cristal: {
    version: 1, demarche: 'glisse', pieces: [
      P_('cristal', [0, 170, 0], [110, 210, 110], 'corps', { anim: { genre: 'tourner', frequence: 7, amplitude: 0, phase: 0 } }),
    ],
  },
});

// ——— Les descriptions, générées sans aucun texte libre ———
const NOMS_FORMES = {
  sphere: ['sphère', 'sphères'], boite: ['boîte', 'boîtes'], cylindre: ['cylindre', 'cylindres'], cone: ['cône', 'cônes'],
  capsule: ['capsule', 'capsules'], tore: ['tore', 'tores'], cristal: ['cristal', 'cristaux'], plan: ['plan', 'plans'],
  dome: ['dôme', 'dômes'], prisme: ['prisme', 'prismes'],
};
const NOMS_MATIERES = { hologramme: 'hologramme', lumiere: 'lumière', verre: 'verre', solide: 'solide' };
const VERBES_ANIM = { tourner: 'tourne', battre: 'bat', flotter: 'flotte', orbiter: 'orbite', pulser: 'pulse' };
const VERBES_DEMARCHE = { marche: 'marche', glisse: 'glisse', flotte: 'flotte', saute: 'saute', vole: 'vole', roule: 'roule' };
const compter = (valeurs, ordre) => ordre.map((k) => [k, valeurs.filter((v) => v === k).length]).filter(([, n]) => n);
const pluriel = (n, [un, plusieurs]) => `${n} ${n > 1 ? plusieurs : un}`;
const metres = (dm) => `${Math.floor(dm / 10)}${dm % 10 ? `,${dm % 10}` : ''} m`;

// Décrit un plan valide en une phrase ou deux, toujours la même pour le même plan (planCorps, outils, Administration).
export function decrireFormes(plan, profil, regles = 1) {
  const P = profilDuPlan(plan, profil, regles), r = validerFormes(plan, profil, regles);
  const formes = compter(plan.pieces.map((p) => p.forme), P.formes).map(([f, n]) => pluriel(n, P === BATIMENT && f === 'tore' ? ['anneau', 'anneaux'] : NOMS_FORMES[f])).join(', ');
  const matieres = compter(plan.pieces.map((p) => p.matiere), MATIERES).map(([m, n]) => `${NOMS_MATIERES[m]} (${n})`).join(', ');
  const anims = compter(plan.pieces.map((p) => p.anim?.genre).filter(Boolean), Object.keys(P.animations)).map(([g, n]) => `${VERBES_ANIM[g]} (${n})`).join(', ');
  const [x0, y0, z0, x1, y1, z1] = r.repos, [X0, Y0, Z0, X1, Y1, Z1] = r.boite;
  const morceaux = [];
  if (estCorps(P)) {
    if (P === CORPS_LIBRE) morceaux.push(`${plan.articulations.length ? pluriel(plan.articulations.length, ['articulation', 'articulations']) : 'Aucune articulation'}, ${pluriel(plan.palette.length, ['couleur', 'couleurs'])} : ${plan.palette.join(', ')}.`);
    morceaux.push(`Corps de ${pluriel(r.pieces, ['pièce', 'pièces'])}, qui ${VERBES_DEMARCHE[plan.demarche]} : ${formes}.`);
    morceaux.push(`Matières : ${matieres}.`);
    morceaux.push(anims ? `Mouvements : ${anims}.` : 'Aucune pièce animée.');
    morceaux.push(r.lumieres ? `${pluriel(r.lumieres, ['pièce', 'pièces'])} en lumière.` : 'Aucune pièce en lumière.');
    morceaux.push(`Au repos : ${y1} cm de haut, ${x1 - x0} cm de large, ${z1 - z0} cm de profondeur ; en mouvement, il tient dans ${X1 - X0} × ${Y1 - Y0} × ${Z1 - Z0} cm.`);
  } else {
    morceaux.push(`Bâtiment de ${pluriel(r.pieces, ['pièce', 'pièces'])} : ${formes}.`);
    morceaux.push(`Matières : ${matieres}. Palette de ${pluriel(plan.palette.length, ['couleur', 'couleurs'])} : ${plan.palette.join(', ')}.`);
    morceaux.push(anims ? `Mouvements : ${anims}.` : 'Aucune pièce animée.');
    morceaux.push(`Hauteur ${metres(Y1)}, emprise ${metres(X1 - X0)} × ${metres(Z1 - Z0)}${y0 > 0 ? `, à ${metres(y0)} du sol` : ''}.`);
    if (plan.salle) { const [l, h, p] = plan.salle.taille; morceaux.push(`Avec une salle de ${metres(l)} × ${metres(p)}, haute de ${metres(h)}.`); }
  }
  return morceaux.join(' ');
}
