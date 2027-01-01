// La clé en plusieurs parts (D54) : la graine d'une identité est coupée en n parts, dont k suffisent pour la retrouver
// (partage de Shamir, 1979, octet par octet, sur le corps à 256 éléments d'AES : x⁸ + x⁴ + x³ + x + 1). k − 1 parts n'en
// disent RIEN : toute graine reste possible. Une part perdue, ou volée, ne perd donc pas l'identité.
//   Une part est une ligne de texte : lybertia-part1.<ensemble>.<k>.<n>.<x>.<identité>.<données>.<contrôle>
//   · ensemble : 8 octets au hasard (deux découpes de la même clé ne se mélangent pas) ; x : le numéro de la part (1 à n) ;
//   · identité : la clé PUBLIQUE, pour savoir à qui rendre la part, et vérifier ce qui est retrouvé ;
//   · contrôle : 8 octets de SHA-256, contre une faute de copie (ce n'est pas une protection contre un faussaire : celle-là,
//     c'est la clé publique retrouvée, comparée à celle de la part).
// Le calcul ne branche sur aucun octet secret (ni table, ni « si »). Aucune dépendance. Ce module n'écrit rien.
import { createHash, randomBytes } from 'node:crypto';
import { b64url, deb64url } from './canonique.js';
import { deb64urlGraine, identiteDepuisGraine } from './signature-pq.js';

export const MARQUE_PART = 'lybertia-part1.';
export const LIMITES_PARTS = Object.freeze({ seuilMin: 2, partsMax: 10 });
const erreur = (m) => Object.assign(new Error(m), { statut: 400 });

// ——— Le corps GF(2⁸) ———
function fois(a, b) {
  let x = a, y = b, p = 0;
  for (let i = 0; i < 8; i += 1) {
    p ^= x & -(y & 1);
    x = ((x << 1) ^ (0x11b & -(x >> 7))) & 0xff;
    y >>= 1;
  }
  return p;
}
// a⁻¹ = a²⁵⁴ (par élévations au carré ; l'exposant est public).
const inverse = (a) => { let r = 1, p = a; for (let e = 254; e; e >>= 1) { if (e & 1) r = fois(r, p); p = fois(p, p); } return r; };

// secret : des octets ; rend n tableaux d'octets, la part x étant la valeur en x du polynôme de degré k − 1 tiré au hasard,
// dont la valeur en 0 est le secret.
export function couper(secret, { parts, seuil, hasard = randomBytes }) {
  const c = [Uint8Array.from(secret), ...Array.from({ length: seuil - 1 }, () => Uint8Array.from(hasard(secret.length)))];
  const r = Array.from({ length: parts }, (_, i) => {
    const x = i + 1, y = new Uint8Array(secret.length);
    for (let d = seuil - 1; d >= 0; d -= 1) for (let o = 0; o < y.length; o += 1) y[o] = fois(y[o], x) ^ c[d][o];
    return y;
  });
  for (const x of c) x.fill(0);
  return r;
}
// points : [{ x, y }], des x distincts : la valeur en 0 (interpolation de Lagrange).
export function recoller(points) {
  const r = new Uint8Array(points[0].y.length);
  for (const p of points) {
    let l = 1;
    for (const q of points) if (q.x !== p.x) l = fois(l, fois(q.x, inverse(q.x ^ p.x)));
    for (let o = 0; o < r.length; o += 1) r[o] ^= fois(p.y[o], l);
  }
  return r;
}

// ——— Les parts d'une identité ———
const controle = (texte) => b64url(createHash('sha256').update(`pays:part:v1\0${texte}`).digest().subarray(0, 8));
export function partsDe(identite, { parts = 5, seuil = 3 } = {}) {
  if (!identite?.graine || (identite.reglage ?? 0) !== 0) throw erreur('Seule une identité maîtresse à graine (18 mots) se coupe en parts.');
  const { seuilMin, partsMax } = LIMITES_PARTS;
  if (!Number.isSafeInteger(parts) || !Number.isSafeInteger(seuil) || seuil < seuilMin || parts <= seuil || parts > partsMax) throw erreur(`Des parts : ${partsMax} au plus, et plus que le seuil ; le seuil : ${seuilMin} au moins.`);
  const graine = Uint8Array.from(deb64urlGraine(identite.graine)), ensemble = b64url(randomBytes(8));
  const lignes = couper(graine, { parts, seuil }).map((y, i) => {
    const t = [ensemble, seuil, parts, i + 1, identite.publique, b64url(y)].join('.');
    y.fill(0);
    return `${MARQUE_PART}${t}.${controle(t)}`;
  });
  graine.fill(0);
  return { ensemble, seuil, parts, lignes };
}
const FORME = /lybertia-part1\.([A-Za-z0-9_-]{11})\.(\d{1,2})\.(\d{1,2})\.(\d{1,2})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/;
// Lit la part que contient un texte (le fichier entier, ou la ligne seule).
export function lirePart(texte) {
  const m = FORME.exec(String(texte ?? ''));
  if (!m) throw erreur('Ce texte ne contient pas de part de clé (« lybertia-part1… »).');
  const t = m.slice(1, 7).join('.');
  if (controle(t) !== m[7]) throw erreur('Cette part est mal copiée : un caractère a changé.');
  const [seuil, parts, x] = [m[2], m[3], m[4]].map(Number);
  if (seuil < LIMITES_PARTS.seuilMin || parts <= seuil || parts > LIMITES_PARTS.partsMax || x < 1 || x > parts) throw erreur('Cette part est mal copiée : un caractère a changé.');
  return { ensemble: m[1], seuil, parts, x, publique: m[5], y: Uint8Array.from(deb64url(m[6], 'Part')) };
}
// Retrouve l'identité à partir des textes de k parts au moins. La clé publique retrouvée doit être celle des parts.
export function rassembler(textes) {
  const vues = new Map();
  for (const p of (textes ?? []).map(lirePart)) {
    const un = [...vues.values()][0];
    if (un && (un.ensemble !== p.ensemble || un.publique !== p.publique || un.seuil !== p.seuil)) throw erreur('Ces parts ne viennent pas de la même découpe : elles ne se mélangent pas.');
    vues.set(p.x, p);
  }
  const points = [...vues.values()];
  if (!points.length) throw erreur('Donnez des parts de clé.');
  if (points.length < points[0].seuil) throw erreur(`Il faut ${points[0].seuil} parts différentes ; reçues : ${points.length}.`);
  const graine = recoller(points.slice(0, points[0].seuil)), id = identiteDepuisGraine(graine, 0);
  graine.fill(0);
  if (id.publique !== points[0].publique) throw erreur('Ces parts ne redonnent pas la clé annoncée : l’une d’elles est fausse. Essayez avec d’autres parts.');
  return id;
}
export const contientPart = (valeur) => JSON.stringify(valeur ?? null).includes(MARQUE_PART);
