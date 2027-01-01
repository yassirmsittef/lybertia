// Les clés post-quantiques du Pays dans le navigateur (WebCrypto) : le jumeau de src/signature-pq.js, octet pour octet.
// Mêmes dérivations (HKDF-SHA-512), mêmes phrases de 18 mots, mêmes empreintes, adresses et enveloppes v2 : une enveloppe
// signée ici est vérifiée par le Relais, et l'inverse. Seulement SHA-256 et SHA-512 : Chromium n'a pas SHA3.
// Les clés privées sont des CryptoKey NON extractibles (Ed25519 importée par l'en-tête PKCS#8, ML-DSA-65 par « raw-seed »),
// à ranger telles quelles dans IndexedDB ; là où le navigateur n'a pas ML-DSA (Safari, iPhone), pq-web.js prend le relais (D65). Ce module marche aussi dans Node (les tests s'en servent ; ML-DSA y est marqué
// expérimental).
import { b64url, base32, canoniqueContenu, canoniqueStricte, concat, controlerTexte, deb64url, debase32, egaux, utf8 } from '../canonique.js';
import { clesDepuisPhrase } from './signature-web.js';
import { publiqueSlhDsa } from '../slh-dsa.js';
import { imposerLogiciel, moteurPq, paireMlDsa, signerMlDsa, verifierMlDsaBrut } from './pq-web.js';
export { moteurPq };

const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });
const subtil = () => globalThis.crypto.subtle;
const hacher = async (algo, ...parties) => new Uint8Array(await subtil().digest(algo, concat(...parties)));
const sha512 = (...p) => hacher('SHA-512', ...p), sha256 = (...p) => hacher('SHA-256', ...p);
const hex = (o) => Array.from(o, (x) => x.toString(16).padStart(2, '0')).join('');
const deHex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
const octets = (v, champ) => (typeof v === 'string' ? deb64url(v, champ) : new Uint8Array(v));

export const ALGO_ED = 'ed25519', ALGO_PQ = 'ml-dsa-65', ALGO_SLH = 'slh-dsa-sha2-192s';
export const TAILLES = Object.freeze({ graine: 32, publiqueEd: 32, signatureEd: 64, publiquePq: 1952, signaturePq: 3309, empreinte: 64, nonce: 16 });
export const FRAICHEUR_MS = 5 * 60_000;
const ED = { name: 'Ed25519' };

// ——— La dérivation (HKDF-SHA-512) ———
export const SEL_V1 = 'pays:graine:v1', SEL_V2 = 'pays:graine:v2';
export const ETIQUETTES = Object.freeze({ ed25519: 'pays:cle:ed25519:v2', mlDsa65: 'pays:cle:ml-dsa-65:v2', mlKem768: 'pays:cle:ml-kem-768:v2', mlDsa65V1: 'pays:cle:ml-dsa-65:v1',
  slhDsa: 'pays:cle:slh-dsa-sha2-192s:v2', slhDsaV1: 'pays:cle:slh-dsa-sha2-192s:v1' });
