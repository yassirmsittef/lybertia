// Le vérificateur autonome d'une version de Lybertia : à lancer AVANT d'installer. Un seul fichier, sans aucune
// dépendance (node:crypto et node:fs suffisent ; Node 24). Il ne fait confiance à personne, ni au site qui a servi les
// fichiers : il refait seul tout le calcul.
// The standalone checker of a Lybertia release: run it BEFORE installing. One file, no dependency (Node 24).
//
//   node verifier-lybertia.mjs lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifiant>:<empreinte>
//        [--derniere lybertia-derniere.json]
//
// La clé du créateur (« identifiant:empreinte ») se prend à une source INDÉPENDANTE du site qui a servi l'archive : ses
// déclarations signées, ses réseaux, une personne de confiance. Elle ne change jamais.
// ⚠️ Audit 3 (P3) : ce fichier est du code ; reçu du même site que l'archive, il pourrait être piégé. AVANT de le lancer,
// calculez son SHA-512 (shasum -a 512 verifier-lybertia.mjs) : il doit être celui que le créateur publie à côté de sa clé.
// Sinon, ne le lancez pas : vérifiez avec OpenSSL 3.5 (OUVRIR-UNE-PORTE.md, étape 2), ou, pour une mise à jour, avec le
// Lybertia déjà installé (node outils/verifier-version.mjs, celui de votre installation).
// Il vérifie, dans l'ordre :
//   1. que la déclaration de version porte la clé du créateur donnée (l'identifiant Ed25519, et l'empreinte de sa clé
//      ML-DSA-65 : SHA-512 de « pays:cle:v1\0 » ‖ « ml-dsa-65 » ‖ 0 ‖ la clé, en base64url) ;
//   2. ses DEUX signatures, Ed25519 et ML-DSA-65, sur les mêmes octets : « pays:version:v1\n » suivi de l'écriture
//      canonique de la déclaration sans ses signatures (JSON sans espaces, clés triées, entiers seulement) ;
//   3. que l'archive a exactement la taille et l'empreinte SHA-512 signées ;
//   4. que ce vérificateur-ci est bien celui que la version signe (sinon il le dit : un autre vérificateur n'est pas une
//      faute en soi, mais lisez-le).
//   5. audit 3 (P9) : la « dernière version » signée (lybertia-derniere.json, à côté de la déclaration, ou --derniere) :
//      il AVERTIT si une version plus récente existe, si cette déclaration a plus de 90 jours, ou s'il n'en a pas (une
//      porte peut servir une ancienne version authentique, à faille connue). Huitième audit : il avertit aussi si le même
//      numéro a été signé deux fois, et que cette archive n'est pas celle que nomme la dernière version signée.
// Il rend 0 si tout est bon, 2 si la version est authentique mais remplacée (une plus récente existe, ou le même numéro a
// été signé avec une autre archive), 1 sinon. Le verdict est toujours la fin de ce qu'il écrit. Il ne contacte aucun serveur
// et n'écrit rien.
// Huitième audit (LENTEURS-1) : tant que les DEUX signatures ne sont pas bonnes, rien de ce qui a été reçu n'est montré, pas même
// le nom de l'archive. Avant, une fausse déclaration y mettait des commandes de terminal : elle effaçait l'écran et y écrivait
// elle-même « Authentique ». Ensuite, tout texte reçu passe encore par « montrer ».
// D29 : il parle la langue du système (PAYS_LANGUE=fr|en, sinon LC_ALL, LC_MESSAGES, LANG : français → français, une
// autre langue → anglais ; rien de dit, « C » ou « POSIX » → français, où les avertissements gardent aussi leur anglais).
// La fonction est écrite ici (la même que langueCli de src/messages.js) : ce fichier reste seul, sans aucun import du dépôt.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOMAINE = 'pays:version:v1';
// Audit 3 (P9) : au-delà de ces âges, le vérificateur avertit (une version plus récente peut exister).
export const AGES_MAX_JOURS = Object.freeze({ derniere: 90, version: 365 });
const JOUR = 86_400_000;
const ID = /^[A-Za-z0-9_-]{43}$/, EMPREINTE = /^[A-Za-z0-9_-]{86}$/;
const b64 = (t) => { if (typeof t !== 'string' || !/^[A-Za-z0-9_-]*$/.test(t)) throw new Error('base64url attendu'); return Buffer.from(t, 'base64url'); };
const sha512 = (o) => createHash('sha512').update(o).digest();
// La forme exacte de ce que signe le créateur (la même que src/version.js) : un numéro, une date, une empreinte.
const NUMERO = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[a-z0-9]{1,20})?$/, SHA512 = /^[0-9a-f]{128}$/, AN_10000 = 253_402_300_800_000;
const enOrdre = (d) => typeof d.version === 'string' && NUMERO.test(d.version) && Number.isSafeInteger(d.le) && d.le >= 0 && d.le < AN_10000
  && d.archive?.fichier === `lybertia-${d.version}.tar.gz` && typeof d.archive.sha512 === 'string' && SHA512.test(d.archive.sha512);
