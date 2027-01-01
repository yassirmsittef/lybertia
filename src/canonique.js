// L'écriture canonique du Pays (§ 0.3 de la spécification v2) : mêmes données → mêmes octets, partout. C'est ce qui est
// signé et haché : le Relais, les miroirs, le guichet et le Monde doivent la recalculer à l'identique. Elle coïncide avec
// la RFC 8785 (JCS) sur notre sous-ensemble : clés triées par code UTF-16, entiers sûrs seulement, textes bien formés.
// Pas de Uint8Array : le binaire voyage toujours en base64url sans « = », comme un texte. Un BigInt (un montant des règles 9,
// src/montants.js) s'écrit comme sa chaîne décimale canonique : « 1500000 », entre guillemets. C'est la forme JSON des
// montants sans limite ; un nombre JavaScript ne pourrait pas les porter au-delà de 2⁵³.
// Module pur : aucun import, il tourne tel quel dans Node et dans le navigateur.
//
// Deux écritures canoniques vivent dans le Pays (cinquième audit, note d'hygiène). Laquelle sert à quoi :
//   · celle d'ici : les signatures v2 (enveloppes, contenus détachés : src/signature-pq.js), les blocs et les transactions
//     de la pièce (src/monnaie.js), le réseau des témoins (src/reseau.js), la boîte du créateur, le kit et le navigateur.
//     L'état en dépend aussi : l'empreinte d'un bloc (la colonne « empreinte » de la table blocs, dans l'état depuis les
//     règles 4) se calcule par messageDomaine, donc ici. Changer cette écriture changerait des racines ;
//   · celle de src/signature.js : l'état et le journal (l'empreinte de chaque acte, l'empreinte d'état, les feuilles de
//     l'arbre de src/arbre.js) et les signatures v1. Plus souple : elle écrit aussi les nombres non entiers et undefined.
//     Le navigateur en a une copie mot pour mot (src/guichet/signature-web.js, que src/guichet/cles-web.js appelle
//     canoniqueV1), pour les signatures v1 faites dans la page.
// Sur les valeurs de l'état (textes, entiers sûrs, null, booléens, et objets et listes de ces valeurs), les trois écrivent
// les mêmes octets : tests/canonique.test.js le vérifie. Ne pas les fusionner sans une nouvelle version des règles.
const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });

const PROFONDEUR_MAX = 32;   // contre les objets piégés (cycles, imbrications sans fin)

// ——— Les textes signés ———
// Refusés s'ils sont mal formés (moitié de paire UTF-16 isolée) ou s'ils contiennent un caractère de commande C0/C1, ou un
// caractère de format bidi ou de largeur nulle : ceux-là font afficher autre chose que ce qui est signé. On ne demande pas
// la forme NFC (elle dépend de la version d'ICU), et on refuse toujours, on ne corrige jamais un champ signé.
const INTERDITS = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤⁦-⁩﻿]/u;
export const texteBienForme = (t) => typeof t === 'string' && t.isWellFormed();
export const texteSigneValide = (t) => texteBienForme(t) && !INTERDITS.test(t);
export function controlerTexte(t, champ = 'Texte') {
  if (typeof t !== 'string') throw erreur(`${champ} : un texte est attendu.`);
  if (!t.isWellFormed()) throw erreur(`${champ} : texte mal formé (caractère coupé). Recopiez-le depuis la source.`);
  if (INTERDITS.test(t)) throw erreur(`${champ} : caractère invisible ou de commande interdit (retour à la ligne, tabulation, sens d'écriture…). Retirez-le.`);
  return t;
}
// Les contenus détachés (textes libres : paroles, messages, descriptions) : la même règle, sauf le retour à la ligne
// U+000A, permis (décision du créateur), et le liant (audit de décembre : REGLES-14). U+200C et U+200D font partie de l'orthographe du
// persan, de l'hindi, du malayalam ou du cinghalais, et des emoji composés (👩‍🚀) : un seul à la fois, juste après un caractère visible. Tout
// autre caractère de commande, de format bidi ou de largeur nulle reste refusé. Jamais dans un nom ni dans un champ du corps signé.
// (Pas de « (?<=…) » ici : ce fichier se lit aussi dans un navigateur ancien.)
const sansPermis = (t) => t.replace(/\n/g, '').replace(/([^\s\u200c\u200d])[\u200c\u200d]/gu, '$1');
export const texteContenuValide = (t) => texteBienForme(t) && !INTERDITS.test(sansPermis(t));
export function controlerTexteContenu(t, champ = 'Contenu') {
  if (typeof t !== 'string') throw erreur(`${champ} : un texte est attendu.`);
  if (!t.isWellFormed()) throw erreur(`${champ} : texte mal formé (caractère coupé). Recopiez-le depuis la source.`);
  if (INTERDITS.test(sansPermis(t))) throw erreur(`${champ} : caractère invisible ou de commande interdit (tabulation, retour chariot, sens d'écriture…). Seul le retour à la ligne est permis dans un texte libre. Retirez-le.`);
  return t;
}

