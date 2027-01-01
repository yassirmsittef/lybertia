// Les clés-pièges (règles 9, MONNAIE-IMMORTELLE.md § 3.7) : pour chaque algorithme de signature du Pays, une clé publique
// dont PERSONNE ne connaît la clé secrète, tirée d'un texte public par SHA-512. Une signature valable sous une clé-piège
// prouve, sans aucun oracle, que l'algorithme est cassé : n'importe qui peut la déposer (acte preuveCassure), et
// l'algorithme passe aussitôt à « gele ». Un gel ne déplace jamais une pièce.
// Les trois dérivations, « rien dans la manche » : chacun peut les refaire avec ce fichier, ou à la main.
//   · ed25519 : essai et incrément. Pour c = 0, 1, 2… : h = SHA-512("pays:piege:ed25519:v1" ‖ c sur 4 octets gros-
//     boutistes) ; y = les 32 premiers octets de h, petit-boutistes, bit du haut effacé ; si y < p et que y est
//     l'ordonnée d'un point de la courbe (x pair), on multiplie ce point par le cofacteur 8 (il tombe dans le sous-groupe
//     d'ordre premier) et on l'écrit. Personne ne connaît son logarithme discret.
//     Décision : la spécification nommait le hachage vers la courbe de la RFC 9380 (Elligator 2). L'essai et incrément
//     donne la même garantie (un point dont personne ne connaît le logarithme), en vingt lignes que chacun peut auditer
//     sans bibliothèque : c'est lui qui est retenu, et sa version est dans son étiquette (v1).
//   · ml-dsa-65 : les 1 952 octets de la clé publique (ρ ‖ t1) sont tirés de SHA-512("pays:piege:ml-dsa-65:v1" ‖ c) en
//     mode compteur (c = 0, 1, … sur 4 octets gros-boutistes, sorties mises bout à bout). Tout t1 de 10 bits est permis.
//   · slh-dsa-sha2-192s : les 48 octets de la clé publique (PK.seed ‖ PK.root) de la même façon : trouver une clé secrète
//     dont l'arbre a cette racine revient à casser SHA-256 ou SHA-512.
// Module pur (node:crypto pour SHA-512 seulement) : aucune horloge, aucun hasard.
import { createHash, createPublicKey } from 'node:crypto';

const P = (1n << 255n) - 19n;
// d = −121665 / 121666 mod p (la courbe d'Edwards d'Ed25519, RFC 8032).
const sha512 = (...parties) => { const h = createHash('sha512'); for (const x of parties) h.update(x); return new Uint8Array(h.digest()); };
const compteur = (c) => new Uint8Array([(c >>> 24) & 255, (c >>> 16) & 255, (c >>> 8) & 255, c & 255]);
const b64url = (o) => Buffer.from(o).toString('base64url');
const mod = (a) => { const r = a % P; return r < 0n ? r + P : r; };
function puissance(b, e) {
  let r = 1n, x = mod(b), k = e;
  while (k > 0n) { if (k & 1n) r = mod(r * x); x = mod(x * x); k >>= 1n; }
  return r;
}
const inverse = (a) => puissance(a, P - 2n);
const D = mod(-121665n * inverse(121666n));
const RACINE_MOINS_UN = puissance(2n, (P - 1n) / 4n);   // √−1 mod p
// x depuis y (RFC 8032, § 5.1.3), x pair ; null si y n'est pas l'ordonnée d'un point.
function abscisse(y) {
  const u = mod(y * y - 1n), v = mod(D * y * y + 1n);
  let x = mod(u * puissance(v, 3n) * puissance(mod(u * puissance(v, 7n)), (P - 5n) / 8n));
  const vx2 = mod(v * x * x);
  if (vx2 === u) { /* bon */ } else if (vx2 === mod(-u)) x = mod(x * RACINE_MOINS_UN); else return null;
  if (x === 0n && (y === 1n || y === P - 1n)) return null;   // points de petit ordre évidents
  return x & 1n ? P - x : x;
}
// Doublement en coordonnées affines (assez pour trois doublements : × 8).
function doubler([x, y]) {
  const xy = mod(x * y), x2 = mod(x * x), y2 = mod(y * y), dxy = mod(D * x2 * y2);
  return [mod(2n * xy * inverse(mod(1n + dxy))), mod((y2 + x2) * inverse(mod(1n - dxy)))];
}
function ecrire([x, y]) {
  const o = new Uint8Array(32);
  let v = y;
  for (let i = 0; i < 32; i += 1) { o[i] = Number(v & 255n); v >>= 8n; }
  if (x & 1n) o[31] |= 128;
  return o;
}
export function piegeEd25519() {
  for (let c = 0; c < 1000; c += 1) {
    const h = sha512(new TextEncoder().encode('pays:piege:ed25519:v1'), compteur(c));
    let y = 0n;
    for (let i = 31; i >= 0; i -= 1) y = (y << 8n) | BigInt(h[i]);
    y &= (1n << 255n) - 1n;
    if (y >= P) continue;
    const x = abscisse(y);
    if (x === null) continue;
    const q = doubler(doubler(doubler([x, y])));
    if (q[0] === 0n) continue;   // l'identité ou un point de petit ordre
    return b64url(ecrire(q));
  }
  throw new Error('Clé-piège Ed25519 introuvable.');
}
function compteurSha512(etiquette, longueur) {
  const o = new Uint8Array(longueur);
  for (let c = 0, i = 0; i < longueur; c += 1) {
    const h = sha512(new TextEncoder().encode(etiquette), compteur(c));
    o.set(h.subarray(0, Math.min(64, longueur - i)), i);
    i += 64;
  }
  return o;
}
export const piegeMlDsa65 = () => b64url(compteurSha512('pays:piege:ml-dsa-65:v1', 1952));
export const piegeSlhDsa = () => b64url(compteurSha512('pays:piege:slh-dsa-sha2-192s:v1', 48));
// Les trois clés-pièges de la genèse, dans l'ordre des algorithmes. Calculées une fois par processus.
let deja = null;
export function clesPieges() {
  if (deja) return deja;
  const l = { 'ed25519': piegeEd25519(), 'ml-dsa-65': piegeMlDsa65(), 'slh-dsa-sha2-192s': piegeSlhDsa() };
  // Chacune doit être une clé publique que Node (OpenSSL) accepte : sinon la preuve d'une cassure ne pourrait pas se vérifier.
  createPublicKey({ key: Buffer.from(l['ed25519'], 'base64url'), format: 'raw-public', asymmetricKeyType: 'ed25519' });
  createPublicKey({ key: Buffer.from(l['ml-dsa-65'], 'base64url'), format: 'raw-public', asymmetricKeyType: 'ml-dsa-65' });
  createPublicKey({ key: Buffer.from(l['slh-dsa-sha2-192s'], 'base64url'), format: 'raw-public', asymmetricKeyType: 'slh-dsa-sha2-192s' });
  deja = Object.freeze(l);
  return deja;
}