const jourDe = (le) => new Date(le).toISOString().slice(0, 10);

// Un texte reçu, pour l'écran : sur une ligne, tout caractère de commande, invisible ou de sens d'écriture devient visible (\u{1b}…),
// un long blanc se resserre (il ferait passer la suite pour une autre ligne), et le texte s'arrête à « max » caractères. C'est
// pourTerminal (src/boite.js), recopié : ce fichier reste seul.
export function montrer(t, max = 300) {
  let s;
  try { s = typeof t === 'string' ? t : JSON.stringify(t) ?? String(t); } catch { s = '?'; }
  return s.slice(0, max).replace(/\t/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u034f\u115f\u1160\u3164\uffa0\p{Cf}\p{Cs}\u{e0100}-\u{e01ef}]/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`)
    .replace(/\p{Zs}{3,}/gu, '  ') + (s.length > max ? '…' : '');
}

// La langue de la machine : 'fr' ou 'en'.
export function langueSysteme(env = process.env) {
  const l = String(env.PAYS_LANGUE || '').trim().toLowerCase();
  if (l === 'fr' || l === 'en') return l;
  for (const v of [env.LC_ALL, env.LC_MESSAGES, env.LANG]) {
    const x = String(v || '').trim();
    if (!x || /^(C|POSIX)([._@]|$)/i.test(x)) continue;
    return /^fr/i.test(x) ? 'fr' : 'en';
  }
  return 'fr';
}
const textes = (langue) => (fr, en) => (langue === 'en' ? en : fr);

// L'écriture canonique (la même que celle du pays, sur ce que contient une déclaration de version).
export function canonique(v) {
  if (v === null || v === true || v === false) return String(v);
  if (typeof v === 'number') { if (!Number.isSafeInteger(v)) throw new Error('nombre non entier'); return String(v === 0 ? 0 : v); }
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonique).join(',')}]`;
  if (typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonique(v[k])}`).join(',')}}`;
  throw new Error('type refusé');
}
const octetsEmpreinte = (publiquePq) => Buffer.concat([Buffer.from('pays:cle:v1\0ml-dsa-65', 'utf8'), Buffer.from([0]), b64(publiquePq)]);
const empreinteDe = (publiquePq) => sha512(octetsEmpreinte(publiquePq)).toString('base64url');
export const courte = (empreinte) => Buffer.from(empreinte, 'base64url').subarray(0, 8).toString('hex').match(/.{4}/g).join('-');

