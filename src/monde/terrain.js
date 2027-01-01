// Le terrain du Pays (§ T1 et § T2 de SPECIFICATION-V2.md) : les quartiers, les parcelles, les emplacements du Centre et
// les règles de position, en entiers.
//   · Module PUR (aucun import de node:), partagé par le Relais, le guichet et le Monde.
//   · Géographie : parcelle de 24 m, avenue tous les 96 m, quartier de 8 × 8 parcelles (192 m), Centre de ±192 m (les
//     quartiers −1 et 0 sur chaque axe, sans parcelles). Bornes : |q| ≤ 24 et 256 quartiers au plus.
//   · Une parcelle est désignée par ses coordonnées globales (gx, gz), en pas de 24 m : elle couvre
//     [gx × 240, (gx + 1) × 240[ × [gz × 240, (gz + 1) × 240[ en dm. Son identifiant (et la confirmation des gestes
//     irréversibles) est le texte « gx:gz ».
//   · Les genres : t (terre constructible), q (quai, à moins de 6 m de l'eau), e (eau : ni bâtie, ni praticable).
//   · Les règles d'état (vœux, loyers, priorité quotidienne, votes) viendront avec la terre (étape 9) ; ici, seulement ce
//     qui se calcule à partir de la position.
import {
  AVENUE_DM, CENTRE_DM, PARCELLE_DM, Q_MAX, QUARTIER_DM, QUARTIER_PARCELLES, QUARTIERS_MAX, TERRAINS_CENTRE,
  VERSION_CARTE, estCentre, genreParcelle, masqueQuartier, parcelleDe, quartierDe, rectangleTerrain,
} from './carte.js';

export {
  AVENUE_DM, CENTRE_DM, PARCELLE_DM, Q_MAX, QUARTIER_DM, QUARTIER_PARCELLES, QUARTIERS_MAX, TERRAINS_CENTRE,
  estCentre, genreParcelle, masqueQuartier, parcelleDe, quartierDe, rectangleTerrain,
};

export const RUE_DM = 30;                // une rue de 6 m entre deux parcelles : 3 m pris sur chacune
export const DEMI_AVENUE_DM = 60;        // une avenue de 12 m : 6 m pris sur chaque parcelle qui la borde
export const PARCELLES_T_MIN = 24;       // un quartier s'ouvre s'il compte au moins 24 parcelles t
export const EMPRISE_MIN_POURCENT = 40;  // bâtir : au moins 40 % de l'enveloppe…
export const HAUTEUR_MIN_DM = 60;        // … et 6 m de haut
export const NOMBRE_TERRAINS = Object.freeze({ tour: 20, salle: 18, entreprise: 18, chantier: 7 });
export const QUARTIERS_CENTRE = Object.freeze([[-1, -1], [0, -1], [-1, 0], [0, 0]].map((q) => Object.freeze(q)));
// La première couronne de quartiers : les 12 qui entourent le Centre (qx et qz de −2 à 1).
export const QUARTIERS_COURONNE = Object.freeze((() => {
  const l = [];
  for (let qz = -2; qz <= 1; qz += 1) for (let qx = -2; qx <= 1; qx += 1) if (!estCentre(qx, qz)) l.push(Object.freeze([qx, qz]));
  return l;
})());
const VOISINS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });
const entier = Number.isSafeInteger;

// ——— Les identifiants ———
export const idParcelle = (gx, gz) => `${gx}:${gz}`;
const BORNE_G = (Q_MAX + 1) * QUARTIER_PARCELLES;
export function lireIdParcelle(texte) {
  // Une seule écriture par parcelle : pas de zéro en tête, pas de « -0 », pas d'espace.
  const m = typeof texte === 'string' && /^(0|-?[1-9]\d{0,2}):(0|-?[1-9]\d{0,2})$/.exec(texte);
  if (!m) throw erreur('Parcelle illisible : écrivez « gx:gz », par exemple « 12:-3 ».');
  const gx = Number(m[1]), gz = Number(m[2]);
  if (Math.abs(gx) > BORNE_G || Math.abs(gz) > BORNE_G) throw erreur('Parcelle hors des bornes du Pays.');
  return [gx, gz];
}
export const quartierDeParcelle = (gx, gz) => [Math.floor(gx / QUARTIER_PARCELLES), Math.floor(gz / QUARTIER_PARCELLES)];

// ——— Les boîtes, en dm (x0, z0 inclus ; x1, z1 bord opposé) ———
export const boiteQuartier = (qx, qz) => ({ x0: qx * QUARTIER_DM, z0: qz * QUARTIER_DM, x1: (qx + 1) * QUARTIER_DM, z1: (qz + 1) * QUARTIER_DM });
export const boiteParcelle = (gx, gz) => ({ x0: gx * PARCELLE_DM, z0: gz * PARCELLE_DM, x1: (gx + 1) * PARCELLE_DM, z1: (gz + 1) * PARCELLE_DM });
// L'enveloppe où l'on peut bâtir : la parcelle moins sa part de rue (3 m) sur chaque bord, ou d'avenue (6 m) sur un bord
// posé sur une ligne d'avenue (multiple de 96 m). Le reste de la parcelle est la rue, praticable.
export function enveloppeParcelle(gx, gz) {
  const b = boiteParcelle(gx, gz), retrait = (v) => (v % AVENUE_DM === 0 ? DEMI_AVENUE_DM : RUE_DM);
  return { x0: b.x0 + retrait(b.x0), z0: b.z0 + retrait(b.z0), x1: b.x1 - retrait(b.x1), z1: b.z1 - retrait(b.z1) };
}

