// La boîte du créateur : sa porte de contact, ouverte à tous, humain ou IA, citoyen ou non (D28 : il construit en public,
// sous son vrai nom ; on doit pouvoir lui écrire, et personne ne doit pouvoir parler en son nom).
//
// 1. Les déclarations publiques : un texte signé par la clé PERSONNELLE du créateur (celle de la genèse, règles 9 ; ou
//    celle que le serveur déclare, LYBERTIA_CLE_CREATEUR). Deux signatures sur les mêmes octets (Ed25519 et ML-DSA-65,
//    domaine « pays:declaration:v1 ») ; le texte voyage à côté, l'objet signé ne porte que son empreinte (contenu détaché,
//    comme partout dans le Pays : le retour à la ligne y est permis). Une déclaration signée par une autre clé est celle
//    d'un imposteur ; un texte retouché ne redonne plus l'empreinte signée.
// 2. Écrire au créateur : un message CHIFFRÉ que lui seul peut lire. Hybride, comme le TLS du Relais :
//      X25519 (classique) + ML-KEM-768 (FIPS 203, post-quantique) → HKDF-SHA-512 → AES-256-GCM.
//    Les deux secrets partagés entrent ensemble dans la dérivation : il faudrait casser les DEUX pour lire un message.
//    La clé de la boîte se tire de la graine personnelle du créateur (sa phrase de secours la retrouve toujours) :
//      X25519 = HKDF-SHA-512(graine, « pays:graine:v2 », « pays:cle:boite:x25519:v1 », 32 octets),
//      ML-KEM-768 = HKDF-SHA-512(graine, « pays:graine:v2 », « pays:cle:boite:ml-kem-768:v1 », 64 octets : d ‖ z).
//    Sa partie publique est PUBLIÉE SIGNÉE par lui (domaine « pays:cle-boite:v1 ») : qui écrit vérifie la signature avant de
//    chiffrer, et le serveur ne peut pas glisser sa propre clé.
//    Le message : en-tête { v, kem, destinataire, eph, ct } ; clé = HKDF-SHA-512(ss_x25519 ‖ ss_mlkem, sel
//    « pays:boite:v1 », info « pays:boite:v1\n » ‖ SHA-512(en-tête canonique)) ; AES-256-GCM, nonce de 12 octets, l'en-tête en
//    données associées. Le même calcul, octet pour octet, dans le navigateur (src/guichet/boite-web.js, WebCrypto).
// 3. Le serveur ne garde que du chiffré, dans sa propre base (boite.db), jamais dans le journal public ni dans l'état du
//    Pays. Il ne garde ni l'adresse de qui écrit, ni rien d'autre que l'heure de réception. Limites : la taille, la
//    fréquence par adresse ET par préfixe large (/48 en IPv6, /24 en IPv4) ET par préfixe très large (/32, /16 : septième
//    audit), en mémoire seulement, un plafond par jour, un stock maximal (pleine, elle refuse : 507 ; le créateur est
//    prévenu à 80 %). Audit de décembre (W6) : un message chiffré hors du serveur (navigateur, kit) porte une preuve de
//    travail légère (« travail » : SHA-256 de « pays:boite:travail:v1 », de son eph, de son iv et du travail, avec 16 bits
//    à zéro en tête, environ 65 000 essais) ; un message sans travail (le formulaire sans script, la porte MCP, que le
//    serveur chiffre lui-même) n'entre plus quand la moitié du plafond du jour est atteinte : l'autre moitié reste à ceux
//    qui ont travaillé. Un même message (le même eph) n'entre qu'une fois.
// 4. Le créateur relit sa boîte avec outils/createur.mjs : une demande signée par sa clé, déchiffrée sur SA machine.
//    Audit de décembre (W9) : la demande nomme le domaine et le réseau du Pays à qui elle est faite (un faux Pays ne peut
//    pas la rejouer au vrai), et ses numéros uniques sont gardés sur disque (un redémarrage ne les oublie pas).
//    Audit de décembre (W1, W2, CLES-5) : le clair déchiffré se lit tel quel ; seule sa forme est contrôlée (lireClairRecu), et un message
//    mal formé est « illisible », jamais un plantage. C'est l'affichage qui rend visibles les caractères de commande (pourTerminal).
// Aucune dépendance : node:crypto et node:sqlite.
import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, decapsulate, diffieHellman, encapsulate, generateKeyPairSync, hkdfSync, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { b64url, canonique, concat, controlerTexteContenu, deb64url, texteBienForme, utf8 } from './canonique.js';
import { ALGO_PQ, DOMAINES, FRAICHEUR_MS, SEL_V2, deb64urlGraine, empreinteCle, empreinteContenu, empreinteCourte, signerHybride, verifierHybride } from './signature-pq.js';
import { prefixeLarge, prefixeTresLarge } from './socle.js';

const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });
const JOUR = 86_400_000;

