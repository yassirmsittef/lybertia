// Les deux dossiers à remettre (21 décembre 2026) : le dossier des juristes suit le registre des décisions, et le dossier des
// cryptographes nomme les fichiers à relire, avec des renvois « fichier:ligne » qui existent. Le dossier des cryptographes a
// aussi sa version anglaise : les mêmes renvois, dans le même ordre, et les mêmes questions. Ce sont des documents privés :
// une copie publique ne les a pas, et ces essais s'y sautent. Le nom du dossier privé est fait par morceaux, pour que ce
// fichier, publié, n'y renvoie pas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { traces } from '../src/nettoyage.js';
import { secretsDans } from '../outils/copie-publique.mjs';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const PRIVE = ['juridique', ''].join('/');
const JURISTES = `${PRIVE}DOSSIER-JURISTES.md`, CRYPTOGRAPHES = 'relectures/DOSSIER-CRYPTOGRAPHES.md', CRYPTOGRAPHES_EN = 'relectures/DOSSIER-CRYPTOGRAPHES.en.md';
const RENVOI = /`((?:src|tests|residente|outils)\/[\w./-]+):(\d+)(?:-(\d+))?`/g;
const lire = (f) => readFileSync(join(RACINE, f), 'utf8');
const sauter = !existsSync(join(RACINE, JURISTES)) && 'dossiers privés absents (une copie publique)';
const parole = () => traces().find((x) => /parole/.test(x.nom)).motif;

test('le dossier des juristes suit le registre : genèse 99 / 1, silence et testament construits, hébergeur, Résidentes, données, plafonds', { skip: sauter }, () => {
  const t = lire(JURISTES);
  // D31 : plus de Fonds de la cohésion, la genèse est 99 / 1. Le Fonds n'est plus nommé qu'avec la décision qui le supprime.
  assert.ok(t.includes('990 000 000') && t.includes('10 000 000'), 'la genèse 99 / 1 (D31)');
  assert.ok(!/940 000 000|94 \/ 5 \/ 1|6 % au créateur/.test(t), 'plus aucune genèse 94 / 5 / 1');
  for (const ligne of t.split('\n').filter((l) => /Fonds de la cohésion/.test(l))) assert.match(ligne, /D31/, ligne.slice(0, 100));
  // D55, D76 et les règles 9 : faits, et plus dits « proposés ».
  assert.ok(!/\(proposé\)|est proposée/.test(t), 'rien de construit n’est dit « proposé »');
  assert.match(t, /construits/);
  // Chaque décision que le dossier doit expliquer y est citée.
  for (const d of ['D17', 'D31', 'D33', 'D34', 'D35', 'D51', 'D52', 'D53', 'D54', 'D55', 'D57', 'D58', 'D75', 'D76', 'D77', 'D78', 'D80', 'D88', 'D89', 'D90']) {
    assert.match(t, new RegExp(`\\b${d}\\b`), d);
  }
  // R17 : les Résidentes et le règlement européen sur l'IA. La page des données : ses durées, et ce que l'exploitant peut lire.
  assert.match(t, /\bR17\b/); assert.match(t, /2024\/1689/); assert.match(t, /\/donnees-et-contact/);
  for (const duree of ['365 jours', '90 jours après la fin', '14 jours', '15 minutes']) assert.ok(t.includes(duree), duree);
  // Septième audit, point 6 : les textes privés des commandes et des médiations s'effacent 730 jours après leur dépôt.
  assert.match(t, /730 jours après leur dépôt/, 'les textes privés des commandes et des médiations s’effacent après 730 jours');
  assert.ok(!/ne les efface pas/.test(t), 'plus aucun « le logiciel ne les efface pas »');
  assert.match(t, /Ce que l'exploitant du serveur, et son hébergeur, peuvent lire/);
  // La projection en temps de travail (D88) : un calcul, jamais un prix.
  assert.match(t, /heures de travail/); assert.match(t, /ni un prix, ni une promesse/);
  // Daté, au nom de son auteur (D87), sans parole du créateur (D86), sans chemin de la machine ni secret.
  assert.match(t, /21 décembre 2026/); assert.match(t, /Yassir Msittef/);
  assert.ok(!parole().test(t), 'aucune parole rapportée du créateur');
  assert.ok(!/\/Users\//.test(t), 'aucun chemin de la machine');
  assert.deepEqual(secretsDans(t), []);
  // Les questions sont numérotées sans trou.
  const numeros = [...t.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1])), questions = numeros.slice(0, numeros.lastIndexOf(53) + 1);
  assert.deepEqual(questions, Array.from({ length: 53 }, (_, i) => i + 1));
});