// Les deux signatures d'un objet signé par le créateur (Ed25519 et ML-DSA-65, sur les mêmes octets), et sa clé : vrai ou faux.
function signePar(d, id, empreinte) {
  const { signature, signature_pq: signaturePq, ...objet } = d;
  if (objet.createur !== id) return false;
  try {
    if (empreinteDe(objet.publiquePq) !== empreinte) return false;
    const m = Buffer.from(`${DOMAINE}\n${canonique(objet)}`, 'utf8');
    const ed = createPublicKey({ key: b64(objet.createur), format: 'raw-public', asymmetricKeyType: 'ed25519' });
    const pq = createPublicKey({ key: b64(objet.publiquePq), format: 'raw-public', asymmetricKeyType: 'ml-dsa-65' });
    return verify(null, m, ed, b64(signature)) && verify(null, m, pq, b64(signaturePq));
  } catch { return false; }
}
// Comparer deux versions « a.b.c » : négatif, zéro ou positif.
export const comparerVersions = (x, y) => { const a = String(x).split(/[.-]/).map((n) => (/^\d+$/.test(n) ? Number(n) : n)), b = String(y).split(/[.-]/).map((n) => (/^\d+$/.test(n) ? Number(n) : n)); for (let i = 0; i < Math.max(a.length, b.length); i += 1) { if (a[i] === b[i]) continue; if (a[i] === undefined) return 1; if (b[i] === undefined) return -1; return typeof a[i] === 'number' && typeof b[i] === 'number' ? a[i] - b[i] : String(a[i]) < String(b[i]) ? -1 : 1; } return 0; };