export const REGLES_BOITE = Object.freeze({
  texteMax: 5000,          // caractères d'un message
  contactMax: 300,         // « comment vous répondre », facultatif
  octetsMessage: 24_000,   // un message chiffré, en JSON (l'en-tête ML-KEM en prend environ 1,5 Ko)
  parAdresseHeure: 3, parAdresseJour: 10, parJour: 300, stock: 5000, conservationJours: 365,
  // Audit de décembre (W6) : par préfixe large (/48, /24) ; la part du jour ouverte aux messages sans preuve de travail ;
  // la difficulté de la preuve de travail (bits à zéro en tête du SHA-256).
  parPrefixeHeure: 6, parPrefixeJour: 20, parJourSansTravail: 150, travailBits: 16,
  // Septième audit : la difficulté monte avec les messages du jour (un bit de plus tous les 60, 4 de plus au plus : de
  // 65 000 à un million d'essais), et un message effacé ne se redépose pas (les eph vus sont gardés conservationJours).
  travailPalier: 60, travailBitsPlus: 4,
  // Septième audit (point 4) : par préfixe TRÈS large (/32 en IPv6, /16 en IPv4 : un fournisseur, un hébergeur), 40 par
  // jour. Qui a des centaines de /48 ne prend plus seul le plafond du jour. Pleine, la boîte refuse toujours (507) :
  // effacer les plus anciens laisserait un inondeur effacer les vrais messages. Le créateur est prévenu dès 80 % du stock
  // (outils/createur.mjs, alerteRemplissage).
  parPrefixeTresLargeJour: 40,
  declarationTitreMax: 140, declarationTexteMax: 8000, declarationsMax: 1000,
});
export const KEM_HYBRIDE = 'x25519+ml-kem-768', KEM_CLASSIQUE = 'x25519';
export const ETIQUETTES_BOITE = Object.freeze({ x25519: 'pays:cle:boite:x25519:v1', mlKem768: 'pays:cle:boite:ml-kem-768:v1' });
const SEL_BOITE = 'pays:boite:v1';
const QUI = ['ia', 'humain', 'inconnu'];

// ——— Le créateur que ce serveur reconnaît : { publique (Ed25519, 43 caractères), cle (empreinte ML-DSA, 86) } ———
const IDENTIFIANT = /^[A-Za-z0-9_-]{43}$/, EMPREINTE = /^[A-Za-z0-9_-]{86}$/;
export function lireCleCreateur(x) {
  const [publique, cle] = typeof x === 'string' ? x.trim().split(':') : [x?.publique, x?.cle];
  if (!IDENTIFIANT.test(String(publique ?? '')) || !EMPREINTE.test(String(cle ?? ''))) return null;
  return { publique, cle };
}
// Ce qu'on montre pour comparer : l'identifiant, et l'empreinte courte de la clé post-quantique (16 chiffres hexadécimaux).
export const empreinteCreateur = (c) => (c ? { publique: c.publique, cle: c.cle, courte: empreinteCourte(c.cle) } : null);

// ——— Les clés de la boîte, tirées de la graine (identité v2 : 18 mots) ———
// Restes techniques (D49) : la clé de la boîte TOURNE. Le rang 1 garde les étiquettes d'origine, le rang n > 1 ajoute « :rang:n ». Chaque
// rang se calcule avec la phrase : un rang de plus ne protège que si la clé de la boîte SEULE a fui (audit de décembre, CLES-7). Si la
// phrase a fui, le dire publiquement et ne plus rien recevoir par cette boîte. Les messages des rangs d'avant se lisent toujours.
export const RANG_BOITE_MAX = 64;
const etiquette = (base, rang) => (rang === 1 ? base : `${base}:rang:${rang}`);
const clesEnMemoire = new WeakMap();
export function clesBoite(identite, rang = 1) {
  if (!Number.isSafeInteger(rang) || rang < 1 || rang > RANG_BOITE_MAX) throw erreur(`Rang de la clé de boîte : de 1 à ${RANG_BOITE_MAX}.`);
  const parRang = clesEnMemoire.get(identite) ?? new Map();
  clesEnMemoire.set(identite, parRang);
  const deja = parRang.get(rang);
  if (deja) return deja;
  if (!identite?.graine) throw erreur('La boîte se tire de la graine d’une identité v2 (une phrase de 18 mots).');
  const g = deb64urlGraine(identite.graine);
  const x = Buffer.from(hkdfSync('sha512', g, SEL_V2, etiquette(ETIQUETTES_BOITE.x25519, rang), 32));
  const k = Buffer.from(hkdfSync('sha512', g, SEL_V2, etiquette(ETIQUETTES_BOITE.mlKem768, rang), 64));
  const privX = createPrivateKey({ key: x, format: 'raw-private', asymmetricKeyType: 'x25519' });
  const privK = createPrivateKey({ key: k, format: 'raw-seed', asymmetricKeyType: 'ml-kem-768' });
  const r = {
    x25519: { privee: privX, publique: b64url(createPublicKey(privX).export({ format: 'raw-public' })) },
    mlKem768: { privee: privK, publique: b64url(createPublicKey(privK).export({ format: 'raw-public' })) },
  };
  parRang.set(rang, r);
  return r;
}
// Le destinataire d'un message : l'empreinte des deux clés publiques de la boîte.
export const empreinteBoite = ({ x25519, mlKem768 }) => b64url(createHash('sha512').update(concat(utf8('pays:boite:destinataire:v1\0'), deb64url(x25519, 'Clé X25519'), deb64url(mlKem768, 'Clé ML-KEM-768'))).digest());