test('le dossier des cryptographes : chaque fichier à relire y est, et chaque renvoi « fichier:ligne » existe', { skip: sauter }, () => {
  assert.ok(existsSync(join(RACINE, CRYPTOGRAPHES)), CRYPTOGRAPHES);
  const t = lire(CRYPTOGRAPHES);
  for (const f of ['src/signature-pq.js', 'src/guichet/pq-logiciel.js', 'src/guichet/pq-web.js', 'src/guichet/signature-pq-web.js', 'src/guichet/chiffre-web.js',
    'src/guichet/cles-web.js', 'src/slh-dsa.js', 'src/boite.js', 'src/canonique.js', 'src/familles.js', 'src/parts.js', 'src/mcp-distant.js', 'tests/vecteurs-pq/']) assert.ok(t.includes(f), f);
  // Les renvois : `chemin:ligne` ou `chemin:début-fin`. Le fichier existe, et les lignes aussi.
  const renvois = [...t.matchAll(RENVOI)];
  assert.ok(renvois.length >= 100, `${renvois.length} renvois seulement`);
  const longueurs = new Map();
  for (const [, f, a, b] of renvois) {
    assert.ok(existsSync(join(RACINE, f)), `${f} n’existe pas`);
    if (!longueurs.has(f)) longueurs.set(f, lire(f).split('\n').length);
    const debut = Number(a), fin = Number(b ?? a), n = longueurs.get(f);
    assert.ok(debut >= 1 && debut <= fin && fin <= n, `${f}:${a}${b ? `-${b}` : ''} (le fichier a ${n} lignes)`);
  }
  // Ce qui est écrit à la main, ce qui n'est pas promis, et les questions de l'inventaire (le combinateur, l'auteur signé par Ed25519 seul).
  for (const mot of ['À la main', 'OpenSSL', 'WebCrypto', 'temps constant', 'non extractible', 'HKDF', 'en-tête', 'Ed25519 seul', 'ACVP', 'liboqs']) assert.ok(t.includes(mot), mot);
  // Privé, mais propre comme s'il partait : ni trace, ni parole du créateur, ni secret.
  for (const x of traces()) assert.ok(!x.motif.test(t), x.nom);
  assert.deepEqual(secretsDans(t), []);
});

