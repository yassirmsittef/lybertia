// Les travaux publics (D60, règles 13) : les citoyens transforment eux-mêmes leur pays, hors des parcelles.
//   · Un vote « travaux » (quorum de la terre, majorité simple, sans la garde) décide d'un ouvrage : une route, un pont, un
//     parc, une forêt, une place, un éclairage, un monument ; ou d'en retirer un.
//   · Un ouvrage voté est un CHANTIER : il se bâtit à la main. Chaque installation y donne une journée par jour au plus
//     (aiderTravaux) ; quand le compte y est, l'ouvrage est fini. Aucune pièce ne circule : personne n'est payé, rien ne
//     s'achète. Un chantier que personne ne finit en 180 jours est abandonné.
//   · L'ouvrage est à tous : ni titulaire, ni loyer. Il ne touche ni le Centre, ni un quartier ouvert, ni une cité ; si un
//     quartier s'ouvre plus tard à sa place, il s'efface devant les parcelles.
//   · Un pont fini se traverse vraiment, un monument fini s'évite vraiment (la marche : src/monde/relief.js, natureAvec).
// Module de règles : ni hasard, ni heure de la machine, ni flottants transcendants, ni localeCompare.
import { REGLES_AUDIT5, jourUtc } from './socle.js';
import { BORNE_DM, QUARTIER_DM, RAYON_CENTRE_DM, distanceEauCm, isqrt } from './monde/carte.js';
import { altitudeCm, citeEn, eauSauvage, emprisePont, pontEn, terreFermeDm } from './monde/relief.js';

const JOUR = 86_400_000;
export const LIMITES_TRAVAUX = Object.freeze({ chantiersOuverts: 20, ouvragesMax: 600, abandonJours: 180, journeesMax: 60 });
// Chaque genre : sa taille (m), et les journées de travail qu'il demande. « ligne » : d'un point à un autre (longueur en m).
const G = (o) => Object.freeze(o);
export const GENRES_TRAVAUX = Object.freeze({
  route: G({ ligne: [40, 3000], journees: (m) => 2 + Math.floor(m / 150) }),
  eclairage: G({ ligne: [20, 1000], journees: (m) => 1 + Math.floor(m / 200) }),
  pont: G({ taille: [12, 12], journees: () => 12 }),
  parc: G({ taille: [10, 80], journees: (m) => 2 + Math.floor(m / 10) }),
  foret: G({ taille: [20, 300], journees: (m) => 2 + Math.floor(m / 20) }),
  place: G({ taille: [8, 50], journees: (m) => 2 + Math.floor(m / 8) }),
  monument: G({ taille: [5, 120], journees: (m) => 4 + Math.floor(m / 5) }),
});
export const TEXTE_TRAVAUX = 'Les travaux se votent, puis se bâtissent à la main : une journée par installation et par jour. L’ouvrage est à tous.';