// Rend { ok, version, raisons: [] , notes: [], avertissements: [], plusRecente, remplacer } (remplacer : celui des avertissements qui
// dit de ne pas installer cette version, ou null). Tant que les deux signatures ne sont pas bonnes : ni version, ni date, ni note,
// ni avertissement, et des raisons écrites ici, jamais reçues. langue : 'fr' (par défaut : les textes d'origine, avertissements
// bilingues compris) ou 'en'.
export function verifier({ declaration, archive, verificateur = null, createur, nomArchive = null, derniere = null, maintenant = Date.now(), langue = 'fr' }) {
  const T = textes(langue);
  const raisons = [], notes = [];
  const [id, empreinte] = String(createur ?? '').trim().split(':');
  if (!ID.test(String(id)) || !EMPREINTE.test(String(empreinte))) return { ok: false, raisons: [T('La clé du créateur : « identifiant:empreinte » (43 et 86 caractères), prise à une source indépendante.', 'The creator’s key: “identifier:fingerprint” (43 and 86 characters), taken from an independent source.')], notes };
  const d = declaration;
  if (!d || typeof d !== 'object' || d.genre !== 'version' || d.v !== 1 || d.logiciel !== 'lybertia' || !d.archive || typeof d.archive.sha512 !== 'string') return { ok: false, raisons: [T('Ce n’est pas une déclaration de version de Lybertia.', 'This is not a Lybertia release statement.')], notes };
  const { signature, signature_pq: signaturePq, ...objet } = d;
  // 1. La clé.
  if (objet.createur !== id) raisons.push(T('Signée par une autre clé que celle du créateur : un imposteur.', 'Signed by another key than the creator’s: an impostor.'));
  else {
    let e = null;
    try { e = empreinteDe(objet.publiquePq); } catch { e = null; }
    if (e !== empreinte) raisons.push(T('La clé post-quantique jointe n’est pas celle du créateur : un imposteur.', 'The attached post-quantum key is not the creator’s: an impostor.'));
  }
  // 2. Les deux signatures.
  if (!raisons.length) {
    let bon = false;
    try {
      const m = Buffer.from(`${DOMAINE}\n${canonique(objet)}`, 'utf8');
      const ed = createPublicKey({ key: b64(objet.createur), format: 'raw-public', asymmetricKeyType: 'ed25519' });
      const pq = createPublicKey({ key: b64(objet.publiquePq), format: 'raw-public', asymmetricKeyType: 'ml-dsa-65' });
      bon = verify(null, m, ed, b64(signature)) && verify(null, m, pq, b64(signaturePq));
    } catch { bon = false; }
    if (!bon) raisons.push(T('Les signatures ne correspondent pas : la déclaration a été modifiée, ou la signature est inventée.', 'The signatures do not match: the statement was modified, or the signature is made up.'));
  }
  const signee = raisons.length === 0;
  if (signee && !(enOrdre(d) && Number.isSafeInteger(d.archive.taille))) raisons.push(T('Cette déclaration est signée, mais mal formée (numéro, date, archive ou empreinte) : prenez une version récente.', 'This statement is signed, but malformed (number, date, archive or fingerprint): take a recent release.'));
  const formee = signee && raisons.length === 0;
  // 3. L'archive.
  if (archive) {
    if (archive.length !== d.archive.taille || createHash('sha512').update(archive).digest('hex') !== d.archive.sha512) raisons.push(T('L’archive ne redonne pas l’empreinte signée (SHA-512) : elle a été modifiée, ou ce n’est pas la bonne. N’installez pas.', 'The archive does not give back the signed fingerprint (SHA-512): it was modified, or it is not the right one. Do not install.'));
    if (formee && nomArchive && nomArchive !== d.archive.fichier) notes.push(T(`L’archive s’appelle « ${montrer(nomArchive, 120)} », la version signée la nomme « ${d.archive.fichier} ».`, `The archive is called “${montrer(nomArchive, 120)}”, the signed release names it “${d.archive.fichier}”.`));
  } else raisons.push(T('Donnez aussi l’archive (.tar.gz) : c’est elle qu’il faut vérifier.', 'Give the archive (.tar.gz) too: it is what must be checked.'));
  // 4. Ce vérificateur-ci.
  if (formee && verificateur && d.verificateur?.sha512 && createHash('sha512').update(verificateur).digest('hex') !== d.verificateur.sha512) notes.push(T('Ce vérificateur n’est pas celui que signe cette version : lisez-le avant de vous y fier (il est court).', 'This checker is not the one this release signs: read it before relying on it (it is short).'));
  const cleCourte = courte(empreinte);
  if (raisons.length) return { ok: false, version: formee ? d.version : null, le: formee ? d.le : null, courte: cleCourte, raisons, notes, avertissements: [], plusRecente: null, remplacer: null };
  // 5. Audit 3 (P9) : une version plus récente ? La « dernière version » signée, et son âge.
  const avertissements = [];
  let plusRecente = null, remplacer = null;
  const jours = (le) => Math.floor((maintenant - le) / JOUR);
  if (!derniere) avertissements.push(T('Sans la déclaration « dernière version » signée (lybertia-derniere.json), ce vérificateur ne peut pas dire si une version plus récente existe : une porte peut servir une ancienne version, authentique mais à faille connue. Vérifiez la dernière version auprès d’une source indépendante (les déclarations signées du créateur). / Without the signed “latest release” statement, this checker cannot tell whether a newer release exists.',
    'Without the signed “latest release” statement (lybertia-derniere.json), this checker cannot tell whether a newer release exists: a door can serve an old release, authentic but with a known flaw. Check the latest release with an independent source (the creator’s signed statements).'));
  else if (!(derniere.genre === 'derniere' && derniere.v === 1 && derniere.logiciel === 'lybertia' && enOrdre(derniere) && signePar(derniere, id, empreinte))) avertissements.push(T('La déclaration « dernière version » jointe n’est pas signée par la clé du créateur : elle ne dit rien. Vérifiez la dernière version auprès d’une source indépendante. / The “latest release” statement is not signed by the creator’s key.',
    'The attached “latest release” statement is not signed by the creator’s key: it says nothing. Check the latest release with an independent source.'));
  else {
    if (comparerVersions(derniere.version, d.version) > 0 || (derniere.version !== d.version && derniere.le > d.le)) { plusRecente = { version: derniere.version, le: derniere.le }; remplacer = T(`Une version plus récente existe : Lybertia ${derniere.version}, signée le ${jourDe(derniere.le)}. N’installez pas celle-ci : prenez la plus récente. / A newer release exists: Lybertia ${derniere.version}. Do not install this one.`, `A newer release exists: Lybertia ${derniere.version}, signed on ${jourDe(derniere.le)}. Do not install this one: take the newest.`); }
    // Huitième audit (LENTEURS-3) : le même numéro signé deux fois (un défaut corrigé, puis l'archive refaite) : la remplacée ne passe plus sans un mot.
    else if (derniere.version === d.version && derniere.archive.sha512 !== d.archive.sha512) { plusRecente = { version: derniere.version, le: derniere.le, autreArchive: true }; remplacer = T(`Le numéro ${d.version} a été signé deux fois, avec deux archives différentes, et la dernière version signée (le ${jourDe(derniere.le)}) nomme l’autre : ${derniere.archive.sha512.slice(0, 16)}… N’installez pas celle-ci : prenez l’autre. / This number was signed twice, with two different archives, and the latest signed release names the other one. Do not install this one.`, `The number ${d.version} was signed twice, with two different archives, and the latest signed release (${jourDe(derniere.le)}) names the other one: ${derniere.archive.sha512.slice(0, 16)}… Do not install this one: take the other one.`); }
    if (remplacer) avertissements.push(remplacer);
    if (jours(derniere.le) > AGES_MAX_JOURS.derniere) avertissements.push(T(`La déclaration « dernière version » a ${jours(derniere.le)} jours : une version plus récente a pu sortir depuis. Vérifiez auprès d’une source indépendante. / The “latest release” statement is ${jours(derniere.le)} days old: check for a newer release.`, `The “latest release” statement is ${jours(derniere.le)} days old: a newer release may have come out since. Check with an independent source.`));
  }
  if (jours(d.le) > AGES_MAX_JOURS.version && !plusRecente) avertissements.push(T(`Cette version a ${jours(d.le)} jours : vérifiez qu’aucune version plus récente n’existe. / This release is ${jours(d.le)} days old.`, `This release is ${jours(d.le)} days old: check that no newer release exists.`));
  return { ok: true, version: d.version, le: d.le, courte: cleCourte, raisons, notes, avertissements, plusRecente, remplacer };
}

