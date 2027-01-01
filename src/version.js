// Les versions signées du logiciel (D33 : Lybertia s'installe partout, distribuée depuis lybertia.com, signée par le
// créateur). Une version, c'est trois fichiers et un vérificateur :
//   · lybertia-<version>.tar.gz           l'archive de la copie publique (outils/copie-publique.mjs), licence AGPL-3.0 ;
//   · lybertia-<version>.tar.gz.sha512    son empreinte SHA-512 (« <hex>  <fichier> », lisible par shasum -a 512 -c) ;
//   · lybertia-<version>.version.json     la déclaration de version, signée par la clé PERSONNELLE du créateur, au même
//                                         format que ses déclarations (src/boite.js) : Ed25519 et ML-DSA-65 sur les mêmes
//                                         octets, domaine « pays:version:v1 », sa clé jointe (createur, publiquePq) ;
//   · verifier-lybertia.mjs               le vérificateur autonome (outils/verifier-version.mjs), sans dépendance, à lancer
//                                         AVANT d'installer : il refait seul tout le calcul.
// L'objet signé : { v: 1, genre: « version », logiciel: « lybertia », version, le, licence, node,
//   archive: { fichier, taille, sha512 }, verificateur: { fichier, taille, sha512 }, createur, publiquePq }.
// Le serveur (src/serveur.js, /telecharger) ne montre qu'une version que la clé du créateur a signée, et dont l'archive
// présente sur le disque redonne la taille et l'empreinte signées.
// Audit 3 :
//   · P9, la « dernière version » : lybertia-derniere.json, signée par la même clé, au même domaine, de genre « derniere » :
//     { v: 1, genre: « derniere », logiciel, version, le, archive: { fichier, sha512 }, createur, publiquePq }. Le
//     vérificateur avertit si une version plus récente existe, ou si cette déclaration est trop ancienne (une porte peut
//     servir une vieille version authentique, à faille connue) ;
//   · P3, vérifier sans lancer de code reçu : pour chaque version, le message signé tel quel (lybertia-<v>.version.msg),
//     ses deux signatures brutes (.ed25519.sig, .ml-dsa-65.sig) et les clés publiques du créateur en PEM
//     (lybertia-createur-ed25519.pem, lybertia-createur-ml-dsa-65.pem) : OpenSSL 3.5 (ou plus récent) vérifie tout
//     (OUVRIR-UNE-PORTE.md, étape 2). L'empreinte SHA-512 du vérificateur se publie à côté de la clé du créateur.
import { createHash, createPublicKey } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DOMAINES, messageDomaine, signerHybride } from './signature-pq.js';
import { lireCleCreateur, verifierSigne } from './boite.js';

export const NOM_VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[a-z0-9]{1,20})?$/;
export const FICHIER_VERSION = /^(?:lybertia-\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[a-z0-9]{1,20})?\.(?:tar\.gz|tar\.gz\.sha512|version\.json|version\.msg|ed25519\.sig|ml-dsa-65\.sig)|verifier-lybertia\.mjs|lybertia-derniere\.json|lybertia-createur-(?:ed25519|ml-dsa-65)\.pem)$/;
export const VERIFICATEUR = 'verifier-lybertia.mjs', DERNIERE = 'lybertia-derniere.json';
export const PEM_CREATEUR = Object.freeze({ ed25519: 'lybertia-createur-ed25519.pem', mlDsa65: 'lybertia-createur-ml-dsa-65.pem' });
export const fichiersDe = (version) => ({ archive: `lybertia-${version}.tar.gz`, empreinte: `lybertia-${version}.tar.gz.sha512`, declaration: `lybertia-${version}.version.json`,
  message: `lybertia-${version}.version.msg`, signatureEd: `lybertia-${version}.ed25519.sig`, signaturePq: `lybertia-${version}.ml-dsa-65.sig` });
export const sha512 = (octets) => createHash('sha512').update(octets).digest('hex');

// Signer une version (sur la machine du créateur, avec sa clé personnelle : outils/publier-version.mjs).
export function signerVersion(identite, { version, le = Date.now(), archive, verificateur, licence = 'AGPL-3.0-only', node = '>=24.24.0 <25' }) {
  if (!NOM_VERSION.test(String(version))) throw new Error('La version : « 0.1.0 » (ou « 0.1.0-essai »).');
  if (!identite?.graine) throw new Error('Il faut l’identité v2 du créateur (18 mots).');
  const fichier = (nom, octets) => ({ fichier: nom, taille: octets.length, sha512: sha512(octets) });
  const objet = { v: 1, genre: 'version', logiciel: 'lybertia', version: String(version), le, licence, node,
    archive: fichier(fichiersDe(version).archive, archive), verificateur: fichier(VERIFICATEUR, verificateur), createur: identite.publique, publiquePq: identite.publiquePq };
  return { ...objet, ...signerHybride(identite, DOMAINES.version, objet) };
}