// ——— Les quartiers ———
// null si le quartier peut exister, sinon la raison.
export function raisonQuartier(qx, qz) {
  if (!entier(qx) || !entier(qz)) return 'Un quartier se désigne par deux entiers (qx, qz).';
  if (Math.abs(qx) > Q_MAX || Math.abs(qz) > Q_MAX) return `Quartier hors des bornes : |qx| et |qz| valent ${Q_MAX} au plus.`;
  if (estCentre(qx, qz)) return 'Le Centre n\'a pas de parcelles : ses bâtiments ont des emplacements fixes.';
  return null;
}
export const quartierValide = (qx, qz) => raisonQuartier(qx, qz) === null;

// Les 64 parcelles d'un quartier, dans l'ordre du masque (rangée par rangée).
export function parcellesDuQuartier(qx, qz, version = VERSION_CARTE) {
  const r = raisonQuartier(qx, qz);
  if (r) throw erreur(r);
  const masque = masqueQuartier(qx, qz, version), sortie = [];
  for (let pz = 0; pz < QUARTIER_PARCELLES; pz += 1) {
    for (let px = 0; px < QUARTIER_PARCELLES; px += 1) {
      const gx = qx * QUARTIER_PARCELLES + px, gz = qz * QUARTIER_PARCELLES + pz;
      sortie.push({ id: idParcelle(gx, gz), gx, gz, genre: masque[pz * QUARTIER_PARCELLES + px], boite: boiteParcelle(gx, gz), enveloppe: enveloppeParcelle(gx, gz) });
    }
  }
  return sortie;
}
export const compterGenres = (masque) => ({ t: [...masque].filter((g) => g === 't').length, q: [...masque].filter((g) => g === 'q').length, e: [...masque].filter((g) => g === 'e').length });

// Les quartiers ouverts, donnés en [qx, qz] ou en { qx, qz } : un ensemble de clés « qx,qz ».
const lireOuverts = (ouverts = []) => new Set(ouverts.map((q) => (Array.isArray(q) ? `${q[0]},${q[1]}` : `${q.qx},${q.qz}`)));
const ouvertOuCentre = (ens, qx, qz) => estCentre(qx, qz) || ens.has(`${qx},${qz}`);

// Contre la frontière : le quartier touche (par un côté, pas par un coin) le Centre ou un quartier ouvert.
export function contreFrontiere(qx, qz, ouverts = []) {
  const ens = lireOuverts(ouverts);
  return VOISINS.some(([dx, dz]) => ouvertOuCentre(ens, qx + dx, qz + dz));
}

// D'un seul tenant : le Centre et tous les quartiers ouverts se rejoignent de proche en proche, par les côtés.
export function dUnSeulTenant(ouverts = []) {
  const ens = lireOuverts(ouverts), vus = new Set(QUARTIERS_CENTRE.map(([x, z]) => `${x},${z}`)), file = [...QUARTIERS_CENTRE];
  for (let t = 0; t < file.length; t += 1) {
    const [qx, qz] = file[t];
    for (const [dx, dz] of VOISINS) {
      const k = `${qx + dx},${qz + dz}`;
      if (!vus.has(k) && ens.has(k)) { vus.add(k); file.push([qx + dx, qz + dz]); }
    }
  }
  return [...ens].every((k) => vus.has(k));
}

// Le plafond de quartiers ouverts : 2 + ⌊installations actives / 8⌋, jamais plus de 256.
export function plafondQuartiers(installationsActives) {
  if (!entier(installationsActives) || installationsActives < 0) throw erreur('Le nombre d\'installations actives est un entier positif.');
  return Math.min(QUARTIERS_MAX, 2 + Math.floor(installationsActives / 8));
}