// Ce que voit la personne, ligne par ligne, et le code de sortie. Le verdict vient à la fin : rien, au-dessus, ne peut le faire oublier.
// « Authentique » n'est écrit que si le code est 0 ou 2.
export function ecran(r, langue = 'fr') {
  const T = textes(langue), lignes = (r.notes ?? []).map((x) => `  · ${x}`);
  if (!r.ok) return { code: 1, lignes: [...lignes, ...r.raisons.map((x) => `  - ${x}`), T('✗ REFUSÉE : n’installez pas. / REFUSED: do not install.', '✗ REFUSED: do not install.')] };
  for (const x of r.avertissements ?? []) if (x !== r.remplacer) lignes.push(`  ⚠ ${x}`);
  if (langue !== 'en') lignes.push(`✓ Authentique : Lybertia ${r.version}, signée le ${jourDe(r.le)} par la clé du créateur (${r.courte}), Ed25519 et ML-DSA-65 ; l’archive redonne l’empreinte signée (SHA-512).`);
  lignes.push(`✓ Authentic: Lybertia ${r.version}, signed by the creator’s key (${r.courte}), Ed25519 and ML-DSA-65; the archive matches the signed SHA-512.`);
  if (r.remplacer) lignes.push(`⚠ ${r.remplacer}`);
  return { code: r.remplacer ? 2 : 0, lignes };
}

// Lire un fichier reçu. Une déclaration fait moins de 10 Ko : au-delà de « max » octets, il n'est pas lu. L'erreur ne garde que le code du
// système : le message de JSON.parse, lui, recopie le début du fichier.
const DECLARATION_MAX = 1_000_000, ARCHIVE_MAX = 1_000_000_000;
const rate = (fr, en) => Object.assign(new Error(fr), { en });
export function lireFichier(chemin, { json = true, max = json ? DECLARATION_MAX : ARCHIVE_MAX } = {}) {
  let octets;
  try { if (statSync(chemin).size > max) throw rate('il est trop grand', 'it is too big'); octets = readFileSync(chemin); }
  catch (e) { if (e.en) throw e; const c = /^[A-Z][A-Z0-9_]{1,40}$/.test(String(e?.code)) ? e.code : '?'; throw rate(c === 'ENOENT' ? 'il n’existe pas' : `erreur ${c}`, c === 'ENOENT' ? 'it does not exist' : `error ${c}`); }
  if (!json) return octets;
  try { return JSON.parse(octets.toString('utf8')); } catch { throw rate('ce n’est pas du JSON', 'it is not JSON'); }
}