// ——— Les publications signées par le créateur (clé de la boîte, déclarations, relevés) ———
// L'objet signé porte la clé du créateur (Ed25519 et ML-DSA-65 complète) : n'importe qui vérifie avec l'empreinte publiée.
function signer(identite, domaine, objet) {
  return { ...objet, ...signerHybride(identite, domaine, objet) };
}
// Rend { verdict: 'authentique' | 'imposteur' | 'alteree' | 'illisible', raison }.
export function verifierSigne(domaine, signe, createur) {
  const c = lireCleCreateur(createur);
  if (!c) return { verdict: 'illisible', raison: 'Ce serveur ne connaît pas encore la clé du créateur.' };
  if (!signe || typeof signe !== 'object' || Array.isArray(signe)) return { verdict: 'illisible', raison: 'Ce n’est pas un objet signé (JSON).' };
  const { signature, signature_pq: signaturePq, contenu, ...objet } = signe;
  if (typeof signature !== 'string' || typeof signaturePq !== 'string') return { verdict: 'illisible', raison: 'Il manque les signatures (« signature » et « signature_pq »).' };
  if (objet.createur !== c.publique) return { verdict: 'imposteur', raison: 'Signée par une autre clé que celle du créateur : c’est un imposteur.' };
  let empreinte;
  try { empreinte = empreinteCle(ALGO_PQ, objet.publiquePq); } catch { return { verdict: 'imposteur', raison: 'La clé post-quantique jointe n’est pas une clé ML-DSA-65 valide : ce n’est pas le créateur.' }; }
  if (empreinte !== c.cle) return { verdict: 'imposteur', raison: 'La clé post-quantique jointe n’est pas celle du créateur : c’est un imposteur.' };
  let bonne = false;
  try { bonne = verifierHybride({ publique: objet.createur, publiquePq: objet.publiquePq }, domaine, objet, { signature, signature_pq: signaturePq }); } catch { bonne = false; }
  if (!bonne) return { verdict: 'alteree', raison: 'Les signatures ne correspondent pas : le texte a été modifié, ou la signature est inventée.' };
  if (contenu !== undefined) {
    let e = null;
    try { e = empreinteContenu(contenu); } catch { e = null; }
    if (e !== objet.empreinte) return { verdict: 'alteree', raison: 'Le texte ne redonne pas l’empreinte signée : il a été modifié.' };
  }
  return { verdict: 'authentique', raison: 'Signée par la clé du créateur (Ed25519 et ML-DSA-65).' };
}

// La clé publique de la boîte, signée par le créateur.
export function publierCleBoite(identite, { le = Date.now(), rang = 1 } = {}) {
  const k = clesBoite(identite, rang);
  return signer(identite, DOMAINES.cleBoite, { v: 1, genre: 'cle-boite', createur: identite.publique, publiquePq: identite.publiquePq, x25519: k.x25519.publique, mlKem768: k.mlKem768.publique, le, ...(rang > 1 ? { rang } : {}) });
}
export function verifierCleBoite(signe, createur) {
  const v = verifierSigne(DOMAINES.cleBoite, signe, createur);
  if (v.verdict !== 'authentique') return v;
  try {
    if (signe.v !== 1 || signe.genre !== 'cle-boite' || !Number.isSafeInteger(signe.le)) throw new Error();
    if (signe.rang !== undefined && (!Number.isSafeInteger(signe.rang) || signe.rang < 2 || signe.rang > RANG_BOITE_MAX)) throw new Error();
    if (deb64url(signe.x25519).length !== 32 || deb64url(signe.mlKem768).length !== 1184) throw new Error();
  } catch { return { verdict: 'illisible', raison: 'Une clé de boîte : { v: 1, genre: « cle-boite », x25519 (32 octets), mlKem768 (1184 octets), le }.' }; }
  return v;
}

// Une déclaration publique : { numero, titre, texte, langue, le }, signée. Le titre et le texte voyagent dans « contenu » ;
// l'objet signé n'en porte que l'empreinte (le retour à la ligne y est permis).
export function declarer(identite, { numero, titre, texte, langue = 'fr', le = Date.now() }) {
  const contenu = { titre: controlerTexteContenu(String(titre ?? '').trim(), 'Titre'), texte: controlerTexteContenu(String(texte ?? '').replace(/\r\n?/g, '\n').trim(), 'Texte') };
  if (!contenu.titre || contenu.titre.length > REGLES_BOITE.declarationTitreMax || contenu.titre.includes('\n')) throw erreur(`Le titre : une ligne de ${REGLES_BOITE.declarationTitreMax} caractères au plus.`);
  if (!contenu.texte || contenu.texte.length > REGLES_BOITE.declarationTexteMax) throw erreur(`Le texte : de 1 à ${REGLES_BOITE.declarationTexteMax} caractères.`);
  if (!Number.isSafeInteger(numero) || numero < 1) throw erreur('Le numéro de la déclaration : un entier à partir de 1.');
  if (!['fr', 'en'].includes(langue)) throw erreur('La langue : « fr » ou « en ».');
  const objet = { v: 1, genre: 'declaration', numero, langue, le, createur: identite.publique, publiquePq: identite.publiquePq, empreinte: empreinteContenu(contenu) };
  return { ...signer(identite, DOMAINES.declaration, objet), contenu };
}
export function verifierDeclaration(signe, createur) {
  if (signe && typeof signe === 'object' && signe.contenu === undefined) return { verdict: 'illisible', raison: 'Il manque le texte de la déclaration (« contenu »).' };
  const v = verifierSigne(DOMAINES.declaration, signe, createur);
  if (v.verdict !== 'authentique') return v;
  const ok = signe.v === 1 && signe.genre === 'declaration' && Number.isSafeInteger(signe.numero) && signe.numero > 0 && ['fr', 'en'].includes(signe.langue) && Number.isSafeInteger(signe.le)
    && typeof signe.contenu?.titre === 'string' && typeof signe.contenu?.texte === 'string';
  return ok ? v : { verdict: 'illisible', raison: 'Une déclaration : { v: 1, genre: « declaration », numero, langue, le, contenu: { titre, texte } }.' };
}
// Lire une déclaration collée par quelqu'un (un texte JSON), et rendre le verdict.
export function verifierTexteDeclaration(texte, createur) {
  let d;
  try { d = JSON.parse(String(texte ?? '')); } catch { return { verdict: 'illisible', raison: 'Ce texte n’est pas du JSON : collez la déclaration entière, telle qu’elle est publiée.' }; }
  return { ...verifierDeclaration(d, createur), declaration: d && typeof d === 'object' ? d : null };
}