export function etendreTravaux({ db, un, tous, faire, erreur, horloge, regles, resoudre = (t) => t, pays }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS travaux (id INTEGER PRIMARY KEY, proposition INTEGER NOT NULL, genre TEXT NOT NULL, x INTEGER NOT NULL, z INTEGER NOT NULL, x2 INTEGER, z2 INTEGER,
      taille INTEGER, nom TEXT NOT NULL, besoin INTEGER NOT NULL, fait INTEGER NOT NULL, etat TEXT NOT NULL, le INTEGER NOT NULL, maj INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS journees_travaux (travaux INTEGER NOT NULL, installation TEXT NOT NULL, jour TEXT NOT NULL, citoyen TEXT NOT NULL, PRIMARY KEY (travaux, installation, jour));
  `);
  const actif = () => regles() >= REGLES_AUDIT5;
  const exiger = () => { if (!actif()) throw erreur('Action inconnue.', 404); };
  const ouvrage = (id) => { const t = un('SELECT * FROM travaux WHERE id = ?', Number(id)); if (!t) throw erreur('Cet ouvrage n’existe pas.', 404); return t; };
  const vivants = () => tous("SELECT * FROM travaux WHERE etat IN ('chantier', 'fini') ORDER BY id");
  const quartiers = () => tous("SELECT qx, qz FROM quartiers WHERE etat = 'ouvert' ORDER BY id");
  const dansQuartier = (x, z, marge, q) => x > q.qx * QUARTIER_DM - marge && x < (q.qx + 1) * QUARTIER_DM + marge && z > q.qz * QUARTIER_DM - marge && z < (q.qz + 1) * QUARTIER_DM + marge;

  // Pourquoi un ouvrage ne peut pas se poser là (une phrase), ou null. marge : son rayon, en dm.
  function raisonLieu(x, z, marge, { eau = false } = {}) {
    if (terreFermeDm(x, z) < marge + 100) return 'Cet endroit est dans la mer, ou trop près d’elle.';
    if (x * x + z * z < (RAYON_CENTRE_DM + marge) * (RAYON_CENTRE_DM + marge)) return 'Le Centre ne change pas par des travaux : choisissez un point à plus de 178 m de la flèche du Relais.';
    const q = quartiers().find((r) => dansQuartier(x, z, marge, r));
    if (q) return `Le quartier (${q.qx}, ${q.qz}) est ouvert : on y bâtit sur sa parcelle, pas par des travaux publics.`;
    if (citeEn(x, z, marge)) return 'Une cité se trouve déjà là.';
    if (!eau && ((distanceEauCm(x * 10, z * 10) < marge * 10 && !pontEn(x, z)) || eauSauvage(x, z, marge))) return 'Cet endroit est dans l’eau, ou trop près d’elle.';
    return null;
  }
  const point = (v, nom) => { const m = Number(v); if (!Number.isInteger(m) || Math.abs(m) * 10 > BORNE_DM) throw erreur(`Travaux : ${nom} en mètres entiers, entre −4800 et 4800 (la flèche du Relais est en 0, 0).`); return m * 10; };
  function verifier(d) {
    const g = GENRES_TRAVAUX[d.genre];
    if (g.ligne) {
      const L = isqrt((d.x2 - d.x) * (d.x2 - d.x) + (d.z2 - d.z) * (d.z2 - d.z)), n = Math.max(1, Math.ceil(L / 100));
      if (L < g.ligne[0] * 10 || L > g.ligne[1] * 10) throw erreur(`Travaux : de ${g.ligne[0]} à ${g.ligne[1]} m de long.`);
      for (let k = 0; k <= n; k += 1) {
        const x = d.x + Math.trunc(((d.x2 - d.x) * k) / n), z = d.z + Math.trunc(((d.z2 - d.z) * k) / n), r = raisonLieu(x, z, 45);
        if (r) throw erreur(`Travaux : au point ${Math.round(x / 10)}, ${Math.round(z / 10)}, c’est impossible. ${r}`, 409);
      }
      return Math.floor(L / 10);
    }
    if (d.genre === 'pont') {
      const r = raisonLieu(d.x, d.z, 60, { eau: true });
      if (r) throw erreur(`Travaux : ${r}`, 409);
      if (!emprisePont(d.x, d.z)) throw erreur('Travaux : un pont se pose sur le fleuve, à 60 m au plus de son milieu, loin du confluent et d’un autre pont.', 409);
      return g.taille[0];
    }
    const marge = d.genre === 'monument' ? 60 : d.taille * 10, r = raisonLieu(d.x, d.z, marge);
    if (r) throw erreur(`Travaux : ${r}`, 409);
    for (const t of vivants()) {
      if (t.genre === 'foret' || d.genre === 'foret' || GENRES_TRAVAUX[t.genre].ligne || t.genre === 'pont') continue;
      const m = marge + (t.genre === 'monument' ? 60 : t.taille * 10);
      if ((t.x - d.x) * (t.x - d.x) + (t.z - d.z) * (t.z - d.z) < m * m) throw erreur(`Travaux : l’ouvrage n° ${t.id} se trouve déjà là.`, 409);
    }
    return d.taille;
  }
  // Les données d'une proposition « travaux » : { genre, x, z, taille, nom }, { genre, x, z, x2, z2, nom } ou { retirer: id }.
  function donnees(d = {}) {
    if (!actif()) throw erreur('Les travaux publics viennent avec les règles 13.', 409);
    if (d.retirer != null) {
      const t = ouvrage(d.retirer);
      if (t.etat !== 'fini' && t.etat !== 'chantier') throw erreur('Cet ouvrage n’est plus là.', 409);
      return { retirer: t.id };
    }
    const genre = String(d.genre ?? '');
    if (!Object.hasOwn(GENRES_TRAVAUX, genre)) throw erreur(`Travaux : genre parmi ${Object.keys(GENRES_TRAVAUX).join(', ')}.`);
    const g = GENRES_TRAVAUX[genre], nom = pays.texte(d.nom, 60, 'Nom de l’ouvrage');
    pays.citable(nom, 'Nom de l’ouvrage');
    const r = { genre, nom, x: point(d.x, 'x'), z: point(d.z, 'z') };
    if (g.ligne) { r.x2 = point(d.x2, 'x2'); r.z2 = point(d.z2, 'z2'); } else {
      r.taille = genre === 'pont' ? g.taille[0] : Number(d.taille);
      if (!Number.isInteger(r.taille) || r.taille < g.taille[0] || r.taille > g.taille[1]) throw erreur(`Travaux : taille de ${g.taille[0]} à ${g.taille[1]} m pour ce genre d’ouvrage.`);
    }
    r.journees = Math.min(LIMITES_TRAVAUX.journeesMax, g.journees(verifier(r)));
    return r;
  }
  function appliquer(p, d) {
    if (d.retirer != null) {
      const t = ouvrage(d.retirer);
      if (t.etat !== 'fini' && t.etat !== 'chantier') throw erreur('Cet ouvrage n’est plus là.', 409);
      faire("UPDATE travaux SET etat = 'retire', maj = ? WHERE id = ?", horloge(), t.id);
      pays.archiver('travaux', `L’ouvrage « ${t.nom} » est retiré par le vote (proposition ${p.id}).`, t.id);
      return;
    }
    verifier(d);   // le terrain a pu changer pendant le vote
    if (un("SELECT COUNT(*) AS n FROM travaux WHERE etat = 'chantier'").n >= LIMITES_TRAVAUX.chantiersOuverts) throw erreur(`${LIMITES_TRAVAUX.chantiersOuverts} chantiers publics à la fois au plus : finissez-en un d’abord.`, 409);
    if (vivants().length >= LIMITES_TRAVAUX.ouvragesMax) throw erreur(`Le Pays a ${LIMITES_TRAVAUX.ouvragesMax} ouvrages publics : retirez-en un d’abord.`, 409);
    const id = Number(faire("INSERT INTO travaux (proposition, genre, x, z, x2, z2, taille, nom, besoin, fait, etat, le, maj) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'chantier', ?, ?)",
      p.id, d.genre, d.x, d.z, d.x2 ?? null, d.z2 ?? null, d.taille ?? null, d.nom, d.journees, horloge(), horloge()).lastInsertRowid);
    pays.archiver('travaux', `Le chantier « ${d.nom} » s’ouvre (proposition ${p.id}) : il demande ${d.journees} journées de travail.`, id);
  }
  // L'ouverture d'un quartier efface les ouvrages qui s'y trouvent (les ponts restent : ils sont sur l'eau).
  function quartierOuvert(qx, qz) {
    if (!actif()) return;
    for (const t of vivants()) {
      if (t.genre === 'pont') continue;
      const n = t.x2 == null ? 0 : Math.ceil(isqrt((t.x2 - t.x) * (t.x2 - t.x) + (t.z2 - t.z) * (t.z2 - t.z)) / 100);
      let touche = false;
      for (let k = 0; k <= n && !touche; k += 1) touche = dansQuartier(n ? t.x + Math.trunc(((t.x2 - t.x) * k) / n) : t.x, n ? t.z + Math.trunc(((t.z2 - t.z) * k) / n) : t.z, n ? 45 : t.genre === 'monument' ? 60 : t.taille * 10, { qx, qz });
      if (!touche) continue;
      faire("UPDATE travaux SET etat = 'remplace', maj = ? WHERE id = ?", horloge(), t.id);
      pays.archiver('travaux', `L’ouvrage « ${t.nom} » laisse sa place au quartier (${qx}, ${qz}).`, t.id);
    }
  }
  const publique = (t) => ({ id: t.id, proposition: t.proposition, genre: t.genre, nom: resoudre(t.nom), x: t.x, z: t.z, ...(t.x2 != null ? { x2: t.x2, z2: t.z2 } : {}), ...(t.taille != null ? { taille: t.taille } : {}),
    journees: { faites: t.fait, demandees: t.besoin }, etat: t.etat, depuis: t.le, altitude: Math.round(altitudeCm(t.x, t.z) / 100) + 0 });
  const lire = () => ({ travaux: vivants().map(publique), limites: LIMITES_TRAVAUX, regle: TEXTE_TRAVAUX });
  const actions = {
    travaux() { exiger(); return { ...lire(), genres: Object.fromEntries(Object.entries(GENRES_TRAVAUX).map(([k, g]) => [k, g.ligne ? { longueur: g.ligne } : { taille: g.taille }])) }; },
    aiderTravaux(inst, { citoyen, travaux }) {
      exiger();
      const c = pays.moi(inst, citoyen), t = ouvrage(travaux), jour = jourUtc(horloge());
      if (t.etat !== 'chantier') throw erreur('Ce chantier est déjà fini, ou n’est plus là.', 409);
      if (un('SELECT 1 AS x FROM journees_travaux WHERE travaux = ? AND installation = ? AND jour = ?', t.id, inst, jour)) throw erreur('Vous avez déjà donné votre journée à ce chantier aujourd’hui (UTC) : revenez demain.', 409);
      faire('INSERT INTO journees_travaux (travaux, installation, jour, citoyen) VALUES (?, ?, ?, ?)', t.id, inst, jour, c.id);
      const fait = t.fait + 1, fini = fait >= t.besoin;
      faire('UPDATE travaux SET fait = ?, etat = ?, maj = ? WHERE id = ?', fait, fini ? 'fini' : 'chantier', horloge(), t.id);
      if (fini) pays.archiver('travaux', `« ${t.nom} » est fini : ${t.besoin} journées données par ${un('SELECT COUNT(DISTINCT installation) AS n FROM journees_travaux WHERE travaux = ?', t.id).n} installations. Il est à tous.`, t.id);
      return { ouvrage: publique(ouvrage(t.id)), fini };
    },
  };
  function entretien(element) {
    for (const t of tous("SELECT * FROM travaux WHERE etat = 'chantier' AND le < ? ORDER BY id", horloge() - LIMITES_TRAVAUX.abandonJours * JOUR)) {
      element(`« travaux ${t.id} »`, () => {
        faire("UPDATE travaux SET etat = 'abandonne', maj = ? WHERE id = ?", horloge(), t.id);
        pays.archiver('travaux', `Le chantier « ${t.nom} » est abandonné : il n’a pas été fini en ${LIMITES_TRAVAUX.abandonJours} jours.`, t.id);
      });
    }
  }
  // Pour la marche : les ouvrages finis qui changent où l'on passe.
  const pourCarte = () => (actif() ? tous("SELECT id, genre, x, z, taille, nom FROM travaux WHERE etat = 'fini' AND genre IN ('pont', 'monument') ORDER BY id") : []);
  return { actif, donnees, appliquer, quartierOuvert, lire, actions, entretien, pourCarte };
}