// La ligne de commande. Huitième audit (LENTEURS-12) : avec « lybertia-*.version.json lybertia-*.tar.gz », seule la première version était vérifiée,
// et l'écran disait « Authentique » sans citer les autres. Une version à la fois, et aucun mot ignoré. Rend { createur, derniereF, declarationF,
// archiveF, autres }, ou lance une erreur (avec « .en »).
export function lireCommande(args) {
  const v = {}, mots = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] !== '--createur' && args[i] !== '--derniere') { mots.push(args[i]); continue; }
    const x = args[i + 1];
    if (x === undefined || x === '--createur' || x === '--derniere' || v[args[i]] !== undefined) throw rate(`${args[i]} attend une valeur, et une seule`, `${args[i]} needs a value, and only one`);
    v[args[i]] = x; i += 1;
  }
  const declarations = mots.filter((f) => f.endsWith('.version.json')), archives = mots.filter((f) => f.endsWith('.tar.gz'));
  if (declarations.length > 1 || archives.length > 1) throw rate(`une version à la fois : ${declarations.length} déclaration(s) et ${archives.length} archive(s) ont été données, et aucune n’est vérifiée`, `one release at a time: ${declarations.length} statement(s) and ${archives.length} archive(s) were given, and none is checked`);
  return { createur: v['--createur'], derniereF: v['--derniere'], declarationF: declarations[0], archiveF: archives[0], autres: mots.filter((f) => !declarations.includes(f) && !archives.includes(f)) };
}

// (le chemin réel : un dossier temporaire peut passer par un lien symbolique, /var et /private/var sur un Mac)
const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && lance()) {
  const L = langueSysteme(), T = textes(L);
  let c = {}, r = null;
  const refus = (fr, en) => { r = { ok: false, raisons: [T(fr, en)] }; };
  try { c = lireCommande(process.argv.slice(2)); if (c.autres.length) throw rate(`un mot que ce vérificateur ne connaît pas (« ${montrer(c.autres[0], 120)} »)`, `a word this checker does not know (“${montrer(c.autres[0], 120)}”)`); }
  catch (e) { refus(`La commande ne se lit pas : ${e.message}.`, `The command cannot be read: ${e.en}.`); }
  const { declarationF, archiveF } = c, createur = c.createur ?? process.env.LYBERTIA_CLE_CREATEUR;
  if (r) { const e = ecran(r, L); process.exitCode = e.code; for (const x of e.lignes) console.log(x); }
  else if (!declarationF || !archiveF || !createur) {
    console.log(T('Usage : node verifier-lybertia.mjs lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifiant>:<empreinte>\n(la clé du créateur, prise à une source indépendante : ses déclarations signées, ses réseaux)',
      'Usage: node verifier-lybertia.mjs lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifier>:<fingerprint>\n(the creator’s key, taken from an independent source: his signed statements, his networks)'));
    process.exitCode = 1;
  } else {
    // La dernière version : --derniere, sinon lybertia-derniere.json à côté de la déclaration.
    const derniereF = c.derniereF ?? join(dirname(declarationF), 'lybertia-derniere.json');
    let derniere = null, declaration, archive;
    try { derniere = existsSync(derniereF) ? lireFichier(derniereF) : null; } catch { derniere = { illisible: true }; }
    if (c.derniereF !== undefined && !existsSync(derniereF)) refus('La « dernière version » donnée (--derniere) ne se lit pas : elle n’existe pas.', 'The “latest release” given (--derniere) cannot be read: it does not exist.');
    if (!r) try { declaration = lireFichier(declarationF); } catch (e) { refus(`La déclaration (.version.json) ne se lit pas : ${e.message}.`, `The statement (.version.json) cannot be read: ${e.en}.`); }
    if (!r) try { archive = lireFichier(archiveF, { json: false }); } catch (e) { refus(`L’archive (.tar.gz) ne se lit pas : ${e.message}.`, `The archive (.tar.gz) cannot be read: ${e.en}.`); }
    if (!r) try { r = verifier({ declaration, archive, verificateur: readFileSync(fileURLToPath(import.meta.url)), createur, nomArchive: basename(archiveF), derniere, langue: L }); }
    catch { refus('La vérification s’est arrêtée sur une erreur : rien n’est vérifié.', 'The check stopped on an error: nothing is verified.'); }
    const e = ecran(r, L);
    process.exitCode = e.code;
    for (const x of e.lignes) console.log(x);
  }
}
