// Les clés post-quantiques du Pays (chantier C de la spécification v2) : chaque identité a deux clés, Ed25519 (celle
// d'aujourd'hui) et ML-DSA-65 (FIPS 204, qui tient face à un ordinateur quantique). Les actes protégés portent les deux
// signatures, sur les mêmes octets, et les deux sont obligatoires : casser l'une ne suffit pas.
// Tout vient d'une seule graine maîtresse de 32 octets, écrite en 18 mots (la phrase de secours v2). Les identités v1
// (17 mots, src/signature.js) gardent leur clé Ed25519 et reçoivent une clé ML-DSA dérivée de leur graine.
// Ce module ne dépend que de node:crypto et de src/canonique.js (pur). Son jumeau pour le navigateur est
// src/guichet/signature-pq-web.js : mêmes octets, mêmes clés, mêmes enveloppes (les tests le vérifient).
import { createHash, createPrivateKey, createPublicKey, hkdfSync, randomBytes, sign, verify } from 'node:crypto';
import { b64url, base32, canoniqueContenu, canoniqueStricte, concat, controlerTexte, deb64url, debase32, egaux, utf8 } from './canonique.js';
import { FRAICHEUR_MS, clesDepuisPhrase } from './signature.js';
import { priveeSlhDsa } from './slh-dsa.js';

const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });
const sha512 = (...parties) => new Uint8Array(createHash('sha512').update(concat(...parties)).digest());
const sha256 = (...parties) => new Uint8Array(createHash('sha256').update(concat(...parties)).digest());
const hex = (o) => Buffer.from(o).toString('hex');
const octets = (v, champ) => (typeof v === 'string' ? deb64url(v, champ) : new Uint8Array(v));

export const ALGO_ED = 'ed25519', ALGO_PQ = 'ml-dsa-65', ALGO_SLH = 'slh-dsa-sha2-192s';
export const TAILLES = Object.freeze({ graine: 32, publiqueEd: 32, signatureEd: 64, publiquePq: 1952, signaturePq: 3309, empreinte: 64, nonce: 16, publiqueSlh: 48, signatureSlh: 16224 });

// ——— C1. La dérivation ———
// HKDF-SHA-512(graine, sel, étiquette, 32 octets) : une étiquette par usage, pour que les clés n'aient rien en commun.
export const SEL_V1 = 'pays:graine:v1', SEL_V2 = 'pays:graine:v2';
export const ETIQUETTES = Object.freeze({ ed25519: 'pays:cle:ed25519:v2', mlDsa65: 'pays:cle:ml-dsa-65:v2', mlKem768: 'pays:cle:ml-kem-768:v2', mlDsa65V1: 'pays:cle:ml-dsa-65:v1',
  // Règles 9 : la clé de secours SLH-DSA-SHA2-192s, tirée de la même graine (72 octets : SK.seed ‖ SK.prf ‖ PK.seed).
  slhDsa: 'pays:cle:slh-dsa-sha2-192s:v2', slhDsaV1: 'pays:cle:slh-dsa-sha2-192s:v1' });
const hkdf = (graine, sel, info) => new Uint8Array(hkdfSync('sha512', graine, utf8(sel), utf8(info), 32));
const graine32 = (g, champ = 'Graine') => { const o = octets(g, champ); if (o.length !== 32) throw erreur(`${champ} : 32 octets attendus.`); return o; };
export function deriverGraines(maitresse) {
  const m = graine32(maitresse, 'Graine maîtresse');
  return { ed25519: hkdf(m, SEL_V2, ETIQUETTES.ed25519), mlDsa65: hkdf(m, SEL_V2, ETIQUETTES.mlDsa65), mlKem768: hkdf(m, SEL_V2, ETIQUETTES.mlKem768) };
}
// Identité v1 : on dérive toujours de la GRAINE (les 32 octets de la phrase de 17 mots), jamais du scalaire, qu'un
// attaquant quantique pourrait retrouver depuis la clé publique.
export const graineV1VersPq = (graineV1) => hkdf(graine32(graineV1, 'Graine v1'), SEL_V1, ETIQUETTES.mlDsa65V1);

// Le nom du format compte : « raw-private » pour Ed25519 et X25519, « raw-seed » pour ML-DSA et ML-KEM. Node 24.18 acceptait
// l'un pour l'autre ; Node 24.24 le refuse (et plus aucune identité ne se créait). La clé obtenue est la même.
const priveeEd = (g) => createPrivateKey({ key: Buffer.from(g), format: 'raw-private', asymmetricKeyType: 'ed25519' });
const priveePq = (g) => createPrivateKey({ key: Buffer.from(g), format: 'raw-seed', asymmetricKeyType: 'ml-dsa-65' });
const brute = (cle) => new Uint8Array(createPublicKey(cle).export({ format: 'raw-public' }));