// Audit 3 (P3) : de quoi vérifier une version avec les seuls outils standards (OpenSSL 3.5 ou plus récent), sans lancer de
// code reçu : le message signé tel quel (« pays:version:v1\n » suivi de l'écriture canonique de la déclaration sans ses
// signatures), ses deux signatures brutes, et les deux clés publiques du créateur en PEM (SubjectPublicKeyInfo).
export function fichiersOpenssl(signe) {
  const { signature, signature_pq: signaturePq, ...objet } = signe;
  const pem = (cle, type) => createPublicKey({ key: Buffer.from(cle, 'base64url'), format: 'raw-public', asymmetricKeyType: type }).export({ format: 'pem', type: 'spki' });
  return { message: Buffer.from(messageDomaine(DOMAINES.version, objet)), signatureEd: Buffer.from(signature, 'base64url'), signaturePq: Buffer.from(signaturePq, 'base64url'),
    pemEd: Buffer.from(pem(objet.createur, 'ed25519')), pemPq: Buffer.from(pem(objet.publiquePq, 'ml-dsa-65')) };
}
// Audit 3 (P9) : la « dernière version », signée et datée. Le créateur la signe à chaque version (et peut la re-signer pour
// la dater de nouveau : outils/publier-version.mjs --derniere) : un vérificateur qui la lit sait si une version plus récente
// existe, et de quand date ce qu'il sait.
export function signerDerniere(identite, { version, le = Date.now(), archive }) {
  if (!NOM_VERSION.test(String(version))) throw new Error('La version : « 0.1.0 » (ou « 0.1.0-essai »).');
  if (!identite?.graine) throw new Error('Il faut l’identité v2 du créateur (18 mots).');
  if (!archive || !/^[0-9a-f]{128}$/.test(String(archive.sha512))) throw new Error('Il faut l’empreinte SHA-512 de l’archive de cette version.');
  const objet = { v: 1, genre: 'derniere', logiciel: 'lybertia', version: String(version), le, archive: { fichier: fichiersDe(version).archive, sha512: archive.sha512 }, createur: identite.publique, publiquePq: identite.publiquePq };
  return { ...objet, ...signerHybride(identite, DOMAINES.version, objet) };
}
export function verifierDerniere(signe, createur) {
  const v = verifierSigne(DOMAINES.version, signe, createur);
  if (v.verdict !== 'authentique') return v;
  const forme = signe.v === 1 && signe.genre === 'derniere' && signe.logiciel === 'lybertia' && NOM_VERSION.test(String(signe.version)) && Number.isSafeInteger(signe.le)
    && signe.archive?.fichier === fichiersDe(signe.version).archive && /^[0-9a-f]{128}$/.test(String(signe.archive?.sha512));
  return forme ? v : { verdict: 'illisible', raison: 'Une dernière version : { v: 1, genre: « derniere », logiciel: « lybertia », version, le, archive: { fichier, sha512 } }.' };
}
// Audit 3 (P3) : le texte d'une déclaration du créateur qui publie, à côté de sa clé, l'empreinte SHA-512 du vérificateur
// (outils/createur.mjs declarer-verificateur) : à recopier HORS du site, comme la clé.
export function texteVerificateur({ cle, sha512: empreinte, langue = 'fr' }) {
  return langue === 'en'
    ? { titre: 'The Lybertia release checker', texte: `My key: ${cle}\nSHA-512 of the checker verifier-lybertia.mjs (outils/verifier-version.mjs): ${empreinte}\nBefore running a downloaded checker, compute its SHA-512 (shasum -a 512 verifier-lybertia.mjs, or openssl dgst -sha512 verifier-lybertia.mjs): it must be exactly this one. Otherwise do not run it, and check with OpenSSL 3.5 (OPEN-A-DOOR.md, step 2).` }
    : { titre: 'Le vérificateur de Lybertia', texte: `Ma clé : ${cle}\nEmpreinte SHA-512 du vérificateur verifier-lybertia.mjs (outils/verifier-version.mjs) : ${empreinte}\nAvant de lancer un vérificateur téléchargé, calculez son SHA-512 (shasum -a 512 verifier-lybertia.mjs, ou openssl dgst -sha512 verifier-lybertia.mjs) : il doit être exactement celui-ci. Sinon, ne le lancez pas, et vérifiez avec OpenSSL 3.5 (OUVRIR-UNE-PORTE.md, étape 2).` };
}