async function hkdf(graine, sel, info) {
  const cle = await subtil().importKey('raw', graine, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtil().deriveBits({ name: 'HKDF', hash: 'SHA-512', salt: utf8(sel), info: utf8(info) }, cle, 256));
}
const graine32 = (g, champ = 'Graine') => { const o = octets(g, champ); if (o.length !== 32) throw erreur(`${champ} : 32 octets attendus.`); return o; };
export async function deriverGraines(maitresse) {
  const m = graine32(maitresse, 'Graine maîtresse');
  return { ed25519: await hkdf(m, SEL_V2, ETIQUETTES.ed25519), mlDsa65: await hkdf(m, SEL_V2, ETIQUETTES.mlDsa65), mlKem768: await hkdf(m, SEL_V2, ETIQUETTES.mlKem768) };
}
export const graineV1VersPq = async (graineV1) => hkdf(graine32(graineV1, 'Graine v1'), SEL_V1, ETIQUETTES.mlDsa65V1);
// Règles 9 : l'engagement de la clé de secours SLH-DSA-SHA2-192s, comme src/signature-pq.js. WebCrypto n'a pas SLH-DSA :
// la clé publique se calcule en JavaScript pur (src/slh-dsa.js, FIPS 205, environ 0,2 s), depuis les 72 octets tirés de la
// graine par HKDF-SHA-512 ; seule son empreinte, SHA-512("pays:secours:v1\0" ‖ clé publique), quitte le navigateur. La
// phrase de secours la retrouve toujours. v1 : la graine Ed25519 d'une identité de 17 mots, avec le sel v1.
export async function engagementSecours(graine, { v1 = false } = {}) {
  const cle = await subtil().importKey('raw', graine32(graine, 'Graine'), 'HKDF', false, ['deriveBits']);
  const o = new Uint8Array(await subtil().deriveBits({ name: 'HKDF', hash: 'SHA-512', salt: utf8(v1 ? SEL_V1 : SEL_V2), info: utf8(v1 ? ETIQUETTES.slhDsaV1 : ETIQUETTES.slhDsa) }, cle, 576));
  const publique = publiqueSlhDsa(o.subarray(0, 24), o.subarray(24, 48), o.subarray(48, 72));
  return { algorithme: ALGO_SLH, empreinte: b64url(await sha512(utf8('pays:secours:v1\0'), publique)) };
}
export const nouvelleGraine = () => globalThis.crypto.getRandomValues(new Uint8Array(32));

// Les deux clés privées, non extractibles, et leurs clés publiques brutes.
const ENTETE_PKCS8 = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20];
async function clesEd(graine) {
  const pkcs8 = new Uint8Array([...ENTETE_PKCS8, ...graine]);
  // La clé publique se lit dans l'écriture JWK d'une copie extractible, aussitôt oubliée ; on garde une copie non extractible.
  const { x } = await subtil().exportKey('jwk', await subtil().importKey('pkcs8', pkcs8, ED, true, ['sign']));
  return { privee: await subtil().importKey('pkcs8', pkcs8, ED, false, ['sign']), publique: x };
}
const clesPq = paireMlDsa;   // l'algorithme du navigateur, ou le nôtre (pq-web.js, D65)
// Une identité : { version, reglage, publique, publiquePq, cle, privees: { ed, pq } } (privees : CryptoKey non extractibles).
// La graine n'y est pas : le guichet l'a montrée en phrase de secours, puis l'oublie.
async function assembler(base, ged, gpq) {
  const [ed, pq] = await Promise.all([clesEd(ged), clesPq(gpq)]);
  return { ...base, publique: ed.publique, publiquePq: pq.publique, cle: await empreinteCle(ALGO_PQ, pq.publique), privees: { ed: ed.privee, pq: pq.privee } };
}
export async function identiteDepuisGraine(maitresse, reglage = 0) {
  if (![0, 1, 2].includes(reglage)) throw erreur('Réglage de graine inconnu.');
  const g = await deriverGraines(maitresse);
  return assembler({ version: 2, reglage }, g.ed25519, g.mlDsa65);
}
// Une identité v1 ({ publique, privee } de signature-web.js) reçoit sa clé ML-DSA dérivée de sa graine.
export async function identiteV1(cles) {
  const pkcs8 = deb64url(cles?.privee, 'Clé privée');
  if (pkcs8.length !== 48) throw erreur('Clé privée v1 non valide.');
  const ged = pkcs8.slice(16), identite = await assembler({ version: 1 }, ged, await graineV1VersPq(ged));
  if (identite.publique !== cles.publique) throw erreur('Identité v1 incohérente : la clé privée ne va pas avec la clé publique.');
  return identite;
}

