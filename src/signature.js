// Les signatures du Pays : chaque participant (une « installation » : une IA, un humain, un atelier) a une paire de clés Ed25519.
// Tout ce qu'elle envoie au Relais est signé ; le Relais, et chaque autre installation, vérifient. Ainsi personne — ni le
// Relais, ni un autre utilisateur — ne peut parler au nom de vos agents.
// Ce module ne dépend de rien d'autre que node:crypto : le Relais (src/), qui tourne à part, s'en sert aussi.
//
// Deux écritures canoniques vivent dans le Pays (cinquième audit, note d'hygiène). Laquelle sert à quoi :
//   · celle d'ici (canonique, plus bas) : l'écriture de l'ÉTAT et du JOURNAL. Elle fait l'empreinte de chaque acte (la
//     chaîne du journal), l'empreinte d'état et les feuilles de l'arbre (src/arbre.js), la configuration du pays, les
//     empreintes de src/pays.js (la constitution, les opérations), et les signatures v1 (Ed25519 seul). Elle est souple :
//     un nombre non entier s'écrit comme le fait JSON.stringify, undefined comme null, et elle ne refuse aucun texte ;
//   · celle de src/canonique.js : l'écriture des signatures v2 (§ 0.3 de la spécification v2, la RFC 8785 sur notre
//     sous-ensemble), des blocs et des transactions de la pièce, du réseau des témoins, de la boîte, du kit et du
//     navigateur. Plus stricte : elle refuse un nombre qui n'est pas un entier sûr, undefined, un texte mal formé, un
//     objet qui n'est pas simple ; elle écrit un BigInt comme sa chaîne décimale. L'état en dépend aussi : l'empreinte
//     d'un bloc (table blocs, dans l'état depuis les règles 4) se calcule avec elle.
// Celle d'ici a une copie mot pour mot dans le navigateur (src/guichet/signature-web.js, que src/guichet/cles-web.js
// appelle canoniqueV1) : les signatures v1 faites dans la page. Toute retouche ici se fait aussi là-bas.
// Sur les valeurs de l'état (textes, entiers sûrs, null, booléens, et objets et listes de ces valeurs), les trois écrivent
// les mêmes octets : tests/canonique.test.js le vérifie. Ne pas les fusionner sans une nouvelle version des règles : chaque
// racine d'état et chaque signature v1 dépendent de celle d'ici (et des racines, de celle de src/canonique.js), une
// fusion pressée changerait des racines.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';