// Une identité se range telle quelle en JSON (~/.pays/<reseau>/identite.json). Les clés privées de node:crypto en sont
// tirées à la demande et gardées en mémoire, hors de l'objet.
//   v2 : { version: 2, reglage, graine, publique, publiquePq, cle }      (graine = maîtresse, en base64url)
//   v1 : { version: 1, publique, privee, publiquePq, cle }               (publique et privee : le format de src/signature.js)
// « publique » est l'identifiant Ed25519 de l'installation (43 caractères), « cle » l'empreinte de la clé ML-DSA.
const privees = new WeakMap();
function poser(identite, ged, gpq) {
  const p = { ed: priveeEd(ged), pq: priveePq(gpq) };
  privees.set(identite, p);
  return p;
}
export function identiteDepuisGraine(maitresse, reglage = 0) {
  const m = graine32(maitresse, 'Graine maîtresse');
  if (![0, 1, 2].includes(reglage)) throw erreur('Réglage de graine inconnu.');
  const g = deriverGraines(m);
  const identite = { version: 2, reglage, graine: b64url(m) };
  const p = poser(identite, g.ed25519, g.mlDsa65);
  identite.publique = b64url(brute(p.ed));
  identite.publiquePq = b64url(brute(p.pq));
  identite.cle = empreinteCle(ALGO_PQ, identite.publiquePq);
  privees.set(identite, p);
  return identite;
}
export const nouvelleIdentite = (reglage = 0) => identiteDepuisGraine(randomBytes(32), reglage);
// La graine d'une identité v2 rangée en JSON (base64url) → 32 octets (pour en écrire la phrase).
export const deb64urlGraine = (g) => graine32(g, 'Graine');
// Une identité v1 ({ publique, privee } de src/signature.js) reçoit sa clé ML-DSA dérivée de sa graine.
export function identiteV1(cles) {
  const pkcs8 = deb64url(cles?.privee, 'Clé privée');
  if (pkcs8.length !== 48) throw erreur('Clé privée v1 non valide.');
  const ged = pkcs8.subarray(16), gpq = graineV1VersPq(ged);
  const identite = { version: 1, publique: cles.publique, privee: cles.privee };
  const p = poser(identite, ged, gpq);
  if (b64url(brute(p.ed)) !== cles.publique) throw erreur('Identité v1 incohérente : la clé privée ne va pas avec la clé publique.');
  identite.publiquePq = b64url(brute(p.pq));
  identite.cle = empreinteCle(ALGO_PQ, identite.publiquePq);
  privees.set(identite, p);
  return identite;
}
// Les clés privées d'une identité (relue d'un fichier, par exemple), en vérifiant qu'elles vont avec ses clés publiques.
function prives(identite) {
  const deja = privees.get(identite);
  if (deja) return deja;
  const refaite = identite?.version === 2 ? identiteDepuisGraine(identite.graine, identite.reglage ?? 0) : identite?.version === 1 ? identiteV1(identite) : null;
  if (!refaite) throw erreur('Identité illisible.');
  if (refaite.publique !== identite.publique || refaite.publiquePq !== identite.publiquePq) throw erreur('Identité incohérente : ses clés publiques ne viennent pas de sa graine.');
  const p = privees.get(refaite);
  privees.set(identite, p);
  return p;
}

// C7, la rotation : la même identité (sa clé Ed25519, son installation), avec une NOUVELLE clé ML-DSA tirée d'une graine de
// 32 octets. L'enveloppe lierCle de rang n est signée par celle-ci, et par l'ancienne (option precedente d'envelopperV2).
export function avecClePq(identite, graineMlDsa) {
  const p = prives(identite), pq = priveePq(graine32(graineMlDsa, 'Graine ML-DSA'));
  const nouvelle = { version: identite.version, reglage: identite.reglage ?? 0, publique: identite.publique, publiquePq: b64url(brute(pq)) };
  nouvelle.cle = empreinteCle(ALGO_PQ, nouvelle.publiquePq);
  privees.set(nouvelle, { ed: p.ed, pq });
  parents.set(nouvelle, identite);   // la clé de secours reste celle de la graine de l'identité (règles 9)
  return nouvelle;
}
// Les clés Ed25519 d'une identité, au format v1 de src/signature.js ({ publique, privee } : 32 octets bruts et PKCS#8, en
// base64url) : pour signer une enveloppe v1 (un Pays qui n'accepte pas encore la v2, une lecture, un acte social).
export function clesEd25519(identite) {
  if (identite?.privee) return { publique: identite.publique, privee: identite.privee };
  return { publique: identite.publique, privee: b64url(prives(identite).ed.export({ format: 'der', type: 'pkcs8' })) };
}
// ——— Règles 9 : la clé de secours SLH-DSA (MONNAIE-IMMORTELLE.md, § 3.7) ———
// Elle se tire de la graine comme les deux autres : HKDF-SHA-512(graine, sel, « pays:cle:slh-dsa-sha2-192s:v2 », 72 octets)
// = SK.seed ‖ SK.prf ‖ PK.seed ; PK.root se calcule (src/slh-dsa.js, FIPS 205, environ 0,2 s). La phrase de secours la
// retrouve donc toujours. Une identité v1 (17 mots) la tire de sa graine Ed25519, avec le sel v1.
// À l'inscription, seule son EMPREINTE est publiée : engagement = SHA-512("pays:secours:v1\0" ‖ clé publique de 48 octets).
// La clé publique n'est révélée qu'en cas de besoin (une famille gelée, le régime d'exception), avec une signature.
const secours = new WeakMap(), parents = new WeakMap();
function grainesSecours(identite) {
  let g, sel, info;
  if (identite?.version === 2 || identite?.graine) { g = graine32(identite.graine, 'Graine maîtresse'); sel = SEL_V2; info = ETIQUETTES.slhDsa; }
  else if (identite?.privee) { const pkcs8 = deb64url(identite.privee, 'Clé privée'); if (pkcs8.length !== 48) throw erreur('Clé privée v1 non valide.'); g = pkcs8.subarray(16); sel = SEL_V1; info = ETIQUETTES.slhDsaV1; }
  else throw erreur('Cette identité n’a pas de graine : pas de clé de secours.');
  const o = new Uint8Array(hkdfSync('sha512', g, utf8(sel), utf8(info), 72));
  return { skSeed: o.subarray(0, 24), skPrf: o.subarray(24, 48), pkSeed: o.subarray(48, 72) };
}
export const engagementSecours = (publique) => {
  const pub = octets(publique, 'Clé de secours');
  if (pub.length !== TAILLES.publiqueSlh) throw erreur(`Clé de secours ${ALGO_SLH} : ${TAILLES.publiqueSlh} octets attendus.`);
  return b64url(sha512(utf8('pays:secours:v1\0'), pub));
};
// { publique (base64url, 48 octets), empreinte (l'engagement) } ; la clé privée reste en mémoire, hors de l'objet.
export function cleSecours(identite) {
  const deja = secours.get(identite);
  if (deja) return deja.publicite;
  const parent = parents.get(identite);
  if (parent) { const pub = cleSecours(parent); secours.set(identite, secours.get(parent)); return pub; }
  const { skSeed, skPrf, pkSeed } = grainesSecours(identite);
  const brut = priveeSlhDsa(skSeed, skPrf, pkSeed);
  const privee = createPrivateKey({ key: Buffer.from(brut), format: 'raw-private', asymmetricKeyType: ALGO_SLH });
  const publique = b64url(brut.subarray(48));
  const publicite = Object.freeze({ algorithme: ALGO_SLH, publique, empreinte: engagementSecours(publique) });
  secours.set(identite, { privee, publicite });
  return publicite;
}
export const signerSecours = (identite, message) => { cleSecours(identite); return b64url(sign(null, message, secours.get(identite).privee)); };
export function verifierSlhDsa(publique, message, signature) {
  try {
    const pub = octets(publique, 'Clé de secours'), sig = octets(signature, 'Signature de secours');
    if (pub.length !== TAILLES.publiqueSlh || sig.length !== TAILLES.signatureSlh) return false;
    return verify(null, message, createPublicKey({ key: Buffer.from(pub), format: 'raw-public', asymmetricKeyType: ALGO_SLH }), sig);
  } catch { return false; }
}