// Les conditions d'ouverture qui tiennent à la POSITION (les autres — parcelles tenues et payées, une ouverture par
// 7 jours, le plafond selon les installations, le plan voté, l'Urbaniste — se vérifient dans l'état) :
// bornes, hors du Centre, pas déjà ouvert, 256 au plus, contre la frontière, au moins 24 parcelles t.
// Rend { ok, raisons, masque, genres } ; le masque rendu est celui à figer dans l'acte d'ouverture.
export function verifierOuverture(qx, qz, { ouverts = [], version = VERSION_CARTE } = {}) {
  const raisons = [], r = raisonQuartier(qx, qz);
  if (r) return { ok: false, raisons: [r], masque: null, genres: null };
  const ens = lireOuverts(ouverts);
  if (ens.has(`${qx},${qz}`)) raisons.push(`Le quartier (${qx}, ${qz}) est déjà ouvert.`);
  if (ens.size >= QUARTIERS_MAX) raisons.push(`Le Pays compte déjà ${QUARTIERS_MAX} quartiers : c'est le plafond.`);
  if (!contreFrontiere(qx, qz, ouverts)) raisons.push(`Le quartier (${qx}, ${qz}) ne touche pas la frontière : ouvrez d'abord un quartier voisin.`);
  const masque = masqueQuartier(qx, qz, version), genres = compterGenres(masque);
  if (genres.t < PARCELLES_T_MIN) raisons.push(`Le quartier (${qx}, ${qz}) n'a que ${genres.t} parcelles constructibles (${PARCELLES_T_MIN} au moins) : il est trop pris par l'eau.`);
  return { ok: raisons.length === 0, raisons, masque, genres };
}

// Fermer un quartier : seulement s'il est ouvert, vide (vérifié par l'état) et si le reste demeure d'un seul tenant.
export function peutFermer(qx, qz, ouverts = []) {
  const ens = lireOuverts(ouverts), k = `${qx},${qz}`;
  if (!ens.has(k)) return { ok: false, raison: `Le quartier (${qx}, ${qz}) n'est pas ouvert.` };
  const reste = [...ens].filter((x) => x !== k).map((x) => x.split(',').map(Number));
  if (!dUnSeulTenant(reste)) return { ok: false, raison: `Fermer le quartier (${qx}, ${qz}) couperait le territoire en deux.` };
  return { ok: true, raison: null };
}

// ——— Bâtir sur une parcelle ———
// boite = { x0, z0, x1, z1, h } en dm : l'emprise au sol et la hauteur. Elle tient dans l'enveloppe, couvre au moins
// 40 % de sa surface et monte à 6 m au moins. Rend { ok, raisons }.
export function verifierEmprise(gx, gz, boite, version = VERSION_CARTE) {
  const raisons = [], { x0, z0, x1, z1, h } = boite || {};
  if (![gx, gz, x0, z0, x1, z1, h].every(entier) || x0 >= x1 || z0 >= z1) return { ok: false, raisons: ['L\'emprise est un rectangle d\'entiers en dm (x0 < x1, z0 < z1), avec une hauteur h.'] };
  if (genreParcelle(gx, gz, version) === 'e') raisons.push('On ne bâtit pas sur une parcelle prise par l\'eau.');
  const env = enveloppeParcelle(gx, gz);
  if (x0 < env.x0 || z0 < env.z0 || x1 > env.x1 || z1 > env.z1) raisons.push(`Le bâtiment sort de son enveloppe (x de ${env.x0} à ${env.x1}, z de ${env.z0} à ${env.z1} dm) : la rue doit rester libre.`);
  const surface = (x1 - x0) * (z1 - z0), enveloppe = (env.x1 - env.x0) * (env.z1 - env.z0);
  if (surface * 100 < enveloppe * EMPRISE_MIN_POURCENT) raisons.push(`L'emprise couvre ${Math.floor((surface * 100) / enveloppe)} % de l'enveloppe : il en faut ${EMPRISE_MIN_POURCENT} % au moins.`);
  if (h < HAUTEUR_MIN_DM) raisons.push(`Le bâtiment fait ${h} dm de haut : il en faut ${HAUTEUR_MIN_DM} au moins (6 m).`);
  return { ok: raisons.length === 0, raisons };
}

// ——— Les emplacements du Centre (première couronne) ———
export function terrainsDuGenre(genre, version = VERSION_CARTE) {
  const T = TERRAINS_CENTRE[version];
  if (!T) throw erreur(`Version de carte inconnue : ${version}.`);
  if (!NOMBRE_TERRAINS[genre]) throw erreur(`Genre de terrain inconnu : ${genre} (tour, salle, entreprise ou chantier).`);
  return T.filter((t) => t.genre === genre);
}
// Le premier terrain libre d'un genre (par numéro croissant), ou null : le bâtiment naît alors « en attente de terrain ».
// occupes : les numéros de terrain déjà pris (Set ou tableau).
export function premierTerrainLibre(genre, occupes = [], version = VERSION_CARTE) {
  const pris = occupes instanceof Set ? occupes : new Set(occupes);
  return terrainsDuGenre(genre, version).find((t) => !pris.has(t.terrain)) ?? null;
}
export const terrainNumero = (n, version = VERSION_CARTE) => (TERRAINS_CENTRE[version] || []).find((t) => t.terrain === n) ?? null;
// Le Centre lui-même, en dm : le carré ±192 m (pour savoir qu'une position n'est dans aucun quartier).
export const BOITE_CENTRE = Object.freeze({ x0: -CENTRE_DM, z0: -CENTRE_DM, x1: CENTRE_DM, z1: CENTRE_DM });