// ——— L'écriture canonique ———
// strict = vrai : chaque texte (clés comprises) doit aussi passer controlerTexte. C'est le cas de tout ce qui est signé.
// strict = 'contenu' : la même chose, mais le retour à la ligne est permis (les contenus détachés).
// Une propriété « undefined » d'un objet est omise, comme le fait JSON.stringify (elle ne voyagerait pas) ; partout
// ailleurs, « undefined » est refusé.
const objetSimple = (v) => { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; };
function ecrire(v, strict, profondeur) {
  if (profondeur > PROFONDEUR_MAX) throw erreur(`Données trop imbriquées (${PROFONDEUR_MAX} niveaux au plus).`);
  if (v === null || v === true || v === false) return String(v);
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw erreur(`Nombre refusé (${v}) : seuls les entiers sûrs sont permis.`);
    return String(v === 0 ? 0 : v);   // -0 s'écrit 0, comme dans la RFC 8785
  }
  if (typeof v === 'bigint') return JSON.stringify(v.toString());
  if (typeof v === 'string') {
    if (strict === 'contenu') controlerTexteContenu(v); else if (strict) controlerTexte(v); else if (!v.isWellFormed()) throw erreur('Texte mal formé (caractère coupé).');
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) {
    // Sixième audit : une liste creuse ([ , ]) s'écrivait comme une liste vide (map saute les trous) : chaque case est lue.
    const cases = [];
    for (let i = 0; i < v.length; i += 1) { if (!(i in v) || v[i] === undefined) throw erreur('Valeur manquante dans une liste.'); cases.push(ecrire(v[i], strict, profondeur + 1)); }
    return `[${cases.join(',')}]`;
  }
  if (typeof v === 'object' && objetSimple(v)) {
    const cles = Object.keys(v).filter((k) => v[k] !== undefined).sort();   // tri par code UTF-16, celui de la RFC 8785
    return `{${cles.map((k) => `${ecrire(k, strict && true, profondeur + 1)}:${ecrire(v[k], strict, profondeur + 1)}`).join(',')}}`;
  }
  throw erreur(`Type refusé dans des données signées (${v === undefined ? 'undefined' : typeof v === 'object' ? v.constructor?.name || 'objet' : typeof v}).`);
}
export const canonique = (v) => ecrire(v, false, 0);
export const canoniqueStricte = (v) => ecrire(v, true, 0);
export const canoniqueContenu = (v) => ecrire(v, 'contenu', 0);

// ——— Octets ———
const encodeur = new TextEncoder();
export const utf8 = (t) => encodeur.encode(t);
export function concat(...parties) {
  const total = parties.reduce((n, p) => n + p.length, 0), r = new Uint8Array(total);
  let i = 0;
  for (const p of parties) { r.set(p, i); i += p.length; }
  return r;
}
export const egaux = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// ——— base64url sans « = » ———
// La lecture est stricte : une seule écriture est acceptée pour des octets donnés (pas de « = », pas de bits de trop).
export function b64url(octets) {
  let t = '';
  for (const o of octets instanceof Uint8Array ? octets : new Uint8Array(octets)) t += String.fromCharCode(o);
  return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function deb64url(texte, champ = 'Donnée') {
  const t = String(texte ?? '');
  if (!/^[A-Za-z0-9_-]*$/.test(t) || t.length % 4 === 1) throw erreur(`${champ} : base64url non valide.`);
  const octets = Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  if (b64url(octets) !== t) throw erreur(`${champ} : base64url non canonique.`);
  return octets;
}

// ——— base32 (RFC 4648, en minuscules, sans « = ») : l'écriture des adresses ———
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
export function base32(octets) {
  let r = '', tampon = 0, bits = 0;
  for (const o of octets) {
    tampon = (tampon << 8) | o; bits += 8;
    while (bits >= 5) { r += BASE32[(tampon >> (bits - 5)) & 31]; bits -= 5; }
    tampon &= (1 << bits) - 1;
  }
  return bits ? r + BASE32[(tampon << (5 - bits)) & 31] : r;
}
export function debase32(texte) {
  const t = String(texte ?? ''), octets = [];
  let tampon = 0, bits = 0;
  for (const c of t) {
    const n = BASE32.indexOf(c);
    if (n < 0) return null;
    tampon = (tampon << 5) | n; bits += 5;
    if (bits >= 8) { octets.push((tampon >> (bits - 8)) & 255); bits -= 8; }
    tampon &= (1 << bits) - 1;
  }
  if (bits >= 5 || tampon !== 0) return null;   // écriture non canonique
  return new Uint8Array(octets);
}