// Ce qu'une identité montre d'elle-même (jamais la graine ni la clé privée).
export const identitePublique = (identite) => ({ version: identite.version, reglage: identite.reglage ?? 0, publique: identite.publique, publiquePq: identite.publiquePq, cle: identite.cle });

// ——— C2. La phrase de secours v2 (18 mots) ———
// Même alphabet que la v1 (src/signature.js) : chaque mot de cinq lettres porte 16 bits.
// Mot 1 : l'en-tête (version 2, réglage) ; mots 2 à 17 : la graine ; mot 18 : un contrôle contre les fautes de copie.
export const REGLAGES = Object.freeze({ 0: 'identité', 1: 'phrase de visite', 2: 'graine de nœud' });
export const TEXTE_PHRASE_V2 = 'Votre phrase de secours a 18 mots. Notez-les sur papier, dans l’ordre. Qui a cette phrase a votre identité et vos pièces. Personne ne peut vous la rendre.';
const CONSONNES = 'bdfghjklmnprstvz', VOYELLES = 'aiou';
const motDe = (n) => CONSONNES[(n >> 12) & 15] + VOYELLES[(n >> 10) & 3] + CONSONNES[(n >> 6) & 15] + VOYELLES[(n >> 4) & 3] + CONSONNES[n & 15];
const nombreDe = (mot) => {
  const i = [CONSONNES.indexOf(mot[0]), VOYELLES.indexOf(mot[1]), CONSONNES.indexOf(mot[2]), VOYELLES.indexOf(mot[3]), CONSONNES.indexOf(mot[4])];
  if (mot.length !== 5 || i.some((x) => x < 0)) throw erreur(`« ${mot} » n’est pas un mot de la phrase de secours.`);
  return (i[0] << 12) | (i[1] << 10) | (i[2] << 6) | (i[3] << 4) | i[4];
};
const controleV2 = (entete, graine) => { const h = sha256(utf8('pays:phrase:v2'), new Uint8Array([entete >> 8, entete & 255]), graine); return (h[0] << 8) | h[1]; };
export function phraseV2(maitresse, reglage = 0) {
  const g = graine32(maitresse, 'Graine');
  if (![0, 1, 2].includes(reglage)) throw erreur('Réglage de phrase inconnu.');
  const entete = (2 << 8) | reglage, mots = [motDe(entete)];
  for (let i = 0; i < 32; i += 2) mots.push(motDe((g[i] << 8) | g[i + 1]));
  return [...mots, motDe(controleV2(entete, g))].join(' ');
}
// Lit une phrase de 17 mots (v1) ou de 18 mots (v2) et rend l'identité. « reglages » : ceux qu'on accepte ici (une phrase
// de nœud n'ouvre pas une session, une phrase d'identité ne lance pas un nœud).
export function lirePhrase(phrase, { reglages = [0] } = {}) {
  const mots = String(phrase || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (mots.length === 17) {
    if (!reglages.includes(0)) throw erreur('Cette phrase est celle d’une identité : elle ne sert pas ici.');
    return identiteV1(clesDepuisPhrase(mots.join(' ')));   // la lecture v1, inchangée
  }
  if (mots.length !== 18) throw erreur(`La phrase de secours compte 17 ou 18 mots (reçu : ${mots.length}).`);
  const n = mots.map(nombreDe), entete = n[0], graine = new Uint8Array(32);
  n.slice(1, 17).forEach((x, i) => { graine[i * 2] = x >> 8; graine[i * 2 + 1] = x & 255; });
  if (n[17] !== controleV2(entete, graine)) throw erreur('Phrase de secours incorrecte : un mot est mal copié.');
  const version = entete >> 8, reglage = entete & 255;
  if (version !== 2 || !(reglage in REGLAGES)) throw erreur('Phrase de secours d’une version inconnue : mettez à jour votre kit ou votre guichet.');
  if (!reglages.includes(reglage)) throw erreur(`Cette phrase est une ${REGLAGES[reglage]} : elle ne sert pas ici.`);
  return identiteDepuisGraine(graine, reglage);
}

// ——— C3. L'empreinte de clé et l'adresse ———
const LONGUEURS_PUBLIQUES = { [ALGO_ED]: TAILLES.publiqueEd, [ALGO_PQ]: TAILLES.publiquePq };
export function empreinteCle(algo, publique) {
  if (!(algo in LONGUEURS_PUBLIQUES)) throw erreur(`Algorithme de clé inconnu : ${algo}.`);
  const pub = octets(publique, 'Clé publique');
  if (pub.length !== LONGUEURS_PUBLIQUES[algo]) throw erreur(`Clé publique ${algo} : ${LONGUEURS_PUBLIQUES[algo]} octets attendus.`);
  return b64url(sha512(utf8('pays:cle:v1\0'), utf8(algo), new Uint8Array([0]), pub));
}
// La forme courte, à lire à voix haute ou à comparer d'un coup d'œil : xxxx-xxxx-xxxx-xxxx.
export const empreinteCourte = (empreinte) => hex(octets(empreinte, 'Empreinte').subarray(0, 8)).match(/.{4}/g).join('-');

export const RESEAU = /^([a-z][a-z0-9]{0,15})-[A-Za-z0-9_-]{22}$/;
export const reseauValide = (r) => typeof r === 'string' && RESEAU.test(r);
export const nomCourt = (reseau) => { const m = RESEAU.exec(String(reseau)); if (!m) throw erreur('Identifiant de réseau non valide.'); return m[1]; };
// Préfixe des adresses : « pays1 » seulement sur un réseau réel nommé « pays » ; partout ailleurs, « essai1 ».
export const prefixeAdresse = (reseau) => (nomCourt(reseau) === 'pays' ? 'pays1' : 'essai1');
export const EMPREINTE_TRESOR = new Uint8Array(64);
export function adresse({ reseau, titulaire, empreinte }) {
  const prefixe = prefixeAdresse(reseau);
  controlerTexte(titulaire, 'Titulaire');
  const e = octets(empreinte, 'Empreinte de clé');
  if (e.length !== 64) throw erreur('Empreinte de clé : 64 octets attendus.');
  const charge = sha512(utf8('pays:adresse:v1\n'), utf8(reseau), new Uint8Array([0]), utf8(titulaire), new Uint8Array([0]), e).subarray(0, 32);
  const controle = sha256(utf8('pays:controle:v1'), utf8(prefixe), charge).subarray(0, 4);
  return prefixe + base32(concat(charge, controle));
}
export const adresseTresor = (reseau) => adresse({ reseau, titulaire: 'tresor', empreinte: EMPREINTE_TRESOR });
// Vérifie qu'une adresse saisie est bien formée pour ce réseau et sans faute de copie. Rend l'adresse, ou lève une erreur.
export function lireAdresse(texte, reseau) {
  const prefixe = prefixeAdresse(reseau), t = String(texte ?? '');
  const brut = t.startsWith(prefixe) ? debase32(t.slice(prefixe.length)) : null;
  if (!brut || brut.length !== 36 || !egaux(sha256(utf8('pays:controle:v1'), utf8(prefixe), brut.subarray(0, 32)).subarray(0, 4), brut.subarray(32))) {
    throw erreur('Adresse mal copiée : vérifiez-la lettre par lettre.');
  }
  return t;
}

// ——— C4. L'identifiant de réseau ———
// Fixé une fois, depuis l'empreinte de l'acte n° 1 (telle qu'elle est écrite dans le journal), puis signé dans chaque enveloppe.
export function identifiantReseau(nom, empreinteActe1) {
  if (!/^[a-z][a-z0-9]{0,15}$/.test(String(nom))) throw erreur('Nom court du réseau : 1 à 16 lettres minuscules ou chiffres.');
  if (typeof empreinteActe1 !== 'string' || !/^[A-Za-z0-9_-]{43,86}$/.test(empreinteActe1)) throw erreur('Empreinte de l’acte n° 1 non valide.');
  return `${nom}-${b64url(sha512(utf8('pays:reseau:v1\n'), utf8(empreinteActe1))).slice(0, 22)}`;
}
// Une reprise décidée par le Conseil de garde fait un nouveau réseau, sans texte libre : ancien identifiant, hauteur
// (8 octets gros-boutistes), empreinte du dernier bloc certifié et empreinte du nouvel ensemble de validateurs (64 octets
// chacune). Après le séparateur, tout est de longueur fixe : aucune écriture ambiguë.
export function identifiantReprise({ ancien, hauteur, dernierBloc, validateurs }) {
  const nom = nomCourt(ancien);
  if (!Number.isSafeInteger(hauteur) || hauteur < 0) throw erreur('Hauteur non valide.');
  const h = new Uint8Array(8);
  new DataView(h.buffer).setBigUint64(0, BigInt(hauteur));
  const bloc = octets(dernierBloc, 'Dernier bloc'), val = octets(validateurs, 'Validateurs');
  if (bloc.length !== 64 || val.length !== 64) throw erreur('Empreintes de 64 octets attendues.');
  return `${nom}-${b64url(sha512(utf8('pays:reprise:v1\n'), utf8(ancien), new Uint8Array([0]), h, bloc, val)).slice(0, 22)}`;
}
// C8 : l'engagement d'une reprise différée, sans A en clair. A (32 octets), graine v1 (32), empreinte ML-DSA de B (64).
export function engagementReprise(installationA, graineV1, empreinteB) {
  const a = octets(installationA, 'Installation'), g = graine32(graineV1, 'Graine v1'), e = octets(empreinteB, 'Empreinte');
  if (a.length !== 32 || e.length !== 64) throw erreur('Engagement : installation de 32 octets et empreinte de 64 octets attendues.');
  return b64url(sha512(utf8('pays:engagement:v1\n'), a, g, e));
}

// ——— S8. Ed25519 strict ———
// Une liste de contrôle, pas de la cryptographie maison : encodage canonique (y < p), points de petit ordre refusés pour la
// clé comme pour R, et S < ℓ. La liste noire est celle de libsodium (ed25519_ref10, ge25519_has_small_order), comparée
// bit de signe effacé ; p et p + 1 y figurent aussi, mais l'encodage canonique les écarte déjà.
const P = 2n ** 255n - 19n, ELL = 2n ** 252n + 27742317777372353535851937790883648493n;
const entierLE = (o) => { let n = 0n; for (let i = o.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(o[i]); return n; };
const deHex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
export const PETIT_ORDRE = Object.freeze([0n, 1n, P - 1n,
  entierLE(deHex('26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05')),
  entierLE(deHex('c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a'))]);
const SANS_SIGNE = (1n << 255n) - 1n;
export const pointStrict = (o) => { if (o.length !== 32) return false; const y = entierLE(o) & SANS_SIGNE; return y < P && !PETIT_ORDRE.includes(y); };
export const signatureEd25519Stricte = (sig) => sig.length === 64 && pointStrict(sig.subarray(0, 32)) && entierLE(sig.subarray(32)) < ELL;
export function clePubliqueStricte(publique) {
  try {
    const pub = deb64url(publique, 'Clé publique');
    if (!pointStrict(pub)) return false;
    createPublicKey({ key: Buffer.from(pub), format: 'raw-public', asymmetricKeyType: 'ed25519' });
    return true;
  } catch { return false; }
}
export function verifierEd25519Strict(publique, message, signature) {
  try {
    const pub = octets(publique, 'Clé publique'), sig = octets(signature, 'Signature');
    if (!pointStrict(pub) || !signatureEd25519Stricte(sig)) return false;
    return verify(null, message, createPublicKey({ key: Buffer.from(pub), format: 'raw-public', asymmetricKeyType: 'ed25519' }), sig);
  } catch { return false; }
}
export function verifierMlDsa(publiquePq, message, signaturePq) {
  try {
    const pub = octets(publiquePq, 'Clé post-quantique'), sig = octets(signaturePq, 'Signature post-quantique');
    if (pub.length !== TAILLES.publiquePq || sig.length !== TAILLES.signaturePq) return false;
    return verify(null, message, createPublicKey({ key: Buffer.from(pub), format: 'raw-public', asymmetricKeyType: 'ml-dsa-65' }), sig);   // contexte vide
  } catch { return false; }
}

// ——— C5. Les signatures hybrides et la séparation des domaines ———
// Chaque type d'objet signé a son préfixe : une signature faite pour l'un ne vaut jamais pour un autre. Le contexte
// ML-DSA reste vide (portabilité) : c'est le préfixe qui sépare. Une enveloppe v1 commence par « { » : jamais confondue.
export const DOMAINES = Object.freeze({
  enveloppe: 'pays:enveloppe:v2', bloc: 'pays:bloc:v1', vote: 'pays:vote:v1', acteSource: 'pays:acte-source:v1',
  liaison: 'pays:liaison:v1', noeud: 'pays:noeud:v1', mouvement: 'pays:mouvement:v1', presence: 'pays:presence:v1', paroleProche: 'pays:parole-proche:v1', geste: 'pays:geste:v1',
  // D63 : les messages chiffrés de bout en bout (src/guichet/chiffre-web.js) : la clé publiée, un message, la clé d'un groupe.
  cleMessages: 'pays:cle-messages:v1', messageChiffre: 'pays:message:v1', cleGroupe: 'pays:cle-groupe:v1',
  permis: 'pays:permis:v1',   // S4 : le résultat d'un permis, signé par la clé d'autorité du permis
  cassure: 'pays:cassure:v1', // Règles 9 : une signature sous une clé-piège, la preuve qu'un algorithme est cassé
  // La boîte du créateur (src/boite.js) : ses déclarations publiques, la clé de chiffrement de sa boîte, et ses relevés.
  declaration: 'pays:declaration:v1', cleBoite: 'pays:cle-boite:v1', releveBoite: 'pays:releve-boite:v1',
  // D33 : une version du logiciel, signée par le créateur (outils/publier-version.mjs, src/version.js).
  version: 'pays:version:v1',
  // Audit 3 (P1) : la réponse de la source à une lecture signée (le kit la vérifie, une porte la transmet telle quelle).
  lecture: 'pays:lecture:v1',
  // Audit de décembre : le sel d'un texte public (src/socle.js, CONTENUS ; selPublic, plus bas).
  sel: 'pays:sel:v1',
});
const DOMAINES_CONNUS = new Set(Object.values(DOMAINES));
export function messageDomaine(domaine, objet) {
  if (!DOMAINES_CONNUS.has(domaine)) throw erreur(`Domaine de signature inconnu : ${domaine}.`);
  return concat(utf8(`${domaine}\n`), utf8(canoniqueStricte(objet)));
}
const signerOctets = (identite, m) => { const p = prives(identite); return { signature: b64url(sign(null, m, p.ed)), signature_pq: b64url(sign(null, m, p.pq)) }; };
export const signerHybride = (identite, domaine, objet) => signerOctets(identite, messageDomaine(domaine, objet));
// Ed25519 seul, pour un objet léger qui ne va jamais au journal (un pas de marche, § D1).
export const signerEd25519 = (identite, domaine, objet) => b64url(sign(null, messageDomaine(domaine, objet), prives(identite).ed));
// Audit de décembre (GOUVERNANCE-4) : le sel d'un texte public. L'empreinte d'un texte reste au journal pour toujours, même quand il est retiré : sans sel,
// on le retrouverait en essayant des textes probables (un nom, une adresse), et le « Bonjour » retiré à l'un serait refusé à tous. Il se tire de la clé
// de celui qui écrit et du texte : le même texte, réécrit par la même personne, garde la même empreinte ; personne d'autre ne peut le calculer d'avance.
// 16 octets en base64url : le début du SHA-512 de la signature Ed25519 de { empreinte } (celle du texte seul), sous le domaine « pays:sel:v1 ».
export const selPublic = (identite, texte) => b64url(sha512(utf8(signerEd25519(identite, DOMAINES.sel, { empreinte: empreinteContenu(texte) }))).subarray(0, 16));
// Vrai seulement si les DEUX signatures sont bonnes, sur les mêmes octets.
export function verifierHybride({ publique, publiquePq }, domaine, objet, { signature, signature_pq } = {}) {
  let m;
  try { m = messageDomaine(domaine, objet); } catch { return false; }
  return verifierEd25519Strict(publique, m, signature) && verifierMlDsa(publiquePq, m, signature_pq);
}
// Audit de décembre (M2) : la preuve qu'une clé est à celui qui l'annonce. La clé (une clé de visite, déléguée) signe,
// avec ses deux familles, « pays:liaison:v1 » ‖ { genre, reseau, installation (celle qui délègue), cle_ed, cle (l'empreinte
// de sa clé ML-DSA) } : sans son secret, personne ne peut « réserver » la clé publique d'un autre.
export const messageLiaison = ({ reseau, installation, cle_ed: cleEd, cle }) => ({ genre: 'liaison', reseau, installation, cle_ed: cleEd, cle });
export const prouverPossession = (identite, { reseau, installation }) => signerHybride(identite, DOMAINES.liaison, messageLiaison({ reseau, installation, cle_ed: identite.publique, cle: identite.cle }));

// ——— C6. Les contenus détachés ———
// Les textes et les plans voyagent à côté de l'enveloppe, qui ne signe que leur empreinte.
export const NOM_CONTENU = /^[a-z][a-zA-Z0-9_]{0,31}$/;
export const CONTENUS_MAX = 16;   // audit de décembre : huit avant ; un chantier porte ses douze étapes, son titre, son texte et son budget
// Le retour à la ligne y est permis (décision du créateur) ; tout autre caractère de commande reste refusé.
export const empreinteContenu = (valeur) => b64url(sha512(utf8('pays:contenu:v1\0'), utf8(canoniqueContenu(valeur))));
export function empreintesContenus(valeurs) {
  const noms = Object.keys(valeurs || {});
  if (noms.length > CONTENUS_MAX) throw erreur(`${CONTENUS_MAX} contenus au plus par acte.`);
  return Object.fromEntries(noms.map((nom) => { if (!NOM_CONTENU.test(nom)) throw erreur(`Nom de contenu non valide : « ${nom} ».`); return [nom, empreinteContenu(valeurs[nom])]; }));
}
// Les contenus reçus avec une enveloppe : chacun doit être annoncé, présent, et redonner l'empreinte signée.
export function verifierContenus(annonces, recus) {
  const a = annonces || {}, r = recus || {};
  for (const nom of Object.keys(r)) if (!Object.hasOwn(a, nom)) throw erreur(`Contenu « ${nom} » non annoncé dans l’enveloppe.`);
  for (const nom of Object.keys(a)) {
    if (!Object.hasOwn(r, nom)) throw erreur(`Il manque le contenu « ${nom} ».`);
    if (empreinteContenu(r[nom]) !== a[nom]) throw erreur(`Le contenu « ${nom} » ne correspond pas à son empreinte signée.`, 401);
  }
  return true;
}

// ——— C5. L'enveloppe v2 ———
// Une seule clé de plus est admise, et seulement pour lierCle : signature_pq_precedente (C7, la rotation d'une clé), faite
// par la clé ML-DSA précédente sur les mêmes octets. Comme les deux autres signatures, elle est hors de ce qui est signé.
export const CLES_ENVELOPPE_V2 = Object.freeze(['v', 'reseau', 'action', 'installation', 'cle', 'delegation', 'le', 'nonce', 'corps', 'contenus', 'signature', 'signature_pq']);
// Règles 9 : deux clés de plus, hors de ce qui est signé, comme les signatures : la clé de secours SLH-DSA révélée
// (secours, 48 octets) et sa signature des mêmes octets (signature_slh, 16 224 octets). L'enveloppe peut alors faire 36 Ko.
export const CLES_SECOURS = Object.freeze(['secours', 'signature_slh']);
export const TAILLE_CONTENU_V2 = 4096, TAILLE_ENVELOPPE_V2 = 12288, TAILLE_ENVELOPPE_SECOURS = 36_864;   // 4 Ko signés, 12 Ko en tout (36 Ko avec la clé de secours)
export { FRAICHEUR_MS };
// options : contenus (les valeurs détachées, { nom: texte | objet }), delegation (id) et installation (celle du
// titulaire, obligatoire avec une délégation : l'identité qui signe est alors la clé déléguée), maintenant.
// precedente : pour une rotation de clé (lierCle, rang > 1), l'identité de la clé ML-DSA précédente, qui signe aussi les
// mêmes octets (signature_pq_precedente).
// secours : vrai pour joindre la clé de secours SLH-DSA de l'identité et sa signature (règles 9 : une famille gelée, le
// régime d'exception) ; « seul » pour ne joindre QUE la clé de secours (la signature Ed25519 et la ML-DSA sont faites quand
// même : la forme de l'enveloppe ne change pas, c'est l'état qui dit ce qui compte).
export function envelopperV2(identite, reseau, action, corps = {}, { contenus, delegation = null, installation, maintenant = Date.now(), precedente = null, secours: avecSecours = false, nonce = b64url(randomBytes(TAILLES.nonce)) } = {}) {
  if (delegation !== null && !installation) throw erreur('Une enveloppe déléguée porte l’installation de son titulaire.');
  const contenu = {
    v: 2, reseau, action, installation: delegation === null ? identite.publique : installation, cle: identite.cle,
    delegation, le: maintenant, nonce, corps,
    contenus: contenus && Object.keys(contenus).length ? empreintesContenus(contenus) : undefined,
  };
  if (contenu.contenus === undefined) delete contenu.contenus;
  const m = messageDomaine(DOMAINES.enveloppe, contenu);
  if (m.length - DOMAINES.enveloppe.length - 1 > TAILLE_CONTENU_V2) throw erreur(`Requête trop grande (${TAILLE_CONTENU_V2} octets signés au plus) : passez les textes longs en contenus détachés.`, 413);
  const signatures = signerOctets(identite, m);
  if (precedente) signatures.signature_pq_precedente = b64url(sign(null, m, prives(precedente).pq));
  if (avecSecours) { signatures.secours = cleSecours(identite).publique; signatures.signature_slh = signerSecours(identite, m); }
  return { ...contenu, ...signatures };
}

// La forme exacte, champ par champ : toute clé inconnue est refusée, rien n'est corrigé.
const B64 = (n) => new RegExp(`^[A-Za-z0-9_-]{${n}}$`);
const LONG = { installation: B64(43), cle: B64(86), nonce: B64(22), signature: B64(86), signature_pq: B64(4412), empreinte: B64(86), secours: B64(64), signature_slh: B64(21632) };
const simple = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function forme(e) {
  if (!simple(e)) throw erreur('Requête illisible.');
  for (const k of Object.keys(e)) if (!CLES_ENVELOPPE_V2.includes(k) && !CLES_SECOURS.includes(k) && !(k === 'signature_pq_precedente' && e.action === 'lierCle')) throw erreur(`Champ inconnu « ${k} » dans l’enveloppe.`);
  if (e.v !== 2) throw erreur('Enveloppe v2 attendue.');
  if (!reseauValide(e.reseau)) throw erreur('Identifiant de réseau non valide.');
  if (typeof e.action !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(e.action)) throw erreur('Action non valide.');
  for (const k of ['installation', 'cle', 'nonce']) if (typeof e[k] !== 'string' || !LONG[k].test(e[k])) throw erreur(`Requête mal formée (${k}).`);
  if (e.delegation !== null && !(Number.isSafeInteger(e.delegation) && e.delegation > 0)) throw erreur('Requête mal formée (delegation).');
  if (!Number.isSafeInteger(e.le)) throw erreur('Requête mal formée (le).');
  if (!simple(e.corps)) throw erreur('Requête mal formée (corps).');
  if (e.contenus !== undefined) {
    if (!simple(e.contenus) || !Object.keys(e.contenus).length || Object.keys(e.contenus).length > CONTENUS_MAX) throw erreur('Requête mal formée (contenus).');
    for (const [nom, emp] of Object.entries(e.contenus)) if (!NOM_CONTENU.test(nom) || typeof emp !== 'string' || !LONG.empreinte.test(emp)) throw erreur(`Requête mal formée (contenu « ${nom} »).`);
  }
  if (typeof e.signature !== 'string' || !LONG.signature.test(e.signature)) throw erreur('Requête mal formée (signature).', 401);
  if (typeof e.signature_pq !== 'string' || !LONG.signature_pq.test(e.signature_pq)) throw erreur('Il manque la signature post-quantique, ou elle est mal formée.', 401);
  if (e.signature_pq_precedente !== undefined && (typeof e.signature_pq_precedente !== 'string' || !LONG.signature_pq.test(e.signature_pq_precedente))) throw erreur('Requête mal formée (signature_pq_precedente).', 401);
  if ((e.secours === undefined) !== (e.signature_slh === undefined)) throw erreur('La clé de secours voyage avec sa signature (secours et signature_slh).', 401);
  if (e.secours !== undefined && (typeof e.secours !== 'string' || !LONG.secours.test(e.secours) || typeof e.signature_slh !== 'string' || !LONG.signature_slh.test(e.signature_slh))) throw erreur('Requête mal formée (clé de secours).', 401);
  for (const k of ['installation', 'cle', 'nonce', 'signature', 'signature_pq', ...(e.signature_pq_precedente ? ['signature_pq_precedente'] : []), ...(e.secours ? CLES_SECOURS : [])]) deb64url(e[k], k);   // écriture canonique exigée
}

// Lit une enveloppe v2 dans l'ordre le moins cher d'abord : taille, forme, réseau, fraîcheur. Le Relais fait ensuite ses
// propres contrôles (installation connue, débits, nonce), puis verifierSignaturesV2. Rend { contenu, message, txid,
// signature, signature_pq }. « e » peut être le texte JSON reçu ou l'objet déjà lu.
export function lireEnveloppeV2(e, { reseau, maintenant = Date.now() } = {}) {
  let texte;
  try { texte = typeof e === 'string' ? e : JSON.stringify(e); } catch { throw erreur('Requête illisible.'); }
  if (typeof texte !== 'string') throw erreur('Requête illisible.');
  if (utf8(texte).length > TAILLE_ENVELOPPE_SECOURS) throw erreur(`Requête trop grande (${TAILLE_ENVELOPPE_V2} octets au plus).`, 413);
  let objet = e;
  if (typeof e === 'string') { try { objet = JSON.parse(e); } catch { throw erreur('Requête illisible.'); } }
  if (utf8(texte).length > TAILLE_ENVELOPPE_V2 && objet?.secours === undefined) throw erreur(`Requête trop grande (${TAILLE_ENVELOPPE_V2} octets au plus).`, 413);
  forme(objet);
  const { signature, signature_pq, signature_pq_precedente, secours: cleDeSecours, signature_slh, ...contenu } = objet;
  const message = messageDomaine(DOMAINES.enveloppe, contenu);
  if (message.length - DOMAINES.enveloppe.length - 1 > TAILLE_CONTENU_V2) throw erreur(`Requête trop grande (${TAILLE_CONTENU_V2} octets signés au plus).`, 413);
  if (!reseauValide(reseau)) throw erreur('Ce Relais n’a pas d’identifiant de réseau.', 500);
  if (contenu.reseau !== reseau) throw erreur('Enveloppe signée pour un autre réseau : rien n’a été fait.', 401);
  if (Math.abs(maintenant - contenu.le) > FRAICHEUR_MS) throw erreur('Requête périmée : vérifiez l’heure de l’ordinateur.', 401);
  return { contenu, message, txid: b64url(sha512(message)), signature, signature_pq, ...(signature_pq_precedente ? { signature_pq_precedente } : {}), ...(cleDeSecours ? { secours: cleDeSecours, signature_slh } : {}) };
}
// Les deux signatures, toutes deux obligatoires. La clé ML-DSA vient de l'ÉTAT (table cles_pq ou delegations), jamais de
// l'enveloppe : on vérifie seulement que son empreinte est bien celle que l'enveloppe annonce. publiqueEd : la clé Ed25519
// qui signe (celle de l'installation, ou celle d'une délégation).
export function verifierSignaturesV2(lue, { publiquePq, publiqueEd = lue.contenu.installation } = {}) {
  let empreinte;
  try { empreinte = empreinteCle(ALGO_PQ, publiquePq); } catch { throw erreur('Clé post-quantique inconnue pour cette installation.', 401); }
  if (empreinte !== lue.contenu.cle) throw erreur('La clé post-quantique ne correspond pas à celle de l’enveloppe.', 401);
  if (!verifierEd25519Strict(publiqueEd, lue.message, lue.signature)) throw erreur('Signature refusée.', 401);
  if (!verifierMlDsa(publiquePq, lue.message, lue.signature_pq)) throw erreur('Signature post-quantique refusée.', 401);
  return lue;
}
export const ouvrirEnveloppeV2 = (e, { reseau, publiquePq, publiqueEd, maintenant } = {}) => verifierSignaturesV2(lireEnveloppeV2(e, { reseau, maintenant }), { publiquePq, publiqueEd });

// ——— C1. Les vecteurs figés et l'auto-test du démarrage ———
// Graine 0x07 (32 fois l'octet 7), vérifiés identiques dans Node 24.18 et Chromium 156.
export const VECTEURS = Object.freeze({
  graine: '07'.repeat(32),
  graineEd25519: 'e35de9a534f7592a5c2d156815e0da7df1868ad8cdbc99d76215d4f8e4cdd692',
  graineMlDsa65: 'dcd82b005f02a2923cc4f7d355db4abd7b58e73aa3732aa43152753e721ebbad',
  publiqueEd25519: '987ee367bbb3155c258382caad5593d5ee870cdd7999f4fd94d72c068855ce5d',
  sha256PubliquePq: 'a5fdd50bfe38962a6942089ce2874f34d318789eec979fe7491f1b4b494e66db',
  sha256PubliquePqV1: '5ff3efabc7cf7b5859b0b73ee444a87a7cb375f5efbbffce7b45ea1d1bdb817a',
  phrase: ['bamab', ...Array(16).fill('bisal'), 'lafim'].join(' '),
  refuseeEd25519: 'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  // Règles 9 : l'engagement de la clé de secours SLH-DSA-SHA2-192s de la graine 0x07 (src/slh-dsa.js, vérifié contre
  // OpenSSL par tests/slh-dsa.test.js, et identique dans le navigateur).
  engagementSecours: 'CgP-3GWe6cRXhM42jE97ZzlTlzdWulSbTg2nHuN3SpfZ4g0vL8ucD64yqha2q_DTwW3F8lw0o0snalpt5fJdRw',
});
// Tourne au démarrage, à la source comme chez les miroirs : s'il échoue, le Relais refuse de démarrer.
export function autoTestPq() {
  const echec = (quoi) => { throw new Error(`Auto-test post-quantique échoué (${quoi}) : cette machine ne signe pas comme les autres. Le Relais ne démarre pas.`); };
  const g = deHex(VECTEURS.graine), d = deriverGraines(g);
  if (hex(d.ed25519) !== VECTEURS.graineEd25519 || hex(d.mlDsa65) !== VECTEURS.graineMlDsa65) echec('dérivation');
  const id = identiteDepuisGraine(g);
  if (hex(deb64url(id.publique)) !== VECTEURS.publiqueEd25519) echec('clé Ed25519');
  if (hex(sha256(deb64url(id.publiquePq))) !== VECTEURS.sha256PubliquePq) echec('clé ML-DSA-65');
  if (hex(sha256(brute(priveePq(graineV1VersPq(g))))) !== VECTEURS.sha256PubliquePqV1) echec('clé ML-DSA-65 v1');
  if (phraseV2(g) !== VECTEURS.phrase || lirePhrase(VECTEURS.phrase).graine !== id.graine) echec('phrase v2');
  if (clePubliqueStricte(VECTEURS.refuseeEd25519)) echec('Ed25519 strict');
  if (cleSecours(id).empreinte !== VECTEURS.engagementSecours) echec('clé de secours SLH-DSA');
  const reseau = identifiantReseau('essai', '0'.repeat(64)), le = 1_800_000_000_000;
  const e = envelopperV2(id, reseau, 'autoTest', { n: 1 }, { maintenant: le });
  const ouvre = (x) => { try { ouvrirEnveloppeV2(x, { reseau, publiquePq: id.publiquePq, maintenant: le }); return true; } catch { return false; } };
  if (!ouvre(e)) echec('enveloppe');
  const pq = deb64url(e.signature_pq); pq[0] ^= 1;
  if (ouvre({ ...e, signature_pq: b64url(pq) }) || ouvre({ ...e, corps: { n: 2 } })) echec('enveloppe falsifiée acceptée');
  return true;
}