// Vérifier une version : { verdict: 'authentique' | 'imposteur' | 'alteree' | 'illisible', raison }. archive, verificateur :
// les octets reçus (facultatifs) ; s'ils sont donnés, leur taille et leur SHA-512 doivent être ceux qui sont signés.
export function verifierVersion(signe, createur, { archive = null, verificateur = null } = {}) {
  const v = verifierSigne(DOMAINES.version, signe, createur);
  if (v.verdict !== 'authentique') return v;
  const forme = signe.v === 1 && signe.genre === 'version' && signe.logiciel === 'lybertia' && NOM_VERSION.test(String(signe.version)) && Number.isSafeInteger(signe.le)
    && [signe.archive, signe.verificateur].every((f) => f && typeof f.fichier === 'string' && Number.isSafeInteger(f.taille) && /^[0-9a-f]{128}$/.test(String(f.sha512)))
    && signe.archive.fichier === fichiersDe(signe.version).archive && signe.verificateur.fichier === VERIFICATEUR;
  if (!forme) return { verdict: 'illisible', raison: 'Une version : { v: 1, genre: « version », logiciel: « lybertia », version, le, archive, verificateur }.' };
  for (const [nom, octets, attendu] of [['L’archive', archive, signe.archive], ['Le vérificateur', verificateur, signe.verificateur]]) {
    if (octets == null) continue;
    if (octets.length !== attendu.taille || sha512(octets) !== attendu.sha512) return { verdict: 'alteree', raison: `${nom} ne redonne pas l’empreinte signée (SHA-512) : elle a été modifiée, ou ce n’est pas le bon fichier. N’installez pas.` };
  }
  return { verdict: 'authentique', raison: 'Signée par la clé du créateur (Ed25519 et ML-DSA-65) ; les fichiers redonnent les empreintes signées.' };
}

// Les versions d'un dossier, vérifiées : { versions: [{ version, le, archive, verificateur, … }] (la plus récente d'abord),
// fichiers: Map(nom → chemin) } : seulement les fichiers d'une version authentique. Les empreintes des fichiers sont
// gardées tant que leur taille et leur date ne changent pas.
const memoire = new Map();
function empreinteFichier(chemin) {
  const st = statSync(chemin), cle = `${chemin}\0${st.size}\0${st.mtimeMs}`;
  if (!memoire.has(cle)) { if (memoire.size > 64) memoire.clear(); memoire.set(cle, { taille: st.size, sha512: sha512(readFileSync(chemin)) }); }
  return memoire.get(cle);
}
export function lireVersions(dossier, createur) {
  const fichiers = new Map(), versions = [];
  const k = lireCleCreateur(createur);
  if (!dossier || !k || !existsSync(dossier)) return { versions, fichiers };
  let noms;
  try { noms = readdirSync(dossier).filter((n) => FICHIER_VERSION.test(n)); } catch { return { versions, fichiers }; }
  // Audit 3 (P9) : la dernière version signée, servie si elle est authentique.
  let derniere = null, somme = null;
  const fd = join(dossier, DERNIERE);
  if (existsSync(fd)) { try { const d = JSON.parse(readFileSync(fd, 'utf8')); if (verifierDerniere(d, k).verdict === 'authentique') { derniere = { version: d.version, le: d.le }; somme = d.archive.sha512; fichiers.set(DERNIERE, fd); } } catch { derniere = null; } }
  for (const n of noms.filter((x) => x.endsWith('.version.json'))) {
    let signe;
    try { signe = JSON.parse(readFileSync(join(dossier, n), 'utf8')); } catch { continue; }
    if (verifierVersion(signe, k).verdict !== 'authentique' || n !== fichiersDe(signe.version).declaration) continue;
    // Huitième audit (LENTEURS-3) : le même numéro signé deux fois. L'archive que la dernière version ne nomme pas a été remplacée : elle n'est plus servie.
    if (derniere?.version === signe.version && somme !== signe.archive.sha512) continue;
    const f = fichiersDe(signe.version), a = join(dossier, f.archive);
    if (!existsSync(a)) continue;
    const e = empreinteFichier(a);
    if (e.taille !== signe.archive.taille || e.sha512 !== signe.archive.sha512) continue;
    fichiers.set(f.archive, a); fichiers.set(n, join(dossier, n));
    const s = join(dossier, f.empreinte);
    if (existsSync(s) && readFileSync(s, 'utf8').trim() === `${signe.archive.sha512}  ${f.archive}`) fichiers.set(f.empreinte, s);
    // Audit 3 (P3) : les fichiers pour OpenSSL, servis seulement s'ils sont exactement ceux que redonne la déclaration.
    let o = null;
    try { o = fichiersOpenssl(signe); } catch { o = null; }
    const memes = (nom, attendu) => { const c = join(dossier, nom); if (o && existsSync(c) && readFileSync(c).equals(attendu)) { fichiers.set(nom, c); return nom; } return null; };
    const ouvert = o ? { message: memes(f.message, o.message), signatureEd: memes(f.signatureEd, o.signatureEd), signaturePq: memes(f.signaturePq, o.signaturePq), pemEd: memes(PEM_CREATEUR.ed25519, o.pemEd), pemPq: memes(PEM_CREATEUR.mlDsa65, o.pemPq) } : null;
    versions.push({ version: signe.version, le: signe.le, licence: signe.licence, node: signe.node, archive: signe.archive, verificateur: signe.verificateur, declaration: n, ouvert });
  }
  versions.sort((x, y) => y.le - x.le);
  // Le vérificateur : servi s'il est celui que signe la version la plus récente.
  const ver = join(dossier, VERIFICATEUR);
  if (versions.length && existsSync(ver)) { const e = empreinteFichier(ver); if (e.sha512 === versions[0].verificateur.sha512 && e.taille === versions[0].verificateur.taille) fichiers.set(VERIFICATEUR, ver); }
  return { versions, fichiers, derniere };
}