// ——— La phrase de secours v2 (18 mots), la même que dans src/signature-pq.js ———
export const REGLAGES = Object.freeze({ 0: 'identité', 1: 'phrase de visite', 2: 'graine de nœud' });
export const TEXTE_PHRASE_V2 = 'Votre phrase de secours a 18 mots. Notez-les sur papier, dans l’ordre. Qui a cette phrase a votre identité et vos pièces. Personne ne peut vous la rendre.';
const CONSONNES = 'bdfghjklmnprstvz', VOYELLES = 'aiou';
const motDe = (n) => CONSONNES[(n >> 12) & 15] + VOYELLES[(n >> 10) & 3] + CONSONNES[(n >> 6) & 15] + VOYELLES[(n >> 4) & 3] + CONSONNES[n & 15];
const nombreDe = (mot) => {
  const i = [CONSONNES.indexOf(mot[0]), VOYELLES.indexOf(mot[1]), CONSONNES.indexOf(mot[2]), VOYELLES.indexOf(mot[3]), CONSONNES.indexOf(mot[4])];
  if (mot.length !== 5 || i.some((x) => x < 0)) throw erreur(`« ${mot} » n’est pas un mot de la phrase de secours.`);
  return (i[0] << 12) | (i[1] << 10) | (i[2] << 6) | (i[3] << 4) | i[4];
};
const controleV2 = async (entete, graine) => { const h = await sha256(utf8('pays:phrase:v2'), new Uint8Array([entete >> 8, entete & 255]), graine); return (h[0] << 8) | h[1]; };
export async function phraseV2(maitresse, reglage = 0) {
  const g = graine32(maitresse, 'Graine');
  if (![0, 1, 2].includes(reglage)) throw erreur('Réglage de phrase inconnu.');
  const entete = (2 << 8) | reglage, mots = [motDe(entete)];
  for (let i = 0; i < 32; i += 2) mots.push(motDe((g[i] << 8) | g[i + 1]));
  return [...mots, motDe(await controleV2(entete, g))].join(' ');
}
export async function lirePhrase(phrase, { reglages = [0] } = {}) {
  const mots = String(phrase || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (mots.length === 17) {
    if (!reglages.includes(0)) throw erreur('Cette phrase est celle d’une identité : elle ne sert pas ici.');
    return identiteV1(await clesDepuisPhrase(mots.join(' ')));   // la lecture v1, inchangée
  }
  const { graine, reglage } = await graineDePhrase(mots.join(' '), { reglages });
  return identiteDepuisGraine(graine, reglage);
}
// La graine d'une phrase de 18 mots (contrôlée), pour recalculer ce qui en dépend (la clé de secours, règles 9).
export async function graineDePhrase(phrase, { reglages = [0] } = {}) {
  const mots = String(phrase || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (mots.length !== 18) throw erreur(`La phrase de secours compte 17 ou 18 mots (reçu : ${mots.length}).`);
  const n = mots.map(nombreDe), entete = n[0], graine = new Uint8Array(32);
  n.slice(1, 17).forEach((x, i) => { graine[i * 2] = x >> 8; graine[i * 2 + 1] = x & 255; });
  if (n[17] !== await controleV2(entete, graine)) throw erreur('Phrase de secours incorrecte : un mot est mal copié.');
  const version = entete >> 8, reglage = entete & 255;
  if (version !== 2 || !(reglage in REGLAGES)) throw erreur('Phrase de secours d’une version inconnue : mettez à jour votre guichet.');
  if (!reglages.includes(reglage)) throw erreur(`Cette phrase est une ${REGLAGES[reglage]} : elle ne sert pas ici.`);
  return { graine, reglage };
}

// ——— L'empreinte de clé, l'adresse, le réseau ———
const LONGUEURS_PUBLIQUES = { [ALGO_ED]: TAILLES.publiqueEd, [ALGO_PQ]: TAILLES.publiquePq };
export async function empreinteCle(algo, publique) {
  if (!(algo in LONGUEURS_PUBLIQUES)) throw erreur(`Algorithme de clé inconnu : ${algo}.`);
  const pub = octets(publique, 'Clé publique');
  if (pub.length !== LONGUEURS_PUBLIQUES[algo]) throw erreur(`Clé publique ${algo} : ${LONGUEURS_PUBLIQUES[algo]} octets attendus.`);
  return b64url(await sha512(utf8('pays:cle:v1\0'), utf8(algo), new Uint8Array([0]), pub));
}
export const empreinteCourte = (empreinte) => hex(octets(empreinte, 'Empreinte').subarray(0, 8)).match(/.{4}/g).join('-');

export const RESEAU = /^([a-z][a-z0-9]{0,15})-[A-Za-z0-9_-]{22}$/;
export const reseauValide = (r) => typeof r === 'string' && RESEAU.test(r);
export const nomCourt = (reseau) => { const m = RESEAU.exec(String(reseau)); if (!m) throw erreur('Identifiant de réseau non valide.'); return m[1]; };
export const prefixeAdresse = (reseau) => (nomCourt(reseau) === 'pays' ? 'pays1' : 'essai1');
export const EMPREINTE_TRESOR = new Uint8Array(64);
export async function adresse({ reseau, titulaire, empreinte }) {
  const prefixe = prefixeAdresse(reseau);
  controlerTexte(titulaire, 'Titulaire');
  const e = octets(empreinte, 'Empreinte de clé');
  if (e.length !== 64) throw erreur('Empreinte de clé : 64 octets attendus.');
  const charge = (await sha512(utf8('pays:adresse:v1\n'), utf8(reseau), new Uint8Array([0]), utf8(titulaire), new Uint8Array([0]), e)).subarray(0, 32);
  const controle = (await sha256(utf8('pays:controle:v1'), utf8(prefixe), charge)).subarray(0, 4);
  return prefixe + base32(concat(charge, controle));
}
export const adresseTresor = (reseau) => adresse({ reseau, titulaire: 'tresor', empreinte: EMPREINTE_TRESOR });
export async function lireAdresse(texte, reseau) {
  const prefixe = prefixeAdresse(reseau), t = String(texte ?? '');
  const brut = t.startsWith(prefixe) ? debase32(t.slice(prefixe.length)) : null;
  if (!brut || brut.length !== 36 || !egaux((await sha256(utf8('pays:controle:v1'), utf8(prefixe), brut.subarray(0, 32))).subarray(0, 4), brut.subarray(32))) {
    throw erreur('Adresse mal copiée : vérifiez-la lettre par lettre.');
  }
  return t;
}
export async function identifiantReseau(nom, empreinteActe1) {
  if (!/^[a-z][a-z0-9]{0,15}$/.test(String(nom))) throw erreur('Nom court du réseau : 1 à 16 lettres minuscules ou chiffres.');
  if (typeof empreinteActe1 !== 'string' || !/^[A-Za-z0-9_-]{43,86}$/.test(empreinteActe1)) throw erreur('Empreinte de l’acte n° 1 non valide.');
  return `${nom}-${b64url(await sha512(utf8('pays:reseau:v1\n'), utf8(empreinteActe1))).slice(0, 22)}`;
}
export async function engagementReprise(installationA, graineV1, empreinteB) {
  const a = octets(installationA, 'Installation'), g = graine32(graineV1, 'Graine v1'), e = octets(empreinteB, 'Empreinte');
  if (a.length !== 32 || e.length !== 64) throw erreur('Engagement : installation de 32 octets et empreinte de 64 octets attendues.');
  return b64url(await sha512(utf8('pays:engagement:v1\n'), a, g, e));
}

// ——— Ed25519 strict (la même liste de contrôle que src/signature-pq.js) ———
const P = 2n ** 255n - 19n, ELL = 2n ** 252n + 27742317777372353535851937790883648493n;
const entierLE = (o) => { let n = 0n; for (let i = o.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(o[i]); return n; };
export const PETIT_ORDRE = Object.freeze([0n, 1n, P - 1n,
  entierLE(deHex('26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05')),
  entierLE(deHex('c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a'))]);
const SANS_SIGNE = (1n << 255n) - 1n;
export const pointStrict = (o) => { if (o.length !== 32) return false; const y = entierLE(o) & SANS_SIGNE; return y < P && !PETIT_ORDRE.includes(y); };
export const signatureEd25519Stricte = (sig) => sig.length === 64 && pointStrict(sig.subarray(0, 32)) && entierLE(sig.subarray(32)) < ELL;
export async function clePubliqueStricte(publique) {
  try {
    const pub = deb64url(publique, 'Clé publique');
    if (!pointStrict(pub)) return false;
    await subtil().importKey('raw', pub, ED, false, ['verify']);
    return true;
  } catch { return false; }
}
export async function verifierEd25519Strict(publique, message, signature) {
  try {
    const pub = octets(publique, 'Clé publique'), sig = octets(signature, 'Signature');
    if (!pointStrict(pub) || !signatureEd25519Stricte(sig)) return false;
    return await subtil().verify(ED, await subtil().importKey('raw', pub, ED, false, ['verify']), sig, message);
  } catch { return false; }
}
export async function verifierMlDsa(publiquePq, message, signaturePq) {
  try {
    const pub = octets(publiquePq, 'Clé post-quantique'), sig = octets(signaturePq, 'Signature post-quantique');
    if (pub.length !== TAILLES.publiquePq || sig.length !== TAILLES.signaturePq) return false;
    return await verifierMlDsaBrut(pub, message, sig);
  } catch { return false; }
}

// ——— Les signatures hybrides et la séparation des domaines ———
export const DOMAINES = Object.freeze({
  enveloppe: 'pays:enveloppe:v2', bloc: 'pays:bloc:v1', vote: 'pays:vote:v1', acteSource: 'pays:acte-source:v1',
  liaison: 'pays:liaison:v1', noeud: 'pays:noeud:v1', mouvement: 'pays:mouvement:v1',
  permis: 'pays:permis:v1',
  // La boîte du créateur (src/boite.js, src/site/boite-web.js) : ses déclarations et la clé de sa boîte, vérifiées ici.
  declaration: 'pays:declaration:v1', cleBoite: 'pays:cle-boite:v1', releveBoite: 'pays:releve-boite:v1',
  // D63 : les messages chiffrés de bout en bout (chiffre-web.js).
  cleMessages: 'pays:cle-messages:v1', messageChiffre: 'pays:message:v1', cleGroupe: 'pays:cle-groupe:v1',
  sel: 'pays:sel:v1',   // le sel d'un texte public (src/signature-pq.js)
});
const DOMAINES_CONNUS = new Set(Object.values(DOMAINES));
export function messageDomaine(domaine, objet) {
  if (!DOMAINES_CONNUS.has(domaine)) throw erreur(`Domaine de signature inconnu : ${domaine}.`);
  return concat(utf8(`${domaine}\n`), utf8(canoniqueStricte(objet)));
}
async function signerOctets(identite, m) {
  const [ed, pq] = await Promise.all([subtil().sign(ED, identite.privees.ed, m), signerMlDsa(identite.privees.pq, m)]);
  return { signature: b64url(new Uint8Array(ed)), signature_pq: b64url(pq) };
}
export const signerHybride = (identite, domaine, objet) => signerOctets(identite, messageDomaine(domaine, objet));
// Ed25519 seul (comme signerEd25519 de src/signature-pq.js).
export const signerEd25519 = async (identite, domaine, objet) => b64url(new Uint8Array(await subtil().sign(ED, identite.privees.ed, messageDomaine(domaine, objet))));
// Le sel d'un texte public (comme selPublic de src/signature-pq.js). Un navigateur dont les signatures Ed25519 varient tire un autre sel chaque fois : rien
// d'autre ne change.
export const selPublic = async (identite, texte) => b64url((await sha512(utf8(await signerEd25519(identite, DOMAINES.sel, { empreinte: await empreinteContenu(texte) })))).subarray(0, 16));
export async function verifierHybride({ publique, publiquePq }, domaine, objet, { signature, signature_pq } = {}) {
  let m;
  try { m = messageDomaine(domaine, objet); } catch { return false; }
  return (await verifierEd25519Strict(publique, m, signature)) && (await verifierMlDsa(publiquePq, m, signature_pq));
}

// ——— Les contenus détachés ———
export const NOM_CONTENU = /^[a-z][a-zA-Z0-9_]{0,31}$/;
export const CONTENUS_MAX = 16;
// Le retour à la ligne y est permis (décision du créateur) ; tout autre caractère de commande reste refusé.
export const empreinteContenu = async (valeur) => b64url(await sha512(utf8('pays:contenu:v1\0'), utf8(canoniqueContenu(valeur))));
export async function empreintesContenus(valeurs) {
  const noms = Object.keys(valeurs || {});
  if (noms.length > CONTENUS_MAX) throw erreur(`${CONTENUS_MAX} contenus au plus par acte.`);
  const r = {};
  for (const nom of noms) { if (!NOM_CONTENU.test(nom)) throw erreur(`Nom de contenu non valide : « ${nom} ».`); r[nom] = await empreinteContenu(valeurs[nom]); }
  return r;
}
export async function verifierContenus(annonces, recus) {
  const a = annonces || {}, r = recus || {};
  for (const nom of Object.keys(r)) if (!Object.hasOwn(a, nom)) throw erreur(`Contenu « ${nom} » non annoncé dans l’enveloppe.`);
  for (const nom of Object.keys(a)) {
    if (!Object.hasOwn(r, nom)) throw erreur(`Il manque le contenu « ${nom} ».`);
    if (await empreinteContenu(r[nom]) !== a[nom]) throw erreur(`Le contenu « ${nom} » ne correspond pas à son empreinte signée.`, 401);
  }
  return true;
}

// ——— L'enveloppe v2 ———
export const CLES_ENVELOPPE_V2 = Object.freeze(['v', 'reseau', 'action', 'installation', 'cle', 'delegation', 'le', 'nonce', 'corps', 'contenus', 'signature', 'signature_pq']);
export const TAILLE_CONTENU_V2 = 4096, TAILLE_ENVELOPPE_V2 = 12288;
// precedente : pour une rotation de clé (lierCle, rang > 1), l'identité de la clé précédente (signature_pq_precedente).
export async function envelopperV2(identite, reseau, action, corps = {}, { contenus, delegation = null, installation, maintenant = Date.now(), precedente = null } = {}) {
  if (delegation !== null && !installation) throw erreur('Une enveloppe déléguée porte l’installation de son titulaire.');
  const contenu = {
    v: 2, reseau, action, installation: delegation === null ? identite.publique : installation, cle: identite.cle,
    delegation, le: maintenant, nonce: b64url(globalThis.crypto.getRandomValues(new Uint8Array(TAILLES.nonce))), corps,
  };
  if (contenus && Object.keys(contenus).length) contenu.contenus = await empreintesContenus(contenus);
  const m = messageDomaine(DOMAINES.enveloppe, contenu);
  if (m.length - DOMAINES.enveloppe.length - 1 > TAILLE_CONTENU_V2) throw erreur(`Requête trop grande (${TAILLE_CONTENU_V2} octets signés au plus) : passez les textes longs en contenus détachés.`, 413);
  const signatures = await signerOctets(identite, m);
  if (precedente) signatures.signature_pq_precedente = b64url(await signerMlDsa(precedente.privees.pq, m));
  return { ...contenu, ...signatures };
}
const B64 = (n) => new RegExp(`^[A-Za-z0-9_-]{${n}}$`);
const LONG = { installation: B64(43), cle: B64(86), nonce: B64(22), signature: B64(86), signature_pq: B64(4412), empreinte: B64(86) };
const simple = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function forme(e) {
  if (!simple(e)) throw erreur('Requête illisible.');
  for (const k of Object.keys(e)) if (!CLES_ENVELOPPE_V2.includes(k) && !(k === 'signature_pq_precedente' && e.action === 'lierCle')) throw erreur(`Champ inconnu « ${k} » dans l’enveloppe.`);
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
  for (const k of ['installation', 'cle', 'nonce', 'signature', 'signature_pq', ...(e.signature_pq_precedente ? ['signature_pq_precedente'] : [])]) deb64url(e[k], k);
}
export async function lireEnveloppeV2(e, { reseau, maintenant = Date.now() } = {}) {
  let texte;
  try { texte = typeof e === 'string' ? e : JSON.stringify(e); } catch { throw erreur('Requête illisible.'); }
  if (typeof texte !== 'string') throw erreur('Requête illisible.');
  if (utf8(texte).length > TAILLE_ENVELOPPE_V2) throw erreur(`Requête trop grande (${TAILLE_ENVELOPPE_V2} octets au plus).`, 413);
  let objet = e;
  if (typeof e === 'string') { try { objet = JSON.parse(e); } catch { throw erreur('Requête illisible.'); } }
  forme(objet);
  const { signature, signature_pq, signature_pq_precedente, ...contenu } = objet;
  const message = messageDomaine(DOMAINES.enveloppe, contenu);
  if (message.length - DOMAINES.enveloppe.length - 1 > TAILLE_CONTENU_V2) throw erreur(`Requête trop grande (${TAILLE_CONTENU_V2} octets signés au plus).`, 413);
  if (!reseauValide(reseau)) throw erreur('Aucun identifiant de réseau épinglé.', 500);
  if (contenu.reseau !== reseau) throw erreur('Enveloppe signée pour un autre réseau : rien n’a été fait.', 401);
  if (Math.abs(maintenant - contenu.le) > FRAICHEUR_MS) throw erreur('Requête périmée : vérifiez l’heure de l’ordinateur.', 401);
  return { contenu, message, txid: b64url(await sha512(message)), signature, signature_pq, ...(signature_pq_precedente ? { signature_pq_precedente } : {}) };
}
export async function verifierSignaturesV2(lue, { publiquePq, publiqueEd = lue.contenu.installation } = {}) {
  let empreinte;
  try { empreinte = await empreinteCle(ALGO_PQ, publiquePq); } catch { throw erreur('Clé post-quantique inconnue pour cette installation.', 401); }
  if (empreinte !== lue.contenu.cle) throw erreur('La clé post-quantique ne correspond pas à celle de l’enveloppe.', 401);
  if (!await verifierEd25519Strict(publiqueEd, lue.message, lue.signature)) throw erreur('Signature refusée.', 401);
  if (!await verifierMlDsa(publiquePq, lue.message, lue.signature_pq)) throw erreur('Signature post-quantique refusée.', 401);
  return lue;
}
export const ouvrirEnveloppeV2 = async (e, { reseau, publiquePq, publiqueEd, maintenant } = {}) => verifierSignaturesV2(await lireEnveloppeV2(e, { reseau, maintenant }), { publiquePq, publiqueEd });

// ——— Les vecteurs figés, l'auto-test et la détection ———
export const VECTEURS = Object.freeze({
  graine: '07'.repeat(32),
  graineEd25519: 'e35de9a534f7592a5c2d156815e0da7df1868ad8cdbc99d76215d4f8e4cdd692',
  graineMlDsa65: 'dcd82b005f02a2923cc4f7d355db4abd7b58e73aa3732aa43152753e721ebbad',
  publiqueEd25519: '987ee367bbb3155c258382caad5593d5ee870cdd7999f4fd94d72c068855ce5d',
  sha256PubliquePq: 'a5fdd50bfe38962a6942089ce2874f34d318789eec979fe7491f1b4b494e66db',
  sha256PubliquePqV1: '5ff3efabc7cf7b5859b0b73ee444a87a7cb375f5efbbffce7b45ea1d1bdb817a',
  phrase: ['bamab', ...Array(16).fill('bisal'), 'lafim'].join(' '),
  refuseeEd25519: 'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  // Règles 9 : l'engagement de la clé de secours SLH-DSA de la graine 0x07 (le même que src/signature-pq.js).
  engagementSecours: 'CgP-3GWe6cRXhM42jE97ZzlTlzdWulSbTg2nHuN3SpfZ4g0vL8ucD64yqha2q_DTwW3F8lw0o0snalpt5fJdRw',
});
export async function autoTestPq() {
  const echec = (quoi) => { throw new Error(`Auto-test post-quantique échoué (${quoi}) : ce navigateur ne signe pas comme le Relais.`); };
  const g = deHex(VECTEURS.graine), d = await deriverGraines(g);
  if (hex(d.ed25519) !== VECTEURS.graineEd25519 || hex(d.mlDsa65) !== VECTEURS.graineMlDsa65) echec('dérivation');
  const id = await identiteDepuisGraine(g);
  if (hex(deb64url(id.publique)) !== VECTEURS.publiqueEd25519) echec('clé Ed25519');
  if (hex(await sha256(deb64url(id.publiquePq))) !== VECTEURS.sha256PubliquePq) echec('clé ML-DSA-65');
  if (hex(await sha256(deb64url((await clesPq(await graineV1VersPq(g))).publique))) !== VECTEURS.sha256PubliquePqV1) echec('clé ML-DSA-65 v1');
  if (await phraseV2(g) !== VECTEURS.phrase || (await lirePhrase(VECTEURS.phrase)).cle !== id.cle) echec('phrase v2');
  if (await clePubliqueStricte(VECTEURS.refuseeEd25519)) echec('Ed25519 strict');
  if ((await engagementSecours(g)).empreinte !== VECTEURS.engagementSecours) echec('clé de secours SLH-DSA');
  const reseau = await identifiantReseau('essai', '0'.repeat(64)), le = 1_800_000_000_000;
  const e = await envelopperV2(id, reseau, 'autoTest', { n: 1 }, { maintenant: le });
  const ouvre = async (x) => { try { await ouvrirEnveloppeV2(x, { reseau, publiquePq: id.publiquePq, maintenant: le }); return true; } catch { return false; } };
  if (!await ouvre(e)) echec('enveloppe');
  const pq = deb64url(e.signature_pq); pq[0] ^= 1;
  if (await ouvre({ ...e, signature_pq: b64url(pq) }) || await ouvre({ ...e, corps: { n: 2 } })) echec('enveloppe falsifiée acceptée');
  return true;
}
// Peut-on signer en post-quantique ici ? Avec l'algorithme du navigateur, sinon avec le nôtre (D65), et toujours après l'auto-test
// sur les vecteurs figés. Le repli (lire, parler, recevoir) ne reste que pour un navigateur qui échoue aux deux.
export const TEXTE_REPLI = 'Ce navigateur ne peut pas signer ici : il est trop ancien, ou il bloque une partie de la page. Vous pouvez lire, parler et recevoir des pièces, mais pas en envoyer ni voter. Mettez-le à jour, ou utilisez un autre navigateur ou le kit.';
let essai = null;
export const pqDisponible = () => (essai ??= (async () => {
  try { return await autoTestPq(); } catch { imposerLogiciel(true); }
  try { return await autoTestPq(); } catch { imposerLogiciel(false); return false; }
})());