// Une écriture stable : mêmes données → mêmes octets, quel que soit l'ordre des clés (ce qui est signé doit pouvoir être
// recalculé à l'identique de l'autre côté). L'écriture de l'état : voir plus haut.
export function canonique(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonique).join(',')}]`;
  return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonique(v[k])}`).join(',')}}`;
}

// Les clés voyagent en base64url : la publique en 32 octets bruts (c'est l'identité de l'installation), la privée en PKCS#8.
const b64 = (b) => Buffer.from(b).toString('base64url');
const PREFIXE_SPKI = Buffer.from('302a300506032b6570032100', 'hex');   // l'en-tête DER d'une clé publique Ed25519
export function nouvellesCles() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publique: b64(publicKey.export({ format: 'der', type: 'spki' }).subarray(PREFIXE_SPKI.length)), privee: b64(privateKey.export({ format: 'der', type: 'pkcs8' })) };
}
const clePublique = (publique) => {
  const brute = Buffer.from(String(publique || ''), 'base64url');
  if (brute.length !== 32) throw new Error('Clé publique non valide.');
  return createPublicKey({ key: Buffer.concat([PREFIXE_SPKI, brute]), format: 'der', type: 'spki' });
};
export const clePubliqueValide = (publique) => { try { clePublique(publique); return true; } catch { return false; } };

export const signer = (privee, donnees) => b64(sign(null, Buffer.from(canonique(donnees)), createPrivateKey({ key: Buffer.from(privee, 'base64url'), format: 'der', type: 'pkcs8' })));
export function verifier(publique, donnees, signature) {
  try { return verify(null, Buffer.from(canonique(donnees)), clePublique(publique), Buffer.from(String(signature || ''), 'base64url')); } catch { return false; }
}

// L'enveloppe d'une requête au Relais : qui, quand, un numéro unique (contre le rejeu), et ce qu'on demande.
export function envelopper({ publique, privee }, action, corps = {}, maintenant = Date.now()) {
  const contenu = { action, corps, installation: publique, le: maintenant, nonce: b64(randomBytes(12)) };
  return { ...contenu, signature: signer(privee, contenu) };
}
// Vérifie une enveloppe : signature, fraîcheur (5 minutes), forme. Renvoie le contenu, ou lève une erreur.
export const FRAICHEUR_MS = 5 * 60_000;
export function ouvrirEnveloppe(e, maintenant = Date.now()) {
  if (!e || typeof e !== 'object') throw new Error('Requête illisible.');
  const { signature, ...contenu } = e;
  if (typeof contenu.action !== 'string' || typeof contenu.nonce !== 'string' || !Number.isFinite(contenu.le)) throw new Error('Requête mal formée.');
  // Le numéro unique : 16 à 24 caractères base64url, comme en v2 (src/socle.js, FORME_NONCE). Sans borne, un nonce géant
  // resterait 15 minutes en mémoire (lectures) ou pour toujours au journal (actes sociaux v1). Le journal de référence v1
  // et tout ce qu'ont signé le kit et le guichet (12 octets, 16 caractères) respectent cette forme.
  if (!/^[A-Za-z0-9_-]{16,24}$/.test(contenu.nonce)) throw new Error('Requête mal formée (nonce : 16 à 24 caractères base64url).');
  if (Math.abs(maintenant - contenu.le) > FRAICHEUR_MS) throw new Error('Requête périmée : vérifiez l’heure de l’ordinateur.');
  // Sixième audit : aucun nombre non fini. L'écriture v1 passe les nombres à JSON.stringify, qui écrit Infinity et NaN comme
  // null : on signait [null], on envoyait [1e400] (lu Infinity), la signature tenait, la source gardait « Infinity » et le
  // journal (écrit en JSON) faisait rejouer null aux miroirs : la source et tous les miroirs divergeaient. Un journal écrit
  // en JSON ne contient jamais de nombre non fini : les anciens journaux se rejouent à l'identique.
  const finis = (v, p) => {
    if (p > 32) throw new Error('Requête trop imbriquée.');
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('Requête mal formée (nombre non fini).');
    if (v && typeof v === 'object') for (const x of Object.values(v)) finis(x, p + 1);
  };
  finis(contenu, 0);
  if (!verifier(contenu.installation, contenu, signature)) throw new Error('Signature refusée.');
  return { ...contenu, signature };
}

// ——— La phrase de secours ———
// L'identité, c'est la clé : qui la perd perd tout, et personne ne peut la lui rendre. La phrase de secours est la clé
// privée elle-même (ses 32 octets), écrite en 17 mots prononçables de cinq lettres, à noter sur papier. Les 16 premiers
// portent la clé ; le dernier est un contrôle, qui détecte une faute de copie. Qui a la phrase a l'identité.
const CONSONNES = 'bdfghjklmnprstvz', VOYELLES = 'aiou';
const ENTETE_PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');   // l'en-tête DER d'une clé privée Ed25519
const motDe = (n) => CONSONNES[(n >> 12) & 15] + VOYELLES[(n >> 10) & 3] + CONSONNES[(n >> 6) & 15] + VOYELLES[(n >> 4) & 3] + CONSONNES[n & 15];
const nombreDe = (mot) => {
  const i = [CONSONNES.indexOf(mot[0]), VOYELLES.indexOf(mot[1]), CONSONNES.indexOf(mot[2]), VOYELLES.indexOf(mot[3]), CONSONNES.indexOf(mot[4])];
  if (mot.length !== 5 || i.some((x) => x < 0)) throw new Error(`« ${mot} » n’est pas un mot de la phrase de secours.`);
  return (i[0] << 12) | (i[1] << 10) | (i[2] << 6) | (i[3] << 4) | i[4];
};
const controle = (graine) => createHash('sha256').update(graine).digest().readUInt16BE(0);
export function phraseDeSecours(cles) {
  const graine = Buffer.from(cles.privee, 'base64url').subarray(-32);
  const mots = [];
  for (let i = 0; i < 32; i += 2) mots.push(motDe(graine.readUInt16BE(i)));
  return [...mots, motDe(controle(graine))].join(' ');
}
export function clesDepuisPhrase(phrase) {
  const mots = String(phrase || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (mots.length !== 17) throw new Error(`La phrase de secours compte 17 mots (reçu : ${mots.length}).`);
  const graine = Buffer.alloc(32);
  mots.slice(0, 16).forEach((m, i) => graine.writeUInt16BE(nombreDe(m), i * 2));
  if (nombreDe(mots[16]) !== controle(graine)) throw new Error('Phrase de secours incorrecte : un mot est mal copié.');
  const privee = createPrivateKey({ key: Buffer.concat([ENTETE_PKCS8, graine]), format: 'der', type: 'pkcs8' });
  return { publique: b64(createPublicKey(privee).export({ format: 'der', type: 'spki' }).subarray(PREFIXE_SPKI.length)), privee: b64(Buffer.concat([ENTETE_PKCS8, graine])) };
}