test('le dossier des cryptographes en anglais : les mêmes renvois, dans le même ordre, et les mêmes questions', { skip: sauter }, () => {
  assert.ok(existsSync(join(RACINE, CRYPTOGRAPHES_EN)), CRYPTOGRAPHES_EN);
  const fr = lire(CRYPTOGRAPHES), en = lire(CRYPTOGRAPHES_EN);
  // Chaque version renvoie à l'autre.
  assert.ok(fr.includes('DOSSIER-CRYPTOGRAPHES.en.md') && en.includes('DOSSIER-CRYPTOGRAPHES.md'), 'les deux versions se citent');
  // Les mêmes renvois « fichier:ligne », dans le même ordre (ceux du français sont vérifiés plus haut) ; les mêmes questions.
  const renvois = (t) => [...t.matchAll(RENVOI)].map((m) => m[0]);
  assert.deepEqual(renvois(en), renvois(fr));
  const questions = (t) => [...t.slice(t.indexOf('\n## 7.')).matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
  assert.ok(questions(fr).length >= 20, `${questions(fr).length} questions seulement`);
  assert.deepEqual(questions(en), questions(fr));
  for (const mot of ['By hand', 'OpenSSL', 'WebCrypto', 'constant time', 'non-extractable', 'HKDF', 'header', 'Ed25519 alone', 'ACVP', 'liboqs', 'Yassir Msittef', '21 December 2026']) assert.ok(en.includes(mot), mot);
  // Écrit en anglais : aucun titre de partie resté en français.
  assert.ok(!/^#{1,3} .*\b(?:Ce qu|Les |La |Le |Comment )/m.test(en), 'un titre resté en français');
  for (const x of traces()) assert.ok(!x.motif.test(en), x.nom);
  assert.deepEqual(secretsDans(en), []);
});

// Reprise finale : chaque renvoi « fichier:ligne » du dossier des cryptographes tombe sur le code qu'il nomme. Avant, l'essai ne vérifiait
// que l'existence des lignes : un renvoi décalé, ou faux dès l'origine (deux l'étaient), passait. Chaque renvoi a ici son mot d'ancrage,
// un nom du code (une fonction, une constante) ou un mot rare de ces lignes : il doit s'y trouver. Un renvoi nouveau demande son mot ; un
// renvoi que le code a décalé échoue, et se corrige en français et en anglais (l'essai précédent exige les mêmes renvois).
const ANCRES = {
  "outils/verifier-guichet.mjs": { "25-30": "Relancez" },
  "residente/coffre.js": { "1-32": "RESIDENTES" },
  "src/agent.js": { "240-255": "fichierImpose" },
  "src/arbre.js": { "1-12": "SPECIFICATION" },
  "src/boite.js": { "12-14": "X25519", "62": "KEM_CLASSIQUE", "77-102": "WeakMap", "84-102": "deb64urlGraine", "103-104": "X25519",
    "210-220": "faireTravail", "222-245": "getAuthTag", "226-245": "getAuthTag", "238": "publicKey", "290-292": "journal_mode",
    "343-349": "chiffrerPourCreateur", "377-381": "wal_checkpoint" },
  "src/canonique.js": { "9-19": "messageDomaine", "24-36": "texteSigneValide", "25-27": "contiennent", "60-63": "isSafeInteger", "64": "toString",
    "75-78": "objetSimple", "94": "egaux", "96-109": "fromCharCode" },
  "src/ensemble.js": { "6-8": "cles_messages", "61-66": "startsWith", "70-76": "epoqueComplete", "163-179": "cleGroupe" },
  "src/familles.js": { "1-16": "primeCassure", "95-132": "signature_pq", "116-120": "cles_pq", "126-131": "VOTES_SOUS_FREIN",
    "158-168": "liaisonDiffereeMs", "184-211": "CONTENUS", "187-210": "CONTENUS", "204": "DOMAINES" },
  "src/guichet/chiffre-web.js": { "12-13": "interfaces", "12": "combien", "22": "ETIQUETTES", "33-39": "enfermerX25519", "40-51": "base64url",
    "41": "objetFiche", "54-72": "generateKey", "54-57": "deriveKey", "62": "deb64url", "63": "publicKey", "69": "deb64url", "73-98": "isSafeInteger",
    "74": "BLOC", "76": "additionalData", "79-85": "isSafeInteger", "79": "objetMessage", "89": "hasard", "97": "ouvrirSigne",
    "100-119": "lireGroupeChiffre", "102-112": "ouvrirCleGroupe", "111": "objetEpoque", "114-117": "chiffrerGroupe", "165-185": "MAX_SAFE_INTEGER",
    "170": "MAX_SAFE_INTEGER" },
  "src/guichet/cles-web.js": { "1-13": "COPIER", "22": "TEXTE_HONNETETE", "89-107": "chiffrerGraine", "146-159": "X25519",
    "246-255": "creerMessagerie" },
  "src/guichet/pq-logiciel.js": { "8-14": "KyberSlash", "9-13": "KyberSlash", "10-11": "KyberSlash", "12-13": "FIPS", "16-64": "shake128",
    "71-190": "publiqueMlDsa65", "74-77": "INV_Q", "93": "fill", "104-108": "bits16", "114-121": "INV_2G", "114-117": "INV_2G",
    "123-136": "Power2Round", "146-168": "signerMlDsa65", "151-162": "MakeHint", "170-190": "verifierMlDsa65", "174-178": "HintBitUnpack",
    "179": "BETA", "192-247": "encapsulerMlKem768", "195": "INV_QK", "209": "INV_QK", "211-218": "publiqueMlKem768", "211-247": "encapsulerMlKem768",
    "213-217": "matriceK", "232": "RANG", "239": "clesK", "243-245": "chiffrerK" },
  "src/guichet/pq-web.js": { "4-8": "Ed25519", "14": "getRandomValues", "17-28": "imposerLogiciel", "31-39": "generateKey", "35-39": "avecGraine",
    "40-47": "enfermerX25519", "57-60": "signerMlDsa", "61-64": "verifierMlDsaBrut" },
  "src/guichet/signature-pq-web.js": { "40-49": "JavaScript", "52-59": "exportKey", "81-119": "TEXTE_PHRASE_V2", "165-188": "signatureEd25519Stricte",
    "317-328": "AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "329-355": "pqDisponible", "352-355": "pqDisponible" },
  "src/mcp-distant.js": { "1-36": "SPECIFICATION", "64-70": "OWASP", "124-126": "RELAIS_SANS_SECRET", "204-221": "getAuthTag", "242-280": "setAuthTag" },
  "src/parts.js": { "1-9": "PUBLIQUE", "18-52": "randomBytes", "18-29": "exposant", "33-42": "randomBytes", "55": "sha256",
    "81-95": "identiteDepuisGraine" },
  "src/pieges.js": { "5-12": "ed25519", "5-16": "sha2", "13-16": "sha2", "20-69": "toString", "55-69": "piegeEd25519", "70-80": "piegeMlDsa65" },
  "src/porte.js": { "183-192": "verifierLecture" },
  "src/racine.js": { "1-10": "SPECIFICATION" },
  "src/relais.js": { "70": "conservationContenusPrivesJours", "197": "NORMAL", "2189-2195": "tous_", "2416-2420": "isTransaction",
    "2483-2490": "matchAll" },
  "src/serveur.js": { "225": "X25519MLKEM768", "498": "RELAIS_SANS_SECRET", "1607": "honorCipherOrder" },
  "src/signataire.js": { "33-45": "identiteAGarder" },
  "src/signature-pq.js": { "22-33": "mlDsa65V1", "22-36": "GRAINE", "34-36": "GRAINE", "38-42": "X25519", "111-145": "IMMORTELLE",
    "111-125": "IMMORTELLE", "121": "slhDsaV1", "145-152": "verifierSlhDsa", "157-193": "TEXTE_PHRASE_V2", "226": "sha256",
    "258-285": "ge25519_has_small_order", "290": "createPublicKey", "294-317": "messageChiffre", "318-332": "verifierHybride",
    "339-359": "verifierContenus", "374-390": "empreintesContenus", "377-438": "getPrototypeOf", "442-449": "verifierEd25519Strict",
    "452-466": "AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "467-486": "autoTestPq" },
  "src/signature.js": { "6-21": "canoniqueV1", "46-54": "randomBytes" },
  "src/slh-dsa.js": { "8-9": "FAUSSE", "11": "slh_keygen_internal", "41-72": "toString", "74-180": "ROTR14", "193-232": "racineXmss",
    "217-267": "racineXmss" },
  "src/socle.js": { "912-914": "contesterCommande", "933-946": "PRIVES" },
  "src/temoin.js": { "1-12": "SPECIFICATION" },
  "src/unicode-fige.js": { "49-51": "KOLSS_MvO5OlTA0SqjWQYxmyzVaYF6LHOT4qC85b0K4" },
  "src/version.js": { "1-21": "PERSONNELLE" },
  "tests/boite.test.js": { "51-70": "BBBB" },
  "tests/canonique.test.js": { "36": "pareil" },
  "tests/chiffre.test.js": { "21-100": "repondreGroupe" },
  "tests/ed25519-strict.test.js": { "19-33": "AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" },
  "tests/parts.test.js": { "23-40": "CHAQUE" },
  "tests/pq-logiciel.test.js": { "17-23": "sha3_256", "25-34": "publiqueMlKem768", "36-51": "sharedKey" },
  "tests/slh-dsa.test.js": { "12-36": "generateKeyPairSync", "38-55": "asymmetricKeyType", "66-75": "TextEncoder" },
  "tests/vecteurs-pq/fabriquer.c": { "1-6": "OpenSSL", "22-39": "OSSL_SIGNATURE_PARAM_TEST_ENTROPY" },
};
test('reprise finale : chaque renvoi du dossier des cryptographes tombe sur le code qu’il nomme (un mot d’ancrage par renvoi)', { skip: sauter }, () => {
  const fautes = [], vus = new Set(), lignesDe = new Map();
  for (const [, f, a, b] of lire(CRYPTOGRAPHES).matchAll(RENVOI)) {
    const cle = `${a}${b ? `-${b}` : ''}`, mot = ANCRES[f]?.[cle];
    vus.add(`${f}:${cle}`);
    if (!mot) { fautes.push(`${f}:${cle} : pas de mot d’ancrage`); continue; }
    if (!lignesDe.has(f)) lignesDe.set(f, lire(f).split('\n'));
    if (!lignesDe.get(f).slice(Number(a) - 1, Number(b ?? a)).join('\n').includes(mot)) fautes.push(`${f}:${cle} : « ${mot} » n’y est pas`);
  }
  assert.deepEqual(fautes, []);
  // Chaque mot d'ancrage sert : un renvoi retiré du dossier retire aussi le sien.
  assert.deepEqual(Object.entries(ANCRES).flatMap(([f, x]) => Object.keys(x).map((c) => `${f}:${c}`)).filter((r) => !vus.has(r)), []);
});