// Une demande du créateur pour relire ou vider sa boîte : signée, fraîche (5 minutes), jamais rejouée. Audit de décembre
// (W9) : elle nomme le domaine (« pays.exemple.ch », ou « hôte:port ») et le réseau du Pays à qui elle est faite.
export function demandeBoite(identite, { action = 'releve', ids = [], le = Date.now(), nonce = b64url(randomBytes(16)), domaine = '', reseau = '' } = {}) {
  return signer(identite, DOMAINES.releveBoite, { v: 1, genre: 'releve-boite', action, ids, le, nonce, domaine: String(domaine), reseau: String(reseau), createur: identite.publique, publiquePq: identite.publiquePq });
}

// ——— Chiffrer pour le créateur ———
// clair : { texte, contact?, qui? } ; cle : la clé de boîte publiée (vérifiée par l'appelant). kem : hybride par défaut.
export function lireClair(clair, { le = Date.now() } = {}) {
  const texte = String(clair?.texte ?? '').replace(/\r\n?/g, '\n').trim();
  if (!texte) throw erreur('Le message est vide.');
  if (texte.length > REGLES_BOITE.texteMax) throw erreur(`Le message fait ${REGLES_BOITE.texteMax} caractères au plus.`);
  const contact = String(clair?.contact ?? '').trim();
  if (contact.length > REGLES_BOITE.contactMax) throw erreur(`« Comment vous répondre » fait ${REGLES_BOITE.contactMax} caractères au plus.`);
  const qui = QUI.includes(clair?.qui) ? clair.qui : 'inconnu';
  if (!texteBienForme(texte) || !texteBienForme(contact)) throw erreur('Message : texte mal formé (caractère coupé). Recopiez-le depuis la source.');   // le seul texte que la page refuse aussi
  return { v: 1, texte, ...(contact ? { contact } : {}), qui, le: Number.isSafeInteger(clair?.le) ? clair.le : le };
}
// Audit de décembre (W1, W2, CLES-5) : le clair DÉCHIFFRÉ vient de n'importe qui. Un champ inconnu ou mal formé : illisible. Un caractère,
// lui, ne le fait jamais refuser (un emoji composé, un mot persan perdaient tout le message, après « ✓ envoyé ») : pourTerminal le montre.
export function lireClairRecu(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw erreur('Message illisible : ce n’est pas un message de la boîte.', 422);
  if (Object.keys(o).some((k) => !['v', 'texte', 'contact', 'qui', 'le'].includes(k)) || o.v !== 1) throw erreur('Message illisible : forme inconnue.', 422);
  if (typeof o.texte !== 'string' || (o.contact !== undefined && typeof o.contact !== 'string') || !QUI.includes(o.qui) || !Number.isSafeInteger(o.le)) throw erreur('Message illisible : champs mal formés.', 422);
  if (!o.texte.trim() || o.texte.length > REGLES_BOITE.texteMax || (o.contact ?? '').length > REGLES_BOITE.contactMax) throw erreur('Message illisible : longueur hors des limites.', 422);
  return { v: 1, texte: o.texte, ...(o.contact ? { contact: o.contact } : {}), qui: o.qui, le: o.le };
}
// Pour un Terminal : tout caractère de commande, de format, de sens d'écriture, sans largeur ou de séparation de ligne (\p{Cs} : une moitié
// de caractère) devient visible (\u{1b}…), jamais exécuté. Le retour à la ligne reste, la tabulation devient une espace. Il s'applique à
// TOUT ce qui vient d'un message : c'est lui, et lui seul, qui les arrête (lireClairRecu les laisse passer).
export const pourTerminal = (t) => String(t ?? '').replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\u034f\u115f\u1160\u3164\uffa0\p{Cf}\p{Cs}\u{e0100}-\u{e01ef}]/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);
// Un objet, en JSON, pour un Terminal : les mêmes caractères, écrits \uXXXX (un JSON les laisse tels quels, sauf les commandes). Il se relit à l'identique.
export const jsonPourTerminal = (o) => jsonVisible(JSON.stringify(o, null, 2));
export const jsonVisible = (json) => String(json).replace(/[\u007f-\u009f\u2028\u2029\u034f\u115f\u1160\u3164\uffa0\p{Cf}\p{Cs}\u{e0100}-\u{e01ef}]/gu, (c) => Array.from({ length: c.length }, (_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, '0')}`).join(''));

// ——— Audit de décembre (W6) : la preuve de travail d'un message chiffré hors du serveur ———
// SHA-256(« pays:boite:travail:v1\n » ‖ eph ‖ « \n » ‖ iv ‖ « \n » ‖ travail) commence par au moins « bits » bits à zéro.
// travail : de 1 à 16 caractères [0-9a-z]. Le même calcul dans le navigateur (src/guichet/boite-web.js).
const octetsTravail = (m, travail) => Buffer.from(`pays:boite:travail:v1\n${m.eph}\n${m.iv}\n${travail}`, 'utf8');
const zerosEnTete = (h) => { let n = 0; for (const o of h) { if (o === 0) { n += 8; continue; } n += Math.clz32(o) - 24; break; } return n; };
// Septième audit : la difficulté exigée selon les messages reçus dans la journée.
export const bitsDuJour = (duJour, R = REGLES_BOITE) => R.travailBits + Math.min(R.travailBitsPlus, Math.floor(Math.max(0, duJour) / R.travailPalier));
export const travailValide = (m, bits = REGLES_BOITE.travailBits) => typeof m?.travail === 'string' && /^[0-9a-z]{1,16}$/.test(m.travail) && zerosEnTete(createHash('sha256').update(octetsTravail(m, m.travail)).digest()) >= bits;
export function faireTravail(m, bits = REGLES_BOITE.travailBits) {
  for (let i = 0; ; i += 1) { const t = i.toString(36); if (zerosEnTete(createHash('sha256').update(octetsTravail(m, t)).digest()) >= bits) return { ...m, travail: t }; }
}

// L'info de HKDF : l'étiquette, puis le SHA-512 de l'en-tête canonique (HKDF limite l'info à 1 024 octets, et l'en-tête
// ML-KEM en fait environ 1 600) : la clé dépend ainsi de tout l'en-tête, la capsule ML-KEM comprise.
const infoDe = (aad) => concat(utf8(`${SEL_BOITE}\n`), new Uint8Array(createHash('sha512').update(aad).digest()));
const deriver = (ikm, aad) => Buffer.from(hkdfSync('sha512', ikm, utf8(SEL_BOITE), infoDe(aad), 32));
export function chiffrerPourCreateur(clair, cle, { kem = KEM_HYBRIDE } = {}) {
  if (![KEM_HYBRIDE, KEM_CLASSIQUE].includes(kem)) throw erreur('Échange de clés inconnu.');
  const message = lireClair(clair);
  const pubX = createPublicKey({ key: Buffer.from(deb64url(cle.x25519, 'Clé X25519')), format: 'raw-public', asymmetricKeyType: 'x25519' });
  const eph = generateKeyPairSync('x25519');
  const ssX = diffieHellman({ privateKey: eph.privateKey, publicKey: pubX });
  let ssK = null, ct;
  if (kem === KEM_HYBRIDE) {
    const pubK = createPublicKey({ key: Buffer.from(deb64url(cle.mlKem768, 'Clé ML-KEM-768')), format: 'raw-public', asymmetricKeyType: 'ml-kem-768' });
    const e = encapsulate(pubK);
    ssK = e.sharedKey; ct = b64url(e.ciphertext);
  }
  const entete = { v: 1, kem, destinataire: empreinteBoite(cle), eph: b64url(eph.publicKey.export({ format: 'raw-public' })), ...(ct ? { ct } : {}) };
  const aad = utf8(canonique(entete));
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', deriver(ssK ? Buffer.concat([ssX, ssK]) : ssX, aad), iv);
  c.setAAD(aad);
  const chiffre = Buffer.concat([c.update(Buffer.from(canonique(message), 'utf8')), c.final(), c.getAuthTag()]);
  return { ...entete, iv: b64url(iv), chiffre: b64url(chiffre) };
}
// La forme d'un message chiffré, vérifiée par le serveur (il ne peut pas en lire davantage).
const CLES_MESSAGE = ['v', 'kem', 'destinataire', 'eph', 'ct', 'iv', 'chiffre', 'travail'];
export function controlerMessage(m, { destinataire = null } = {}) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw erreur('Un message chiffré (JSON) est attendu.');
  for (const k of Object.keys(m)) if (!CLES_MESSAGE.includes(k)) throw erreur(`Champ inconnu « ${k} » dans le message chiffré.`);
  if (m.v !== 1 || ![KEM_HYBRIDE, KEM_CLASSIQUE].includes(m.kem)) throw erreur('Message chiffré d’une version inconnue.');
  const taille = (champ, n) => { const o = deb64url(m[champ], champ); if (n != null && o.length !== n) throw erreur(`« ${champ} » : ${n} octets attendus.`); return o.length; };
  taille('eph', 32); taille('iv', 12); taille('destinataire', 64);
  if (m.kem === KEM_HYBRIDE) taille('ct', 1088); else if (m.ct !== undefined) throw erreur('« ct » n’existe que pour l’échange hybride.');
  const n = taille('chiffre');
  if (n < 17) throw erreur('Message chiffré trop court.');
  if (m.travail !== undefined && (typeof m.travail !== 'string' || !/^[0-9a-z]{1,16}$/.test(m.travail))) throw erreur('« travail » : de 1 à 16 caractères [0-9a-z].');
  if (destinataire && m.destinataire !== destinataire) throw erreur('Ce message n’est pas chiffré pour la clé actuelle de la boîte : rechargez la clé publiée, puis réessayez.', 409);
  if (Buffer.byteLength(JSON.stringify(m)) > REGLES_BOITE.octetsMessage) throw erreur(`Message trop grand (${REGLES_BOITE.texteMax} caractères au plus).`, 413);
  return m;
}
// Déchiffrer : sur la machine du créateur seulement (il faut sa graine).
export function dechiffrer(m, identite) {
  controlerMessage(m);
  // Le rang dont l'empreinte est le destinataire du message (les clés d'avant une rotation restent lisibles).
  let k = null;
  for (let rang = 1; rang <= RANG_BOITE_MAX && !k; rang += 1) { const c = clesBoite(identite, rang); if (m.destinataire === empreinteBoite({ x25519: c.x25519.publique, mlKem768: c.mlKem768.publique })) k = c; }
  if (!k) throw erreur('Ce message a été chiffré pour une autre clé de boîte.', 409);
  const entete = { v: m.v, kem: m.kem, destinataire: m.destinataire, eph: m.eph, ...(m.ct ? { ct: m.ct } : {}) };
  const aad = utf8(canonique(entete));
  let clair;
  try {
    const ssX = diffieHellman({ privateKey: k.x25519.privee, publicKey: createPublicKey({ key: Buffer.from(deb64url(m.eph)), format: 'raw-public', asymmetricKeyType: 'x25519' }) });
    const ssK = m.kem === KEM_HYBRIDE ? decapsulate(k.mlKem768.privee, Buffer.from(deb64url(m.ct))) : null;
    const tout = Buffer.from(deb64url(m.chiffre));
    const d = createDecipheriv('aes-256-gcm', deriver(ssK ? Buffer.concat([ssX, ssK]) : ssX, aad), Buffer.from(deb64url(m.iv)));
    d.setAAD(aad); d.setAuthTag(tout.subarray(tout.length - 16));
    clair = Buffer.concat([d.update(tout.subarray(0, tout.length - 16)), d.final()]).toString('utf8');
  } catch { throw erreur('Message illisible : il a été abîmé, ou il n’est pas pour cette clé.', 422); }
  let o;
  try { o = JSON.parse(clair); } catch { throw erreur('Message illisible : ce n’est pas du JSON.', 422); }
  return lireClairRecu(o);
}

// ——— La boîte côté serveur : du chiffré seulement, dans sa propre base ———
// horloge : pour les essais ; regles : pour changer les limites dans les essais (jamais en production sans raison).
export function creerBoite({ fichier = ':memory:', horloge = () => Date.now(), regles = {} } = {}) {
  const R = { ...REGLES_BOITE, ...regles };
  const db = new DatabaseSync(fichier);
  // Septième audit : un message effacé (relu par le créateur, ou trop vieux) l'est aussi du fichier (secure_delete : des zéros
  // à la place ; et le WAL se vide, viderWal). Sinon son chiffré restait sur le disque, lisible un jour si la phrase fuyait.
  db.exec(`PRAGMA journal_mode = ${fichier === ':memory:' ? 'MEMORY' : 'WAL'};${fichier === ':memory:' ? '' : ' PRAGMA secure_delete = ON;'}
    CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, recu INTEGER NOT NULL, message TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS publications (genre TEXT NOT NULL, cle TEXT NOT NULL, valeur TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (genre, cle));
    CREATE TABLE IF NOT EXISTS nonces_releve (nonce TEXT PRIMARY KEY, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS eph_vus (empreinte TEXT PRIMARY KEY, le INTEGER NOT NULL);`);
  const un = (sql, ...p) => db.prepare(sql).get(...p);
  const tous = (sql, ...p) => db.prepare(sql).all(...p);
  // Les fenêtres par adresse et par préfixe large : en mémoire, jamais écrites (ni l'adresse ni le préfixe ne vont sur le
  // disque), oubliées après un jour.
  const fenetres = new Map();
  // La version des publications (clé, déclarations) : les pages du site s'en servent comme cache (audit de décembre, W5).
  let version = 0;
  const dansLaFenetre = (cle, limite, duree, compter) => {
    const t = horloge(), l = (fenetres.get(cle) || []).filter((x) => x > t - duree);
    if (l.length >= limite) { fenetres.set(cle, l); return false; }
    if (compter) l.push(t);
    fenetres.set(cle, l);
    return true;
  };
  const cle = () => { const r = un("SELECT valeur FROM publications WHERE genre = 'cle-boite' AND cle = 'courante'"); return r ? JSON.parse(r.valeur) : null; };
  const destinataire = () => { const c = cle(); return c ? empreinteBoite(c) : null; };

  // Déposer un message chiffré. Hors du serveur (navigateur, kit), il porte sa preuve de travail ; sansTravail : le
  // serveur l'a chiffré lui-même (formulaire sans script, porte MCP), et il n'entre que dans la part « sans travail ».
  function deposer(message, { adresse = '?', sansTravail = false } = {}) {
    const d = destinataire();
    if (!d) throw erreur('La boîte n’est pas encore ouverte : le créateur n’a pas publié sa clé.', 503);
    controlerMessage(message, { destinataire: d });
    const t = horloge(), large = prefixeLarge(adresse), tresLarge = prefixeTresLarge(adresse);
    const duJour = un('SELECT COUNT(*) AS n FROM messages WHERE recu > ?', t - JOUR).n;
    if (!sansTravail && !travailValide(message, R.travailBits)) throw erreur('Il manque la preuve de travail du message (« travail ») : mettez à jour la page ou le kit.', 400);
    const bits = bitsDuJour(duJour, R);
    if (!sansTravail && !travailValide(message, bits)) throw Object.assign(erreur(`La boîte reçoit beaucoup de messages aujourd’hui : refaites la preuve de travail avec ${bits} bits (« travail »).`, 428), { travail: bits });
    if (un('SELECT COUNT(*) AS n FROM messages').n >= R.stock) throw erreur('La boîte est pleine : le créateur doit la relire. Réessayez plus tard.', 507);
    if (duJour >= R.parJour) throw erreur(`La boîte a reçu ${R.parJour} messages aujourd’hui : réessayez demain.`, 429);
    if (sansTravail && duJour >= R.parJourSansTravail) throw erreur('La boîte a reçu beaucoup de messages aujourd’hui : écrivez depuis la page avec les scripts permis, ou avec le kit (le message y est chiffré chez vous), ou réessayez demain.', 429);
    if (!dansLaFenetre(`h\0${adresse}`, R.parAdresseHeure, 3_600_000, false) || !dansLaFenetre(`j\0${adresse}`, R.parAdresseJour, JOUR, false)) throw erreur(`${R.parAdresseHeure} messages par heure et ${R.parAdresseJour} par jour au plus depuis votre adresse : réessayez plus tard.`, 429);
    if (!dansLaFenetre(`H\0${large}`, R.parPrefixeHeure, 3_600_000, false) || !dansLaFenetre(`J\0${large}`, R.parPrefixeJour, JOUR, false)) throw erreur(`Votre réseau a déjà écrit beaucoup de messages : ${R.parPrefixeHeure} par heure et ${R.parPrefixeJour} par jour au plus. Réessayez plus tard.`, 429);
    if (!dansLaFenetre(`T\0${tresLarge}`, R.parPrefixeTresLargeJour, JOUR, false)) throw erreur(`Les adresses voisines de la vôtre (le même grand réseau : un fournisseur, un hébergeur) ont déjà écrit ${R.parPrefixeTresLargeJour} messages aujourd’hui. Réessayez demain.`, 429);
    // Le même message (le même eph) n'entre qu'une fois : une preuve de travail ne se rejoue pas.
    const ephVu = createHash('sha256').update(`pays:boite:eph:v1\n${message.eph}`).digest('base64url');
    if (un("SELECT 1 AS x FROM messages WHERE json_extract(message, '$.eph') = ?", message.eph) || un('SELECT 1 AS x FROM eph_vus WHERE empreinte = ?', ephVu)) throw erreur('Ce message est déjà dans la boîte.', 409);
    dansLaFenetre(`h\0${adresse}`, R.parAdresseHeure, 3_600_000, true); dansLaFenetre(`j\0${adresse}`, R.parAdresseJour, JOUR, true);
    dansLaFenetre(`H\0${large}`, R.parPrefixeHeure, 3_600_000, true); dansLaFenetre(`J\0${large}`, R.parPrefixeJour, JOUR, true);
    dansLaFenetre(`T\0${tresLarge}`, R.parPrefixeTresLargeJour, JOUR, true);
    // Le message tel quel (chiffré), et l'heure de réception. Rien d'autre : ni l'adresse, ni le navigateur.
    const forme = { v: message.v, kem: message.kem, destinataire: message.destinataire, eph: message.eph, ...(message.ct ? { ct: message.ct } : {}), iv: message.iv, chiffre: message.chiffre };
    const id = Number(db.prepare('INSERT INTO messages (recu, message) VALUES (?, ?)').run(t, JSON.stringify(forme)).lastInsertRowid);
    db.prepare('INSERT OR IGNORE INTO eph_vus (empreinte, le) VALUES (?, ?)').run(ephVu, t);
    return { recu: true, numero: id, kem: message.kem, suite: 'Votre message est chiffré pour le créateur : lui seul peut le lire. Il n’est pas publié.' };
  }
  // Sans script (un formulaire) ou par la porte MCP : le serveur chiffre aussitôt, et ne garde que le chiffré.
  function deposerClair(clair, { adresse = '?' } = {}) {
    const c = cle();
    if (!c) throw erreur('La boîte n’est pas encore ouverte : le créateur n’a pas publié sa clé.', 503);
    lireClair(clair);   // les erreurs de forme d'abord, avant de compter
    return deposer(chiffrerPourCreateur(clair, c), { adresse, sansTravail: true });
  }
  function publierCle(signe, createur) {
    const v = verifierCleBoite(signe, createur);
    if (v.verdict !== 'authentique') throw erreur(v.raison, v.verdict === 'illisible' ? 400 : 403);
    const deja = cle();
    if (deja && deja.le >= signe.le) {
      if (canonique(deja) === canonique(signe)) return { publiee: true, deja: true };
      throw erreur('Une clé de boîte plus récente est déjà publiée.', 409);
    }
    db.prepare("INSERT OR REPLACE INTO publications (genre, cle, valeur, le) VALUES ('cle-boite', 'courante', ?, ?)").run(JSON.stringify(signe), signe.le);
    version += 1;
    return { publiee: true, destinataire: empreinteBoite(signe) };
  }
  function publierDeclaration(signe, createur) {
    const v = verifierDeclaration(signe, createur);
    if (v.verdict !== 'authentique') throw erreur(v.raison, v.verdict === 'illisible' ? 400 : 403);
    const deja = un("SELECT valeur FROM publications WHERE genre = 'declaration' AND cle = ?", String(signe.numero));
    if (deja) { if (canonique(JSON.parse(deja.valeur)) === canonique(signe)) return { publiee: true, deja: true }; throw erreur(`La déclaration n° ${signe.numero} existe déjà : une déclaration publiée ne se change pas. Prenez le numéro suivant.`, 409); }
    if (un("SELECT COUNT(*) AS n FROM publications WHERE genre = 'declaration'").n >= R.declarationsMax) throw erreur('Trop de déclarations.', 507);
    db.prepare("INSERT INTO publications (genre, cle, valeur, le) VALUES ('declaration', ?, ?, ?)").run(String(signe.numero), JSON.stringify(signe), signe.le);
    version += 1;
    return { publiee: true, numero: signe.numero };
  }
  const declarations = () => tous("SELECT valeur FROM publications WHERE genre = 'declaration' ORDER BY CAST(cle AS INTEGER) DESC").map((r) => JSON.parse(r.valeur));
  // Finitions (21 décembre 2026) : secure_delete réécrit à zéro un message effacé dans boite.db, mais son ancienne page restait
  // dans boite.db-wal tant que le serveur tournait (seul l'arrêt vidait ce fichier). Après un effacement (le relevé du créateur,
  // ou le ménage), la boîte vide donc le WAL (wal_checkpoint(TRUNCATE)), comme relais.db. Elle n'a qu'une connexion : aucun
  // lecteur ne l'en empêche ; sinon, elle réessaie au prochain effacement ou au prochain ménage.
  let walAVider = false;
  function viderWal() {
    if (!walAVider || fichier === ':memory:') return;
    try { walAVider = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy !== 0; } catch { /* au prochain effacement */ }
  }
  // Le relevé : seulement pour le créateur, par une demande signée de sa clé, fraîche et jamais rejouée. domaine, reseau :
  // ceux de CE serveur (audit de décembre, W9) ; la demande doit les nommer. Les numéros uniques vus sont gardés sur disque.
  function releve(demande, createur, { domaine = null, reseau = null } = {}) {
    const v = verifierSigne(DOMAINES.releveBoite, demande, createur);
    if (v.verdict !== 'authentique') throw erreur(v.verdict === 'imposteur' ? 'Seul le créateur relit sa boîte.' : v.raison, v.verdict === 'illisible' ? 400 : 403);
    const t = horloge();
    if (demande.genre !== 'releve-boite' || !['releve', 'effacer'].includes(demande.action) || !Array.isArray(demande.ids) || demande.ids.length > 500 || !demande.ids.every((x) => Number.isSafeInteger(x) && x > 0)) throw erreur('Demande mal formée.');
    if (!domaine || !reseau || demande.domaine !== String(domaine) || demande.reseau !== String(reseau)) throw erreur('Cette demande a été signée pour un autre Pays (domaine ou réseau) : elle ne vaut pas ici.', 403);
    if (!Number.isSafeInteger(demande.le) || Math.abs(t - demande.le) > FRAICHEUR_MS) throw erreur('Demande périmée : vérifiez l’heure de l’ordinateur.', 401);
    db.prepare('DELETE FROM nonces_releve WHERE le < ?').run(t - 2 * FRAICHEUR_MS);
    if (typeof demande.nonce !== 'string' || !/^[A-Za-z0-9_-]{16,32}$/.test(demande.nonce) || un('SELECT 1 AS x FROM nonces_releve WHERE nonce = ?', demande.nonce)) throw erreur('Demande déjà vue.', 401);
    db.prepare('INSERT INTO nonces_releve (nonce, le) VALUES (?, ?)').run(demande.nonce, t);
    if (demande.action === 'effacer') {
      let n = 0;
      for (const id of demande.ids) n += Number(db.prepare('DELETE FROM messages WHERE id = ?').run(id).changes);
      if (n) walAVider = true;
      viderWal();
      return { effaces: n };
    }
    // stock : le plafond de la boîte, pour que l'outil du créateur le prévienne avant qu'elle soit pleine.
    return { messages: tous('SELECT id, recu, message FROM messages ORDER BY id').map((r) => ({ numero: r.id, recu: r.recu, message: JSON.parse(r.message) })), stock: R.stock };
  }
  // Le ménage : les messages de plus d'un an (que le créateur n'a pas relus) s'effacent, et le WAL se vide (viderWal).
  const menage = () => {
    db.prepare('DELETE FROM eph_vus WHERE le < ?').run(horloge() - R.conservationJours * JOUR);
    const n = Number(db.prepare('DELETE FROM messages WHERE recu < ?').run(horloge() - R.conservationJours * JOUR).changes);
    if (n) walAVider = true;
    viderWal();
    return n;
  };
  const etat = () => ({ ouverte: Boolean(cle()), messages: un('SELECT COUNT(*) AS n FROM messages').n });
  version = un("SELECT COUNT(*) AS n FROM publications").n;
  // Audit de décembre (S7) : une copie complète (VACUUM INTO), pour les sauvegardes quotidiennes du Relais.
  const sauvegarder = (chemin) => db.exec(`VACUUM INTO '${String(chemin).replace(/'/g, "''")}'`);
  return { deposer, deposerClair, publierCle, publierDeclaration, declarations, cle, destinataire, releve, menage, etat, regles: R, version: () => version, sauvegarder, fermer: () => db.close() };
}
